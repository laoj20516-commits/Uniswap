/**
 * GWC12 — SHA-256 audit integrity over ordered audit events.
 */
import { createHash } from 'node:crypto';

export function computeAuditIntegrityDigest(events) {
  if (!Array.isArray(events)) {
    throw Object.assign(new Error('audit events must be an array'), { code: 'AUDIT_SHAPE' });
  }
  const h = createHash('sha256');
  for (const ev of events) {
    h.update(JSON.stringify(ev));
    h.update('\n');
  }
  return h.digest('hex');
}

export function verifyAuditIntegrity(events, expectedDigest) {
  const actual = computeAuditIntegrityDigest(events);
  const ok = typeof expectedDigest === 'string' && expectedDigest.length === 64 && actual === expectedDigest;
  return {
    module: 'W08/GWC12',
    ok,
    rejected: !ok,
    actualDigest: actual,
    expectedDigest: expectedDigest ?? null,
    eventCount: events.length,
  };
}

/** Detect tamper: mutating any event changes the digest. */
export function auditTamperDetected(events, mutateIndex) {
  const original = computeAuditIntegrityDigest(events);
  const copy = events.map((e) => ({ ...e }));
  if (mutateIndex < 0 || mutateIndex >= copy.length) {
    return { ok: false, reason: 'BAD_INDEX' };
  }
  copy[mutateIndex] = { ...copy[mutateIndex], tampered: true };
  const mutated = computeAuditIntegrityDigest(copy);
  return {
    module: 'GWC12',
    tamperDetected: original !== mutated,
    ok: original !== mutated,
    originalDigest: original,
    mutatedDigest: mutated,
  };
}
