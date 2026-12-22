#!/usr/bin/env node
/**
 * P04/P05/P06: build archived OPA + Scorecard with golang:1.27, then OPA policy tests.
 * Does not rebuild jose/SimpleWebAuthn. Module cache stays in Docker named volumes.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const binDir = join(root, 'evidence', 'f01-archive', 'bin');
const evidenceDir = join(root, 'evidence', 'f01-archive');
const manifestPath = join(root, 'UPSTREAM-MANIFEST.json');
const goImage = 'golang:1.27-bookworm';

mkdirSync(binDir, { recursive: true });

function run(cmd, args, opts = {}) {
  // Docker/go argv must not go through cmd.exe (spaces in -ldflags break).
  const r = spawnSync(cmd, args, {
    encoding: 'utf8',
    shell: false,
    maxBuffer: 64 * 1024 * 1024,
    ...opts,
  });
  return r;
}

function dockerGoBuild({ srcDir, outName, packagePath = '.' }) {
  const outHost = join(binDir, outName);
  const args = [
    'run',
    '--rm',
    '--network',
    'bridge',
    '-v',
    `${srcDir}:/src:ro`,
    '-v',
    `${binDir}:/out`,
    '-v',
    'bypass-lab-gomod:/go/pkg/mod',
    '-v',
    'bypass-lab-gocache:/root/.cache/go-build',
    '-w',
    '/src',
    '-e',
    'CGO_ENABLED=0',
    '-e',
    'GOTOOLCHAIN=local',
    '-e',
    'GOPROXY=https://proxy.golang.org,direct',
    goImage,
    'go',
    'build',
    '-trimpath',
    '-ldflags=-s -w',
    '-o',
    `/out/${outName}`,
    packagePath,
  ];
  console.log('docker', args.join(' '));
  const r = run('docker', args);
  const ok = r.status === 0 && existsSync(outHost);
  return {
    attempted: true,
    ok,
    status: r.status,
    outHost,
    detail: `image=${goImage}; status=${r.status}; stdout_tail=${(r.stdout || '').slice(-400)}; stderr_tail=${(r.stderr || '').slice(-800)}`,
  };
}

function runOpaPolicyTests(opaBin) {
  const policies = join(root, 'policies');
  // Windows host binary from Linux container won't run; execute via docker again.
  const args = [
    'run',
    '--rm',
    '--network',
    'none',
    '-v',
    `${opaBin}:/opa:ro`,
    '-v',
    `${policies}:/policies:ro`,
    goImage,
    '/opa',
    'test',
    '/policies',
    '-v',
  ];
  // Prefer running the linux binary with a scratch/debian image that can exec it.
  // golang image works; mark executable inside container.
  const wrapped = [
    'run',
    '--rm',
    '--network',
    'none',
    '-v',
    `${binDir}:/binaries:ro`,
    '-v',
    `${policies}:/policies:ro`,
    '--entrypoint',
    'sh',
    goImage,
    '-c',
    'cp /binaries/opa /tmp/opa && chmod +x /tmp/opa && /tmp/opa test /policies -v',
  ];
  console.log('opa test via docker');
  const r = run('docker', wrapped);
  return {
    attempted: true,
    ok: r.status === 0,
    status: r.status,
    detail: `status=${r.status}; out=${((r.stdout || '') + (r.stderr || '')).slice(-2000)}`,
  };
}

function scorecardVersion(scorecardBinName) {
  const wrapped = [
    'run',
    '--rm',
    '--network',
    'none',
    '-v',
    `${binDir}:/binaries:ro`,
    '--entrypoint',
    'sh',
    goImage,
    '-c',
    `cp /binaries/${scorecardBinName} /tmp/sc && chmod +x /tmp/sc && /tmp/sc version`,
  ];
  const r = run('docker', wrapped);
  return {
    attempted: true,
    ok: r.status === 0,
    status: r.status,
    detail: `status=${r.status}; out=${((r.stdout || '') + (r.stderr || '')).slice(-1000)}`,
  };
}

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const results = { generatedAt: new Date().toISOString(), goImage, components: {} };

// P04 smoke: confirm Go version in image
const goVer = run('docker', ['run', '--rm', goImage, 'go', 'version']);
results.goVersion = {
  ok: goVer.status === 0,
  detail: ((goVer.stdout || '') + (goVer.stderr || '')).trim(),
};
console.log('P04', results.goVersion.detail);

// P05 OPA build
const opaDir = join(root, 'upstream', 'opa');
console.log('P05 build OPA');
const opaBuild = dockerGoBuild({ srcDir: opaDir, outName: 'opa', packagePath: '.' });
results.components.opa = { build: opaBuild };

let policyTests = { attempted: false, ok: false, detail: 'skipped' };
if (opaBuild.ok) {
  console.log('P05 OPA policy tests');
  policyTests = runOpaPolicyTests(join(binDir, 'opa'));
}
results.components.opa.policyTests = policyTests;

// P06 Scorecard build
const scoreDir = join(root, 'upstream', 'scorecard');
console.log('P06 build Scorecard');
const scoreBuild = dockerGoBuild({ srcDir: scoreDir, outName: 'scorecard', packagePath: '.' });
results.components['OpenSSF-Scorecard'] = { build: scoreBuild };
if (scoreBuild.ok) {
  results.components['OpenSSF-Scorecard'].version = scorecardVersion('scorecard');
}

for (const c of manifest.components) {
  if (c.id === 'opa') {
    c.build = {
      attempted: true,
      ok: opaBuild.ok === true,
      detail: opaBuild.detail,
      policyTests: policyTests.ok,
    };
    c.statuses.BUILD_VERIFIED = opaBuild.ok === true;
    if (opaBuild.ok && policyTests.ok) {
      c.integration = {
        status: 'BUILD_AND_POLICY_TESTED',
        note: 'archived OPA binary built; policies/authorization*_test.rego executed via opa test',
      };
    }
  }
  if (c.id === 'OpenSSF-Scorecard') {
    c.build = {
      attempted: true,
      ok: scoreBuild.ok === true,
      detail: scoreBuild.detail,
    };
    c.statuses.BUILD_VERIFIED = scoreBuild.ok === true;
    if (scoreBuild.ok) {
      c.integration = {
        status: 'BUILD_VERIFIED',
        note: 'archived Scorecard binary built; supply-chain scan of lab repo is P06 follow-up (network/policy gated)',
      };
    }
  }
}

writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
writeFileSync(join(evidenceDir, 'go-build-report.json'), JSON.stringify(results, null, 2));

const f01Path = join(evidenceDir, 'f01-status.json');
const f01 = existsSync(f01Path) ? JSON.parse(readFileSync(f01Path, 'utf8')) : {};
const verified = new Set(f01['F01-08_build_verified'] || ['SimpleWebAuthn', 'jose']);
if (opaBuild.ok) verified.add('opa');
if (scoreBuild.ok) verified.add('OpenSSF-Scorecard');
f01['F01-08_build_verified'] = [...verified];
f01['F01-08_build_failed_or_blocked'] = (f01['F01-08_build_failed_or_blocked'] || []).filter(
  (x) => !(opaBuild.ok && x.id === 'opa') && !(scoreBuild.ok && x.id === 'OpenSSF-Scorecard'),
);
if (!opaBuild.ok) {
  f01['F01-08_build_failed_or_blocked'] = [
    ...(f01['F01-08_build_failed_or_blocked'] || []).filter((x) => x.id !== 'opa'),
    { id: 'opa', detail: opaBuild.detail },
  ];
}
if (!scoreBuild.ok) {
  f01['F01-08_build_failed_or_blocked'] = [
    ...(f01['F01-08_build_failed_or_blocked'] || []).filter((x) => x.id !== 'OpenSSF-Scorecard'),
    { id: 'OpenSSF-Scorecard', detail: scoreBuild.detail },
  ];
}
writeFileSync(f01Path, JSON.stringify(f01, null, 2));

console.log(
  JSON.stringify(
    {
      go: results.goVersion.ok,
      opaBuild: opaBuild.ok,
      policyTests: policyTests.ok,
      scorecardBuild: scoreBuild.ok,
      D_hint: 'see go-build-report.json',
    },
    null,
    2,
  ),
);
process.exit(opaBuild.ok && scoreBuild.ok && policyTests.ok ? 0 : 1);
