/**
 * Mutation check for test/p18-at09-readiness-deterministic.test.mjs.
 * Mutates a TEMP COPY of the lab (never the real source), runs the p18 test against it, expects every mutant killed.
 * Usage: node tools/p5-at09-deterministic-mutation-check.mjs [out.json]
 */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const labRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const helperRel = 'src/p09/readiness-wait.mjs';
const labRel = 'src/p09/openbao-nondev-lab.mjs';

const mutants = [
  {id: 'M1', file: helperRel, desc: 'deadline never enforced', from: 'if (now() >= deadline) return false;', to: 'if (false) return false;'},
  {id: 'M2', file: helperRel, desc: 'probe exception counts as ready', from: '    } catch {\n      ready = false;', to: '    } catch {\n      ready = true;'},
  {id: 'M3', file: helperRel, desc: 'truthy result counts as ready', from: '(await probe()) === true', to: '(await probe()) != null'},
  {id: 'M4', file: helperRel, desc: 'KV upgrade 400 treated as complete', from: "return !(typeof first === 'string' && first.startsWith('Upgrading from non-versioned'));", to: 'return true;'},
  {id: 'M5', file: helperRel, desc: 'raft ready for any <500', from: 'return status === 200;', to: 'return typeof status === "number" && status < 500;'},
  {id: 'M6', file: helperRel, desc: 'shared (non-unique) work dir', from: "return fs.mkdtempSync(path.join(workRoot, 'run-'));", to: "const d = path.join(workRoot, 'shared'); fs.mkdirSync(d, {recursive: true}); return d;"},
  {id: 'M7', file: helperRel, desc: 'timeout budget shortened to 12 s', from: 'const deadline = now() + budget;', to: 'const deadline = now() + Math.min(budget, 12_000);'},
  {id: 'M8', file: labRel, desc: 'lab reverts to fixed work dir', from: 'createRunWorkDir(workRoot)', to: 'workRoot'},
  {id: 'M10', file: labRel, desc: 'default readiness budget changed from 60 s', from: 'readyTimeoutMs = 60_000', to: 'readyTimeoutMs = 12_000'},
  {id: 'M9', file: labRel, desc: 'lab drops one readiness wait', from: 'const kvReady = await waitUntilReady({', to: 'const kvReady = true || await waitUntilReady({'},
];

function copyLab(dst) {
  fs.mkdirSync(path.join(dst, 'src', 'p09'), {recursive: true});
  fs.mkdirSync(path.join(dst, 'test'), {recursive: true});
  for (const f of fs.readdirSync(path.join(labRoot, 'src', 'p09'))) {
    fs.copyFileSync(path.join(labRoot, 'src', 'p09', f), path.join(dst, 'src', 'p09', f));
  }
  fs.copyFileSync(
    path.join(labRoot, 'test', 'p18-at09-readiness-deterministic.test.mjs'),
    path.join(dst, 'test', 'p18-at09-readiness-deterministic.test.mjs'),
  );
  fs.writeFileSync(path.join(dst, 'package.json'), '{"type":"module"}');
}

const results = [];
for (const m of mutants) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'p18-mut-'));
  try {
    copyLab(dir);
    const p = path.join(dir, m.file);
    const src = fs.readFileSync(p, 'utf8');
    if (!src.includes(m.from)) {
      results.push({id: m.id, desc: m.desc, status: 'NO_OP_INVALID'});
      continue;
    }
    fs.writeFileSync(p, src.replace(m.from, m.to));
    const r = spawnSync(process.execPath, ['--test', 'test/p18-at09-readiness-deterministic.test.mjs'], {cwd: dir, encoding: 'utf8', timeout: 30_000, killSignal: 'SIGKILL'});
    const failMatch = /^# fail (\d+)/m.exec(r.stdout || '');
    const fails = failMatch ? Number(failMatch[1]) : null;
    // A hang (timeout) is a detected mutant too: the suite did not report success (e.g. the deadline was removed).
    const timedOut = r.error?.code === 'ETIMEDOUT';
    results.push({
      id: m.id,
      desc: m.desc,
      status: r.status !== 0 || timedOut ? 'KILLED' : 'SURVIVED',
      detectedBy: timedOut ? 'HANG_TIMEOUT_30s' : 'TEST_FAILURE',
      failedTests: fails,
    });
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
}

// control: unmutated copy must pass
const ctl = fs.mkdtempSync(path.join(os.tmpdir(), 'p18-mut-'));
let control;
try {
  copyLab(ctl);
  const r = spawnSync(process.execPath, ['--test', 'test/p18-at09-readiness-deterministic.test.mjs'], {cwd: ctl, encoding: 'utf8'});
  control = r.status === 0 ? 'PASS' : 'FAIL';
} finally {
  fs.rmSync(ctl, {recursive: true, force: true});
}

const killed = results.filter((r) => r.status === 'KILLED').length;
const out = {tool: 'p5-at09-deterministic-mutation-check', control, total: results.length, killed, results, note: 'REPORTED; mutated temp copies only; not independently reviewed'};
console.log(JSON.stringify(out, null, 2));
if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 2));
process.exit(control === 'PASS' && killed === results.length ? 0 : 1);
