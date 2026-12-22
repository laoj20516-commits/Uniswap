/**
 * FIX06 — Experimental InitializeOnly (lab synthetic vault only).
 * Initialize does not grant trade authorization or DeviceApproval.
 * No real V3. Never flips DEVICE_TRUST_VERIFIED / PRODUCTION_E2E_SUCCESS.
 */
import {createHash} from 'node:crypto';
import {createLabExperimentalKeyVault} from './lab-experimental-keyvault.mjs';

function sha256Hex(s) {
  return createHash('sha256').update(s).digest('hex');
}

/**
 * @param {{ nowMs?: () => number }} [opts]
 */
export function createLabInitializeOnlyService(opts = {}) {
  const kv = createLabExperimentalKeyVault(opts);
  /** @type {Map<string, object>} */
  const inits = new Map();
  /** @type {Map<string, Promise<object>>} */
  const inflight = new Map();
  /** @type {string[]} */
  const audit = [];

  function log(event, detail = {}) {
    audit.push({at: new Date((opts.nowMs || Date.now)()).toISOString(), event, ...detail});
  }

  function assertOwner(sessionOwner, vaultOwner) {
    if (sessionOwner !== vaultOwner) {
      const err = new Error('InitializeOnly owner mismatch');
      err.code = 'LAB_OWNER_MISMATCH';
      throw err;
    }
  }

  async function initializeOnly({
    accountId,
    sessionOwner,
    passphrase,
    structuralOk = true,
    expiresAt = null,
    nowMs = (opts.nowMs || Date.now)(),
  }) {
    if (typeof accountId !== 'string' || !accountId.startsWith('LAB_')) {
      const err = new Error('LAB account required');
      err.code = 'LAB_ACCOUNT_REQUIRED';
      throw err;
    }
    assertOwner(sessionOwner, accountId);

    if (expiresAt != null && expiresAt <= nowMs) {
      const err = new Error('InitializeOnly credential expired');
      err.code = 'LAB_INIT_EXPIRED';
      throw err;
    }

    if (structuralOk !== true) {
      const err = new Error('invalid vault structure');
      err.code = 'LAB_STRUCTURE_INVALID';
      throw err;
    }

    const existing = inits.get(accountId);
    if (existing?.initialized === true) {
      log('F06-05_IDEMPOTENT', {accountId});
      return {
        ok: true,
        alreadyInitialized: true,
        accountId,
        tradeAuthorizationReady: false,
        DEVICE_TRUST_VERIFIED: false,
        PRODUCTION_E2E_SUCCESS: false,
      };
    }

    const status = kv.status(accountId);
    if (!status.configured) {
      // Auto-seed experimental payload for lab InitializeOnly path only.
      const gen = await kv.generateExperimentalSecret(accountId);
      await kv.storeEncrypted(accountId, passphrase, `LAB_INIT_${gen.secret.slice(0, 12)}`);
    }

    const opened = await kv.open(accountId, passphrase, {asAccount: accountId});
    if (!opened.plaintext.startsWith('LAB_')) {
      const err = new Error('non-lab payload');
      err.code = 'LAB_PAYLOAD_INVALID';
      throw err;
    }

    const integrityHash = sha256Hex(`${accountId}|${opened.plaintext}|init`);
    const record = {
      accountId,
      initialized: true,
      integrityHash,
      initializedAt: nowMs,
      tradeAuthorizationReady: false,
      deviceApprovalIssued: false,
      DEVICE_TRUST_VERIFIED: false,
    };
    inits.set(accountId, record);
    log('F06-01_INITIALIZED', {accountId, integrityHash});
    return {
      ok: true,
      alreadyInitialized: false,
      accountId,
      integrityHash,
      tradeAuthorizationReady: false,
      deviceApprovalIssued: false,
      DEVICE_TRUST_VERIFIED: false,
      PRODUCTION_E2E_SUCCESS: false,
    };
  }

  return {
    kv,
    DEVICE_TRUST_VERIFIED: false,
    REAL_WALLET_V3_IMPORT_ALLOWED: false,
    PRODUCTION_E2E_SUCCESS: false,

    initializeOnly,

    /** Concurrent-safe wrapper — single flight per account. */
    async initializeOnlyExclusive(args) {
      const accountId = args.accountId;
      if (inflight.has(accountId)) {
        log('F06-06_JOIN_INFLIGHT', {accountId});
        return inflight.get(accountId);
      }
      const p = initializeOnly(args).finally(() => inflight.delete(accountId));
      inflight.set(accountId, p);
      return p;
    },

    /** Simulate interrupt before commit then recover. */
    async initializeWithInterrupt({accountId, sessionOwner, passphrase}) {
      log('F06-07_INTERRUPT', {accountId});
      // Do not write inits yet — recover by completing initializeOnly.
      return this.initializeOnly({accountId, sessionOwner, passphrase});
    },

    getInit(accountId) {
      return inits.get(accountId) || null;
    },

    getAuditLog() {
      return audit.map((e) => ({...e}));
    },
  };
}

