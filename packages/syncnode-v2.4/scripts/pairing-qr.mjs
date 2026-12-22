// Text placed inside the one-time pairing QR.
// iPhone: origin+code → V2.4 HTTPS relay (device register / DeviceApproval).
// Optional workflowOrigin → V2.5 HTTPS (R5.33-A ECDH deposit). Not USB; Safari PWA is the phone entry (Zero IPA).

export function pairingQrText(origin, code, workflowOrigin) {
  const url = new URL(origin);
  if (url.protocol !== 'https:' || url.origin !== origin || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw Error('Exact HTTPS relay origin required');
  }
  if (!/^[A-Za-z0-9_-]{43}$/.test(code)) throw Error('Unexpected pairing credential shape');
  if (workflowOrigin === undefined) return JSON.stringify({ origin, code });
  const w = new URL(workflowOrigin);
  if (w.protocol !== 'https:' || w.origin !== workflowOrigin || w.username || w.password || w.search || w.hash || w.pathname !== '/') {
    throw Error('Exact HTTPS workflow origin required');
  }
  return JSON.stringify({ origin, code, workflowOrigin });
}

/**
 * R5.33-A: pairing/approval hit V2.4 (/enroll|/device); deposit hits V2.5 (/api/owner-backup/*).
 * Origins may be the same public Funnel URL when Tailscale path-routes /device→8443 and /api→8785.
 * Distinct ports (e.g. :8443 vs :8785) are also valid when both are publicly reachable.
 */
export function assertPairDepositOrigins(relayOrigin, workflowOrigin) {
  const relay = new URL(relayOrigin);
  const workflow = new URL(workflowOrigin);
  if (relay.protocol !== 'https:' || workflow.protocol !== 'https:') throw Error('Pair and deposit require HTTPS');
  if (relay.origin !== relayOrigin || workflow.origin !== workflowOrigin) throw Error('Exact HTTPS origins required');
  return {
    relayOrigin: relay.origin,
    workflowOrigin: workflow.origin,
    funnelSharedOrigin: relay.origin === workflow.origin,
  };
}

export function pairingSlotActive(slot, now) {
  return Boolean(slot) && (slot.expires === null || (Number.isSafeInteger(slot.expires) && slot.expires >= now));
}

export function chooseReusablePairing(candidates, pairings, now) {
  return candidates.filter(item => pairingSlotActive(pairings[item.codeHash], now)).sort((a, b) => b.mtime - a.mtime)[0] ?? null;
}
