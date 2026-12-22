import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { LAB_ORIGIN, assertLabScope } from './guard.mjs';
import { classifyApproval } from './lifecycle.mjs';
import { vaultStatus } from './keyvault.mjs';

export const DEFAULT_TTL_MS = 300_000;
const DEVICE_ID_RE = /^[0-9a-f]{64}$/;

export class ApprovalError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

function emptyState() {
  return { version: 1, requests: {}, holders: {}, bindings: {}, vault: null, meta: {} };
}

/**
 * Mock Approval Service. Single server-side source of truth for requests, holder presence,
 * bindings and the lab vault. State is persisted after every mutation so a restart resumes
 * pending requests instead of losing them.
 */
export function createApprovalService({ storePath = null, now = () => Date.now(), ttlMs = DEFAULT_TTL_MS, log = () => {} } = {}) {
  let state = emptyState();

  if (storePath && fs.existsSync(storePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(storePath, 'utf8'));
      if (parsed && parsed.version === 1 && typeof parsed.requests === 'object') state = { ...emptyState(), ...parsed };
      else log({ event: 'STORE_SHAPE_INVALID' });
    } catch {
      log({ event: 'STORE_PARSE_FAILED' });
    }
  }

  function persist() {
    if (!storePath) return;
    fs.mkdirSync(path.dirname(storePath), { recursive: true });
    const tmp = `${storePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state));
    fs.renameSync(tmp, storePath);
  }

  function sweepExpired() {
    let changed = false;
    for (const r of Object.values(state.requests)) {
      if (r.status === 'pending' && now() >= r.expiresAt) {
        r.status = 'expired';
        changed = true;
      }
    }
    if (changed) persist();
  }

  function requireDevice(deviceId) {
    if (typeof deviceId !== 'string' || !DEVICE_ID_RE.test(deviceId)) throw new ApprovalError('DEVICE_ID_INVALID');
    return deviceId;
  }

  function getRequest(id) {
    sweepExpired();
    const r = state.requests[id];
    if (!r) throw new ApprovalError('REQUEST_NOT_FOUND', 404);
    return r;
  }

  return {
    requestApproval({ account, network, deviceId, idempotencyKey }) {
      assertLabScope({ account, network });
      requireDevice(deviceId);
      sweepExpired();
      const key = typeof idempotencyKey === 'string' && idempotencyKey ? idempotencyKey : null;
      const existing = Object.values(state.requests).find(
        (r) => r.status === 'pending' && r.accountId === account.id && r.deviceId === deviceId && (!key || r.idempotencyKey === key),
      );
      if (existing) return { ...existing, deduplicated: true };
      const created = now();
      const req = {
        id: randomUUID(),
        origin: LAB_ORIGIN,
        mock: true,
        accountId: account.id,
        deviceId,
        idempotencyKey: key,
        status: 'pending',
        createdAt: created,
        expiresAt: created + ttlMs,
        deliveredAt: null,
        decidedAt: null,
      };
      state.requests[req.id] = req;
      persist();
      return { ...req, deduplicated: false };
    },

    heartbeat(deviceId) {
      requireDevice(deviceId);
      state.holders[deviceId] = { lastSeenAt: now() };
      persist();
      return state.holders[deviceId];
    },

    /** Holder pulls its pending requests; first fetch stamps the delivery receipt. */
    fetchPending(deviceId) {
      requireDevice(deviceId);
      sweepExpired();
      state.holders[deviceId] = { lastSeenAt: now() };
      const pending = Object.values(state.requests).filter((r) => r.status === 'pending' && r.deviceId === deviceId);
      for (const r of pending) if (r.deliveredAt == null) r.deliveredAt = now();
      persist();
      return pending.map((r) => ({ ...r }));
    },

    decide({ id, deviceId, decision }) {
      requireDevice(deviceId);
      const r = getRequest(id);
      if (r.deviceId !== deviceId) throw new ApprovalError('DEVICE_MISMATCH', 403);
      if (r.status === 'expired') throw new ApprovalError('DEVICE_BINDING_EXPIRED', 409);
      if (r.status !== 'pending') throw new ApprovalError('REQUEST_ALREADY_DECIDED', 409);
      if (decision !== 'approve' && decision !== 'reject') throw new ApprovalError('DECISION_INVALID');
      r.status = decision === 'approve' ? 'approved' : 'rejected';
      r.decidedAt = now();
      if (r.status === 'approved') {
        const list = state.bindings[r.accountId] || [];
        if (!list.includes(r.deviceId)) list.push(r.deviceId);
        state.bindings[r.accountId] = list;
      }
      persist();
      return { ...r };
    },

    getRequest: (id) => ({ ...getRequest(id) }),

    diagnose(id, { transportError = false, clientWaitElapsed = false, offlineAfterMs } = {}) {
      const r = transportError ? null : getRequest(id);
      const holder = r ? state.holders[r.deviceId] : null;
      return classifyApproval({
        request: r,
        holder,
        now: now(),
        transportError,
        clientWaitElapsed,
        ...(offlineAfterMs != null ? { offlineAfterMs } : {}),
      });
    },

    boundDeviceCount(accountId) {
      return (state.bindings[accountId] || []).length;
    },

    setVault(envelope) {
      state.vault = envelope;
      persist();
    },
    getVault: () => state.vault,
    setMeta(key, value) {
      state.meta[key] = value;
      persist();
    },
    getMeta: (key) => state.meta[key],
    vaultStatus: () => vaultStatus(state.vault),

    snapshot() {
      sweepExpired();
      return structuredClone(state);
    },
  };
}
