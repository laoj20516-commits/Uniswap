/**
 * R5.46 Shortcuts migration service — cross-network start / authorize / status.
 * Server issues nonce + planHash. Does NOT drive TronLink UI (that is R5.45).
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { buildTronLinkOpenHref } from '../../web/pwa/tronlink-open.js';

const reject = (code, message) => Object.assign(Error(message), { code });

export const SHORTCUTS_SCHEMA = 1;
export const SHORTCUTS_KIND = 'syncnode-r546-shortcuts-migration';

/** @typedef {'CREATED'|'AUTHORIZED'|'WAITING_FOR_WALLET'|'OPENED_TRONLINK'|'FAILED'|'EXPIRED'} ShortcutsStatus */

export function hashPlan(plan) {
  return createHash('sha256').update(JSON.stringify(plan)).digest('hex');
}

function defaultTronLinkOpen() {
  const urlScheme = buildTronLinkOpenHref();
  return {
    appName: 'TronLink',
    bundleId: 'com.tronlink.hdwallet',
    openMethod: 'OFFICIAL_OPEN_WALLET_DEEPLINK',
    urlScheme,
    note: 'Official open-wallet only (action/protocol/version). Menu nav = R5.45 iCTRL. Lab skip Deep Link: ?tronlinkOpen=home',
  };
}

/**
 * @param {object} [opts]
 * @param {string} [opts.storePath] JSON file persistence (optional)
 * @param {() => number} [opts.now]
 * @param {number} [opts.ttlMs]
 */
