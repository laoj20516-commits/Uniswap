/**
 * IR05 supply-chain · IR06 independent build · IR07 regression (lab-side).
 * Does not flip UPSTREAM_VERIFIED / DEVICE_TRUST_VERIFIED / FINAL_RELEASE.
 */
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const reviewDir = path.join(root, 'review');

function ensureDir(d) {
  fs.mkdirSync(d, {recursive: true});
}

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function writeJson(p, obj) {
  fs.writeFileSync(p, `${JSON.stringify(obj, null, 2)}\n`);
}

function sha256File(p) {
  return createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

ensureDir(reviewDir);
const now = new Date().toISOString();
const pkg = readJson(path.join(root, 'package.json'));

// ---------- IR05 ----------
console.error('[IR05] supply chain…');
const licDir = path.join(root, 'upstream', 'licenses');
const licenses = fs.existsSync(licDir)
  ? fs.readdirSync(licDir).filter((f) => !f.startsWith('.')).map((f) => {
      const p = path.join(licDir, f);
      return {file: `upstream/licenses/${f}`, bytes: fs.statSync(p).size, sha256: sha256File(p)};
    })
  : [];

const audit = spawnSync('npm', ['audit', '--json'], {
  cwd: root,
  encoding: 'utf8',
  shell: true,
  maxBuffer: 20 * 1024 * 1024,
});
let auditJson = null;
try {
  auditJson = JSON.parse(audit.stdout || '{}');
} catch {
  auditJson = {parseError: true, raw: (audit.stdout || '').slice(0, 500)};
}
const vulnMeta = auditJson?.metadata?.vulnerabilities || {};
fs.writeFileSync(path.join(reviewDir, 'IR05-NPM-AUDIT.json'), `${JSON.stringify(auditJson, null, 2)}\n`);

const cdxOut = path.join(reviewDir, 'IR05-SBOM-cyclonedx.json');
const cdx = spawnSync(
  'npx',
  ['--yes', '@cyclonedx/cyclonedx-npm@1.19.3', '--output-file', cdxOut, '--output-reproducible', '--spec-version', '1.5'],
  {cwd: root, encoding: 'utf8', shell: true, maxBuffer: 20 * 1024 * 1024},
);
const cdxOk = cdx.status === 0 && fs.existsSync(cdxOut);

const spdxLite = {
  spdxVersion: 'SPDX-2.3',
  dataLicense: 'CC0-1.0',
  SPDXID: 'SPDXRef-DOCUMENT',
  name: 'syncnode-device-trust-verification-lab-deps',
  documentNamespace: `https://syncnode.local/spdx/dtlab/${now}`,
  creationInfo: {created: now, creators: ['Tool: ir05-ir07-check.mjs']},
  packages: Object.entries(pkg.dependencies || {}).map(([name, version], i) => ({
    SPDXID: `SPDXRef-Package-${i}`,
    name,
    versionInfo: String(version).replace(/^[^0-9]*/, '') || String(version),
    downloadLocation: 'NOASSERTION',
    filesAnalyzed: false,
    licenseConcluded: 'NOASSERTION',
    licenseDeclared: 'NOASSERTION',
  })),
};
writeJson(path.join(reviewDir, 'IR05-SPDX-LITE.json'), spdxLite);

const ir05 = {
  id: 'IR05',
  name: 'Supply chain security',
  generatedAt: now,
  status: 'LAB_SUPPLY_CHAIN_REPORTED',
  licenses: {count: licenses.length, files: licenses},
  sbom: {
    cyclonedx: cdxOk ? 'review/IR05-SBOM-cyclonedx.json' : null,
    cyclonedxExit: cdx.status,
    cyclonedxError: cdxOk ? null : (cdx.stderr || cdx.stdout || '').slice(0, 1500),
    spdxLite: 'review/IR05-SPDX-LITE.json',
  },
  npmAudit: {
    report: 'review/IR05-NPM-AUDIT.json',
    exitCode: audit.status,
    vulnerabilities: vulnMeta,
    note: 'npm audit is advisory; not a formal CVE gate PASS',
  },
  toolsAttempted: ['CycloneDX (cyclonedx-npm)', 'SPDX-lite', 'npm audit', 'SHA-256 licenses'],
  toolsNotRun: ['OSV-Scanner', 'Trivy', 'OpenSSF Scorecard'],
  UPSTREAM_VERIFIED: false,
  formalPass: false,
};
writeJson(path.join(reviewDir, 'IR05-SUPPLY-CHAIN.json'), ir05);

// ---------- IR06 ----------
console.error('[IR06] independent build sandbox…');
const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'dtlab-ir06-'));
const copyList = [
  'package.json',
  'package-lock.json',
  'vitest.config.mjs',
  'STATUS.json',
  'src',
  'test',
  'vitest',
  'policies',
  'formal',
  'web',
  'tools',
];
const buildLog = [];
function log(line) {
  buildLog.push(line);
}
try {
  for (const name of copyList) {
    const from = path.join(root, name);
    if (!fs.existsSync(from)) {
      log(`SKIP missing ${name}`);
      continue;
    }
    fs.cpSync(from, path.join(sandbox, name), {recursive: true});
    log(`COPIED ${name}`);
  }
  // Portable binary only (not junction trees): OpenBao bao.exe for U07 lab cases
  const bao = path.join(root, 'upstream', 'openbao-bin', 'bao.exe');
  if (fs.existsSync(bao)) {
    const destBao = path.join(sandbox, 'upstream', 'openbao-bin');
    ensureDir(destBao);
    fs.copyFileSync(bao, path.join(destBao, 'bao.exe'));
    log('COPIED upstream/openbao-bin/bao.exe (no trees/junctions)');
  } else {
    log('SKIP bao.exe missing — U07 may fail in sandbox');
  }
  // OpenSSL CLI pointer if present (points to Git OpenSSL; may work on same Windows host)
  const osslPtr = path.join(root, 'upstream', 'openssl-bin', 'OPENSSL_CLI_PATH.txt');
  if (fs.existsSync(osslPtr)) {
    const dest = path.join(sandbox, 'upstream', 'openssl-bin');
    ensureDir(dest);
    fs.copyFileSync(osslPtr, path.join(dest, 'OPENSSL_CLI_PATH.txt'));
    log('COPIED OPENSSL_CLI_PATH.txt');
  }
  // no upstream/trees — proves JS lab can install without junctions
  const install = spawnSync('npm', ['ci', '--ignore-scripts'], {
    cwd: sandbox,
    encoding: 'utf8',
    shell: true,
    maxBuffer: 20 * 1024 * 1024,
  });
  log(`npm ci exit=${install.status}`);
  if (install.status !== 0) {
    // fallback npm install
    const inst = spawnSync('npm', ['install', '--ignore-scripts'], {
      cwd: sandbox,
      encoding: 'utf8',
      shell: true,
      maxBuffer: 20 * 1024 * 1024,
    });
    log(`npm install fallback exit=${inst.status}`);
    fs.writeFileSync(path.join(reviewDir, 'IR06-NPM-INSTALL.log'), `${inst.stdout || ''}\n${inst.stderr || ''}`);
  } else {
    fs.writeFileSync(path.join(reviewDir, 'IR06-NPM-CI.log'), `${install.stdout || ''}\n${install.stderr || ''}`);
  }
  const test = spawnSync('npm', ['test'], {
    cwd: sandbox,
    encoding: 'utf8',
    shell: true,
    maxBuffer: 20 * 1024 * 1024,
  });
  fs.writeFileSync(path.join(reviewDir, 'IR06-NPM-TEST.log'), `${test.stdout || ''}\n${test.stderr || ''}`);
  const pass = (test.stdout || '').match(/# pass (\d+)/);
  const tests = (test.stdout || '').match(/# tests (\d+)/);
  const fail = (test.stdout || '').match(/# fail (\d+)/);
  log(`npm test exit=${test.status} pass=${pass?.[1]} fail=${fail?.[1]}`);

  const ir06 = {
    id: 'IR06',
    name: 'Independent build',
    generatedAt: now,
    status:
      test.status === 0
        ? 'LAB_SANDBOX_BUILD_REPORTED'
        : 'LAB_SANDBOX_BUILD_FAILED',
    sandbox: sandbox.replace(/\\/g, '/'),
    copiedWithoutUpstreamTrees: true,
    junctionIndependentForJsTests: test.status === 0,
    nodeTests: {
      exitCode: test.status,
      tests: tests ? Number(tests[1]) : null,
      pass: pass ? Number(pass[1]) : null,
      fail: fail ? Number(fail[1]) : null,
    },
    log: buildLog,
    notes: [
      'Sandbox excludes upstream/trees junctions — npm deps + Lab JS sources only',
      'Native OpenBao/OpenSSL CLI / TLC jar / OPA exe still require host acquire paths',
      'Not a claim of full offline self-contained package',
    ],
    SELF_CONTAINED_PACKAGE: false,
    UPSTREAM_VERIFIED: false,
    formalPass: false,
  };
  writeJson(path.join(reviewDir, 'IR06-INDEPENDENT-BUILD.json'), ir06);
  globalThis.__ir06 = ir06;
} finally {
  // keep sandbox for reviewer path reference; optional cleanup
  try {
    fs.rmSync(sandbox, {recursive: true, force: true});
    log('sandbox cleaned');
  } catch {
    log('sandbox cleanup skipped');
  }
}
if (globalThis.__ir06) {
  globalThis.__ir06.log = buildLog;
  writeJson(path.join(reviewDir, 'IR06-INDEPENDENT-BUILD.json'), globalThis.__ir06);
}

// ---------- IR07 ----------
console.error('[IR07] regression…');
const nodeTest = spawnSync('npm', ['test'], {
  cwd: root,
  encoding: 'utf8',
  shell: true,
  maxBuffer: 20 * 1024 * 1024,
});
fs.writeFileSync(path.join(reviewDir, 'IR07-NODE-TEST.log'), `${nodeTest.stdout || ''}\n${nodeTest.stderr || ''}`);
const nPass = (nodeTest.stdout || '').match(/# pass (\d+)/);
const nTests = (nodeTest.stdout || '').match(/# tests (\d+)/);
const nFail = (nodeTest.stdout || '').match(/# fail (\d+)/);

const vitest = spawnSync(process.execPath, [path.join(root, 'tools', 'u12-vitest-check.mjs')], {
  cwd: root,
  encoding: 'utf8',
  maxBuffer: 20 * 1024 * 1024,
});
let vitestJson = null;
try {
  vitestJson = JSON.parse(vitest.stdout || '{}');
} catch {
  vitestJson = {raw: (vitest.stdout || '').slice(0, 500)};
}
fs.writeFileSync(path.join(reviewDir, 'IR07-VITEST.log'), `${vitest.stdout || ''}\n${vitest.stderr || ''}`);

const ir07 = {
  id: 'IR07',
  name: 'Automation regression',
  generatedAt: now,
  status:
    nodeTest.status === 0 && vitest.status === 0
      ? 'LAB_REGRESSION_REPORTED'
      : 'LAB_REGRESSION_FAILED',
  suites: {
    nodeTest: {
      exitCode: nodeTest.status,
      tests: nTests ? Number(nTests[1]) : null,
      pass: nPass ? Number(nPass[1]) : null,
      fail: nFail ? Number(nFail[1]) : null,
      label:
        nodeTest.status === 0
          ? `REPORTED_PASS_${nPass?.[1]}/${nTests?.[1]}`
          : 'FAILED',
      log: 'review/IR07-NODE-TEST.log',
    },
    vitest: {
      exitCode: vitest.status,
      report: vitestJson?.VITEST || null,
      numPassedTests: vitestJson?.numPassedTests ?? null,
      numTotalTests: vitestJson?.numTotalTests ?? null,
      log: 'review/IR07-VITEST.log',
    },
    pointersNotReRunHere: {
      zodNative: 'evidence/u05-zod/ (462/462 reported historically)',
      tlc: 'evidence/u10-tlaplus/',
      opa: 'evidence/u04-opa/',
      playwrightChromium: 'evidence/u11-playwright/',
      playwrightWebKit: 'PENDING',
    },
  },
  note: 'Do not sum Node+Vitest+Zod+OPA as one independent total',
  UPSTREAM_VERIFIED: false,
  formalPass: false,
};
writeJson(path.join(reviewDir, 'IR07-REGRESSION.json'), ir07);

// ---------- patch IR matrix + STATUS ----------
const matrixPath = path.join(reviewDir, 'IR01-IR16.json');
const matrix = fs.existsSync(matrixPath) ? readJson(matrixPath) : {items: []};
const byId = Object.fromEntries((matrix.items || []).map((i) => [i.id, i]));
byId.IR05 = {
  id: 'IR05',
  name: 'Supply chain',
  status: ir05.status,
  evidence: 'review/IR05-SUPPLY-CHAIN.json',
  formalPass: false,
};
byId.IR06 = {
  id: 'IR06',
  name: 'Independent build',
  status: globalThis.__ir06?.status || 'UNKNOWN',
  evidence: 'review/IR06-INDEPENDENT-BUILD.json',
  formalPass: false,
};
byId.IR07 = {
  id: 'IR07',
  name: 'Automation regression',
  status: ir07.status,
  evidence: 'review/IR07-REGRESSION.json',
  node: ir07.suites.nodeTest.label,
  vitest: ir07.suites.vitest.report,
  formalPass: false,
};
matrix.generatedAt = now;
matrix.UPSTREAM_VERIFIED = '0/14';
matrix.DEVICE_TRUST_VERIFIED = false;
matrix.FINAL_RELEASE = 'BLOCKED';
matrix.formalPassAdded = false;
matrix.items = Object.keys(byId)
  .sort()
  .map((k) => byId[k]);
matrix.summary = {
  reportedPassLike: matrix.items.filter((i) => String(i.status).includes('REPORTED_PASS')).map((i) => i.id),
  labEvidenceUpdated: ['IR05', 'IR06', 'IR07'],
  UPSTREAM_VERIFIED: '0/14',
};
writeJson(matrixPath, matrix);

const statusPath = path.join(root, 'STATUS.json');
const status = readJson(statusPath);
Object.assign(status, {
  CURRENT_COMPONENT: 'IR05-IR07',
  NEXT_PHASE: 'IR05_IR06_IR07_THEN_REPACK',
  NEXT_COMPONENT: 'REVIEW_CANDIDATE_REPACK',
  IR05_STATUS: ir05.status,
  IR06_STATUS: globalThis.__ir06?.status || null,
  IR07_STATUS: ir07.status,
  LAB_NODE_TESTS: ir07.suites.nodeTest.label,
  U12_VITEST: ir07.suites.vitest.report || status.U12_VITEST,
  PACKAGE_EVIDENCE_SYNC: false,
  UPSTREAM_VERIFIED: '0/14',
  IR_INDEPENDENT_VERIFIED: '0/16',
  FINAL_RELEASE: 'BLOCKED',
  DEVICE_TRUST_VERIFIED: false,
  formalPassAdded: false,
  updatedAt: now,
});
writeJson(statusPath, status);

console.log(
  JSON.stringify(
    {
      IR05: ir05.status,
      cyclonedx: cdxOk,
      auditVulns: vulnMeta,
      IR06: globalThis.__ir06?.status,
      IR06_nodePass: globalThis.__ir06?.nodeTests,
      IR07: ir07.status,
      IR07_node: ir07.suites.nodeTest.label,
      IR07_vitest: ir07.suites.vitest.report,
      UPSTREAM_VERIFIED: '0/14',
      formalPassAdded: false,
    },
    null,
    2,
  ),
);

if (ir07.status !== 'LAB_REGRESSION_REPORTED' || globalThis.__ir06?.status !== 'LAB_SANDBOX_BUILD_REPORTED') {
  process.exitCode = 1;
}
