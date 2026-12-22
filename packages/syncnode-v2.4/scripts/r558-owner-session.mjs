#!/usr/bin/env node
/**
 * R5.58 Owner session — target Owner is never inferred from ambient state.
 *
 * Who to bind = explicit intent only:
 *   - R558_TARGET_OWNER / R558_OWNER_ADDRESS, or
 *   - R558_SESSION_TOKEN whose handoff owner is the target
 *
 * WalletConnect is a login channel for that target (challenge + sign-message),
 * not a source that invents the target from whatever wallet is connected.
 * If WC address ≠ target → WALLETCONNECT_OWNER_MISMATCH.
 *
 * Also: PASSWORD_UNLOCK / R558_OWNER_KEY only when vault/key Owner === target.
 * Does not skip DeviceApproval.
 */
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import {fileURLToPath} from 'node:url';
import {
  authorizedBackupSource,
  keyCustodyReport,
  loadAuthorizedMigrationBackup,
} from '../../sync-node-tron/scripts/unified-workflow/owner-backup-source.mjs';
import {defaultAcl, deriveOwnerHex41, base58FromHex41} from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import {hexAddress} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {Trx} from '../../sync-node-tron/scripts/unified-workflow/tron-adapters.mjs';

const pkg = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = path.resolve(pkg, '../..');

export function httpCall(origin, ca, method, route, body, token) {
  return new Promise((resolve, reject) => {
    const u = new URL(route, origin);
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const q = https.request({
      hostname: u.hostname,
      port: u.port || 443,
      path: u.pathname,
      method,
      ca,
      rejectUnauthorized: false,
      headers: {
        origin: origin.replace(/\/$/, ''),
        ...(payload ? {'content-type': 'application/json', 'content-length': Buffer.byteLength(payload)} : {}),
        ...(token ? {authorization: 'Bearer ' + token} : {}),
      },
    }, (r) => {
      let text = '';
      r.on('data', (b) => text += b);
      r.on('end', () => {
        try { resolve({status: r.statusCode, body: text ? JSON.parse(text) : null}); }
        catch { resolve({status: r.statusCode, body: {raw: text}}); }
      });
    });
    q.on('error', reject);
    q.end(payload);
  });
}

/** Explicit env pin only — no hard-coded field address. */
export function resolveExplicitTargetOwner() {
  const raw = (process.env.R558_TARGET_OWNER || process.env.R558_OWNER_ADDRESS || '').trim();
  if (!raw) return null;
  try {
    const hex = hexAddress(raw);
    let base58 = raw.startsWith('T') ? raw : null;
    try { base58 = base58FromHex41(hex); } catch { /* keep */ }
    return {hex, base58, raw, source: 'ENV'};
  } catch (e) {
    throw Error('R558_TARGET_OWNER invalid: ' + raw + ' (' + e.message + ')');
  }
}

/** @deprecated use resolveExplicitTargetOwner — kept name for callers expecting sync resolve */
export function resolveTargetOwner() {
  const t = resolveExplicitTargetOwner();
  if (!t) {
    throw Error(
      'TARGET_OWNER_REQUIRED: set R558_TARGET_OWNER (or R558_OWNER_ADDRESS), '
      + 'or connect WalletConnect so the live wallet address becomes the target. '
      + 'No hard-coded default Owner.',
    );
  }
  return t;
}

function ownerFromAddress(address, source) {
  const hex = hexAddress(address);
  return {hex, base58: base58FromHex41(hex), raw: address, source};
}

export function ownersMatch(a, b) {
  if (!a || !b) return false;
  try { return hexAddress(a) === hexAddress(b); } catch { return false; }
}

