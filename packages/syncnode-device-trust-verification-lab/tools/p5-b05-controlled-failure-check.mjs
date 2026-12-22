/**
 * P5-REMEDIATION-BATCH05 B05-04/05 — controlled-failure check of the REAL browser tests' diagnostics hookup.
 * For each target test it writes a TEMPORARY sibling copy with one extra always-failing assertion as the last statement, runs it,
 * checks that exactly one FAILURE-DIAG line is printed, that the original assertion message is kept, that backend/server events and
 * the first-navigation sample are present, and that no secret-looking string is in the line. The temporary copy is deleted afterwards.
 * A controlled failure is NOT a reproduction of the original WebAuthn/KeyVault first-navigation faults.
 * Usage: node tools/p5-b05-controlled-failure-check.mjs <outJson>
 */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const labRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const v2 = path.resolve(labRoot, '..', 'syncnode-v2.4');
const targets = [
  {
    label: 'unified-authentication-webauthn-gateway',
    file: 'unified-authentication.test.mjs',
    tail: "  assert.equal((await request(body)).status(), 401);\n}));",
    inject: "  assert.equal((await request(body)).status(), 401);\n  assert.equal('controlled-failure-marker', 'x');\n}));",
  },
  {
    label: 'key-import-http-owner-keyvault',
    file: 'key-import-http.test.mjs',
    tail: ' assert.deepEqual(keyBearingRequests,[]);assert.deepEqual(browserErrors,[]);\n}));',
    inject: " assert.deepEqual(keyBearingRequests,[]);assert.deepEqual(browserErrors,[]);\n assert.equal('controlled-failure-marker','x');\n}));",
  },
  {
    label: 'explicit-migration-browser',
    file: 'explicit-migration-browser.test.mjs',
    tail: ' assert.equal(h.sent.length,0);assert.deepEqual(leaks,[]);assert.deepEqual(errors,[]);\n}));',
    inject: " assert.equal(h.sent.length,0);assert.deepEqual(leaks,[]);assert.deepEqual(errors,[]);\n assert.equal('controlled-failure-marker','x');\n}));",
  },
  {
    label: 'tron-wallet-rc2-browser',
    file: 'tron-wallet-rc2-browser.test.mjs',
    tail: '  assert.deepEqual(errors, []);\n}));',
    inject: "  assert.deepEqual(errors, []);\n  assert.equal('controlled-failure-marker', 'x');\n}));",
  },
];

const results = [];
for (const t of targets) {
  const src = path.join(v2, 'test-v25', t.file);
  const tmp = path.join(v2, 'test-v25', `__tmp-b05-controlled-${t.file}`);
  const text = fs.readFileSync(src, 'utf8');
  const crlf = text.includes('\r\n');
  const eol = (s) => (crlf ? s.replace(/\n/g, '\r\n') : s);
  if (text.split(eol(t.tail)).length !== 2) {
    results.push({label: t.label, status: 'NO_OP_INVALID', crlf});
    continue;
  }
  try {
    fs.writeFileSync(tmp, text.replace(eol(t.tail), () => eol(t.inject)));
    const {NODE_TEST_CONTEXT: _c, ...env} = process.env;
    env.TEMP = env.TMP = 'C:\\Users\\Administrator\\AppData\\Local\\Temp\\syncnode-tests';
    fs.mkdirSync(env.TEMP, {recursive: true});
    const r = spawnSync(process.execPath, ['--test', '--test-reporter=spec', tmp], {cwd: v2, encoding: 'utf8', env, timeout: 180_000});
    const out = `${r.stdout}\n${r.stderr}`;
    const lines = out.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.startsWith('FAILURE-DIAG '));
    const d = lines[0] ? JSON.parse(lines[0].slice('FAILURE-DIAG '.length)) : null;
    results.push({
      label: t.label,
      exitNonZero: r.status !== 0,
      diagLines: lines.length,
      labelMatches: d?.label === t.label,
      originalAssertionKept: /controlled-failure-marker/.test(d?.error?.stack ?? '') && /controlled-failure-marker/.test(out),
      phases: d?.phases?.map((p) => p.name),
      lastPhase: d?.phases?.at(-1)?.name,
      serverEventsRecorded: d?.server?.length ?? 0,
      serverEventsCapped: d?.serverEventsCapped,
      serverNames: [...new Set((d?.server ?? []).map((e) => e.server))],
      serverCounters: d?.serverCounters,
      navStart: d?.navStarts?.[0] ? {startMs: d.navStarts[0].startMs, freeMB: d.navStarts[0].freeMB, processCounts: d.navStarts[0].processCounts} : null,
      pageEvents: d?.page?.length ?? 0,
      lagMaxMs: d?.host?.lagMaxMs,
      freeMB: d?.host?.freeMB,
      // heuristic secret scan over the diagnostics line only: long token-like runs must already be [REDACTED]
      longTokenLikeRunsInDiagLine: (lines[0]?.match(/[A-Za-z0-9+/_=-]{40,}/g) ?? []).length,
    });
  } finally {
    fs.rmSync(tmp, {force: true});
  }
}
const out = {tool: 'p5-b05-controlled-failure-check', note: 'REPORTED; controlled failures only (NOT a reproduction of the original faults); temp copies deleted', results};
console.log(JSON.stringify(out, null, 2));
if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 2));
