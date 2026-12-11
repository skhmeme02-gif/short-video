// Resumable chunked headless Chrome + FFmpeg 1080x1920 video renderer.
// Usage:
//   node src/render.mjs --all                   # render all chunks sequentially & mux
//   node src/render.mjs --chunks 4 --run 0,1    # render chunks 0 & 1 in parallel
//   node src/render.mjs --chunks 4 --run 2      # render chunk 2
//   node src/render.mjs --chunks 4 --mux        # concat chunks + mux audio -> out/<slug>_1080p.mp4
import http from 'http';
import fs from 'fs';
import path from 'path';
import { spawn, execFileSync } from 'child_process';
import puppeteer from 'puppeteer-core';
import { findChrome, CHROME_ARGS } from './chrome.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const args = process.argv.slice(2);
const argVal = (k, fb) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : fb; };
const BUILD = path.resolve(ROOT, argVal('--build-dir', 'build'));
const OUT = path.join(ROOT, 'out');
const SEG_DIR = path.join(BUILD, 'segs');
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(SEG_DIR, { recursive: true });
const relTimeline = '/' + path.relative(ROOT, path.join(BUILD, 'timeline.json')).replace(/\\/g, '/');

const RUN_ALL = args.includes('--all') || (!args.includes('--run') && !args.includes('--mux'));
const TOTAL_CHUNKS = Number(argVal('--chunks', 2));
const RUN_LIST = argVal('--run', '');
const DO_MUX = args.includes('--mux') || RUN_ALL;
const WEBGL_SCALE = Number(process.env.WEBGL_SCALE || 0.85);
const COMP_SCALE = Number(process.env.COMP_SCALE || 0.6667);

const MIME = {
  '.html': 'text/html', '.js': 'application/javascript', '.mjs': 'application/javascript',
  '.json': 'application/json', '.ttf': 'font/ttf', '.css': 'text/css', '.png': 'image/png',
  '.stl': 'model/stl', '.wasm': 'application/wasm', '.env': 'application/octet-stream',
};

function startServer() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://localhost');
      const fp = path.join(ROOT, decodeURIComponent(u.pathname));
      if (!fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('404'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
      fs.createReadStream(fp).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve({ srv, port: srv.address().port }));
  });
}

