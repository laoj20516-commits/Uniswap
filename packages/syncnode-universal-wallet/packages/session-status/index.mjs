/**
 * M06 / M09 / M10. Session and consent are separate from discovery.
 */

export function sessionStatus(input = {}, now = Date.now()) {
  const connected = input.connected === true
    && typeof input.address === 'string'
    && input.address.length > 0
    && Number.isFinite(input.expiresAt)
    && input.expiresAt > now;
  const qrShown = input.qrShown === true;
  const holderApprovedConnect = input.holderApprovedConnect === true;
  const transactionAuthorized = false;
  return Object.freeze({
    qrShown,
    connected,
    holderApprovedConnect: connected && holderApprovedConnect,
    transactionAuthorized,
    consent: connected && holderApprovedConnect ? 'CONNECT_APPROVED' : 'NOT_APPROVED',
    note: '连接成功仍不是交易授权。',
  });
}
