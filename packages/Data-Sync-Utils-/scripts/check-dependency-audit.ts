import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { resolveYarnInvocation } from './dev/yarn-invocation.cjs';

interface Advisory {
  id?: number;
  ghsa?: string;
  module: string;
  severity: string;
  title: string;
  url?: string;
}

interface AllowlistEntry {
  id: string;
  package: string;
  reason: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const severityOrder = ['info', 'low', 'moderate', 'high', 'critical'] as const;
type Severity = (typeof severityOrder)[number];

function isSeverity(value: string): value is Severity {
  return (severityOrder as readonly string[]).includes(value);
}

function severityRank(value: string): number {
  const normalized = value.toLowerCase();
  return isSeverity(normalized) ? severityOrder.indexOf(normalized) : severityOrder.length;
}

const threshold = (process.env.DEPENDENCY_AUDIT_LEVEL || 'high').toLowerCase();
if (!isSeverity(threshold)) {
  throw new Error(`Invalid DEPENDENCY_AUDIT_LEVEL "${threshold}". ` + `Expected one of: ${severityOrder.join(', ')}.`);
}
const thresholdIndex = severityOrder.indexOf(threshold);

const auditGroupNames = ['dependencies', 'devDependencies', 'optionalDependencies'];
const groups = (process.env.DEPENDENCY_AUDIT_GROUPS || 'dependencies').split(/[\s,]+/).filter(Boolean);
const unknownGroups = groups.filter(group => !auditGroupNames.includes(group));
if (groups.length === 0 || unknownGroups.length > 0) {
  throw new Error(
    `Invalid DEPENDENCY_AUDIT_GROUPS "${process.env.DEPENDENCY_AUDIT_GROUPS}". ` +
      `Expected a comma-separated subset of: ${auditGroupNames.join(', ')}.`,
  );
}

/**
 * With an allowlist, a low advisory blocks unless its GHSA id is listed. Entries may only
 * exempt low advisories: anything at or above the threshold blocks regardless.
 */
function loadAllowlist(file: string | undefined): Map<string, AllowlistEntry> | undefined {
  if (!file) {
    return undefined;
  }
  const parsed: unknown = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'));
  const raw = isRecord(parsed) && Array.isArray(parsed.advisories) ? parsed.advisories : undefined;
  if (!raw) {
    throw new Error(`Allowlist ${file} must be an object with an "advisories" array.`);
  }
  const entries = new Map<string, AllowlistEntry>();
  for (const item of raw) {
    if (
      !isRecord(item) ||
      typeof item.id !== 'string' ||
      typeof item.package !== 'string' ||
      typeof item.reason !== 'string' ||
      item.severity !== 'low'
    ) {
      throw new Error(`Invalid allowlist entry ${JSON.stringify(item)}: needs id, package, reason and severity "low".`);
    }
    entries.set(item.id, { id: item.id, package: item.package, reason: item.reason });
  }
  return entries;
}

const allowlist = loadAllowlist(process.env.DEPENDENCY_AUDIT_ALLOWLIST);

interface AuditAttempt {
  exitCode: number | null;
  receivedSummary: boolean;
  advisories: Advisory[];
  operationalErrors: string[];
}

function runAuditOnce(): AuditAttempt {
  const yarn = resolveYarnInvocation();
  const result = spawnSync(
    yarn.command,
    // Yarn classic reads only the first value unless the groups arrive as one space-separated argument.
    [...yarn.args, 'audit', '--json', '--groups', groups.join(' ')],
    {
      encoding: 'utf8',
      env: {
        ...process.env,
        ...yarn.env,
        YARN_ENABLE_PROGRESS_BARS: '0',
      },
    },
  );
  const stdout = result.stdout ?? '';
  const stderr = result.stderr ?? '';

  const advisories: Advisory[] = [];
  const operationalErrors: string[] = [];
  let receivedSummary = false;
  for (const line of stdout.split(/\r?\n/)) {
    if (!line.trim()) {
      continue;
    }
    let decoded: unknown;
    try {
      decoded = JSON.parse(line) as unknown;
    } catch {
      continue;
    }
    if (!isRecord(decoded)) {
      continue;
    }
    if (decoded.type === 'auditSummary') {
      receivedSummary = true;
      continue;
    }
    if (decoded.type === 'error') {
      const data = decoded.data;
      operationalErrors.push(typeof data === 'string' ? data : JSON.stringify(data));
      continue;
    }
    if (decoded.type !== 'auditAdvisory') {
      continue;
    }

    const data = isRecord(decoded.data) ? decoded.data : undefined;
    const advisory = data && isRecord(data.advisory) ? data.advisory : undefined;
    if (
      advisory &&
      typeof advisory.module_name === 'string' &&
      typeof advisory.severity === 'string' &&
      typeof advisory.title === 'string'
    ) {
      advisories.push({
        id: typeof advisory.id === 'number' ? advisory.id : undefined,
        ghsa: typeof advisory.github_advisory_id === 'string' ? advisory.github_advisory_id : undefined,
        module: advisory.module_name,
        severity: advisory.severity,
        title: advisory.title,
        url: typeof advisory.url === 'string' ? advisory.url : undefined,
      });
    }
  }

  if (result.error) {
    operationalErrors.push(result.error.message);
  }
  if (!receivedSummary && stderr.trim()) {
    operationalErrors.push(stderr.trim());
  }
  if (!receivedSummary) {
    operationalErrors.push(`Yarn audit did not return an audit summary (exit ${result.status ?? 'unknown'}).`);
  }
  return { exitCode: result.status, receivedSummary, advisories, operationalErrors };
}

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

// Retry only when no audit summary arrived (network/registry failure). A
// received summary is authoritative even when it reports advisories.
const MAX_AUDIT_ATTEMPTS = 3;
let attempt = runAuditOnce();
for (let n = 2; n <= MAX_AUDIT_ATTEMPTS && !attempt.receivedSummary; n++) {
  console.warn(
    `Dependency audit attempt ${n - 1}/${MAX_AUDIT_ATTEMPTS} returned no summary; retrying:\n` +
      attempt.operationalErrors.join('\n'),
  );
  sleepSync(2000 * (n - 1));
  attempt = runAuditOnce();
}
const { receivedSummary, advisories, operationalErrors } = attempt;

const lowIndex = severityOrder.indexOf('low');
const blocking = advisories.filter(advisory => {
  const rank = severityRank(advisory.severity);
  if (rank >= thresholdIndex) {
    return true;
  }
  return allowlist !== undefined && rank === lowIndex && !(advisory.ghsa && allowlist.has(advisory.ghsa));
});
const staleAllowlist = allowlist
  ? [...allowlist.keys()].filter(id => !advisories.some(advisory => advisory.ghsa === id))
  : [];

const groupLabel = groups.join(' ');
const report = {
  generatedAt: new Date().toISOString(),
  command: `yarn audit --json --groups ${groupLabel}`,
  threshold,
  allowlist: allowlist ? [...allowlist.keys()] : null,
  staleAllowlist,
  exitCode: attempt.exitCode,
  summaryReceived: receivedSummary,
  advisoryCount: advisories.length,
  blockingCount: blocking.length,
  advisories,
  operationalErrors,
};

const reportPath = process.env.DEPENDENCY_AUDIT_REPORT;
if (reportPath) {
  const absoluteReportPath = path.resolve(reportPath);
  fs.mkdirSync(path.dirname(absoluteReportPath), { recursive: true });
  fs.writeFileSync(absoluteReportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`Dependency audit report written to ${reportPath}.`);
}

for (const id of staleAllowlist) {
  console.warn(`Allowlist entry ${id} no longer matches any advisory; remove it.`);
}

if (operationalErrors.length > 0) {
  throw new Error(`Dependency audit (${groupLabel}) could not complete:\n${operationalErrors.join('\n')}`);
}

if (blocking.length > 0) {
  throw new Error(
    `Dependency advisories (${groupLabel}) at or above ${threshold}` +
      `${allowlist ? ' or low and not allowlisted' : ''}:\n${blocking
        .map(advisory => `${advisory.severity}: ${advisory.module} ${advisory.ghsa ?? ''} - ${advisory.title}`)
        .join('\n')}`,
  );
}

const allowlisted = advisories.length - blocking.length;
console.log(
  `Dependency audit (${groupLabel}) passed: ${advisories.length} advisories, 0 at or above ${threshold}` +
    `${allowlist ? `, ${allowlisted} allowlisted low` : ''}.`,
);
