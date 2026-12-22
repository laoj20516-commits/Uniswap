/**
 * P5 Batch06 — BF05-01 / BF05-02 diagnostics hookup check (observation only; NOT a reproduction of the original transient failures).
 * For each target test:
 *   PASS RUN    : run the unmodified test -> must pass and print ZERO `FAILURE-DIAG` lines (silent on pass);
 *   CONTROLLED  : write a TEMPORARY sibling copy with one extra always-failing assertion as the last statement -> must fail with exactly one
 *                 FAILURE-DIAG line that keeps the original assertion text, names the last phase, has server events, no secret-like run,
 *                 and (BF05-01) shows the owner-migration import worker lifecycle (spawn + exit + runMs).
 * Temp copies are deleted afterwards. Usage: node tools/p5-b06-controlled-failure-check.mjs <outJson>
 */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const labRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const v2 = path.resolve(labRoot, '..', 'syncnode-v2.4');
const MARK = "assert.equal('controlled-failure-marker','x');";
const targets = [
  {
    id: 'BF05-01',
    label: 'password-unlock-http-r535',
    file: 'password-unlock-http-r535.test.mjs',
    tail: " assert.throws(()=>vault.requireUnlock(unlockToken),/expired|missing|UNLOCK/i);\n}));",
    inject: ` assert.throws(()=>vault.requireUnlock(unlockToken),/expired|missing|UNLOCK/i);\n ${MARK}\n}));`,
    nameFilter: 'R5.35 HTTP',
    expectChildren: true,
  },
  {
    id: 'BF05-02',
    label: 'passkey-probe-browser',
    file: 'passkey-probe.test.mjs',
    tail: " assert.equal(bodies.some(b=>/\"results\"/.test(b)),false,'PRF output never sent');assert.deepEqual(errors,[]);\n}));",
    inject: ` assert.equal(bodies.some(b=>/"results"/.test(b)),false,'PRF output never sent');assert.deepEqual(errors,[]);\n ${MARK}\n}));`,
    nameFilter: 'run the page end to end in a browser',
    expectChildren: false,
  },
];

const {NODE_TEST_CONTEXT: _c, ...baseEnv} = process.env;
const env = {...baseEnv, TEMP: 'C:\\Users\\Administrator\\AppData\\Local\\Temp\\syncnode-tests', TMP: 'C:\\Users\\Administrator\\AppData\\Local\\Temp\\syncnode-tests'};
fs.mkdirSync(env.TEMP, {recursive: true});
const run = (file, nameFilter) => {
  const r = spawnSync(process.execPath, ['--test', '--test-reporter=spec', `--test-name-pattern=${nameFilter}`, file], {cwd: v2, encoding: 'utf8', env, timeout: 240_000, maxBuffer: 64 * 1024 * 1024});
  const out = `${r.stdout}\n${r.stderr}`;
  const lines = out.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.startsWith('FAILURE-DIAG '));
  return {r, out, lines, d: lines[0] ? JSON.parse(lines[0].slice('FAILURE-DIAG '.length)) : null};
};

const results = [];
for (const t of targets) {
  const src = path.join(v2, 'test-v25', t.file);
  const tmp = path.join(v2, 'test-v25', `__tmp-b06-controlled-${t.file}`);
  const text = fs.readFileSync(src, 'utf8');
  const crlf = text.includes('\r\n');
  const eol = (s) => (crlf ? s.replace(/\n/g, '\r\n') : s);

  const pass = run(src, t.nameFilter);
  const passRun = {exit: pass.r.status, diagLines: pass.lines.length, silentOnPass: pass.r.status === 0 && pass.lines.length === 0};

  if (text.split(eol(t.tail)).length !== 2) {
    results.push({id: t.id, label: t.label, passRun, controlled: {status: 'NO_OP_INVALID', crlf}});
    continue;
  }
  try {
    fs.writeFileSync(tmp, text.replace(eol(t.tail), () => eol(t.inject)));
    const {r, out, lines, d} = run(tmp, t.nameFilter);
    const spawns = (d?.children ?? []).filter((e) => e.ev === 'spawn');
    const exits = (d?.children ?? []).filter((e) => e.ev === 'exit');
    results.push({
      id: t.id,
      label: t.label,
      passRun,
      controlled: {
        exitNonZero: r.status !== 0,
        diagLines: lines.length,
        labelMatches: d?.label === t.label,
        originalAssertionKept: /controlled-failure-marker/.test(d?.error?.stack ?? '') && /controlled-failure-marker/.test(out),
        phases: d?.phases?.map((p) => ({name: p.name, durMs: p.durMs})),
        lastPhase: d?.phases?.at(-1)?.name,
        serverNames: [...new Set((d?.server ?? []).map((e) => e.server))],
        serverEventsRecorded: d?.server?.length ?? 0,
        serverCounters: d?.serverCounters,
        navStart: d?.navStarts?.[0] ? {startMs: d.navStarts[0].startMs, freeMB: d.navStarts[0].freeMB, processCounts: d.navStarts[0].processCounts} : null,
        pageEventsRecorded: d?.page?.length ?? 0,
        children: {spawned: spawns.length, scripts: [...new Set(spawns.map((e) => e.script))], exits: exits.map((e) => ({script: e.script, code: e.code, signal: e.signal, runMs: e.runMs})), stillRunning: d?.childrenStillRunning?.length ?? 0},
        childrenHookupOk: t.expectChildren ? spawns.some((e) => /owner-migration-worker/.test(e.script ?? '')) && exits.length >= 1 : true,
        lagMaxMs: d?.host?.lagMaxMs,
        freeMB: d?.host?.freeMB,
        longTokenLikeRunsInDiagLine: (lines[0]?.match(/[A-Za-z0-9+/_=-]{40,}/g) ?? []).length,
      },
    });
  } finally {
    fs.rmSync(tmp, {force: true});
  }
}
const out = {tool: 'p5-b06-controlled-failure-check', status: 'REPORTED', independentVerification: false, note: 'controlled failures only; NOT a reproduction of BF05-01/BF05-02; temp copies deleted', results};
console.log(JSON.stringify(out, null, 2));
if (process.argv[2]) fs.writeFileSync(process.argv[2], `${JSON.stringify(out, null, 2)}\n`);
