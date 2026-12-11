// Deterministic environment + project validator (ideal for small models like Gemma to self-check).
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { findChrome } from './chrome.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
let failed = false;

function ok(msg) { console.log('  [OK]  ', msg); }
function fail(msg) { console.error('  [FAIL]', msg); failed = true; }

console.log('1. Checking runtime dependencies...');
for (const [cmd, args] of [['node', ['-v']], ['python3', ['--version']], ['ffmpeg', ['-version']], ['ffprobe', ['-version']]]) {
  try {
    const out = execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).split('\n')[0];
    ok(`${cmd}: ${out}`);
  } catch { fail(`Missing required tool: ${cmd}`); }
}
try { ok(`Chrome: ${findChrome()}`); } catch (e) { fail(e.message); }
try {
  execFileSync('python3', ['-c', 'import edge_tts, numpy'], { stdio: 'ignore' });
  ok('Python packages: edge_tts, numpy');
} catch { fail('Missing Python packages (run: pip install -r requirements.txt)'); }

console.log('2. Checking fonts and web assets...');
for (const f of ['web/index.html', 'web/main.js', 'web/babylon.html', 'web/babylon_main.js',
  'web/world.js', 'web/scenes.js', 'web/overlay.js',
  'web/fonts/Poppins-Bold.ttf', 'web/fonts/Poppins-ExtraBold.ttf']) {
  if (fs.existsSync(path.join(ROOT, f))) ok(f);
  else fail(`Missing asset: ${f}`);
}

console.log('3. Checking JS & Python syntax...');
const epDir = path.join(ROOT, 'web', 'episodes');
const epFiles = fs.existsSync(epDir) ? fs.readdirSync(epDir).filter((x) => x.endsWith('.js')).map((x) => `web/episodes/${x}`) : [];
const bjsEpDir = path.join(ROOT, 'web', 'episodes_babylon');
const bjsEpFiles = fs.existsSync(bjsEpDir) ? fs.readdirSync(bjsEpDir).filter((x) => x.endsWith('.js')).map((x) => `web/episodes_babylon/${x}`) : [];
for (const f of ['src/chrome.mjs', 'src/smoke.mjs', 'src/render.mjs', 'src/check.mjs',
  'web/world.js', 'web/kit.js', 'web/overlay.js', 'web/scenes.js', 'web/main.js', 'web/babylon_main.js',
  ...epFiles, ...bjsEpFiles]) {
  try { execFileSync('node', ['--check', path.join(ROOT, f)], { stdio: 'pipe' }); ok(`syntax: ${f}`); }
  catch (e) { fail(`syntax error in ${f}: ${e.stderr?.toString() || e.message}`); }
}
for (const f of ['src/tts.py', 'src/audio.py', 'src/reverse.py', 'src/preview_server.py', 'src/grade.py']) {
  try { execFileSync('python3', ['-m', 'py_compile', path.join(ROOT, f)], { stdio: 'pipe' }); ok(`syntax: ${f}`); }
  catch (e) { fail(`syntax error in ${f}: ${e.stderr?.toString() || e.message}`); }
}

console.log('4. Validating episode scripts against schema rules...');
const validSfx = new Set([null, undefined, 'whoosh', 'pop', 'alert', 'wood', 'creak', 'crack', 'wind', 'chime']);
const validEngines = new Set([null, undefined, 'three', 'babylon']);
const scriptsDir = path.join(ROOT, 'scripts');
for (const file of fs.readdirSync(scriptsDir).filter((x) => x.endsWith('.json'))) {
  const fp = path.join(scriptsDir, file);
  try {
    const cfg = JSON.parse(fs.readFileSync(fp, 'utf8'));
    if (!cfg.title || !cfg.slug || !Array.isArray(cfg.scenes) || cfg.scenes.length === 0) {
      fail(`${file}: missing title, slug, or non-empty scenes[]`);
      continue;
    }
    if (!cfg.voice?.name) fail(`${file}: missing voice.name`);
    if (!validEngines.has(cfg.engine)) fail(`${file}: unknown engine '${cfg.engine}'`);
    const ids = new Set();
    for (const sc of cfg.scenes) {
      if (!sc.id || !sc.narration) fail(`${file}: scene missing id or narration`);
      if (ids.has(sc.id)) fail(`${file}: duplicate scene id '${sc.id}'`);
      ids.add(sc.id);
      if (!validSfx.has(sc.sfx)) fail(`${file}: unknown sfx '${sc.sfx}' in scene '${sc.id}'`);
    }
    ok(`script: scripts/${file} (${cfg.scenes.length} scenes${cfg.engine ? `, engine=${cfg.engine}` : ''})`);
  } catch (e) { fail(`${file}: invalid JSON (${e.message})`); }
}

if (failed) { console.error('\nChecks FAILED.'); process.exit(1); }
console.log('\nAll checks PASSED.');