function fmtSrtTime(sec) {
  const ms = Math.max(0, Math.round(sec * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const r = ms % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(r).padStart(3, '0')}`;
}

function writeSrt(tl, outPath) {
  const words = tl.scenes.flatMap((s) => s.words);
  const chunks = [];
  let buf = [];
  const flush = () => {
    if (buf.length) chunks.push({ text: buf.map((w) => w.text).join(' '), start: buf[0].start, end: buf[buf.length - 1].end });
    buf = [];
  };
  for (const w of words) {
    const t = w.text.toLowerCase().replace(/[^a-z0-9'’\- ]/g, '');
    if (!t) continue;
    const len = buf.map((b) => b.text).join(' ').length;
    if (buf.length >= 2 || (buf.length && len + 1 + t.length > 13)) flush();
    buf.push({ ...w, text: t });
    if (t.length >= 8) flush();
  }
  flush();
  for (let i = 0; i < chunks.length - 1; i++) chunks[i].end = Math.max(chunks[i].end, Math.min(chunks[i + 1].start, chunks[i].end + 0.5));
  const srt = chunks.map((c, idx) => `${idx + 1}\n${fmtSrtTime(c.start)} --> ${fmtSrtTime(c.end)}\n${c.text}\n`).join('\n');
  fs.writeFileSync(outPath, srt);
}

async function renderSegment(chunkId, port, pageHtml, fps, resW, resH, startFrame, endFrame, segPath) {
  const browser = await puppeteer.launch({
    executablePath: findChrome(),
    headless: 'new',
    args: CHROME_ARGS,
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 900, height: 1000, deviceScaleFactor: 1 });
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));

  await page.goto(`http://127.0.0.1:${port}${pageHtml}?scale=${WEBGL_SCALE}&compScale=${COMP_SCALE}&timeline=${encodeURIComponent(relTimeline)}`, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => window.READY === true, { timeout: 60000 });

  const tmpPath = segPath + '.tmp.mp4';
  const ff = spawn('ffmpeg', [
    '-v', 'error', '-y',
    '-f', 'image2pipe', '-vcodec', 'mjpeg', '-framerate', String(fps), '-i', '-',
    '-vf', `scale=${resW}:${resH}:flags=lanczos`,
    '-c:v', 'libx264', '-profile:v', 'main', '-level:v', '4.0',
    '-pix_fmt', 'yuv420p', '-crf', '22', '-preset', 'fast',
    '-r', String(fps),
    tmpPath,
  ], { stdio: ['pipe', 'inherit', 'inherit'] });

  const ffDone = new Promise((resolve, reject) => {
    ff.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg chunk ${chunkId} exited ${code}`))));
  });

  const count = endFrame - startFrame;
  const t0 = Date.now();
  for (let f = startFrame; f < endFrame; f++) {
    const t = f / fps;
    const dataUrl = await page.evaluate((tt) => window.renderFrame(tt, 0.91), t);
    const buf = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
    if (!ff.stdin.write(buf)) {
      await new Promise((r) => ff.stdin.once('drain', r));
    }
    const done = f - startFrame + 1;
    if (done % 100 === 0 || done === count) {
      const elapsed = (Date.now() - t0) / 1000;
      const ms = (elapsed * 1000) / done;
      const eta = ((count - done) * ms) / 1000;
      console.log(`[C${chunkId}] ${done}/${count} frames (${ms.toFixed(0)} ms/f, ETA ${eta.toFixed(0)}s)`);
    }
  }
  ff.stdin.end();
  await ffDone;
  await browser.close();
  if (errs.length) throw new Error(`Chunk ${chunkId} page errors: ${errs.join('; ')}`);
  fs.renameSync(tmpPath, segPath);
}

const tl = JSON.parse(fs.readFileSync(path.join(BUILD, 'timeline.json'), 'utf8'));
const slug = tl.slug || 'rope_bridge';
const pageHtml = tl.engine === 'babylon' ? '/web/babylon.html' : '/web/index.html';
const fps = tl.fps || 24;
const [resW, resH] = tl.resolution || [1080, 1920];
const totalFrames = Math.ceil(tl.total * fps);
const per = Math.ceil(totalFrames / TOTAL_CHUNKS);

if (RUN_ALL) {
  const { srv, port } = await startServer();
  for (let id = 0; id < TOTAL_CHUNKS; id++) {
    const s = id * per;
    const e = Math.min(totalFrames, (id + 1) * per);
    if (s >= e) continue;
    const segPath = path.join(SEG_DIR, `chunk_${id}.mp4`);
    if (fs.existsSync(segPath) && !args.includes('--force')) {
      console.log(`[C${id}] reusing existing ${segPath} (pass --force to re-render)`);
      continue;
    }
    await renderSegment(id, port, pageHtml, fps, resW, resH, s, e, segPath);
  }
  srv.close();
} else if (RUN_LIST) {
  const ids = RUN_LIST.split(',').map(Number);
  console.log(`Rendering chunks [${ids.join(',')}] of ${TOTAL_CHUNKS} (${totalFrames} total frames @ ${fps}fps, engine=${tl.engine || 'three'}, webgl=${WEBGL_SCALE}, comp=${COMP_SCALE})`);
  const { srv, port } = await startServer();
  const t0 = Date.now();
  await Promise.all(ids.map((id) => {
    const s = id * per;
    const e = Math.min(totalFrames, (id + 1) * per);
    return renderSegment(id, port, pageHtml, fps, resW, resH, s, e, path.join(SEG_DIR, `chunk_${id}.mp4`));
  }));
  srv.close();
  console.log(`Wave [${ids.join(',')}] finished in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}

if (DO_MUX) {
  const segPaths = [];
  for (let i = 0; i < TOTAL_CHUNKS; i++) {
    const p = path.join(SEG_DIR, `chunk_${i}.mp4`);
    if (!fs.existsSync(p)) throw new Error(`Missing chunk: ${p}`);
    segPaths.push(p);
  }
  const srtPath = path.join(OUT, `${slug}.srt`);
  writeSrt(tl, srtPath);
  const listPath = path.join(SEG_DIR, 'concat.txt');
  fs.writeFileSync(listPath, segPaths.map((p) => `file '${p}'`).join('\n') + '\n');

  const finalMp4 = path.join(OUT, `${slug}_1080p.mp4`);
  const previewMp4 = path.join(OUT, `${slug}_preview.mp4`);
  const mixWav = path.join(BUILD, 'mix.wav');

  execFileSync('ffmpeg', [
    '-v', 'error', '-y',
    '-f', 'concat', '-safe', '0', '-i', listPath,
    '-i', mixWav,
    '-map', '0:v:0', '-map', '1:a:0',
    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000',
    '-shortest', '-movflags', '+faststart',
    finalMp4,
  ], { stdio: 'inherit' });

  execFileSync('ffmpeg', [
    '-v', 'error', '-y',
    '-i', finalMp4,
    '-vf', `scale=${Math.round(resW / 2)}:${Math.round(resH / 2)}:flags=lanczos`,
    '-c:v', 'libx264', '-profile:v', 'main', '-pix_fmt', 'yuv420p', '-crf', '25', '-preset', 'fast',
    '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart',
    previewMp4,
  ], { stdio: 'inherit' });

  console.log(`MUX DONE -> ${finalMp4} (${(fs.statSync(finalMp4).size / 1e6).toFixed(2)} MB)`);
}
