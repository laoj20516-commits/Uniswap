/**
 * F04 / V01–V04 — Vue supply-chain local re-verify (pin, hash, dual-tree).
 * Does NOT set UPSTREAM_VERIFIED / independent PASS.
 */
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const v24 = path.resolve(root, '../syncnode-v2.4');
const EXPECTED_SHA =
  '0c38fce8c5ad28a949c86b5fbc32f0efef7f71883c25effca987666a930ef0bd';
const EXPECTED_VERSION = '3.5.47';

function sha256File(p) {
  return createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
}

const pinPath = path.join(v24, 'web/pwa/vendor/VUE-PIN.json');
const classicVendor = path.join(v24, 'web/pwa/vendor/vue.esm-browser.prod.js');
const pwaDistVendorCandidates = [
  path.join(v24, 'web/pwa-dist/vendor/vue.esm-browser.prod.js'),
  path.join(v24, 'web/pwa-vite/dist/vendor/vue.esm-browser.prod.js'),
  path.join(v24, 'web/pwa-dist-staging/vendor/vue.esm-browser.prod.js'),
];
const pwaDistVendor = pwaDistVendorCandidates.find((p) => fs.existsSync(p)) || pwaDistVendorCandidates[0];
const pwaPkg = path.join(v24, 'web/pwa-vite/package.json');
const licenseCandidates = [
  path.join(v24, 'web/pwa/vendor/VUE-LICENSE.txt'),
  path.join(v24, 'web/pwa/vendor/LICENSE'),
  path.join(v24, 'web/pwa-vite/node_modules/vue/LICENSE'),
  path.join(v24, 'node_modules/vue/LICENSE'),
];

const cases = [];
const push = (id, pass, detail = {}) => cases.push({id, pass, ...detail});

const pin = fs.existsSync(pinPath) ? readJson(pinPath) : null;
push(
  'F04-01_PinPresent',
  Boolean(pin?.sha256 && pin?.version),
  {path: 'web/pwa/vendor/VUE-PIN.json', version: pin?.version, sha256: pin?.sha256},
);
push(
  'F04-02_PinVersion34547',
  pin?.version === EXPECTED_VERSION && pin?.resolvedVersion === EXPECTED_VERSION,
  {version: pin?.version, resolvedVersion: pin?.resolvedVersion},
);
push(
  'F04-03_PinShaMatchesDeclared',
  pin?.sha256 === EXPECTED_SHA,
  {pinSha: pin?.sha256, expected: EXPECTED_SHA},
);

const classicSha = fs.existsSync(classicVendor) ? sha256File(classicVendor) : null;
const distSha = fs.existsSync(pwaDistVendor) ? sha256File(pwaDistVendor) : null;
push(
  'F04-04_ClassicVendorSha',
  classicSha === EXPECTED_SHA,
  {path: 'web/pwa/vendor/vue.esm-browser.prod.js', sha256: classicSha},
);
push(
  'F04-05_PwaDistVendorSha',
  distSha === EXPECTED_SHA,
  {
    path: path.relative(v24, pwaDistVendor).replace(/\\/g, '/'),
    sha256: distSha,
  },
);
push(
  'F04-06_DualTreeConsistent',
  classicSha === distSha && classicSha === EXPECTED_SHA,
  {classicSha, distSha},
);

let viteVue = null;
if (fs.existsSync(pwaPkg)) {
  const pkg = readJson(pwaPkg);
  viteVue = pkg.dependencies?.vue || pkg.devDependencies?.vue || null;
}
push(
  'F04-07_PwaViteDependencyPin',
  typeof viteVue === 'string' && (viteVue === EXPECTED_VERSION || viteVue === `=${EXPECTED_VERSION}` || viteVue.includes(EXPECTED_VERSION)),
  {vueDependency: viteVue},
);

const licensePath = licenseCandidates.find((p) => fs.existsSync(p)) || null;
let licenseOk = false;
let licensePreview = null;
if (licensePath) {
  const text = fs.readFileSync(licensePath, 'utf8');
  licenseOk = /MIT|Copyright/i.test(text);
  licensePreview = text.slice(0, 80).replace(/\s+/g, ' ');
}
push(
  'F04-08_LicenseArtifactPresent',
  licenseOk,
  {path: licensePath ? path.relative(v24, licensePath).replace(/\\/g, '/') : null, licensePreview},
);

push(
  'F04-09_OfficialSourceRecorded',
  pin?.officialSource === 'https://github.com/vuejs/core' && pin?.npmPackage === 'vue',
  {officialSource: pin?.officialSource, npmPackage: pin?.npmPackage},
);

push(
  'F04-10_UpstreamVerifiedStillFalse',
  pin?.UPSTREAM_VERIFIED === false,
  {UPSTREAM_VERIFIED: pin?.UPSTREAM_VERIFIED},
);

const failed = cases.filter((c) => !c.pass);
const report = {
  id: 'F04-VUE-SUPPLY-CHAIN',
  generatedAt: new Date().toISOString(),
  FIELD_BASELINE: 'SyncNode R5.48 + V2.5 — FIELD VALIDATION BASELINE',
  FEATURE_EXPANSION_THIS_ROUND: false,
  expected: {version: EXPECTED_VERSION, sha256: EXPECTED_SHA},
  cases,
  F04: failed.length === 0 ? 'REPORTED_LOCAL_PASS' : 'FAILED',
  UPSTREAM_VERIFIED: false,
  V01: 'PENDING_INDEPENDENT',
  V02: failed.some((c) => c.id.startsWith('F04-0') && !c.pass) ? 'FAILED' : 'REPORTED_LOCAL_MATCH',
  V03: 'PENDING_INDEPENDENT',
  V04: distSha === EXPECTED_SHA ? 'REPORTED_LOCAL_DIST_HAS_VENDOR' : 'FAILED',
  AT_INDEPENDENT_VERIFIED: false,
  DEVICE_TRUST_VERIFIED: false,
  PRODUCTION_E2E_SUCCESS: false,
  FINAL_RELEASE: 'BLOCKED',
  formalPassAdded: false,
  note: 'Local pin/hash/license re-verify only. Independent supply-chain sign-off still required (V01/V03).',
};

const outDir = path.join(root, 'evidence', 'p0-remediation');
fs.mkdirSync(outDir, {recursive: true});
const outPath = path.join(outDir, 'F04-VUE-SUPPLY-CHAIN-CHECK.json');
fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
if (report.F04 === 'FAILED') process.exitCode = 1;
