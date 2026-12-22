// SyncNode V3.3 deposit indexer (route B): walks solidified blocks one by one, takes every TRC20 Transfer of the
// configured token **to vault C** (watched deposit targets from VirtualAddressRegistry — never the virtual V when
// depositEnabled=false) from successful receipts, and commits block + deposits + cursor in one store transaction.
// Solidified does not mean successful, and an indexing API returning an event does not mean solidified: only
// walletsolidity data is used, each block must chain onto the last committed one, and the cursor never moves past a
// block whose receipts are incomplete. A contradiction in solidified history halts the indexer.
import { TRC20_TRANSFER_TOPIC } from './native-permission-core.mjs';
import { normalizeHex41 } from './v33-core.mjs';
import { isWatchedDepositTarget, watchedDepositHex41s } from './virtual-address-core.mjs';

export { isWatchedDepositTarget, watchedDepositHex41s };

export const INDEX_STATUS = Object.freeze({ CAUGHT_UP: 'CAUGHT_UP', PARTIAL: 'PARTIAL', STOPPED: 'STOPPED', HALTED: 'HALTED' });
export const DEPOSIT_STATUS = Object.freeze({ CONFIRMED: 'CONFIRMED', QUARANTINED: 'QUARANTINED' });

const HEX32 = /^[0-9a-f]{64}$/;
const ZERO_HEX41 = '41' + '0'.repeat(40);
const strip0x = (hex) => String(hex ?? '').replace(/^0x/i, '').toLowerCase();

/** 20-byte log address (java-tron omits the 41 prefix; some proxies keep it) → hex41, else null. */
function logAddressHex41(address) {
  const h = strip0x(address);
  if (/^[0-9a-f]{40}$/.test(h)) return '41' + h;
  if (/^41[0-9a-f]{40}$/.test(h)) return h;
  return null;
}

/** ABI address word (12 zero bytes + 20) → hex41, else null. */
function topicHex41(topic) {
  const h = strip0x(topic);
  if (!HEX32.test(h) || !h.startsWith('0'.repeat(24))) return null;
  return '41' + h.slice(24);
}

/**
 * Strict TRC20 Transfer(address,address,uint256) decode: exactly 3 topics, 32-byte data, clean address words.
 * Null for anything else; whether the emitter is the configured token is the caller's check.
 */
export function decodeTransferLog(log) {
  const emitterHex41 = logAddressHex41(log?.address);
  const topics = Array.isArray(log?.topics) ? log.topics.map(strip0x) : null;
  if (!emitterHex41 || !topics || topics.length !== 3 || topics[0] !== TRC20_TRANSFER_TOPIC) return null;
  const fromHex41 = topicHex41(topics[1]);
  const toHex41 = topicHex41(topics[2]);
  const data = strip0x(log.data);
  if (!fromHex41 || !toHex41 || !HEX32.test(data)) return null;
  return { emitterHex41, fromHex41, toHex41, amount: BigInt('0x' + data) };
}

/** A receipt the indexer may take events from: id present, not FAILED, contract execution SUCCESS. */
export function isSuccessfulReceipt(info) {
  return HEX32.test(strip0x(info?.id)) && info.result !== 'FAILED' && info?.receipt?.result === 'SUCCESS';
}

/**
 * Deposits in one solidified receipt: Transfer events emitted by `tokenHex41` to a watched vault C with amount > 0.
 * `isWatched` must identify C (see `watchedDepositHex41s` / `isWatchedDepositTarget`), not the virtual business id V.
 * `logIndex` is the position in the raw `log` array (never the index within a filtered list).
 * Mints (from = zero address) are kept but QUARANTINED: they are not a customer deposit by default.
 */
