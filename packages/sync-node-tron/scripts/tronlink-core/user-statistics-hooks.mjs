/**
 * Build @tronlink/core userStatistics records from SyncNode signed transactions.
 * Never throws into the signing path — callers should await safeRecord*.
 */
import {createRequire} from 'node:module';

/** Nile USDT (same as local-wallet-agent-signing AGENT_TOKEN) — inlined to avoid import cycles. */
const NILE_USDT_HEX41 = '41eca9bc828a3005b9a3b909f2cc5c2a54794de05f';

const require = createRequire(import.meta.url);
const {loadTronlinkCore} = require('./load-core.cjs');

function enums() {
  const core = loadTronlinkCore();
  return {
    InitiatorType: core.InitiatorType,
    FunctionName: core.FunctionName,
    TokenType: core.TokenType,
  };
}

/**
 * Nile USDT transfer (agent / workflow standing transfer).
 * @param {{ address: string, tx: object, tokenAmountSun?: string|bigint|number, energy?: string|number, bandwidth?: string|number, burn?: string|number }} p
 */
export function buildUsdtTransferStatisticsParams(p) {
  const {InitiatorType, FunctionName, TokenType} = enums();
  const amount = p.tokenAmountSun != null ? String(p.tokenAmountSun) : '0';
  const contract = p.tx?.raw_data?.contract?.[0];
  const raw = p.tx?.raw_data || {contract: contract ? [contract] : []};
  return {
    address: p.address,
    transactionRawData: raw,
    selectedToken: {
      contractAddress: NILE_USDT_HEX41,
      id: '',
      type: TokenType.TRC20,
      precision: 6,
    },
    initiator: InitiatorType.TronLink,
    tokenAmountWithoutDecimal: amount,
    functionName: FunctionName.Transfer,
    transferCostInfo: {
      energy: p.energy ?? '0',
      bandwidth: p.bandwidth ?? '0',
      burn: p.burn ?? '0',
    },
  };
}

/**
 * AccountPermissionUpdate (Owner vault / workflow activation).
 */
export function buildPermissionUpdateStatisticsParams(p) {
  const {InitiatorType, FunctionName, TokenType} = enums();
  const contract = p.tx?.raw_data?.contract?.[0];
  const raw = p.tx?.raw_data || {contract: contract ? [contract] : []};
  return {
    address: p.address,
    transactionRawData: raw,
    selectedToken: {
      contractAddress: '_',
      id: '',
      type: TokenType.TRX,
      precision: 6,
    },
    initiator: InitiatorType.TronLink,
    tokenAmountWithoutDecimal: '0',
    functionName: FunctionName.Other,
    transferCostInfo: {
      energy: p.energy ?? '0',
      bandwidth: p.bandwidth ?? '0',
      burn: p.burn ?? '0',
    },
  };
}

export async function safeRecordTransaction(stats, params) {
  try {
    if (!stats?.enabled) return {skipped: true, reason: stats?.disabledReason || 'STATS_DISABLED'};
    return await stats.recordTransaction(params);
  } catch (error) {
    return {ok: false, error: String(error?.message || error)};
  }
}

export async function safeRecordAsset(stats, address, nodeId = 'tron') {
  try {
    if (!stats?.enabled) return {skipped: true, reason: stats?.disabledReason || 'STATS_DISABLED'};
    return await stats.recordAssetPrecipitation(address, nodeId);
  } catch (error) {
    return {ok: false, error: String(error?.message || error)};
  }
}

export async function safeReportXY(stats) {
  try {
    if (!stats?.enabled) return {skipped: true, reason: stats?.disabledReason || 'STATS_DISABLED'};
    return await stats.reportXY();
  } catch (error) {
    return {ok: false, error: String(error?.message || error)};
  }
}
