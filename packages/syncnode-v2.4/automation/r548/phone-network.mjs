import { NILE_GENESIS, NILE_ORIGIN } from '../../../sync-node-nile-orchestrator/src/constants.mjs';
const fail = code => { throw Object.assign(new Error(code), { code }); };
const defaultSleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Fixed read-only relay; never proxy arbitrary wallet-supplied URLs.
 *
 * The genesis read targets a public TronGrid node, which can emit transient 429/5xx or drop a
 * connection under mobile-network jitter. A single blip previously surfaced as a hard
 * `NILE_NETWORK_READ_FAILED` that blocked the whole authorize flow, so transient failures are
 * retried a bounded number of times with linear backoff. Security invariants are unchanged:
 * unsupported hosts reject before any fetch, `NETWORK_NOT_NILE` is definitive (never retried),
 * and every transport/HTTP error is still redacted to `NILE_NETWORK_READ_FAILED`.
 */
export async function verifyPhoneNetwork(
  { fullHost } = {},
  { fetchImpl = globalThis.fetch, attempts = 3, retryDelayMs = 300, sleep = defaultSleep } = {},
) {
  let node;
  try { node = new URL(fullHost); } catch { fail('WALLET_NODE_UNSUPPORTED'); }
  if (node.origin !== NILE_ORIGIN || node.pathname !== '/' || node.search || node.hash || node.username || node.password) {
    fail('WALLET_NODE_UNSUPPORTED');
  }
  const maxAttempts = Number.isInteger(attempts) && attempts > 0 ? attempts : 1;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await fetchImpl(`${NILE_ORIGIN}/wallet/getblockbynum`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ num: 0 }),
        redirect: 'error', signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) fail('NILE_NETWORK_READ_FAILED');
      const block = await response.json();
      if (block.blockID?.toLowerCase() !== NILE_GENESIS) fail('NETWORK_NOT_NILE');
      return { ok: true, blockID: NILE_GENESIS, node: NILE_ORIGIN, readOnly: true, broadcastPerformed: false };
    } catch (error) {
      // Wrong network is definitive — never retry, never read it as a transient blip.
      if (error?.code === 'NETWORK_NOT_NILE') fail('NETWORK_NOT_NILE');
      if (attempt >= maxAttempts) fail('NILE_NETWORK_READ_FAILED');
      await sleep(retryDelayMs * attempt);
    }
  }
}
