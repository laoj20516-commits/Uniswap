// P5-STABILITY-02-LAB-AT09: reproduce the shared-work-directory collision between concurrent OpenBao non-dev lab runs.
// usage: node tools/p5-at09-collision-repro.mjs <module-relative-to-lab> <instances> <rounds>
// Child mode (internal): node tools/p5-at09-collision-repro.mjs --child <module>
import {spawn} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const lab = path.resolve(here, '..');

if (process.argv[2] === '--child') {
  const mod = await import(pathToFileURL(path.resolve(lab, process.argv[3])).href);
  const r = await mod.runOpenBaoNonDevLabCases();
  console.log(JSON.stringify({ok: r.ok, failed: r.failed, passed: r.passed, total: r.total, detail: r.cases.filter((x) => !x.pass).map((x) => ({name: x.name, a: x.a, b: x.b, aErrors: x.aErrors, bErrors: x.bErrors, aOk: x.aOk, bOk: x.bOk, bootTail: x.bootTail}))}));
  process.exit(0);
}

const [, , modRel, instancesArg = '3', roundsArg = '3'] = process.argv;
const instances = Number(instancesArg);
const rounds = Number(roundsArg);
const runChild = () => new Promise((resolve) => {
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--child', modRel], {cwd: lab, stdio: ['ignore', 'pipe', 'pipe']});
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  child.on('close', () => {
    const line = out.trim().split('\n').filter((l) => l.startsWith('{')).pop();
    try { resolve(JSON.parse(line)); } catch { resolve({ok: false, failed: ['NO_RESULT'], raw: out.slice(-200)}); }
  });
});

const report = {module: modRel, instances, rounds, perRound: []};
for (let i = 0; i < rounds; i++) {
  const results = await Promise.all(Array.from({length: instances}, runChild));
  report.perRound.push({ok: results.filter((r) => r.ok).length, failedSets: results.filter((r) => !r.ok).map((r) => r.failed), details: results.filter((r) => !r.ok).map((r) => r.detail)});
}
report.allOk = report.perRound.every((r) => r.ok === instances);
console.log(JSON.stringify(report, null, 2));
process.exit(report.allOk ? 0 : 1);
