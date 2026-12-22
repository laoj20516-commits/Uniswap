/**
 * FIX05 — Independent experimental KeyVault (synthetic keys only).
 * No real TronLink V3 / mnemonic / production secrets.
 * Uses Web Crypto AES-GCM + SHA-256 integrity. Never flips DEVICE_TRUST_VERIFIED.
 */
import {webcrypto} from 'node:crypto';
import {createHash} from 'node:crypto';

const subtle = webcrypto.subtle;

function utf8(s) {
  return new TextEncoder().encode(s);
}

function b64(buf) {
  return Buffer.from(buf).toString('base64url');
}

function fromB64(s) {
  return Buffer.from(s, 'base64url');
}

function sha256Hex(input) {
  return createHash('sha256').update(input).digest('hex');
}

function assertLabAccount(accountId) {
  if (typeof accountId !== 'string' || !accountId.startsWith('LAB_')) {
    const err = new Error('Only LAB_* experimental accounts allowed');
    err.code = 'LAB_ACCOUNT_REQUIRED';
    throw err;
  }
}

/**
 * In-memory experimental vault registry (process-local).
 * Persist snapshot via exportSnapshot / importSnapshot for restart simulation.
 */
export function createLabExperimentalKeyVault({nowMs = () => Date.now()} = {}) {
  /** @type {Map<string, object>} */
  const vaults = new Map();
  /** @type {string[]} */
  const audit = [];

  function log(event, detail = {}) {
    const entry = {
      at: new Date(nowMs()).toISOString(),
      event,
      ...detail,
      // Never log secrets
      secretRedacted: true,
    };
    if ('password' in entry) delete entry.password;
    if ('plaintext' in entry) delete entry.plaintext;
    if ('key' in entry) delete entry.key;
    audit.push(entry);
  }

  async function deriveKey(passphrase, salt) {
    const base = await subtle.importKey('raw', utf8(passphrase), 'PBKDF2', false, ['deriveKey']);
    return subtle.deriveKey(
      {name: 'PBKDF2', salt, iterations: 100_000, hash: 'SHA-256'},
      base,
      {name: 'AES-GCM', length: 256},
      false,
      ['encrypt', 'decrypt'],
    );
  }

  return {
    REAL_WALLET_V3_IMPORT_ALLOWED: false,
    DEVICE_TRUST_VERIFIED: false,
    PRODUCTION_E2E_SUCCESS: false,

    /** F05-01 experimental key material (not a wallet import). */
    async generateExperimentalSecret(accountId) {
      assertLabAccount(accountId);
      const bytes = webcrypto.getRandomValues(new Uint8Array(32));
      const secret = b64(bytes);
      log('F05-01_GENERATE', {accountId, secretLen: secret.length});
      return {accountId, secret, kind: 'LAB_EXPERIMENTAL_SECRET'};
    },

    /** F05-02 / F05-03 encrypt + store under account scope. */
    async storeEncrypted(accountId, passphrase, plaintext) {
      assertLabAccount(accountId);
      if (typeof passphrase !== 'string' || passphrase.length < 8) {
        const err = new Error('invalid experimental passphrase');
        err.code = 'LAB_PASSPHRASE_INVALID';
        throw err;
      }
      if (typeof plaintext !== 'string' || !plaintext.startsWith('LAB_')) {
        const err = new Error('plaintext must be LAB_* experimental payload');
        err.code = 'LAB_PAYLOAD_INVALID';
        throw err;
      }
      const salt = webcrypto.getRandomValues(new Uint8Array(16));
      const iv = webcrypto.getRandomValues(new Uint8Array(12));
      const key = await deriveKey(passphrase, salt);
      const cipher = await subtle.encrypt({name: 'AES-GCM', iv}, key, utf8(plaintext));
      const ciphertext = b64(cipher);
      const integrity = sha256Hex(`${accountId}|${ciphertext}|${b64(salt)}|${b64(iv)}`);
      const record = {
        accountId,
        ciphertext,
        salt: b64(salt),
        iv: b64(iv),
        integrity,
        revoked: false,
        version: 1,
        updatedAt: nowMs(),
      };
      vaults.set(accountId, record);
      log('F05-03_STORE', {accountId, integrity});
      return {ok: true, accountId, integrity, version: 1};
    },

    /** F05-04 unauthorized access / F05-02 cross-account. */
    async open(accountId, passphrase, {asAccount} = {}) {
      assertLabAccount(accountId);
      if (asAccount && asAccount !== accountId) {
        log('F05-02_CROSS_ACCOUNT_REJECT', {accountId, asAccount});
        const err = new Error('cross-account KeyVault access denied');
        err.code = 'LAB_CROSS_ACCOUNT_REJECT';
        throw err;
      }
      const record = vaults.get(accountId);
      if (!record) {
        const err = new Error('vault not configured');
        err.code = 'LAB_VAULT_NOT_CONFIGURED';
        throw err;
      }
      if (record.revoked) {
        const err = new Error('vault revoked');
        err.code = 'LAB_VAULT_REVOKED';
        throw err;
      }
      const expected = sha256Hex(`${accountId}|${record.ciphertext}|${record.salt}|${record.iv}`);
      if (expected !== record.integrity) {
        log('F05-05_INTEGRITY_FAIL', {accountId});
        const err = new Error('ciphertext integrity failed');
        err.code = 'LAB_INTEGRITY_FAILED';
        throw err;
      }
      try {
        const key = await deriveKey(passphrase, fromB64(record.salt));
        const plainBuf = await subtle.decrypt(
          {name: 'AES-GCM', iv: fromB64(record.iv)},
          key,
          fromB64(record.ciphertext),
        );
        const plaintext = new TextDecoder().decode(plainBuf);
        log('F05-04_OPEN_OK', {accountId});
        return {ok: true, accountId, plaintext, version: record.version};
      } catch (e) {
        if (e?.code) throw e;
        log('F05-04_OPEN_DENIED', {accountId});
        const err = new Error('unauthorized or bad passphrase');
        err.code = 'LAB_ACCESS_DENIED';
        throw err;
      }
    },

    /** F05-05 tamper detection. */
    tamperCiphertext(accountId) {
      const record = vaults.get(accountId);
      if (!record) return false;
      record.ciphertext = `${record.ciphertext}x`;
      log('F05-05_TAMPER_INJECT', {accountId});
      return true;
    },

    /** F05-06 lifecycle: rotate (new ciphertext) / revoke. */
    async rotate(accountId, passphrase, newPlaintext) {
      assertLabAccount(accountId);
      await this.open(accountId, passphrase, {asAccount: accountId});
      const out = await this.storeEncrypted(accountId, passphrase, newPlaintext);
      const record = vaults.get(accountId);
      record.version = (record.version || 1) + 1;
      vaults.set(accountId, record);
      log('F05-06_ROTATE', {accountId, version: record.version});
      return {ok: true, version: record.version, integrity: out.integrity};
    },

    revoke(accountId) {
      assertLabAccount(accountId);
      const record = vaults.get(accountId);
      if (!record) {
        const err = new Error('vault not configured');
        err.code = 'LAB_VAULT_NOT_CONFIGURED';
        throw err;
      }
      record.revoked = true;
      vaults.set(accountId, record);
      log('F05-06_REVOKE', {accountId});
      return {ok: true, revoked: true};
    },

    /** F05-07 persist / restore simulation. */
    exportSnapshot() {
      return JSON.parse(JSON.stringify([...vaults.entries()]));
    },
    importSnapshot(entries) {
      vaults.clear();
      for (const [k, v] of entries) vaults.set(k, v);
      log('F05-07_RESTORE', {count: vaults.size});
      return {ok: true, count: vaults.size};
    },

    /** F05-08 / F05-10 audit. */
    getAuditLog() {
      return audit.map((e) => ({...e}));
    },

    status(accountId) {
      assertLabAccount(accountId);
      const record = vaults.get(accountId);
      return {
        accountId,
        configured: Boolean(record) && record.revoked !== true,
        revoked: record?.revoked === true,
        version: record?.version || null,
        DEVICE_TRUST_VERIFIED: false,
        REAL_WALLET_V3_IMPORT_ALLOWED: false,
      };
    },
  };
}