export function depositsOfReceipt(info, { tokenHex41, isWatched }) {
  if (!isSuccessfulReceipt(info)) return [];
  const txId = strip0x(info.id);
  const out = [];
  (Array.isArray(info.log) ? info.log : []).forEach((log, logIndex) => {
    const t = decodeTransferLog(log);
    if (!t || t.emitterHex41 !== tokenHex41 || t.amount === 0n || !isWatched(t.toHex41)) return;
    const quarantined = t.fromHex41 === ZERO_HEX41;
    out.push({
      txId,
      logIndex,
      tokenHex41,
      fromHex41: t.fromHex41,
      toHex41: t.toHex41,
      amount: t.amount,
      status: quarantined ? DEPOSIT_STATUS.QUARANTINED : DEPOSIT_STATUS.CONFIRMED,
      quarantineReason: quarantined ? 'MINT' : null,
    });
  });
  return out;
}

/**
 * Indexes solidified blocks after the stored cursor, at most `maxBlocks` per call.
 * source: { fingerprint() → { genesisBlockId, checkpointBlockId }, solidHead() → height,
 *           solidBlock(h) → { height, blockId, parentId, transactions: [{ txId, contractType }] } | null,
 *           solidReceipts(h) → [txInfo] }
 * store:  { getCursor(network) → { height, blockId } | null, commitBlock({ network, height, blockId, parentId, deposits }) }
 * config: { network, genesisBlockId, checkpointHeight, checkpointBlockId, tokenAddress, startBlock, isWatched }
 */
export async function indexSolidBlocks({ source, store, config, maxBlocks = 100 }) {
  const tokenHex41 = normalizeHex41(config?.tokenAddress);
  if (!tokenHex41 || typeof config.isWatched !== 'function' || !Number.isSafeInteger(config.startBlock) || config.startBlock < 1) {
    throw Error('indexer config needs tokenAddress, isWatched and a positive startBlock');
  }
  const network = config.network;
  const stop = (status, reason, height) => ({ status, reason, height });

  let cursor = store.getCursor(network) ?? { height: config.startBlock - 1, blockId: null };
  let head;
  try {
    const fp = await source.fingerprint();
    if (strip0x(fp?.genesisBlockId) !== strip0x(config.genesisBlockId) || strip0x(fp?.checkpointBlockId) !== strip0x(config.checkpointBlockId)) {
      return stop(INDEX_STATUS.HALTED, 'NETWORK_MISMATCH', cursor.height);
    }
    head = await source.solidHead();
  } catch {
    return stop(INDEX_STATUS.STOPPED, 'RPC_UNCERTAIN', cursor.height);
  }
  if (!Number.isSafeInteger(head)) return stop(INDEX_STATUS.STOPPED, 'RPC_UNCERTAIN', cursor.height);

  const last = Math.min(head, cursor.height + maxBlocks);
  for (let h = cursor.height + 1; h <= last; h += 1) {
    let block;
    let receipts;
    try {
      block = await source.solidBlock(h);
      if (!block || block.height !== h || !HEX32.test(strip0x(block.blockId))) return stop(INDEX_STATUS.STOPPED, 'BLOCK_UNAVAILABLE', cursor.height);
      if (cursor.blockId !== null && strip0x(block.parentId) !== strip0x(cursor.blockId)) {
        return stop(INDEX_STATUS.HALTED, 'SOLID_HISTORY_CONFLICT', cursor.height);
      }
      receipts = await source.solidReceipts(h);
    } catch {
      return stop(INDEX_STATUS.STOPPED, 'RPC_UNCERTAIN', cursor.height);
    }
    if (!Array.isArray(receipts)) return stop(INDEX_STATUS.STOPPED, 'RECEIPTS_INCOMPLETE', cursor.height);
    const byId = new Map(receipts.map((r) => [strip0x(r?.id), r]));
    const contractTxs = (block.transactions ?? []).filter((t) => t.contractType === 'TriggerSmartContract');
    if (contractTxs.some((t) => !byId.has(strip0x(t.txId)))) return stop(INDEX_STATUS.STOPPED, 'RECEIPTS_INCOMPLETE', cursor.height);
    for (const r of receipts) {
      if (Number(r?.blockNumber) !== h) return stop(INDEX_STATUS.HALTED, 'RECEIPT_BLOCK_MISMATCH', cursor.height);
    }

    const deposits = contractTxs.flatMap((t) => depositsOfReceipt(byId.get(strip0x(t.txId)), { tokenHex41, isWatched: config.isWatched }));
    store.commitBlock({ network, height: h, blockId: strip0x(block.blockId), parentId: strip0x(block.parentId), deposits });
    cursor = { height: h, blockId: strip0x(block.blockId) };
  }
  return stop(last === head ? INDEX_STATUS.CAUGHT_UP : INDEX_STATUS.PARTIAL, null, cursor.height);
}

