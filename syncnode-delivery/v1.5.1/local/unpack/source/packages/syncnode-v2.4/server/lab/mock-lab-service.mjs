/**
 * SyncNode Lab Mock Wallet runtime v1.1
 * Isolated from real Owner / DeviceApproval / KeyVault. No private keys / mnemonic.
 */
import { randomBytes, createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ACCOUNTS = Object.freeze([
  {
    id: 'LAB-001',
    address: 'TSyncNodeMockWallet111111111111111111',
    label: 'Lab Mock Owner A',
    role: 'MOCK_OWNER',
    balanceUsdt: '1000.000000',
  },
  {
    id: 'LAB-002',
    address: 'TSyncNodeMockWallet222222222222222222',
    label: 'Lab Mock Active B',
    role: 'MOCK_ACTIVE',
    balanceUsdt: '250.000000',
  },
  {
    id: 'LAB-003',
    address: 'TSyncNodeMockWallet333333333333333333',
    label: 'Lab Mock Signer C',
    role: 'MOCK_SIGNER',
    balanceUsdt: '10.000000',
  },
]);

const PERM_ORDER = ['NONE', 'OWNER', 'ACTIVE2', 'ACTIVE3', 'SIGNER_S'];

function token() {
  return randomBytes(32).toString('base64url');
}

function now() {
  return Date.now();
}

/** @param {string} message @param {string} code */
function labErr(message, code, status = 400) {
  return Object.assign(new Error(message), {code, status});
}

/** @param {string} accountId */
function vaultMaterial(accountId) {
  // Synthetic lab material — NOT a real private key.
  const seed = createHash('sha256').update(`lab-vault-v1:${accountId}`).digest('hex');
  const integrity = createHash('sha256').update(`integrity:${seed}`).digest('hex');
  return {
    configured: true,
    integrityVerified: true,
    materialHint: seed.slice(0, 16),
    integrityHint: integrity.slice(0, 16),
    note: 'LAB synthetic vault — cannot authorize production',
  };
}

/** @param {{sessionTtlMs?:number,persistPath?:string}} [opts] */
export function createMockLabService(opts = {}) {
  const sessionTtlMs = opts.sessionTtlMs ?? 60 * 60 * 1000;
  const persistPath = opts.persistPath || null;
  const sessions = new Map();
  const devices = new Map();
  const approvals = new Map();
  const vaults = new Map();
  const permissions = new Map();
  const ledgers = new Map();
  /** @type {Record<string,unknown>[]} */
  const audit = [];

  for (const a of ACCOUNTS) {
    vaults.set(a.id, vaultMaterial(a.id));
    permissions.set(a.id, a.role === 'MOCK_OWNER' ? 'OWNER' : a.role === 'MOCK_SIGNER' ? 'SIGNER_S' : 'ACTIVE2');
    ledgers.set(a.id, {
      balanceUsdt: a.balanceUsdt,
      txs: [],
    });
  }

  /** @param {Record<string,unknown>} entry */
  function pushAudit(entry) {
    /** @type {Record<string,unknown>} */
    const row = {
      id: `AUD-${audit.length + 1}`,
      at: new Date().toISOString(),
      channel: 'LAB_MOCK',
      ...entry,
    };
    // Never persist secrets
    delete row.token;
    delete row.privateKey;
    delete row.mnemonic;
    audit.unshift(row);
    if (audit.length > 500) audit.length = 500;
    persist();
    return row;
  }

  function persist() {
    if (!persistPath) return;
    try {
      const payload = {
        version: '1.1',
        savedAt: new Date().toISOString(),
        sessions: [...sessions.values()].map((s) => ({
          id: s.id,
          token: s.token,
          accountId: s.accountId,
          network: s.network,
          challengeDone: s.challengeDone,
          signed: s.signed,
          expiresAt: s.expiresAt,
        })),
        devices: Object.fromEntries(devices),
        approvals: Object.fromEntries(approvals),
        permissions: Object.fromEntries(permissions),
        ledgers: Object.fromEntries(ledgers),
        audit: audit.slice(0, 100),
      };
      fs.mkdirSync(path.dirname(persistPath), { recursive: true });
      fs.writeFileSync(persistPath, JSON.stringify(payload, null, 2));
    } catch {
      /* ignore disk errors in lab */
    }
  }

  function restore() {
    if (!persistPath || !fs.existsSync(persistPath)) return;
    try {
      const raw = JSON.parse(fs.readFileSync(persistPath, 'utf8'));
      for (const s of raw.sessions || []) {
        if (s.expiresAt > now()) sessions.set(s.id, s);
      }
      for (const [k, v] of Object.entries(raw.devices || {})) devices.set(k, v);
      for (const [k, v] of Object.entries(raw.approvals || {})) approvals.set(k, v);
      for (const [k, v] of Object.entries(raw.permissions || {})) permissions.set(k, v);
      for (const [k, v] of Object.entries(raw.ledgers || {})) ledgers.set(k, v);
      for (const row of raw.audit || []) audit.push(row);
    } catch {
      /* ignore corrupt store */
    }
  }

  restore();

  /** @param {{accountId:string,id:string,token:string,network:string,expiresAt:number,challengeDone:boolean,signed:boolean}} session */
  function publicSession(session) {
    if (!session) return null;
    const account = ACCOUNTS.find((a) => a.id === session.accountId) || null;
    const device = devices.get(session.id) || { status: 'UNBOUND' };
    if (device.expiresAt && device.expiresAt <= now()) {
      device.status = 'EXPIRED';
      device.bound = false;
    }
    const approval = approvals.get(session.id) || { status: 'NONE' };
    const vault = vaults.get(session.accountId);
    const perm = permissions.get(session.accountId) || 'NONE';
    const ledger = ledgers.get(session.accountId);
    return {
      sessionId: session.id,
      tokenHint: createHash('sha256').update(session.token).digest('hex').slice(0, 12),
      accountId: session.accountId,
      address: account?.address || null,
      label: account?.label || null,
      role: account?.role || null,
      network: session.network,
      mode: 'LAB_MOCK',
      badge: 'LAB / MOCK WALLET',
      broadcastEnabled: false,
      expiresAt: session.expiresAt,
      device,
      approval,
      keyVault: vault,
      permissionState: perm,
      permissions: {
        owner: perm === 'OWNER' || PERM_ORDER.indexOf(perm) >= PERM_ORDER.indexOf('OWNER'),
        active2: PERM_ORDER.indexOf(perm) >= PERM_ORDER.indexOf('ACTIVE2'),
        active3: PERM_ORDER.indexOf(perm) >= PERM_ORDER.indexOf('ACTIVE3'),
        signerS: perm === 'SIGNER_S' || PERM_ORDER.indexOf(perm) >= PERM_ORDER.indexOf('SIGNER_S'),
        note: 'Simulated flags only — not on-chain',
      },
      ledger: {
        balanceUsdt: ledger?.balanceUsdt || '0',
        txCount: ledger?.txs?.length || 0,
      },
      pipeline: {
        s01_provider: 'MOCK_PROVIDER',
        s02_connected: true,
        s03_address: account?.address || null,
        s04_challenge: session.challengeDone || false,
        s05_signed: session.signed || false,
        s06_devicePaired: Boolean(device.deviceId),
        s07_bound: Boolean(device.bound) && device.status === 'BOUND_LAB',
        s08_approval: approval.status,
        s09_keyVault: vault?.integrityVerified ? 'LAB_VAULT_OK' : 'LAB_VAULT_BAD',
        s10_active3: perm === 'ACTIVE3' || PERM_ORDER.indexOf(perm) >= PERM_ORDER.indexOf('ACTIVE3'),
        s11_permissions: perm,
        s12_signer: perm === 'SIGNER_S' ? 'LAB_SIGNER_READY' : 'LAB_SIGNER_IDLE',
        s13_trade: 'VIRTUAL',
        s14_readback: 'LOCAL',
        s15_audit: true,
      },
      FINAL_RELEASE: 'BLOCKED',
      realChannelBlocked: true,
    };
  }

  /** @param {string} authHeader */
  function requireSession(authHeader) {
    const m = String(authHeader || '').match(/^Bearer\s+([A-Za-z0-9_-]+)$/);
    if (!m) throw labErr('Lab session required', 'LAB_SESSION_REQUIRED', 401);
    const session = [...sessions.values()].find((s) => s.token === m[1]);
    if (!session || session.expiresAt <= now()) {
      if (session) sessions.delete(session.id);
      throw labErr('Lab session expired or missing', 'LAB_SESSION_EXPIRED', 401);
    }
    return session;
  }

  return {
    health() {
      return {
        ok: true,
        service: 'syncnode-lab-mock',
        version: '1.1',
        mode: 'LAB_MOCK',
        badge: 'LAB / MOCK WALLET',
        accounts: ACCOUNTS.length,
        activeSessions: [...sessions.values()].filter((s) => s.expiresAt > now()).length,
        broadcastEnabled: false,
        persistPath: Boolean(persistPath),
        FINAL_RELEASE: 'BLOCKED',
        note: 'Isolated mock channel — does not clear real DeviceApproval / KeyVault gates',
      };
    },

    listAccounts() {
      return ACCOUNTS.map(({ id, address, label, role, balanceUsdt }) => ({
        id,
        address,
        label,
        role,
        balanceUsdt: ledgers.get(id)?.balanceUsdt || balanceUsdt,
      }));
    },

    login({ accountId = 'LAB-001', network = 'nile' } = {}) {
      const account = ACCOUNTS.find((a) => a.id === accountId);
      if (!account) throw labErr('Unknown lab account', 'LAB_ACCOUNT_UNKNOWN');
      const id = `LS-${randomBytes(8).toString('hex')}`;
      const t = token();
      const session = {
        id,
        token: t,
        accountId: account.id,
        network: String(network || 'nile'),
        challengeDone: false,
        signed: false,
        createdAt: now(),
        expiresAt: now() + sessionTtlMs,
      };
      sessions.set(id, session);
      pushAudit({ type: 'LAB_LOGIN', accountId: account.id, sessionId: id, network: session.network });
      return { token: t, session: publicSession(session) };
    },

    /** @param {string} authHeader */
    session(authHeader) {
      return publicSession(requireSession(authHeader));
    },

    /** @param {string} authHeader */
    logout(authHeader) {
      try {
        const session = requireSession(authHeader);
        sessions.delete(session.id);
        devices.delete(session.id);
        approvals.delete(session.id);
        pushAudit({ type: 'LAB_LOGOUT', sessionId: session.id, accountId: session.accountId });
      } catch {
        /* idempotent */
      }
      persist();
      return { ok: true };
    },

    /** @param {string} authHeader */
    connect(authHeader) {
      const session = requireSession(authHeader);
      session.challengeDone = true;
      pushAudit({ type: 'LAB_CONNECT', sessionId: session.id, accountId: session.accountId });
      return { connected: true, provider: 'MOCK_PROVIDER', session: publicSession(session) };
    },

    /** @param {string} authHeader */
    disconnect(authHeader) {
      return this.logout(authHeader);
    },

    /** @param {string} authHeader */
    deviceStatus(authHeader) {
      const session = requireSession(authHeader);
      const device = devices.get(session.id) || {
        status: 'UNBOUND',
        deviceId: null,
        trust: 'LAB_ONLY',
        note: 'Mock device — not Relay ledger',
      };
      if (device.expiresAt && device.expiresAt <= now()) {
        device.status = 'EXPIRED';
        device.bound = false;
      }
      return device;
    },

    /** P05: register / bind / revoke / expire */
    /** @param {string} authHeader @param {{deviceId?:string,ttlMs?:number}} [options] */
    bindDevice(authHeader, { deviceId = 'LAB-DEVICE-001', ttlMs } = {}) {
      const session = requireSession(authHeader);
      const row = {
        status: 'BOUND_LAB',
        deviceId: String(deviceId),
        trust: 'LAB_SIMULATED',
        bound: true,
        registeredAt: new Date().toISOString(),
        expiresAt: ttlMs ? now() + Number(ttlMs) : null,
        at: new Date().toISOString(),
      };
      devices.set(session.id, row);
      pushAudit({ type: 'LAB_DEVICE_BIND', sessionId: session.id, deviceId: row.deviceId });
      return row;
    },

    /** @param {string} authHeader */
    revokeDevice(authHeader) {
      const session = requireSession(authHeader);
      const prev = devices.get(session.id);
      devices.set(session.id, {
        status: 'REVOKED',
        deviceId: prev?.deviceId || null,
        trust: 'LAB_ONLY',
        bound: false,
        at: new Date().toISOString(),
      });
      pushAudit({ type: 'LAB_DEVICE_REVOKE', sessionId: session.id });
      return devices.get(session.id);
    },

    /** P06: approve / reject / timeout / replay reject */
    /** @param {string} authHeader @param {{decision?:string, requestId?:string}} [options] */
    approval(authHeader, { decision = 'approve', requestId } = {}) {
      const session = requireSession(authHeader);
      const existing = approvals.get(session.id);
      const rid = requestId || `REQ-${session.id}`;
      if (existing?.requestId === rid && (existing.status === 'APPROVED_LAB' || existing.status === 'REJECTED_LAB')) {
        throw labErr('Replay approval rejected', 'LAB_APPROVAL_REPLAY', 409);
      }
      if (decision === 'timeout') {
        const row = {
          status: 'TIMEOUT_LAB',
          decision: 'timeout',
          requestId: rid,
          at: new Date().toISOString(),
        };
        approvals.set(session.id, row);
        pushAudit({ type: 'LAB_APPROVAL', sessionId: session.id, decision: 'timeout', status: row.status });
        return row;
      }
      const status = decision === 'approve' ? 'APPROVED_LAB' : decision === 'reject' ? 'REJECTED_LAB' : 'NONE';
      const row = {
        status,
        decision,
        requestId: rid,
        at: new Date().toISOString(),
        note: 'Simulated DeviceApproval — does not satisfy production gates',
      };
      approvals.set(session.id, row);
      session.signed = decision === 'approve';
      pushAudit({ type: 'LAB_APPROVAL', sessionId: session.id, decision, status, requestId: rid });
      return row;
    },

    /** P07 */
    /** @param {string} authHeader */
    keyVault(authHeader) {
      const session = requireSession(authHeader);
      return vaults.get(session.accountId);
    },

    /** P08 permission transitions */
    /** @param {string} authHeader @param {{state?:string}} [options] */
    setPermission(authHeader, { state } = {}) {
      const session = requireSession(authHeader);
      const next = String(state || '').toUpperCase();
      if (!PERM_ORDER.includes(next)) throw labErr('Invalid permission state', 'LAB_PERM_INVALID');
      const cur = permissions.get(session.accountId) || 'NONE';
      const curIdx = PERM_ORDER.indexOf(cur);
      const nextIdx = PERM_ORDER.indexOf(next);
      // Only allow forward transitions or reset to NONE via explicit revoke path
      if (next !== 'NONE' && nextIdx < curIdx) {
        throw labErr('Illegal permission downgrade', 'LAB_PERM_ILLEGAL', 403);
      }
      permissions.set(session.accountId, next);
      pushAudit({
        type: 'LAB_PERM_TRANSITION',
        sessionId: session.id,
        accountId: session.accountId,
        from: cur,
        to: next,
      });
      return { from: cur, to: next };
    },

    /** @param {string} authHeader */
    permissions(authHeader) {
      return this.session(authHeader)?.permissions;
    },

    /** P09 virtual ledger */
    /** @param {string} authHeader */
    simulate(authHeader, { kind = 'usdt_transfer', amount = '1', rollback = false } = {}) {
      const session = requireSession(authHeader);
      const ledger = ledgers.get(session.accountId);
      if (!ledger) throw labErr('Ledger missing', 'LAB_LEDGER_MISSING');
      const amt = Number(amount);
      if (!(amt > 0)) throw labErr('Invalid amount', 'LAB_AMOUNT_INVALID');
      const bal = Number(ledger.balanceUsdt);
      if (bal < amt) throw labErr('Insufficient virtual balance', 'LAB_INSUFFICIENT', 402);
      const txId = `lab-mock-tx-${randomBytes(8).toString('hex')}`;
      const before = ledger.balanceUsdt;
      ledger.balanceUsdt = (bal - amt).toFixed(6);
      const tx = {
        txId,
        kind,
        amount: String(amount),
        from: ACCOUNTS.find((a) => a.id === session.accountId)?.address,
        before,
        after: ledger.balanceUsdt,
        broadcast: false,
        at: new Date().toISOString(),
      };
      ledger.txs.unshift(tx);
      if (rollback) {
        ledger.balanceUsdt = before;
        Object.assign(tx, {rolledBack:true});
        ledger.txs[0] = tx;
      }
      pushAudit({ type: 'LAB_SIMULATE', sessionId: session.id, ...tx });
      return { ok: true, ...tx, ledger: 'VIRTUAL' };
    },

    listAudit({ limit = 50 } = {}) {
      return audit.slice(0, Math.min(200, Number(limit) || 50));
    },

    /** Console snapshot for P10 */
    consoleSnapshot() {
      return {
        version: '1.1',
        health: this.health(),
        accounts: this.listAccounts(),
        sessions: [...sessions.values()]
          .filter((s) => s.expiresAt > now())
          .map((s) => publicSession(s)),
        auditHead: audit.slice(0, 20),
        FINAL_RELEASE: 'BLOCKED',
      };
    },
  };
}
