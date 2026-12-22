/**
 * A/B check for P5-STABILITY-02 (AT09): does the Batch04 readiness-wait refactor change the ECONNRESET-after-unseal rate?
 * Builds a TEMP COPY of the lab whose three waits are the ORIGINAL Batch03 inline loops (reconstructed from the Batch03 source as it was
 * when the refactor was made) and runs two concurrent lab runs N times against the real OpenBao binary.
 * Usage: node tools/p5-at09-ab-prerefactor.mjs <variant: old|new> <runs> [out.json]
 * "new" imports the current lab unchanged (same harness, same loop) so both variants use identical measurement code.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const labRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [variant = 'new', runsArg = '10', outFile] = process.argv.slice(2);
const runs = Number(runsArg);
const exe = path.join(labRoot, 'upstream', 'openbao-bin', 'bao.exe');

function rewriteToPreRefactor(src) {
  const rep = (from, to) => {
    if (!src.includes(from)) throw new Error(`pre-refactor reconstruction anchor missing: ${from.slice(0, 60)}`);
    src = src.replace(from, to);
  };
  rep("import {createRunWorkDir, isKvV2UpgradeComplete, isRaftActiveHealthStatus, waitUntilReady} from './readiness-wait.mjs';\n", '');
  rep('const WORK = createRunWorkDir(workRoot);', "fs.mkdirSync(workRoot, {recursive: true});\n  const WORK = fs.mkdtempSync(path.join(workRoot, 'run-'));");
  const listen = /    const up = await waitUntilReady\(\{[\s\S]*?\n    \}\);\n/;
  const active = /    const active = await waitUntilReady\(\{[\s\S]*?\n    \}\);\n/;
  const kv = /    const kvReady = await waitUntilReady\(\{[\s\S]*?\n    \}\);\n/;
  for (const re of [listen, active, kv]) if (!re.test(src)) throw new Error(`pre-refactor reconstruction anchor missing: ${re}`);
  src = src.replace(listen, `    let up = false;
    const listenDeadline = Date.now() + readyTimeoutMs;
    while (Date.now() < listenDeadline) {
      try {
        const h = await fetch(\`\${ADDR}/v1/sys/health\`);
        if (h.status > 0) {
          up = true;
          break;
        }
      } catch {
        /* retry */
      }
      await delay(200);
    }
`);
  src = src.replace(active, `    let active = false;
    const activeDeadline = Date.now() + readyTimeoutMs;
    while (!active && Date.now() < activeDeadline) {
      try {
        active = (await fetch(\`\${ADDR}/v1/sys/health\`)).status === 200;
      } catch {
        /* node still starting */
      }
      if (!active) await delay(200);
    }
`);
  src = src.replace(kv, `    let kvReady = false;
    const kvDeadline = Date.now() + readyTimeoutMs;
    while (!kvReady && Date.now() < kvDeadline) {
      const probe = await httpJson(ADDR, 'GET', '/v1/secret/config', undefined, rootToken);
      kvReady = probe.status !== 400 || !String(probe.json?.errors?.[0] ?? '').startsWith('Upgrading from non-versioned');
      if (!kvReady) await delay(200);
    }
`);
  return src;
}

let modulePath;
let tmp;
if (variant === 'old') {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'at09-ab-'));
  fs.cpSync(path.join(labRoot, 'src'), path.join(tmp, 'src'), {recursive: true});
  fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
  const p = path.join(tmp, 'src', 'p09', 'openbao-nondev-lab.mjs');
  fs.writeFileSync(p, rewriteToPreRefactor(fs.readFileSync(p, 'utf8')));
  modulePath = p;
} else {
  modulePath = path.join(labRoot, 'src', 'p09', 'openbao-nondev-lab.mjs');
}

const {runOpenBaoNonDevLabCases} = await import(pathToFileURL(modulePath).href);
const workRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'at09-ab-work-'));
const results = [];
for (let i = 1; i <= runs; i++) {
  const [a, b] = await Promise.all([runOpenBaoNonDevLabCases({exe, workRoot}), runOpenBaoNonDevLabCases({exe, workRoot})]);
  const failedCases = [a, b].flatMap((r) => r.cases.filter((c) => !c.pass).map((c) => ({name: c.name, error: c.error, cause: c.cause, afterCase: c.afterCase})));
  results.push({run: i, pass: a.ok && b.ok, failedCases});
  process.stderr.write(`${variant} run ${i}: ${a.ok && b.ok ? 'PASS' : 'FAIL ' + JSON.stringify(failedCases)}\n`);
}
fs.rmSync(workRoot, {recursive: true, force: true});
if (tmp) fs.rmSync(tmp, {recursive: true, force: true});
const out = {variant, runs, passed: results.filter((r) => r.pass).length, failed: results.filter((r) => !r.pass).length, results, note: 'REPORTED; reconstructed pre-refactor loops; not independently reviewed'};
console.log(JSON.stringify({variant, runs, passed: out.passed, failed: out.failed}));
if (outFile) fs.writeFileSync(outFile, JSON.stringify(out, null, 2));