export function createShortcutsMigrationService(opts = {}) {
  const now = opts.now || (() => Date.now());
  const ttlMs = opts.ttlMs ?? 15 * 60 * 1000;
  const storePath = opts.storePath || null;
  /** @type {Map<string, object>} */
  const tasks = new Map();

  function persist() {
    if (!storePath) return;
    fs.mkdirSync(path.dirname(storePath), { recursive: true });
    const body = {
      schema: SHORTCUTS_SCHEMA,
      kind: SHORTCUTS_KIND,
      updatedAt: new Date(now()).toISOString(),
      tasks: Object.fromEntries(tasks),
    };
    fs.writeFileSync(storePath, `${JSON.stringify(body, null, 2)}\n`);
  }

  function load() {
    if (!storePath || !fs.existsSync(storePath)) return;
    try {
      const doc = JSON.parse(fs.readFileSync(storePath, 'utf8'));
      if (doc?.tasks && typeof doc.tasks === 'object') {
        for (const [id, row] of Object.entries(doc.tasks)) tasks.set(id, row);
      }
    } catch { /* ignore corrupt */ }
  }

  load();

  function publicView(row) {
    const expired = row.expiresAt <= now();
    const status = expired && row.status !== 'FAILED' ? 'EXPIRED' : row.status;
    let nextAction = 'WAIT';
    if (status === 'AUTHORIZED' || status === 'WAITING_FOR_WALLET') nextAction = 'OPEN_TRONLINK';
    if (status === 'OPENED_TRONLINK') nextAction = 'HOLDER_OFFICIAL_CONFIRM';
    if (status === 'FAILED' || status === 'EXPIRED') nextAction = 'NONE';
    return Object.freeze({
      schema: SHORTCUTS_SCHEMA,
      kind: SHORTCUTS_KIND,
      accepted: status !== 'FAILED' && status !== 'EXPIRED',
      taskId: row.taskId,
      status,
      nonce: row.nonce,
      planHash: row.planHash,
      ownerAddress: row.ownerAddress,
      deviceId: row.deviceId || null,
      expiresAt: row.expiresAt,
      nextAction,
      tronLink: row.tronLink,
      claims: {
        shortcutsStartAuthorize: true,
        uiAutomation: false,
        ictrlNav: false,
        v3ExportSuccess: false,
      },
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }

  function getRaw(taskId) {
    const row = tasks.get(taskId);
    if (!row) throw reject('TASK_NOT_FOUND', `Unknown taskId: ${taskId}`);
    return row;
  }

  /**
   * Start migration from Shortcuts. Client may suggest taskId; nonce/planHash are server-only.
   */
  function start(input = {}) {
    const ownerAddress = String(input.ownerAddress || input.ownerBase58 || '').trim();
    if (!ownerAddress || ownerAddress.length < 30) {
      throw reject('OWNER_REQUIRED', 'ownerAddress (wallet A) required');
    }
    if (input.nonce != null || input.planHash != null) {
      throw reject('CLIENT_NONCE_FORBIDDEN', 'nonce/planHash must be server-issued');
    }

    const taskId = String(input.taskId || randomUUID()).trim();
    if (tasks.has(taskId)) throw reject('TASK_EXISTS', 'taskId already exists');

    const nonce = randomBytes(32).toString('base64url');
    const createdAt = now();
    const expiresAt = createdAt + ttlMs;
    const plan = Object.freeze({
      schema: SHORTCUTS_SCHEMA,
      action: 'AUTHORIZE_MIGRATION',
      taskId,
      ownerAddress,
      importMode: input.importMode || 'V3_KEYSTORE',
      createdAt,
      expiresAt,
      source: 'IPHONE_SHORTCUTS',
    });
    const planHash = hashPlan(plan);
    const row = {
      taskId,
      ownerAddress,
      nonce,
      planHash,
      plan,
      status: 'CREATED',
      deviceId: null,
      createdAt,
      updatedAt: createdAt,
      expiresAt,
      tronLink: defaultTronLinkOpen(),
      history: [{ at: createdAt, status: 'CREATED', via: 'shortcuts.start' }],
    };
    tasks.set(taskId, row);
    persist();
    return publicView(row);
  }

  /**
   * Holder authorization from Shortcuts (second tap or same shortcut step).
   * Must present server nonce + planHash.
   */
  function authorize(input = {}) {
    const taskId = String(input.taskId || '').trim();
    if (!taskId) throw reject('TASK_REQUIRED', 'taskId required');
    const row = getRaw(taskId);
    if (row.expiresAt <= now()) {
      row.status = 'EXPIRED';
      row.updatedAt = now();
      persist();
      throw reject('TASK_EXPIRED', 'task expired');
    }
    if (input.nonce !== row.nonce) {
      throw reject('NONCE_MISMATCH', 'nonce must match server-issued value');
    }
    if (input.planHash !== row.planHash) {
      throw reject('PLAN_HASH_MISMATCH', 'planHash must match server-issued value');
    }
    if (row.status !== 'CREATED' && row.status !== 'AUTHORIZED' && row.status !== 'WAITING_FOR_WALLET') {
      throw reject('BAD_STATE', `cannot authorize from status ${row.status}`);
    }
    const deviceId = String(input.deviceId || '').trim() || null;
    row.deviceId = deviceId;
    row.status = 'WAITING_FOR_WALLET';
    row.updatedAt = now();
    row.history.push({ at: row.updatedAt, status: row.status, via: 'shortcuts.authorize' });
    persist();
    return publicView(row);
  }

  function markOpenedTronLink(taskId) {
    const row = getRaw(taskId);
    if (row.status === 'WAITING_FOR_WALLET' || row.status === 'AUTHORIZED') {
      row.status = 'OPENED_TRONLINK';
      row.updatedAt = now();
      row.history.push({ at: row.updatedAt, status: row.status, via: 'shortcuts.open_tronlink' });
      persist();
    }
    return publicView(row);
  }

  function status(taskId) {
    return publicView(getRaw(taskId));
  }

  function health() {
    return {
      ok: true,
      phase: 'R546_SHORTCUTS',
      schema: SHORTCUTS_SCHEMA,
      taskCount: tasks.size,
      claims: {
        crossNetworkStart: true,
        uiAutomation: false,
        replacesIctrl: false,
      },
    };
  }

  return {
    start,
    authorize,
    status,
    markOpenedTronLink,
    health,
    hashPlan,
    _tasks: tasks,
  };
}
