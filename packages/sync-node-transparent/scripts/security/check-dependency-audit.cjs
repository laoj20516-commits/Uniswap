#!/usr/bin/env node
/**
 * npm run security:deps — `npm audit` over the whole tree (dev dependencies included).
 *
 *   - any advisory rated moderate or higher fails, allowlisted or not;
 *   - a low advisory fails unless its GHSA id is in security/dependency-audit-allowlist.json;
 *   - an audit that cannot run (registry unreachable, malformed output) fails.
 *
 * Report: security-reports/dependency-audit.json (gitignored).
 */
'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..', '..');
const allowlistPath = path.join(root, 'security', 'dependency-audit-allowlist.json');
const reportPath = path.join(root, process.env.SECURITY_REPORT_DIR || 'security-reports', 'dependency-audit.json');
const SEVERITIES = ['info', 'low', 'moderate', 'high', 'critical'];

function runNpmAudit() {
  const npmCli = process.env.npm_execpath;
  const [cmd, args, shell] =
    npmCli && npmCli.endsWith('.js')
      ? [process.execPath, [npmCli, 'audit', '--json'], false]
      : ['npm', ['audit', '--json'], process.platform === 'win32'];
  const result = spawnSync(cmd, args, { cwd: root, encoding: 'utf8', shell, maxBuffer: 64 * 1024 * 1024 });
  if (result.error) {
    throw new Error(`npm audit failed to start: ${result.error.message}`);
  }
  let parsed;
  try {
    parsed = JSON.parse((result.stdout || '').replace(/^\uFEFF+/, ''));
  } catch {
    throw new Error(`npm audit returned non-JSON output (exit ${result.status}): ${(result.stderr || '').trim()}`);
  }
  if (parsed.error) {
    throw new Error(`npm audit error: ${parsed.error.summary || JSON.stringify(parsed.error)}`);
  }
  if (!parsed.vulnerabilities || !parsed.metadata) {
    throw new Error('npm audit output has no vulnerabilities/metadata section.');
  }
  return parsed;
}

function ghsaId(url) {
  const match = /GHSA-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}/i.exec(url || '');
  return match ? match[0] : undefined;
}

/** Root advisories only: `via` objects; string entries just point at another vulnerable package. */
function collectAdvisories(audit) {
  const byId = new Map();
  for (const vuln of Object.values(audit.vulnerabilities)) {
    for (const via of vuln.via) {
      if (typeof via !== 'object' || via === null) continue;
      const id = ghsaId(via.url) || `npm-${via.source}`;
      byId.set(id, { id, package: via.name, severity: via.severity, title: via.title, url: via.url });
    }
  }
  return [...byId.values()];
}

function loadAllowlist() {
  const parsed = JSON.parse(fs.readFileSync(allowlistPath, 'utf8'));
  const entries = Array.isArray(parsed.advisories) ? parsed.advisories : [];
  for (const entry of entries) {
    if (!entry.id || !entry.reason || entry.severity !== 'low') {
      throw new Error(`Invalid allowlist entry ${JSON.stringify(entry)}: needs id, reason and severity "low".`);
    }
  }
  return new Map(entries.map((entry) => [entry.id, entry]));
}

function main() {
  const allowlist = loadAllowlist();
  const audit = runNpmAudit();
  const advisories = collectAdvisories(audit);

  const failures = [];
  const accepted = [];
  for (const advisory of advisories) {
    const rank = SEVERITIES.indexOf(advisory.severity);
    if (rank >= SEVERITIES.indexOf('moderate')) {
      failures.push({ ...advisory, why: `${advisory.severity} is never allowlisted` });
    } else if (rank === SEVERITIES.indexOf('low') && !allowlist.has(advisory.id)) {
      failures.push({ ...advisory, why: 'low advisory not in allowlist' });
    } else {
      accepted.push(advisory);
    }
  }
  const stale = [...allowlist.keys()].filter((id) => !advisories.some((advisory) => advisory.id === id));

  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(
    reportPath,
    `${JSON.stringify({ counts: audit.metadata.vulnerabilities, failures, accepted, staleAllowlist: stale }, null, 2)}\n`,
  );

  const counts = audit.metadata.vulnerabilities;
  console.log(
    `npm audit: ${counts.total} vulnerable packages (critical ${counts.critical}, high ${counts.high}, moderate ${counts.moderate}, low ${counts.low}) from ${advisories.length} advisories.`,
  );
  for (const advisory of accepted) {
    console.log(`  allowlisted ${advisory.id} (${advisory.package}, ${advisory.severity}): ${advisory.title}`);
  }
  for (const id of stale) {
    console.warn(`  allowlist entry ${id} no longer matches any advisory; remove it.`);
  }
  if (failures.length > 0) {
    for (const failure of failures) {
      console.error(`  FAIL ${failure.id} ${failure.package} (${failure.severity}): ${failure.title} — ${failure.why}`);
    }
    console.error(`Dependency audit failed: ${failures.length} advisory(ies). Report: ${reportPath}`);
    return 1;
  }
  console.log('Dependency audit passed.');
  return 0;
}

try {
  process.exitCode = main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 2;
}
