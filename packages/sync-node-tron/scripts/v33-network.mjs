// Nile network identity and solidified deployment receipts for the V3.3 deployers. Identity is the pinned genesis
// block id plus a stable solidified checkpoint from config; the current solid head is only preflight evidence.
// A deployment counts as landed only once walletsolidity returns its transaction and a SUCCESS receipt that names
// the created contract.
import { solidReceiptProblem } from './v33-receipts.mjs';

/** Nile genesis block id (walletsolidity/getblockbynum 0); its last 4 bytes are NILE.chainId 3448148188. */
export const NILE_GENESIS_BLOCK_ID = '0000000000000000d698d4192c56cb6be724a558448e2684802de4d6cd8690dc';

const HEX32 = /^[0-9a-f]{64}$/;
const strip0x = (hex) => String(hex ?? '').replace(/^0x/i, '').toLowerCase();

/** `{ height, blockId }` of a stable checkpoint from config; throws on anything malformed. */
export function parseCheckpoint(raw, label = 'config.checkpoint') {
  if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) throw Error(`${label} is required: { height, blockId } of a stable solidified block`);
  const height = raw.height;
  if (!Number.isSafeInteger(height) || height < 1) throw Error(`${label}.height must be a positive integer`);
  const blockId = strip0x(raw.blockId);
  if (!HEX32.test(blockId)) throw Error(`${label}.blockId must be 32-byte hex`);
  return { height, blockId };
}

/** Solid block at `num` from a walletsolidity reply, or null. Genesis carries no raw_data.number. */
export function parseSolidBlock(reply, num) {
  const blockId = strip0x(reply?.blockID);
  const rawHeight = reply?.block_header?.raw_data?.number;
  const height = rawHeight === undefined && num === 0 ? 0 : Number(rawHeight);
  if (!HEX32.test(blockId) || !Number.isSafeInteger(height) || height !== num) return null;
  return { height, blockId };
}

export async function solidHead(chain) {
  const b = await chain.http('walletsolidity/getnowblock', {});
  const blockId = strip0x(b?.blockID);
  const height = Number(b?.block_header?.raw_data?.number);
  if (!HEX32.test(blockId) || !Number.isSafeInteger(height) || height < 1) throw Error('walletsolidity/getnowblock did not return a solid head');
  return { height, blockId };
}

/**
 * Proves the node is the pinned Nile network before anything is built or signed: solid genesis = NILE_GENESIS_BLOCK_ID,
 * the configured checkpoint is solidified and its block id matches. Returns the fingerprint plus the solid head as
 * separate evidence.
 */
export async function verifyNileNetwork(chain, { checkpoint }) {
  const cp = parseCheckpoint(checkpoint);
  const genesis = parseSolidBlock(await chain.http('walletsolidity/getblockbynum', { num: 0 }), 0);
  if (!genesis) throw Error('walletsolidity/getblockbynum(0) did not return the genesis block');
  if (genesis.blockId !== NILE_GENESIS_BLOCK_ID) throw Error(`genesis ${genesis.blockId} is not the pinned Nile genesis ${NILE_GENESIS_BLOCK_ID}`);
  const head = await solidHead(chain);
  if (cp.height > head.height) throw Error(`checkpoint #${cp.height} is above the solid head #${head.height}`);
  const atCheckpoint = parseSolidBlock(await chain.http('walletsolidity/getblockbynum', { num: cp.height }), cp.height);
  if (!atCheckpoint) throw Error(`walletsolidity/getblockbynum(${cp.height}) did not return a solid block`);
  if (atCheckpoint.blockId !== cp.blockId) throw Error(`checkpoint #${cp.height} is ${atCheckpoint.blockId} on chain, not the configured ${cp.blockId}`);
  return { genesisBlockId: genesis.blockId, checkpointHeight: cp.height, checkpointBlockId: cp.blockId, solidHeadEvidence: head };
}

/** Problem with a solidified CreateSmartContract receipt, or null: the shared receipt gate plus a created contract. */
export function deploymentReceiptProblem(tx, info, { txId, solidHeight }) {
  const p = solidReceiptProblem(tx, info, { txId, solidHeight });
  if (p) return p;
  if (tx.raw_data?.contract?.[0]?.type !== 'CreateSmartContract') return 'transaction is not a CreateSmartContract';
  if (!/^41[0-9a-f]{40}$/.test(strip0x(info.contract_address))) return 'receipt names no created contract';
  return null;
}

/**
 * Waits until walletsolidity has the deployment and its receipt passes deploymentReceiptProblem. Returns
 * { contractHex41, blockNumber, solidHeight, energy, feeSun }; throws on a definite failure, null on timeout.
 */
export async function waitSolidDeployment(chain, txId, { rounds = 60, delayMs = 3000, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  let last = 'not on the solidified node yet';
  for (let i = 0; i < rounds; i += 1) {
    const tx = await chain.http('walletsolidity/gettransactionbyid', { value: txId });
    const info = tx?.txID ? await chain.http('walletsolidity/gettransactioninfobyid', { value: txId }) : null;
    if (info?.id) {
      const head = await solidHead(chain);
      const problem = deploymentReceiptProblem(tx, info, { txId, solidHeight: head.height });
      if (!problem) {
        return {
          contractHex41: strip0x(info.contract_address),
          blockNumber: info.blockNumber,
          solidHeight: head.height,
          energy: info.receipt?.energy_usage_total ?? 0,
          feeSun: info.fee ?? 0,
        };
      }
      if (/execution result|contractRet|CreateSmartContract|created contract|is not the recorded/.test(problem)) throw Error(`solidified deployment ${txId}: ${problem}`);
      last = problem;
    }
    await sleep(delayMs);
  }
  console.log(`note  ${txId}: ${last}`);
  return null;
}
