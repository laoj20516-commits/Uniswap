#!/usr/bin/env node
/**
 * P5 Batch06 — mutation check for the async OpenBao CLI remediation (B06-AT19 and related).
 * Usage: node tools/p5-b06-async-cli-mutation-check.mjs <out.json> [bao.exe]
 *
 * For every mutant: copy src/p09 + p21 (+ p17, read by a guard) into a temp lab, apply ONE textual mutation (a mutation that changes
 * nothing is NO_OP_INVALID, never "killed"), run p21 there. A mutant is KILLED when p21 exits non-zero; SURVIVED otherwise.
 * The unmutated copy must pass first (BASELINE). The real source tree is never modified.
 */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const labRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outPath = path.resolve(process.argv[2] || 'b06-mutation.json');
const baoExe = path.resolve(process.argv[3] || path.join(labRoot, 'upstream', 'openbao-bin', 'bao.exe'));
if (!fs.existsSync(baoExe)) throw new Error(`bao binary not found: ${baoExe}`);

const LAB = 'openbao-nondev-lab.mjs';
const HELPER = 'async-cli.mjs';
const INIT_CALL = "await runCli('operator-init', ['operator', 'init', '-key-shares=1', '-key-threshold=1', '-format=json'])";
const UNSEAL_CALL = "await runCli('operator-unseal', ['operator', 'unseal', unsealKey])";

