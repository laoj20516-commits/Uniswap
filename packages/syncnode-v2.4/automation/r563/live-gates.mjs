/** Exact operator token — not a boolean. Distinct from R5.49 USDT transfer token. */
export const LIVE_APPROVE_TOKEN = 'I_CONFIRM_NILE_APPROVE_TRANSFERFROM';

function fail(code, detail) {
  throw Object.assign(new Error(detail ? `${code}:${detail}` : code), { code });
}

export function assertLiveBroadcastGates({
  env = process.env,
  broadcastEnabled = null,
  approveBroadcast = null,
} = {}) {
  const armed = broadcastEnabled === true || env.V25_ALLOW_BROADCAST === 'true';
  if (!armed) fail('BROADCAST_DISABLED');
  const token = approveBroadcast === true
    ? LIVE_APPROVE_TOKEN
    : (typeof approveBroadcast === 'string' ? approveBroadcast : env.R563_APPROVE_BROADCAST);
  if (token !== LIVE_APPROVE_TOKEN) fail('OPERATOR_CONFIRM_REQUIRED');
  return { broadcastEnabled: true, approveToken: LIVE_APPROVE_TOKEN };
}

export function assertLiveBindingConfirm({
  owner,
  spender,
  recipient,
  amount,
  confirmOwner,
  confirmSpender,
  confirmRecipient,
  confirmAmount,
} = {}) {
  if (!confirmOwner || !confirmSpender || !confirmRecipient || !confirmAmount) {
    fail('OPERATOR_CONFIRM_REQUIRED', 'confirm owner+spender+recipient+amount');
  }
  if (String(confirmOwner) !== String(owner)) fail('CONFIRM_MISMATCH', 'owner');
  if (String(confirmSpender) !== String(spender)) fail('CONFIRM_MISMATCH', 'spender');
  if (String(confirmRecipient) !== String(recipient)) fail('CONFIRM_MISMATCH', 'recipient');
  if (String(confirmAmount) !== String(amount)) fail('CONFIRM_MISMATCH', 'amount');
  return true;
}