/**
 * Run F05-01..10 acceptance bundle (synthetic only).
 */
export async function runFix05LabKeyVaultAcceptance() {
  const cases = [];
  const push = (id, pass, detail = {}) => cases.push({id, pass, ...detail});
  const kv = createLabExperimentalKeyVault();
  const accountA = 'LAB_ACCOUNT_A';
  const accountB = 'LAB_ACCOUNT_B';
  const pass = 'lab-pass-ok-1';

  try {
    const gen = await kv.generateExperimentalSecret(accountA);
    push('F05-01', gen.kind === 'LAB_EXPERIMENTAL_SECRET' && gen.secret.length > 16);

    await kv.storeEncrypted(accountA, pass, `LAB_PAYLOAD_${gen.secret.slice(0, 8)}`);
    let cross = false;
    try {
      await kv.open(accountA, pass, {asAccount: accountB});
    } catch (e) {
      cross = e?.code === 'LAB_CROSS_ACCOUNT_REJECT';
    }
    push('F05-02', cross === true);

    const opened = await kv.open(accountA, pass, {asAccount: accountA});
    push('F05-03', opened.ok === true && opened.plaintext.startsWith('LAB_'));

    let denied = false;
    try {
      await kv.open(accountA, 'wrong-passphrase', {asAccount: accountA});
    } catch (e) {
      denied = e?.code === 'LAB_ACCESS_DENIED';
    }
    push('F05-04', denied === true);

    kv.tamperCiphertext(accountA);
    let integ = false;
    try {
      await kv.open(accountA, pass, {asAccount: accountA});
    } catch (e) {
      integ = e?.code === 'LAB_INTEGRITY_FAILED';
    }
    push('F05-05', integ === true);

    // Recreate clean vault for lifecycle
    const kv2 = createLabExperimentalKeyVault();
    await kv2.storeEncrypted(accountA, pass, 'LAB_PAYLOAD_V1');
    const rot = await kv2.rotate(accountA, pass, 'LAB_PAYLOAD_V2');
    const rev = kv2.revoke(accountA);
    let revDenied = false;
    try {
      await kv2.open(accountA, pass, {asAccount: accountA});
    } catch (e) {
      revDenied = e?.code === 'LAB_VAULT_REVOKED';
    }
    push('F05-06', rot.ok === true && rev.revoked === true && revDenied === true);

    const kv3 = createLabExperimentalKeyVault();
    await kv3.storeEncrypted(accountA, pass, 'LAB_PAYLOAD_PERSIST');
    const snap = kv3.exportSnapshot();
    const kv4 = createLabExperimentalKeyVault();
    kv4.importSnapshot(snap);
    const restored = await kv4.open(accountA, pass, {asAccount: accountA});
    push('F05-07', restored.plaintext === 'LAB_PAYLOAD_PERSIST');

    const logs = kv.getAuditLog().concat(kv2.getAuditLog()).concat(kv3.getAuditLog());
    // Audit must not include passphrase, plaintext payloads, or raw keys
    const sensitiveLeak = logs.some((e) => {
      const s = JSON.stringify(e);
      return e.password || e.plaintext || e.key
        || /lab-pass-ok-1|mnemonic|privateKey/i.test(s)
        || /"plaintext":/i.test(s);
    });
    push('F05-08', sensitiveLeak === false);

    let badInput = false;
    try {
      await kv3.storeEncrypted(accountA, pass, 'REAL_WALLET_V3_FORBIDDEN');
    } catch (e) {
      badInput = e?.code === 'LAB_PAYLOAD_INVALID';
    }
    let nonLab = false;
    try {
      await kv3.generateExperimentalSecret('TZGYY_REAL');
    } catch (e) {
      nonLab = e?.code === 'LAB_ACCOUNT_REQUIRED';
    }
    push('F05-09', badInput === true && nonLab === true);

    push('F05-10', logs.length >= 3 && kv.DEVICE_TRUST_VERIFIED === false);
  } catch (e) {
    push('F05_FATAL', false, {error: String(e?.message || e), code: e?.code || null});
  }

  const failed = cases.filter((c) => !c.pass);
  return {
    ok: failed.length === 0,
    passed: cases.filter((c) => c.pass).length,
    total: cases.length,
    failed: failed.map((c) => c.id),
    cases,
    DEVICE_TRUST_VERIFIED: false,
    REAL_WALLET_V3_IMPORT_ALLOWED: false,
    PRODUCTION_E2E_SUCCESS: false,
    FIX05_ACCEPTANCE: 'PENDING',
  };
}
