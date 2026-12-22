/**
 * Probe what Relay actually serves for P01 rev (HTTPS :8443).
 * Does not claim phone/browser SW state; records HTTP-served bytes only.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const EXPECTED = 'r558-p01-discard-only';
const ORIGIN = process.env.SYNCNODE_ORIGIN || 'https://127.0.0.1:8443';
const paths = [
  `/pwa/r548-executor-boot.js?rev=${EXPECTED}`,
  `/pwa/tronlink-migration-ready.html?rev=${EXPECTED}`,
  `/pwa/device-binding-ui.js?rev=${EXPECTED}`,
  `/pwa/r548-executor-page.js?rev=${EXPECTED}`,
  '/pwa/service-worker.js',
  '/pwa/index.html',
];

function fetchBytes(urlPath) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      `${ORIGIN}${urlPath}`,
      { rejectUnauthorized: false, headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' } },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const buf = Buffer.concat(chunks);
          resolve({
            status: res.statusCode,
            sha256: crypto.createHash('sha256').update(buf).digest('hex'),
            text: buf.toString('utf8'),
            bytes: buf.length,
          });
        });
      },
    );
    req.on('error', reject);
  });
}

const disk = JSON.parse(
  fs.readFileSync(path.join(here, 'P01-runtime-version-verify.json'), 'utf8'),
);

const results = {};
for (const p of paths) {
  const r = await fetchBytes(p);
  const base = p.split('?')[0].replace('/pwa/', '');
  const diskSha = disk.sha256?.[base] || null;
  results[p] = {
    status: r.status,
    bytes: r.bytes,
    sha256: r.sha256,
    matchesDiskSha: diskSha ? r.sha256 === diskSha : null,
    diskSha,
  };
  if (base === 'r548-executor-boot.js') {
    const m = r.text.match(/REV\s*=\s*'([^']+)'/);
    results[p].bootRev = m ? m[1] : null;
    results[p].bootRevOk = m?.[1] === EXPECTED;
  }
  if (base === 'tronlink-migration-ready.html') {
    results[p].hasDiscardOnly = r.text.includes(EXPECTED);
    results[p].hasP03 = r.text.includes('r558-p03-notpaired');
  }
  if (base === 'device-binding-ui.js') {
    results[p].hasDiscardHelper = r.text.includes('discardUnpairedCandidateDeviceId');
  }
  if (base === 'service-worker.js') {
    results[p].hasDiscardOnlyInPrecacheHint =
      r.text.includes(EXPECTED) || r.text.includes('device-binding-ui.js');
    const m = r.text.match(/"revision":"([^"]+)","url":"r548-executor-boot\.js"/);
    results[p].workboxBootRevision = m ? m[1] : null;
    results[p].workboxBootMatchesDisk =
      m && disk.workboxRevisions?.['r548-executor-boot.js']
        ? m[1] === disk.workboxRevisions['r548-executor-boot.js']
        : null;
  }
  if (base === 'index.html') {
    results[p].indexEntryRev = r.text.includes(EXPECTED)
      ? EXPECTED
      : r.text.includes('r558-p03-notpaired')
        ? 'r558-p03-notpaired'
        : 'OTHER';
  }
}

const boot = results[`/pwa/r548-executor-boot.js?rev=${EXPECTED}`];
const html = results[`/pwa/tronlink-migration-ready.html?rev=${EXPECTED}`];
const binding = results[`/pwa/device-binding-ui.js?rev=${EXPECTED}`];
const sw = results['/pwa/service-worker.js'];
const index = results['/pwa/index.html'];

const httpServedOk =
  boot?.status === 200 &&
  boot?.bootRevOk === true &&
  html?.hasDiscardOnly === true &&
  html?.hasP03 === false &&
  binding?.hasDiscardHelper === true &&
  sw?.status === 200 &&
  index?.indexEntryRev === EXPECTED &&
  Object.values(results).every((x) => x.status === 200);

const report = {
  title: 'R558_P01_SERVED_RUNTIME_PROBE',
  EXPECTED_REV: EXPECTED,
  origin: ORIGIN,
  RUNTIME_BUILD_DRIFT: 'REPORTED_FIXED',
  HTTP_SERVED_REV_OK: httpServedOk,
  RUNTIME_VERSION_VERIFIED_HTTP: httpServedOk,
  RUNTIME_VERSION_VERIFIED_IN_BROWSER: false,
  SERVICE_WORKER_ACTIVE_IN_BROWSER: 'NOT_PROBED',
  FIELD_VERIFICATION: httpServedOk
    ? 'HTTP_OK_BROWSER_SW_PENDING'
    : 'BLOCKED_VERSION_UNVERIFIED',
  FIELD_SECURITY_PASS: '0/5',
  P01_FORMALLY_RESOLVED: false,
  note: 'HTTP probe of Relay static tree only. Phone/Safari SW and sessionStorage not probed. No F01–F05. No formal PASS.',
  results,
  updatedAt: new Date().toISOString(),
};

const out = path.join(here, 'P01-served-runtime-probe.json');
fs.writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`);
console.log(
  JSON.stringify(
    {
      ok: httpServedOk,
      bootRev: boot?.bootRev,
      HTTP_SERVED_REV_OK: httpServedOk,
      RUNTIME_VERSION_VERIFIED_IN_BROWSER: false,
      out: path.basename(out),
    },
    null,
    2,
  ),
);
