/**
 * P3 full landing: @tronlink/core userStatistics on Node.
 * Dual gate: SYNCNODE_TRONLINK_STATS=1 + consent (env or consent.json).
 * Default scope local_only (file outbox). Optional HTTP when scope=local_and_report + REPORT_URL.
 * Does not touch KeyVault / decrypt / DeviceApproval.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';
import {
  chainAllowed,
  defaultStatsDataDir,
  hasEnvConsent,
  resolveUserStatisticsPolicy,
  writeConsentFile,
} from './user-statistics-policy.mjs';

const require = createRequire(import.meta.url);
const {loadTronlinkCore} = require('./load-core.cjs');

export {
  defaultStatsDataDir,
  resolveUserStatisticsPolicy,
  writeConsentFile,
  readConsentFile,
  consentFilePath,
  isStatsFlagOn,
  hasEnvConsent,
} from './user-statistics-policy.mjs';

/** @deprecated use isUserStatisticsFullyEnabled */
export function isUserStatisticsEnabled(env = process.env) {
  return resolveUserStatisticsPolicy(env).enabled;
}

export function isUserStatisticsFullyEnabled(env = process.env, opts = {}) {
  return resolveUserStatisticsPolicy(env, opts).enabled;
}

function readJson(file, fallback) {
  try {
    if (!fs.existsSync(file)) return fallback;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n', 'utf8');
}

async function postReport(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`stats report HTTP ${res.status}`);
  try {
    return await res.json();
  } catch {
    return {success: true};
  }
}

/**
 * @param {object} opts
 * @param {string} opts.dataDir
 * @param {'local_only'|'local_and_report'} [opts.scope]
 * @param {string|null} [opts.reportUrl]
 * @param {string[]} [opts.chains]
 */
export function createNodeUserStatisticsDeps({
  dataDir,
  scope = 'local_only',
  reportUrl = null,
  chains = ['tron'],
  checkIsNeedReportChain = null,
  getBalanceInfo = async () => ({
    trxBalance: '0',
    usdtBalance: '0',
    totalBalanceInUSD: '0',
    realTokenUsd: '0',
  }),
  getAddressType = async () => 0,
  sendStatistics = null,
} = {}) {
  if (typeof dataDir !== 'string' || !path.isAbsolute(dataDir)) {
    throw new Error('userStatistics dataDir must be an absolute path');
  }
  const uuidFile = path.join(dataDir, 'address-uuid.json');
  const assetFile = path.join(dataDir, 'asset-precipitation.json');
  const txnFile = path.join(dataDir, 'transaction-records.json');
  const configFile = path.join(dataDir, 'system-config.json');
  const reportDir = path.join(dataDir, 'reports');
  const allowed = new Set(chains.map((c) => String(c).toLowerCase()));

  const defaultSend = async ({xMessage, yMessage, isEncrypt}) => {
    fs.mkdirSync(reportDir, {recursive: true});
    const name = `report-${Date.now()}.json`;
    const payload = {xMessage, yMessage, isEncrypt, at: new Date().toISOString(), scope};
    writeJson(path.join(reportDir, name), payload);
    if (scope === 'local_and_report' && reportUrl) {
      const remote = await postReport(reportUrl, payload);
      return {success: true, data: {visible: false, file: name, remote}};
    }
    return {success: true, data: {visible: false, file: name}};
  };

  async function uuidFor(address) {
    const map = readJson(uuidFile, {});
    const key = String(address).toLowerCase();
    if (!map[key]) {
      map[key] = crypto.randomUUID();
      writeJson(uuidFile, map);
    }
    return map[key];
  }

  const chainGate =
    checkIsNeedReportChain ||
    (async () => allowed.has('tron') || allowed.has('*') || allowed.has('nile') || [...allowed].length > 0);

  return {
    async getOrCreateUuid(address) {
      return uuidFor(address);
    },
    async saveAssetPrecipitation(data) {
      const rows = readJson(assetFile, []);
      const id = data.id ?? rows.length + 1;
      const next = {...data, id, isNeedReport: data.isNeedReport !== false};
      const idx = rows.findIndex((r) => r.uid === next.uid && r.date === next.date);
      if (idx >= 0) rows[idx] = next;
      else rows.push(next);
      writeJson(assetFile, rows);
    },
    async loadAssetPrecipitation(address, date) {
      const uid = await uuidFor(address);
      const rows = readJson(assetFile, []);
      return rows.find((r) => r.uid === uid && r.date === date) || null;
    },
    async getAllNeedReportAssetPrecipitation() {
      return readJson(assetFile, []).filter((r) => r.isNeedReport !== false);
    },
    async updateAndDeleteReportedAssetPrecipitations(array) {
      const keys = new Set(array.map((r) => `${r.uid}|${r.date}`));
      const rows = readJson(assetFile, []).filter((r) => !keys.has(`${r.uid}|${r.date}`));
      writeJson(assetFile, rows);
    },
    async loadTransactionRecords(address) {
      const uid = await uuidFor(address);
      return readJson(txnFile, []).filter((r) => r.uid === uid);
    },
    async setTransactionRecord(record) {
      const rows = readJson(txnFile, []);
      const id = record.id ?? rows.length + 1;
      const next = {...record, id, isNeedReport: record.isNeedReport !== false};
      const idx = rows.findIndex(
        (r) =>
          r.uid === next.uid &&
          r.actionType === next.actionType &&
          r.tokenAddress === next.tokenAddress &&
          r.date === next.date,
      );
      if (idx >= 0) rows[idx] = next;
      else rows.push(next);
      writeJson(txnFile, rows);
    },
    async getAllNeedReportTransactionRecords() {
      return readJson(txnFile, []).filter((r) => r.isNeedReport !== false);
    },
    async updateAndDeleteReportedTransactionRecords(array) {
      const keys = new Set(
        array.map((r) => `${r.uid}|${r.date}|${r.actionType}|${r.tokenAddress}`),
      );
      const rows = readJson(txnFile, []).filter(
        (r) => !keys.has(`${r.uid}|${r.date}|${r.actionType}|${r.tokenAddress}`),
      );
      writeJson(txnFile, rows);
    },
    checkIsNeedReportChain: chainGate,
    async getSystemConfig() {
      return readJson(configFile, {isEncryptReportData: true});
    },
    async updateSystemConfig(config) {
      writeJson(configFile, {...readJson(configFile, {}), ...config});
    },
    getBalanceInfo,
    getAddressType,
    sendStatistics: sendStatistics || defaultSend,
  };
}