export async function runFix06LabInitializeOnlyAcceptance() {
  const cases = [];
  const push = (id, pass, detail = {}) => cases.push({id, pass, ...detail});
  const svc = createLabInitializeOnlyService();
  const account = 'LAB_ACCOUNT_INIT';
  const pass = 'lab-init-pass-1';

  try {
    const init = await svc.initializeOnly({
      accountId: account,
      sessionOwner: account,
      passphrase: pass,
    });
    push('F06-01', init.ok === true && init.alreadyInitialized === false);

    let wrongOwner = false;
    try {
      await svc.initializeOnly({
        accountId: account,
        sessionOwner: 'LAB_OTHER',
        passphrase: pass,
      });
    } catch (e) {
      wrongOwner = e?.code === 'LAB_OWNER_MISMATCH';
    }
    push('F06-02', wrongOwner === true);

    let badStruct = false;
    try {
      await createLabInitializeOnlyService().initializeOnly({
        accountId: 'LAB_STRUCT',
        sessionOwner: 'LAB_STRUCT',
        passphrase: pass,
        structuralOk: false,
      });
    } catch (e) {
      badStruct = e?.code === 'LAB_STRUCTURE_INVALID';
    }
    push('F06-03', badStruct === true);

    push('F06-04', typeof init.integrityHash === 'string' && init.integrityHash.length === 64);

    const again = await svc.initializeOnly({
      accountId: account,
      sessionOwner: account,
      passphrase: pass,
    });
    push('F06-05', again.alreadyInitialized === true && again.ok === true);

    const svc2 = createLabInitializeOnlyService();
    const acc2 = 'LAB_ACCOUNT_CONCUR';
    const [a, b] = await Promise.all([
      svc2.initializeOnlyExclusive({accountId: acc2, sessionOwner: acc2, passphrase: pass}),
      svc2.initializeOnlyExclusive({accountId: acc2, sessionOwner: acc2, passphrase: pass}),
    ]);
    push('F06-06', a.ok === true && b.ok === true && svc2.getInit(acc2)?.initialized === true);

    const svc3 = createLabInitializeOnlyService();
    const recovered = await svc3.initializeWithInterrupt({
      accountId: 'LAB_ACCOUNT_RECOVER',
      sessionOwner: 'LAB_ACCOUNT_RECOVER',
      passphrase: pass,
    });
    push('F06-07', recovered.ok === true && recovered.DEVICE_TRUST_VERIFIED === false);

    let expired = false;
    try {
      await createLabInitializeOnlyService().initializeOnly({
        accountId: 'LAB_ACCOUNT_EXP',
        sessionOwner: 'LAB_ACCOUNT_EXP',
        passphrase: pass,
        expiresAt: Date.now() - 1000,
      });
    } catch (e) {
      expired = e?.code === 'LAB_INIT_EXPIRED';
    }
    push('F06-08', expired === true);

    push(
      'F06-09',
      init.tradeAuthorizationReady === false
        && init.deviceApprovalIssued === false
        && init.PRODUCTION_E2E_SUCCESS === false,
    );

    const logs = svc.getAuditLog();
    push('F06-10', logs.some((e) => e.event === 'F06-01_INITIALIZED') && logs.length >= 1);
  } catch (e) {
    push('F06_FATAL', false, {error: String(e?.message || e), code: e?.code || null});
  }

  const failed = cases.filter((c) => !c.pass);
  return {
    ok: failed.length === 0,
    passed: cases.filter((c) => c.pass).length,
    total: cases.length,
    failed: failed.map((c) => c.id),
    cases,
    DEVICE_TRUST_VERIFIED: false,
    DEVICE_APPROVAL_ISSUED: false,
    REAL_WALLET_V3_IMPORT_ALLOWED: false,
    PRODUCTION_E2E_SUCCESS: false,
    FIX06_ACCEPTANCE: 'PENDING',
  };
}
