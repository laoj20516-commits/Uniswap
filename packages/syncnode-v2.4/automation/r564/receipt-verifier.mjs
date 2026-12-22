function fail(code, detail) {
  throw Object.assign(new Error(detail ? `${code}:${detail}` : code), { code });
}

const TX_ID_RE = /^[a-f0-9]{64}$/i;

/**
 * Poll Nile until SUCCESS/FAILED or timeout. Duplicate SUCCESS is recovery, not a new broadcast.
 */
export async function waitForReceipt({
  txID,
  chainStatus,
  timeoutMs = 120_000,
  pollMs = 2_000,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  now = Date.now,
} = {}) {
  const id = String(txID || '').toLowerCase();
  if (!TX_ID_RE.test(id)) fail('TXID_REQUIRED');
  if (typeof chainStatus !== 'function') fail('CHAIN_UNAVAILABLE', 'chainStatus');
  const deadline = now() + timeoutMs;
  let last = null;
  while (now() <= deadline) {
    last = await chainStatus(id);
    if (last?.status === 'SUCCESS') return { ok: true, status: 'SUCCESS', txID: id, ...last };
    if (last?.status === 'FAILED') fail('RECEIPT_FAILED', last.receiptResult || last.resMessage || id);
    if (now() + pollMs > deadline) break;
    await sleep(pollMs);
  }
  fail('RECEIPT_PENDING', last?.status || 'TIMEOUT');
}

export function isConfirmedSuccess(receipt) {
  return receipt?.ok === true && receipt?.status === 'SUCCESS';
}
