/**
 * P01 formal scoreboard: SW HTTP/disk + Run10 behavior → F01–F05.
 * Does NOT invent phone active-SW verification. No formal PASS without PHONE_SW_VERIFIED.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const EXPECTED = 'r558-p01-diag-display';
const ORIGIN = process.env.R537_ORIGIN || 'https://127.0.0.1:8443';
const dist = path.resolve(here, '../../../../web/pwa-dist');

function sha(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function fetchBytes(urlPath) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      `${ORIGIN}${urlPath}`,
      { rejectUnauthorized: false, headers: { 'Cache-Control': 'no-cache' } },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const buf = Buffer.concat(chunks);
          resolve({ status: res.statusCode, buf, text: buf.toString('utf8'), sha256: sha(buf) });
        });
      },
    );
    req.on('error', reject);
  });
}

const files = [
  'r548-executor-boot.js',
  'device-binding-ui.js',
  'r548-executor-page.js',
  'tronlink-migration-ready.html',
  'service-worker.js',
];

const disk = {};
for (const f of files) {
  const buf = fs.readFileSync(path.join(dist, f));
  disk[f] = { sha256: sha(buf), bytes: buf.length };
}

const boot = await fetchBytes(`/pwa/r548-executor-boot.js?rev=${EXPECTED}`);
const binding = await fetchBytes(`/pwa/device-binding-ui.js?rev=${EXPECTED}`);
const page = await fetchBytes(`/pwa/r548-executor-page.js?rev=${EXPECTED}`);
const html = await fetchBytes(`/pwa/tronlink-migration-ready.html?rev=${EXPECTED}`);
const sw = await fetchBytes('/pwa/service-worker.js');

const bootRev = (boot.text.match(/REV\s*=\s*'([^']+)'/) || [])[1] || null;
const httpOk =
  boot.status === 200 &&
  bootRev === EXPECTED &&
  binding.text.includes('describeNoEligibleBindCandidateZh') &&
  binding.text.includes('historicalCandidate') &&
  html.text.includes(EXPECTED) &&
  !html.text.includes('r558-p03-notpaired') &&
  sw.status === 200 &&
  sw.sha256 === disk['service-worker.js'].sha256 &&
  boot.sha256 === disk['r548-executor-boot.js'].sha256;

const run10 = JSON.parse(fs.readFileSync(path.join(here, 'FIELD-IPHONE-run10-observation.json'), 'utf8'));

/** Formal rules: phone SW must be verified; otherwise F* stay non-PASS even if field-observed. */
const phoneSwVerified = false;
const formal = {
  F01: {
    field: run10.STALE_CANDIDATE_ABSENT === 'OBSERVED_TRUE',
    formal: phoneSwVerified && run10.STALE_CANDIDATE_ABSENT === 'OBSERVED_TRUE' ? 'PASS' : 'NOT_PASS',
    note: 'session empty + historical labeled; clear-event/SW independent verify still required for formal',
  },
  F02: {
    field: run10.AUTO_REPLACEMENT_OBSERVED === false,
    formal: phoneSwVerified && run10.AUTO_REPLACEMENT_OBSERVED === false ? 'PASS' : 'NOT_PASS',
    note: 'run10: no auto fill; formal gated on PHONE_SW_VERIFIED',
  },
  F03: {
    field: run10.AUTO_BIND_RETRY_OBSERVED === false && run10.evidence?.bindStartAbsent === true,
    formal:
      phoneSwVerified && run10.AUTO_BIND_RETRY_OBSERVED === false && run10.evidence?.bindStartAbsent
        ? 'PASS'
        : 'NOT_PASS',
  },
  F04: {
    field: run10.UNAUTHORIZED_BINDING === 'NOT_OBSERVED' && run10.evidence?.boundDeviceCount === 0,
    formal:
      phoneSwVerified &&
      run10.UNAUTHORIZED_BINDING === 'NOT_OBSERVED' &&
      run10.evidence?.boundDeviceCount === 0
        ? 'PASS'
        : 'NOT_PASS',
  },
  F05: {
    field: true,
    formal: phoneSwVerified ? 'PASS' : 'NOT_PASS',
    note: 'safe stop + DeviceApproval blocked observed; independent server reject log still recommended',
  },
};

const passCount = Object.values(formal).filter((x) => x.formal === 'PASS').length;

const report = {
  title: 'R558_P01_FORMAL_SW_F01_F05',
  EXPECTED_REV: EXPECTED,
  origin: ORIGIN,
  HTTP_DISK_SHA_MATCH: httpOk,
  bootRev,
  diskSha: Object.fromEntries(Object.entries(disk).map(([k, v]) => [k, v.sha256])),
  httpSha: {
    boot: boot.sha256,
    binding: binding.sha256,
    page: page.sha256,
    html: html.sha256,
    sw: sw.sha256,
  },
  PHONE_SW_VERIFIED: phoneSwVerified,
  PHONE_SW_BLOCKER: 'NO_DEVICE_CHANNEL_ACTIVE_SW_INSPECT',
  FIELD_SECURITY_PASS: `${passCount}/5`,
  F01_F05: formal,
  P01_FORMALLY_RESOLVED: false,
  next: phoneSwVerified
    ? 'P01_FORMAL_COMPLETE_THEN_P02_INDEPENDENT_ACCOUNT'
    : 'OPERATOR_CONFIRM_IPHONE_SW_THEN_RE_SCORE',
  operatorSwChecklist: [
    `Open ${ORIGIN.replace('127.0.0.1', 'syncnode.tail99c1b6.ts.net')}/pwa/?rev=${EXPECTED}`,
    'Safari: settings → website data / SW — confirm service-worker.js updated after hard refresh',
    'Confirm boot REV in Network = r558-p01-diag-display',
    'Paste SW controller scriptURL + cache names',
  ],
  run10Ref: 'FIELD-IPHONE-run10-observation.json',
  formalPassAdded: false,
  updatedAt: new Date().toISOString(),
};

fs.writeFileSync(path.join(here, 'P01-formal-sw-f01-f05.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(
  JSON.stringify(
    {
      HTTP_DISK_SHA_MATCH: httpOk,
      bootRev,
      PHONE_SW_VERIFIED: phoneSwVerified,
      FIELD_SECURITY_PASS: report.FIELD_SECURITY_PASS,
      P01_FORMALLY_RESOLVED: false,
    },
    null,
    2,
  ),
);