/**
 * @param {object} [opts]
 * @param {NodeJS.ProcessEnv} [opts.env]
 * @param {string} [opts.dataDir]
 * @param {object} [opts.deps]
 */
export function createUserStatisticsService({
  dataDir,
  env = process.env,
  deps: depsOverride = null,
  ...depOpts
} = {}) {
  const policy = resolveUserStatisticsPolicy(env, {dataDir});
  const dir = policy.dataDir;
  const enabled = policy.enabled;
  const core = loadTronlinkCore();
  const deps =
    depsOverride ||
    createNodeUserStatisticsDeps({
      dataDir: dir,
      scope: policy.scope,
      reportUrl: policy.reportUrl,
      chains: policy.chains,
      ...depOpts,
    });

  async function assertChain(nodeId = 'tron') {
    if (!chainAllowed(policy, nodeId)) {
      return {ok: false, skipped: true, reason: 'CHAIN_NOT_ALLOWED'};
    }
    return {ok: true};
  }

  return {
    enabled,
    disabledReason: enabled ? undefined : policy.reason,
    policy,
    deps,
    status() {
      return {
        enabled,
        reason: policy.reason || null,
        dataDir: dir,
        scope: policy.scope,
        chains: policy.chains,
        consentAccepted: policy.consent?.accepted === true || hasEnvConsent(env),
        reportUrlConfigured: Boolean(policy.reportUrl),
      };
    },
    async pendingCounts() {
      const a = await deps.getAllNeedReportAssetPrecipitation();
      const t = await deps.getAllNeedReportTransactionRecords();
      return {assets: a.length, transactions: t.length};
    },
    async recordAssetPrecipitation(address, nodeId = 'tron') {
      if (!enabled) return {skipped: true, reason: policy.reason || 'STATS_DISABLED'};
      const gate = await assertChain(nodeId);
      if (!gate.ok) return gate;
      await core.getAndUpdateAddressAssetPrecipitation(address, nodeId, deps);
      return {ok: true};
    },
    async recordTransaction(params, nodeId = 'tron') {
      if (!enabled) return {skipped: true, reason: policy.reason || 'STATS_DISABLED'};
      const gate = await assertChain(nodeId);
      if (!gate.ok) return gate;
      await core.getAndUpdateTransactionRecord(params, deps);
      return {ok: true};
    },
    async reportXY() {
      if (!enabled) return {skipped: true, reason: policy.reason || 'STATS_DISABLED'};
      await core.checkAndReportXY(deps);
      return {ok: true, scope: policy.scope};
    },
  };
}

let shared = null;
let sharedKey = '';

/** Process-wide service when dual gate passes; otherwise null. */
export function getSharedUserStatisticsService(env = process.env) {
  const policy = resolveUserStatisticsPolicy(env);
  const key = `${policy.enabled}|${policy.dataDir}|${policy.scope}`;
  if (!policy.enabled) {
    shared = null;
    sharedKey = key;
    return null;
  }
  if (!shared || sharedKey !== key) {
    shared = createUserStatisticsService({env, dataDir: policy.dataDir});
    sharedKey = key;
  }
  return shared;
}

export function resetSharedUserStatisticsServiceForTests() {
  shared = null;
  sharedKey = '';
}
