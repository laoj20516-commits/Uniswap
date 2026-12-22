/**
 * Account isolation gate for lab / GWC09 — owner A credentials must not unlock owner B vault.
 */
export function assertAccountIsolation({ requestOwner, vaultOwner, operation }) {
  const a = normalizeOwner(requestOwner);
  const b = normalizeOwner(vaultOwner);
  if (!a || !b) {
    return { ok: false, rejected: true, reason: 'OWNER_REQUIRED', code: 'GWC09' };
  }
  if (a !== b) {
    return {
      ok: false,
      rejected: true,
      reason: 'CROSS_ACCOUNT_DENIED',
      code: 'GWC09',
      operation: operation ?? null,
    };
  }
  return { ok: true, rejected: false, code: 'GWC09', owner: a };
}

export function assertAuthorizedOperation({ authorized, operation }) {
  if (authorized !== true) {
    return {
      ok: false,
      rejected: true,
      reason: 'UNAUTHORIZED_OPERATION',
      code: 'GWC10',
      operation: operation ?? null,
    };
  }
  return { ok: true, rejected: false, code: 'GWC10' };
}

function normalizeOwner(value) {
  if (typeof value !== 'string') return null;
  const s = value.trim();
  return s.length > 0 ? s.toLowerCase() : null;
}
