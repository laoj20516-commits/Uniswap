/**
 * userStatistics privacy policy (P3 full landing).
 *
 * Dual gate (both required to run):
 *   1) SYNCNODE_TRONLINK_STATS=1
 *   2) Consent: SYNCNODE_TRONLINK_STATS_CONSENT=1  OR  <dataDir>/consent.json with accepted:true
 *
 * Scope (consent.scope or SYNCNODE_TRONLINK_STATS_SCOPE):
 *   local_only      — aggregate + write report files under dataDir (default)
 *   local_and_report — also POST to SYNCNODE_TRONLINK_STATS_REPORT_URL when set
 *
 * Chains: SYNCNODE_TRONLINK_STATS_CHAINS=tron (default).
 *   "tron" = umbrella for nile + mainnet + shasta.
 *   Narrow with e.g. "nile" or widen with "tron,evm" later if needed.
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export const STATS_NODE_ID = {
  tron: 'tron',
  nile: 'nile',
  mainnet: 'mainnet',
  shasta: 'shasta',
};

/** Networks covered when consent/chains includes umbrella "tron". */
export const TRON_UMBRELLA_NETWORKS = Object.freeze(['tron', 'nile', 'mainnet', 'shasta']);

export const DEFAULT_STATS_CHAINS = Object.freeze(['tron']);

/** Nile chain id used by SyncNode agent / workflow. */
export const NILE_CHAIN_ID_NUM = 3448148188;

export function defaultStatsDataDir(env = process.env) {
  if (env.SYNCNODE_TRONLINK_STATS_DIR && path.isAbsolute(env.SYNCNODE_TRONLINK_STATS_DIR)) {
    return env.SYNCNODE_TRONLINK_STATS_DIR;
  }
  return path.join(PACKAGE_ROOT, '.local', 'tronlink-user-statistics');
}

export function consentFilePath(dataDir) {
  return path.join(dataDir, 'consent.json');
}

export function readConsentFile(dataDir) {
  const file = consentFilePath(dataDir);
  try {
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * Write explicit consent. Does not enable STATS env by itself.
 * @param {string} dataDir
 * @param {{ scope?: 'local_only'|'local_and_report', chains?: string[], note?: string, acceptedBy?: string }} opts
 */
export function writeConsentFile(dataDir, opts = {}) {
  fs.mkdirSync(dataDir, {recursive: true});
  const payload = {
    accepted: true,
    acceptedAt: new Date().toISOString(),
    acceptedBy: opts.acceptedBy || 'operator',
    scope: opts.scope === 'local_and_report' ? 'local_and_report' : 'local_only',
    chains: Array.isArray(opts.chains) && opts.chains.length ? opts.chains.map(String) : [...DEFAULT_STATS_CHAINS],
    note: opts.note || 'SyncNode operator consent for @tronlink/core userStatistics local aggregation (default tron)',
    version: 1,
  };
  fs.writeFileSync(consentFilePath(dataDir), JSON.stringify(payload, null, 2) + '\n', 'utf8');
  return payload;
}

export function isStatsFlagOn(env = process.env) {
  return env.SYNCNODE_TRONLINK_STATS === '1' || env.SYNCNODE_TRONLINK_STATS === 'true';
}

export function hasEnvConsent(env = process.env) {
  return env.SYNCNODE_TRONLINK_STATS_CONSENT === '1' || env.SYNCNODE_TRONLINK_STATS_CONSENT === 'true';
}

export function resolveStatsScope(env = process.env, consent = null) {
  const fromEnv = env.SYNCNODE_TRONLINK_STATS_SCOPE;
  if (fromEnv === 'local_and_report' || fromEnv === 'local_only') return fromEnv;
  if (consent?.scope === 'local_and_report' || consent?.scope === 'local_only') return consent.scope;
  return 'local_only';
}

export function resolveAllowedChains(env = process.env, consent = null) {
  if (env.SYNCNODE_TRONLINK_STATS_CHAINS) {
    return env.SYNCNODE_TRONLINK_STATS_CHAINS.split(/[,;\s]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
  }
  if (Array.isArray(consent?.chains) && consent.chains.length) {
    return consent.chains.map((s) => String(s).toLowerCase());
  }
  return [...DEFAULT_STATS_CHAINS];
}

/**
 * @returns {{
 *  enabled: boolean,
 *  reason?: string,
 *  dataDir: string,
 *  scope: 'local_only'|'local_and_report',
 *  chains: string[],
 *  consent: object|null,
 *  reportUrl: string|null,
 * }}
 */
export function resolveUserStatisticsPolicy(env = process.env, {dataDir = null} = {}) {
  const dir = dataDir || defaultStatsDataDir(env);
  const consent = readConsentFile(dir);
  const flag = isStatsFlagOn(env);
  const consented = hasEnvConsent(env) || consent?.accepted === true;
  const scope = resolveStatsScope(env, consent);
  const chains = resolveAllowedChains(env, consent);
  const reportUrl = env.SYNCNODE_TRONLINK_STATS_REPORT_URL || null;

  if (!flag) {
    return {enabled: false, reason: 'STATS_FLAG_OFF', dataDir: dir, scope, chains, consent, reportUrl};
  }
  if (!consented) {
    return {enabled: false, reason: 'CONSENT_REQUIRED', dataDir: dir, scope, chains, consent, reportUrl};
  }
  if (scope === 'local_and_report' && !reportUrl) {
    // Still enabled for local aggregate; remote report no-ops until URL is set.
    return {enabled: true, reason: 'LOCAL_OK_REPORT_URL_MISSING', dataDir: dir, scope, chains, consent, reportUrl};
  }
  return {enabled: true, dataDir: dir, scope, chains, consent, reportUrl};
}

export function chainAllowed(policy, nodeId = 'tron') {
  const id = String(nodeId || 'tron').toLowerCase();
  if (policy.chains.includes('*') || policy.chains.includes(id)) return true;
  // Umbrella: consent "tron" allows nile / mainnet / shasta / tron nodeIds.
  if (policy.chains.includes('tron') && TRON_UMBRELLA_NETWORKS.includes(id)) return true;
  return false;
}