/**
 * Solidified-data source over the java-tron HTTP API (`http(endpoint, body)` as returned by chain.mjs createChain).
 * Every read goes to /walletsolidity; the fingerprint pins genesis plus one recorded checkpoint block.
 */
export function createSolidSource({ http, checkpointHeight }) {
  const blockAt = (num) => http('walletsolidity/getblockbynum', { num });
  return {
    async fingerprint() {
      const [genesis, checkpoint] = await Promise.all([blockAt(0), blockAt(checkpointHeight)]);
      return { genesisBlockId: strip0x(genesis?.blockID), checkpointBlockId: strip0x(checkpoint?.blockID) };
    },
    async solidHead() {
      const b = await http('walletsolidity/getnowblock', {});
      return Number(b?.block_header?.raw_data?.number);
    },
    async solidBlock(height) {
      const b = await blockAt(height);
      const raw = b?.block_header?.raw_data;
      if (!b?.blockID || Number(raw?.number) !== height) return null;
      return {
        height,
        blockId: strip0x(b.blockID),
        parentId: strip0x(raw.parentHash),
        transactions: (b.transactions ?? []).map((t) => ({ txId: strip0x(t.txID), contractType: t.raw_data?.contract?.[0]?.type ?? null })),
      };
    },
    async solidReceipts(height) {
      const r = await http('walletsolidity/gettransactioninfobyblocknum', { num: height });
      if (Array.isArray(r)) return r;
      return r && typeof r === 'object' && Object.keys(r).length === 0 ? [] : null;
    },
  };
}

/**
 * In-process store with the same contract as the SQL store: commitBlock validates first and applies all-or-nothing;
 * deposits are unique per (network, txId, logIndex); each confirmed deposit gets one ledger journal and one outbox event.
 */
export function createMemoryIndexStore() {
  const cursors = new Map();
  const blocks = new Map();
  const deposits = new Map();
  const journals = new Map();
  const outbox = new Map();
  return {
    getCursor: (network) => cursors.get(network) ?? null,
    commitBlock({ network, height, blockId, parentId, deposits: found }) {
      const cursor = cursors.get(network);
      if (cursor && height !== cursor.height + 1) throw Error(`block ${height} does not follow cursor ${cursor.height}`);
      if (blocks.has(`${network}:${height}`)) throw Error(`block ${height} already committed`);
      const fresh = found.filter((d) => !deposits.has(`${network}:${d.txId}:${d.logIndex}`));
      blocks.set(`${network}:${height}`, { blockId, parentId });
      for (const d of fresh) {
        const id = `${network}:${d.txId}:${d.logIndex}`;
        deposits.set(id, { id, network, blockHeight: height, blockId, ...d });
        if (d.status === DEPOSIT_STATUS.CONFIRMED) {
          journals.set(`deposit:${id}`, { factType: 'deposit', factId: id, amount: d.amount, accountHex41: d.toHex41 });
          outbox.set(`${id}:confirmed`, { aggregateId: id, eventType: 'deposit.confirmed', version: 1 });
        }
      }
      cursors.set(network, { height, blockId });
    },
    deposits: () => [...deposits.values()],
    journals: () => [...journals.values()],
    outbox: () => [...outbox.values()],
  };
}