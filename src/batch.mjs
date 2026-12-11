// Batch runner for multi-episode builds (tts, audio, smoke, render).
// Usage:
//   node src/batch.mjs --step tts,audio
//   node src/batch.mjs --step smoke
//   node src/batch.mjs --step render --only arch_bridge,dam_curve
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';

export const EPISODES = [
  'arch_bridge',
  'dam_curve',
  'train_wheels',
  'spiral_stair',
  'airplane_window',
  'igloo_dome',
  'windmill_blades',
  'rail_gaps',
  'triangle_truss',
  'lighthouse_base',
];

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const args = process.argv.slice(2);
const argVal = (k, fb) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : fb; };
const steps = argVal('--step', 'tts,audio').split(',');
const only = argVal('--only', '');
const list = only ? only.split(',') : EPISODES;
const force = args.includes('--force');

const run = (cmd, a) => {
  console.log(`\n$ ${cmd} ${a.join(' ')}`);
  execFileSync(cmd, a, { cwd: ROOT, stdio: 'inherit' });
};

for (const slug of list) {
  const scriptPath = `scripts/${slug}.json`;
  const buildDir = `build/${slug}`;
  fs.mkdirSync(path.join(ROOT, buildDir), { recursive: true });
  console.log(`\n==================== [${slug}] ====================`);

  if (steps.includes('tts')) {
    if (force || !fs.existsSync(path.join(ROOT, buildDir, 'timeline.json'))) {
      run('python3', ['src/tts.py', scriptPath, buildDir]);
    } else {
      console.log(`Skipping tts (already exists: ${buildDir}/timeline.json)`);
    }
  }
  if (steps.includes('audio')) {
    if (force || !fs.existsSync(path.join(ROOT, buildDir, 'mix.wav'))) {
      run('python3', ['src/audio.py', buildDir]);
    } else {
      console.log(`Skipping audio (already exists: ${buildDir}/mix.wav)`);
    }
  }
  if (steps.includes('smoke')) {
    run('node', ['src/smoke.mjs', '--build-dir', buildDir]);
  }
  if (steps.includes('render')) {
    const outFile = path.join(ROOT, 'out', `${slug}_1080p.mp4`);
    if (force || !fs.existsSync(outFile)) {
      const rArgs = ['src/render.mjs', '--build-dir', buildDir, '--chunks', '1', '--all'];
      if (force) rArgs.push('--force');
      run('node', rArgs);
    } else {
      console.log(`Skipping render (already exists: out/${slug}_1080p.mp4)`);
    }
  }
}
console.log('\nBATCH COMPLETE:', list.join(', '));