function resolveBackupPaths(config) {
  const v = config.ownerKeyVault || config.ownerVault || {};
  const file = v.authorizedBackupFile;
  const passwordFile = v.authorizedBackupPasswordFile;
  if (typeof file === 'string' && typeof passwordFile === 'string'
    && fs.existsSync(file) && fs.existsSync(passwordFile)) {
    return {file, passwordFile};
  }
  const drops = [
    path.join(process.env.LOCALAPPDATA || '', 'SyncNodeV25', 'OWNER_A_DROP'),
    path.join(process.env.LOCALAPPDATA || '', 'SyncNode', 'v25', 'OWNER_A_DROP'),
  ];
  for (const dir of drops) {
    const f = path.join(dir, 'authorized-backup.json');
    const p = path.join(dir, 'authorized-backup.password');
    if (fs.existsSync(f) && fs.existsSync(p)) return {file: f, passwordFile: p};
  }
  return null;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitWalletConnectPair(v25Origin, ca) {
  const waitMs = Math.max(5_000, Number(process.env.R558_WC_WAIT_MS || 180_000));
  const deadline = Date.now() + waitMs;

  let pair = null;
  const existing = await httpCall(v25Origin, ca, 'GET', '/api/walletconnect/session');
  if (existing.status === 200 && existing.body?.status === 'connected' && existing.body?.address) {
    pair = existing.body;
  }

  if (!pair) {
    // Publish pairing QR so the *target* wallet can connect; does not select the Owner.
    await httpCall(v25Origin, ca, 'POST', '/api/walletconnect/ensure-active', {});
    while (Date.now() < deadline) {
      const s = await httpCall(v25Origin, ca, 'GET', '/api/walletconnect/session');
      if (s.status === 200 && s.body?.status === 'connected' && s.body?.address) {
        pair = s.body;
        break;
      }
      const active = await httpCall(v25Origin, ca, 'GET', '/api/walletconnect/active');
      if (active.status === 200 && active.body?.status === 'connected' && active.body?.address) {
        pair = active.body;
        break;
      }
      await sleep(2000);
    }
  }

  if (!pair?.pairId && !pair?.id) {
    return {
      ok: false,
      code: 'WALLETCONNECT_SESSION_REQUIRED',
      detail: `No WalletConnect session within ${waitMs}ms — connect the target Owner wallet to sign login`,
      waitMs,
    };
  }
  return {ok: true, pair, waitMs};
}

async function sessionFromWalletConnect(v25Origin, ca, target) {
  if (!target) {
    return {
      ok: false,
      code: 'TARGET_OWNER_REQUIRED',
      detail: 'WalletConnect does not choose the Owner — set R558_TARGET_OWNER first',
    };
  }

  const waited = await waitWalletConnectPair(v25Origin, ca);
  if (!waited.ok) return waited;

  const pair = waited.pair;
  const pairId = pair.pairId || pair.id;
  const address = pair.address;

  if (!ownersMatch(address, target.hex)) {
    return {
      ok: false,
      code: 'WALLETCONNECT_OWNER_MISMATCH',
      detail: `Connected WC ${address} ≠ target ${target.base58} — connect the target Owner wallet`,
    };
  }

  const ch = await httpCall(v25Origin, ca, 'POST', '/api/session/challenge', {owner: target.hex});
  if (ch.status !== 200) {
    return {ok: false, code: 'CHALLENGE_FAILED', detail: JSON.stringify(ch.body)};
  }

  const signed = await httpCall(
    v25Origin, ca, 'POST',
    `/api/walletconnect/pair/${encodeURIComponent(pairId)}/sign-message`,
    {message: ch.body.message},
  );
  if (signed.status !== 200 || !signed.body?.signature) {
    return {
      ok: false,
      code: signed.body?.error || 'WALLETCONNECT_SIGN_FAILED',
      detail: signed.body?.detail || JSON.stringify(signed.body),
    };
  }

  const login = await httpCall(v25Origin, ca, 'POST', '/api/session', {
    id: ch.body.id,
    signatures: [signed.body.signature],
    pairId,
  });
  if (login.status !== 200 || !login.body?.token) {
    return {ok: false, code: 'SESSION_LOGIN_FAILED', detail: JSON.stringify(login.body)};
  }

  return {
    ok: true,
    token: login.body.token,
    owner: login.body.owner || target.hex,
    ownerBase58: target.base58,
    method: 'WALLETCONNECT',
    pairId,
    target,
  };
}

async function sessionFromPasswordUnlock(v25Origin, ca, config, target) {
  const paths = resolveBackupPaths(config);
  if (!paths) return {ok: false, code: 'NO_BACKUP', detail: 'OWNER_A_DROP not configured'};

  const source = authorizedBackupSource(paths);
  const report = keyCustodyReport(source, {acl: defaultAcl(), repoRoot});
  if (report.problem || !report.sha256) {
    return {ok: false, code: 'BACKUP_CUSTODY', detail: report.problem || 'unsupported'};
  }

  if (report.addressDeclared && !ownersMatch(report.addressDeclared, target.hex)) {
    let declaredB58 = report.addressDeclared;
    try { declaredB58 = base58FromHex41(report.addressDeclared); } catch { /* keep */ }
    return {
      ok: false,
      code: 'VAULT_OWNER_MISMATCH',
      detail: `Configured V3 backup is ${declaredB58}, target is ${target.base58} — unlocking it would bypass field P01`,
    };
  }

  let material = null;
  try {
    material = loadAuthorizedMigrationBackup(source, {
      acl: defaultAcl(),
      repoRoot,
      sha256: report.sha256,
    });
    const unlock = await httpCall(
      v25Origin, ca, 'POST', '/api/owner-vault/password/unlock',
      {password: material.password},
    );
    if (unlock.status !== 200 || !unlock.body?.token) {
      return {
        ok: false,
        code: 'PASSWORD_UNLOCK_FAILED',
        detail: unlock.body?.error || unlock.body?.code || String(unlock.status),
      };
    }
    if (!ownersMatch(unlock.body.owner, target.hex)) {
      return {
        ok: false,
        code: 'VAULT_OWNER_MISMATCH',
        detail: `Unlock returned ${unlock.body.owner}, target ${target.base58}`,
      };
    }
    return {
      ok: true,
      token: unlock.body.token,
      owner: unlock.body.owner,
      unlockToken: unlock.body.unlockToken || null,
      ownerBase58: target.base58,
      method: 'PASSWORD_UNLOCK',
    };
  } finally {
    if (material) {
      if (typeof material.password === 'string') material.password = '';
      if (typeof material.keystore === 'string') material.keystore = '';
    }
  }
}

async function sessionFromOwnerKey(v25Origin, ca, target) {
  const key = (process.env.R558_OWNER_KEY || '').toLowerCase().replace(/^0x/, '');
  if (!key) {
    return {
      ok: false,
      code: 'NO_OWNER_KEY',
      detail: 'R558_OWNER_KEY not set (lab KEY_B default removed — would bypass target Owner)',
    };
  }
  if (!/^[0-9a-f]{64}$/.test(key)) {
    return {ok: false, code: 'BAD_OWNER_KEY', detail: 'R558_OWNER_KEY must be 64 hex'};
  }
  const owner = deriveOwnerHex41(key);
  if (!ownersMatch(owner, target.hex)) {
    return {
      ok: false,
      code: 'OWNER_KEY_MISMATCH',
      detail: `R558_OWNER_KEY derives to ${base58FromHex41(owner)}, target ${target.base58}`,
    };
  }
  const ch = await httpCall(v25Origin, ca, 'POST', '/api/session/challenge', {owner});
  if (ch.status !== 200) {
    return {ok: false, code: 'CHALLENGE_FAILED', detail: JSON.stringify(ch.body)};
  }
  const login = await httpCall(v25Origin, ca, 'POST', '/api/session', {
    id: ch.body.id,
    signatures: [await Trx.signMessageV2(ch.body.message, key)],
  });
  if (login.status !== 200) {
    return {ok: false, code: 'SESSION_LOGIN_FAILED', detail: JSON.stringify(login.body)};
  }
  return {
    ok: true,
    token: login.body.token,
    owner: login.body.owner || owner,
    ownerBase58: target.base58,
    method: 'OWNER_KEY_CHALLENGE',
  };
}

/**
 * @param {{ v25Origin: string, ca: Buffer|string, config: object, targetOwner?: string }} opts
 */
export async function acquireOwnerSession({v25Origin, ca, config, targetOwner} = {}) {
  let target = targetOwner
    ? ownerFromAddress(targetOwner, 'ARG')
    : resolveExplicitTargetOwner();

  const attempts = [];

  if (process.env.R558_SESSION_TOKEN) {
    const token = process.env.R558_SESSION_TOKEN;
    const handoff = await httpCall(
      v25Origin, ca, 'GET', '/api/owner-migration/handoff-status', undefined, token,
    );
    if (handoff.status !== 200) {
      throw Error('R558_SESSION_TOKEN rejected by handoff: ' + JSON.stringify(handoff.body));
    }
    const ho = handoff.body?.ownerAddress || handoff.body?.owner;
    if (!ho) throw Error('R558_SESSION_TOKEN handoff missing owner');
    const fromToken = ownerFromAddress(ho, 'ENV_SESSION_TOKEN');
    if (target && !ownersMatch(ho, target.hex)) {
      throw Error(
        `TARGET_OWNER_MISMATCH: token session is ${fromToken.base58}, target is ${target.base58}`,
      );
    }
    target = target || fromToken;
    return {
      token,
      owner: target.hex,
      ownerBase58: target.base58,
      method: 'ENV_SESSION_TOKEN',
      target,
    };
  }

  if (!target) {
    throw Error(
      'TARGET_OWNER_REQUIRED: set R558_TARGET_OWNER (or R558_OWNER_ADDRESS / verified R558_SESSION_TOKEN). '
      + 'Do not infer Owner from a connected WalletConnect address.',
    );
  }

  const wc = await sessionFromWalletConnect(v25Origin, ca, target);
  attempts.push({method: 'WALLETCONNECT', code: wc.code, detail: wc.detail, ok: wc.ok});
  if (wc.ok) return {...wc, target};

  const unlock = await sessionFromPasswordUnlock(v25Origin, ca, config, target);
  attempts.push({method: 'PASSWORD_UNLOCK', code: unlock.code, detail: unlock.detail, ok: unlock.ok});
  if (unlock.ok) return {...unlock, target};

  const keyLogin = await sessionFromOwnerKey(v25Origin, ca, target);
  attempts.push({method: 'OWNER_KEY_CHALLENGE', code: keyLogin.code, detail: keyLogin.detail, ok: keyLogin.ok});
  if (keyLogin.ok) return {...keyLogin, target};

  throw Error(
    'TARGET_OWNER_SESSION_REQUIRED for ' + target.base58
    + ' — refused wrong-Owner vault/key bypass. Attempts: '
    + JSON.stringify(attempts),
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const cfgPath = process.env.V25_CONFIG
    || path.join(process.env.LOCALAPPDATA || '', 'SyncNode', 'v25', 'v25.local.json');
  const config = JSON.parse(fs.readFileSync(cfgPath, 'utf8').replace(/^\uFEFF/, ''));
  const ca = fs.readFileSync(config.v24ApprovalRelay?.caFile || path.join(pkg, 'certs', 'cert.pem'));
  const v25Origin = (process.env.V25_ORIGIN || config.origin).replace(/\/$/, '');
  if (!process.env.R558_WC_WAIT_MS) process.env.R558_WC_WAIT_MS = '8000';
  acquireOwnerSession({v25Origin, ca, config})
    .then((s) => {
      console.log(JSON.stringify({
        ok: true,
        method: s.method,
        target: s.target?.base58 || s.ownerBase58,
        targetSource: s.target?.source || null,
        owner: s.owner,
        ownerBase58: s.ownerBase58 || null,
        hasToken: Boolean(s.token),
        PRODUCTION_E2E_SUCCESS: false,
      }, null, 2));
    })
    .catch((e) => {
      console.log(JSON.stringify({
        ok: false,
        target: resolveExplicitTargetOwner()?.base58 || null,
        error: e.message,
        PRODUCTION_E2E_SUCCESS: false,
      }, null, 2));
      process.exit(1);
    });
}