/** [id, file, from, to, description, targetsAT] */
const MUTANTS = [
  ['M01', LAB, INIT_CALL, "spawnSync(exe, ['operator','init','-key-shares=1','-key-threshold=1','-format=json'], {env: {...process.env, BAO_ADDR: ADDR, VAULT_ADDR: ADDR}, encoding: 'utf8', windowsHide: true})", 'operator init back to synchronous spawnSync', 'AT19'],
  ['M02', LAB, UNSEAL_CALL, "spawnSync(exe, ['operator','unseal', unsealKey], {env: {...process.env, BAO_ADDR: ADDR, VAULT_ADDR: ADDR}, encoding: 'utf8', windowsHide: true})", 'operator unseal back to synchronous spawnSync', 'AT19'],
  ['M03', HELPER, 'finish({status: code, signal})', 'finish({status: 0, signal})', 'helper reports exit code 0 for every CLI result', 'AT05/AT06/AT08'],
  ['M04', HELPER, '    } catch (error) {\n      finish({error});\n      return;', '    } catch (error) {\n      finish({error, status: 0});\n      return;', 'spawn throw reported as success', 'AT07'],
  ['M05', HELPER, '    } catch (error) {\n      finish({error});\n      return;', '    } catch (error) {\n      throw error;', 'spawn throw rethrown instead of fail-closed resolve', 'AT07'],
  ['M06', HELPER, 'if (child) active?.delete(child);', '', 'tracking set never emptied', 'AT09/AT10'],
  ['M07', LAB, '    for (const cliChild of activeCli) killBaoTree(cliChild);\n', '', 'cleanup does not kill a running CLI child', 'AT09/AT10'],
  ['M08', LAB, "push('ND03_Unseal', unseal.status === 0,", "push('ND03_Unseal', true,", 'ND03 ignores unseal exit status', 'AT06/AT18'],
  ['M09', LAB, 'if (!unsealKey || !rootToken) {', 'if (false) {', 'fail-closed branch after init removed', 'AT05/AT18'],
  ['M10', LAB, 'readyTimeoutMs = 60_000', 'readyTimeoutMs = 120_000', 'readiness timeout relaxed', 'AT15'],
  ['M11', LAB, 'timeoutMs: readyTimeoutMs', 'timeoutMs: readyTimeoutMs * 2', 'first readiness wait timeout doubled', 'AT15/AT16'],
  ['M12', LAB, 'const result = await runCliAsync(exe, args, {env: {...process.env, BAO_ADDR: ADDR, VAULT_ADDR: ADDR}, active: activeCli});',
    'let result = await runCliAsync(exe, args, {env: {...process.env, BAO_ADDR: ADDR, VAULT_ADDR: ADDR}, active: activeCli});\n    if (result.status !== 0) result = await runCliAsync(exe, args, {env: {...process.env, BAO_ADDR: ADDR, VAULT_ADDR: ADDR}, active: activeCli});',
    'automatic retry of a failed CLI call', 'AT14'],
  ['M13', LAB, "push('ND_EXCEPTION', false,", "push('ND_EXCEPTION', true,", 'exception case reported as passing', 'AT13'],
  ['M14', LAB, "emit('cli-start', {name});", "emit('cli-start', {name, args});", 'observer leaks CLI args (unseal key)', 'AT17'],
  ['M15', LAB, '      signal: result.signal,\n', '      signal: result.signal,\n      out: result.stdout,\n', 'observer leaks CLI stdout (root token / keys)', 'AT17'],
  ['M16', HELPER, '    active?.add(child);', '    active?.add(child);\n    setTimeout(() => child.kill(), 5000);', 'helper adds its own timeout', 'AT14/AT15'],
  // v2 targets: the flags inside summarize() (the v1 patterns hit the unrelated ND00_MissingBinary early return and survived: harness defect, kept in the v1 raw file)
  ['M17', LAB, '    productionAcceptance: false,\n    formalPassAdded: false,\n    DEVICE_TRUST_VERIFIED: false,\n    UPSTREAM_VERIFIED', '    productionAcceptance: true,\n    formalPassAdded: false,\n    DEVICE_TRUST_VERIFIED: false,\n    UPSTREAM_VERIFIED', 'summarize(): productionAcceptance flipped', 'AT18'],
  ['M18', LAB, '    DEVICE_TRUST_VERIFIED: false,\n    UPSTREAM_VERIFIED: false,', '    DEVICE_TRUST_VERIFIED: true,\n    UPSTREAM_VERIFIED: false,', 'summarize(): DEVICE_TRUST_VERIFIED flipped', 'AT18'],
  ['M21', LAB, '    DEVICE_TRUST_VERIFIED: false,\n    UPSTREAM_VERIFIED: false,', '    DEVICE_TRUST_VERIFIED: false,\n    UPSTREAM_VERIFIED: true,', 'summarize(): UPSTREAM_VERIFIED flipped', 'AT18'],
  ['M22', LAB, '    formalPassAdded: false,\n    DEVICE_TRUST_VERIFIED: false,\n    UPSTREAM_VERIFIED', '    formalPassAdded: true,\n    DEVICE_TRUST_VERIFIED: false,\n    UPSTREAM_VERIFIED', 'summarize(): formalPassAdded flipped', 'AT18'],
  ['M19', HELPER, "child.on('close', (code, signal) => finish({status: code, signal}));", "child.on('exit', (code, signal) => finish({status: code, signal}));", 'resolve on exit instead of close (stdout may be truncated)', 'AT02/AT03'],
  ['M20', LAB, 'const result = await runCliAsync(', 'const result = await (async () => { const r = spawnSync(exe, args, {env: {...process.env, BAO_ADDR: ADDR, VAULT_ADDR: ADDR}, encoding: \'utf8\', windowsHide: true}); return {stdout: r.stdout, stderr: r.stderr, status: r.status, signal: r.signal}; })() || await runCliAsync(', 'synchronous CLI hidden inside the runCli wrapper', 'AT19/AT20'],
];

function copyLab(dest) {
  fs.mkdirSync(path.join(dest, 'src', 'p09'), {recursive: true});
  fs.mkdirSync(path.join(dest, 'test'), {recursive: true});
  for (const f of fs.readdirSync(path.join(labRoot, 'src', 'p09'))) fs.copyFileSync(path.join(labRoot, 'src', 'p09', f), path.join(dest, 'src', 'p09', f));
  for (const f of ['p21-async-cli-remediation.test.mjs', 'p17-batch03-test-infra-guards.test.mjs']) fs.copyFileSync(path.join(labRoot, 'test', f), path.join(dest, 'test', f));
  fs.writeFileSync(path.join(dest, 'package.json'), '{"type":"module"}\n');
}

