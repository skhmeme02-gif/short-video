// Visual smoke test: serves repo over localhost, launches headless Chrome, renders 1 hero frame
// per scene, builds a contact sheet via FFmpeg, verifies zero page/console errors, and benchmarks ms/frame.
import http from 'http';
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import puppeteer from 'puppeteer-core';
import { findChrome, CHROME_ARGS } from './chrome.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const args = process.argv.slice(2);
const bIdx = args.indexOf('--build-dir');
const BUILD_DIR = bIdx >= 0 ? path.resolve(ROOT, args[bIdx + 1]) : path.join(ROOT, 'build');
const OUT = path.join(BUILD_DIR, 'smoke');
fs.mkdirSync(OUT, { recursive: true });
const relTimeline = '/' + path.relative(ROOT, path.join(BUILD_DIR, 'timeline.json')).replace(/\\/g, '/');

const MIME = {
  '.html': 'text/html', '.js': 'application/javascript', '.mjs': 'application/javascript',
  '.json': 'application/json', '.ttf': 'font/ttf', '.css': 'text/css', '.png': 'image/png',
  '.stl': 'model/stl', '.wasm': 'application/wasm', '.env': 'application/octet-stream',
};

const tlMeta = JSON.parse(fs.readFileSync(path.join(BUILD_DIR, 'timeline.json'), 'utf8'));
const pageHtml = tlMeta.engine === 'babylon' ? '/web/babylon.html' : '/web/index.html';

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

const { srv, port } = await startServer();
const browser = await puppeteer.launch({
  executablePath: findChrome(),
  headless: 'new',
  args: CHROME_ARGS,
});

const errors = [];
const page = await browser.newPage();
await page.setViewport({ width: 900, height: 1000, deviceScaleFactor: 1 });
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });

await page.goto(`http://127.0.0.1:${port}${pageHtml}?timeline=${encodeURIComponent(relTimeline)}`, { waitUntil: 'networkidle0' });
await page.waitForFunction(() => window.READY === true, { timeout: 45000 });
const tl = await page.evaluate(() => window.TIMELINE);

const samples = [];
for (let i = 0; i < tl.scenes.length; i++) {
  const s = tl.scenes[i];
  const frac = s.id === 'spin' ? 0.68
    : s.id === 'planks' ? 0.80
    : s.id === 'lashing' ? 0.45
    : s.id === 'side_gap' ? 0.72
    : s.id === 'fray' ? 0.68
    : s.id === 'edge_log' ? 0.75
    : s.id === 'wind' ? 0.75
    : s.id === 'tree_lean' ? 0.86
    : s.id === 'anchor' ? 0.93
    : s.id === 'tighten' ? 0.84
    : s.id === 'physics' ? 0.35
    : s.id === 'sag' ? 0.90
    : 0.55;
  samples.push({ idx: i, id: s.id, t: s.start + s.dur * frac });
  if (s.id === 'physics') samples.push({ idx: i, id: 'physics_car', t: s.start + s.dur * 0.94 });
}

const tStart = Date.now();
for (let k = 0; k < samples.length; k++) {
  const sm = samples[k];
  const t0 = Date.now();
  const dataUrl = await page.evaluate((t) => window.renderFrame(t, 0.90), sm.t);
  const dt = Date.now() - t0;
  const b64 = dataUrl.split(',')[1];
  const fn = path.join(OUT, `${String(k).padStart(2, '0')}_${sm.id}.jpg`);
  fs.writeFileSync(fn, Buffer.from(b64, 'base64'));
  console.log(`${String(k).padStart(2, '0')} ${sm.id.padEnd(14)} t=${sm.t.toFixed(2)}s  ${dt}ms`);
}
const avg = (Date.now() - tStart) / samples.length;
console.log(`Rendered ${samples.length} smoke frames, avg=${avg.toFixed(0)}ms/frame, errors=${errors.length}`);
await browser.close();
srv.close();

// Build contact sheet
const cols = Math.min(5, samples.length);
const rows = Math.ceil(samples.length / cols);
execFileSync('ffmpeg', [
  '-v', 'error', '-y',
  '-pattern_type', 'glob', '-i', path.join(OUT, '[0-9][0-9]_*.jpg'),
  '-vf', `scale=270:-1,tile=${cols}x${rows}`,
  path.join(OUT, 'sheet.jpg'),
], { stdio: 'inherit' });
console.log('Contact sheet -> build/smoke/sheet.jpg');

if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