function runP21(dest) {
  const env = {...process.env, LAB_BAO_EXE: baoExe};
  delete env.NODE_TEST_CONTEXT;
  const started = Date.now();
  const r = spawnSync(process.execPath, ['--test', 'test/p21-async-cli-remediation.test.mjs'], {cwd: dest, env, encoding: 'utf8', timeout: 300_000, windowsHide: true, maxBuffer: 64 * 1024 * 1024});
  const out = `${r.stdout || ''}\n${r.stderr || ''}`;
  const failedTests = [...out.matchAll(/^not ok \d+ - (.+)$/gm)].map((m) => m[1].trim());
  return {exit: r.status, signal: r.signal, durMs: Date.now() - started, tests: Number(/^# tests (\d+)/m.exec(out)?.[1] ?? NaN), pass: Number(/^# pass (\d+)/m.exec(out)?.[1] ?? NaN), failedTests};
}

const results = [];
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'b06-mut-'));
try {
  const baseDir = path.join(root, 'baseline');
  copyLab(baseDir);
  const base = runP21(baseDir);
  results.push({id: 'BASELINE', description: 'unmutated temp copy', verdict: base.exit === 0 ? 'BASELINE_PASS' : 'BASELINE_FAIL', ...base});
  if (base.exit !== 0) throw new Error('baseline copy does not pass; mutation results would be meaningless');

  for (const [id, file, from, to, description, target] of MUTANTS) {
    const dir = path.join(root, id);
    copyLab(dir);
    const filePath = path.join(dir, 'src', 'p09', file);
    const original = fs.readFileSync(filePath, 'utf8');
    const crlf = original.includes('\r\n');
    const norm = (s) => (crlf ? s.replace(/\n/g, '\r\n') : s);
    const idx = original.indexOf(norm(from));
    if (idx < 0 || norm(from) === norm(to)) {
      results.push({id, file, description, target, verdict: 'NO_OP_INVALID', reason: 'pattern not found / identical'});
      console.log(`${id} NO_OP_INVALID`);
      continue;
    }
    fs.writeFileSync(filePath, original.slice(0, idx) + norm(to) + original.slice(idx + norm(from).length));
    const r = runP21(dir);
    const verdict = r.exit !== 0 ? 'KILLED' : 'SURVIVED';
    results.push({id, file, description, target, verdict, ...r});
    console.log(`${id} ${verdict} (${r.failedTests.length} failing tests, ${r.durMs} ms)`);
  }
} finally {
  fs.rmSync(root, {recursive: true, force: true, maxRetries: 10, retryDelay: 200});
}

const valid = results.filter((r) => r.id !== 'BASELINE' && r.verdict !== 'NO_OP_INVALID');
const summary = {
  tool: 'p5-b06-async-cli-mutation-check.mjs',
  status: 'REPORTED',
  independentVerification: false,
  baseline: results[0]?.verdict,
  mutants: MUTANTS.length,
  noOpInvalid: results.filter((r) => r.verdict === 'NO_OP_INVALID').length,
  validMutants: valid.length,
  killed: valid.filter((r) => r.verdict === 'KILLED').length,
  survived: valid.filter((r) => r.verdict === 'SURVIVED').map((r) => r.id),
  at19SpawnSyncMutantsKilled: valid.filter((r) => ['M01', 'M02', 'M20'].includes(r.id) && r.verdict === 'KILLED').length,
  at19SpawnSyncMutantsTotal: valid.filter((r) => ['M01', 'M02', 'M20'].includes(r.id)).length,
  results,
};
fs.writeFileSync(outPath, JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify({killed: summary.killed, validMutants: summary.validMutants, survived: summary.survived, noOpInvalid: summary.noOpInvalid}));
process.exit(summary.survived.length === 0 && summary.noOpInvalid === 0 ? 0 : 2);
