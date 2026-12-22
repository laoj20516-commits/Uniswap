/**
 * One-shot /workflow/ autorun for V2.5 connect buttons.
 * Aligns with PWA phone-launch: consume query once, strip URL, never resume on reload.
 *
 * Optional `wcPairId` — orchestration pre-created pair (r566 print-url / autorun).
 * Handoff via setPresetWcPairId → connect-wc takePresetWcPairId (not left in the URL).
 */

export const WORKFLOW_AUTORUN_MODES = Object.freeze(['tronlink', 'wc']);

const LAUNCH_TTL_MS = 300_000;
const LAUNCH_FUTURE_SKEW_MS = 30_000;
const UUID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

/** @type {string|null} */
let presetWcPairId = null;

function normalizeMode(value) {
  if (typeof value !== 'string') return null;
  const mode = value.trim().toLowerCase();
  return WORKFLOW_AUTORUN_MODES.includes(mode) ? mode : null;
}

function isUuid(value) {
  return typeof value === 'string' && UUID_RE.test(value);
}

/** Remember orchestrated pair for the next connect-wc click (also mirrors window for legacy). */
export function setPresetWcPairId(pairId) {
  if (!isUuid(pairId)) {
    presetWcPairId = null;
    return null;
  }
  presetWcPairId = pairId;
  try {
    if (typeof globalThis !== 'undefined') globalThis.__syncnodeWcPairId = pairId;
  } catch {
    /* ignore */
  }
  return pairId;
}

/** One-shot read+clear for connect-wc. */
export function takePresetWcPairId() {
  let id = presetWcPairId;
  presetWcPairId = null;
  try {
    if (typeof globalThis !== 'undefined') {
      if (!id && typeof globalThis.__syncnodeWcPairId === 'string') {
        id = globalThis.__syncnodeWcPairId;
      }
      globalThis.__syncnodeWcPairId = null;
    }
  } catch {
    /* ignore */
  }
  return isUuid(id) ? id : null;
}

/** Test helper — reset module handoff. */
export function clearPresetWcPairId() {
  presetWcPairId = null;
  try {
    if (typeof globalThis !== 'undefined') globalThis.__syncnodeWcPairId = null;
  } catch {
    /* ignore */
  }
}

/**
 * Build a one-shot autorun URL for /workflow/.
 * @param {string} originPath e.g. 'https://host:8443/workflow/' or '/workflow/'
 * @param {'tronlink'|'wc'} mode
 * @param {{ now?: number, launchId?: string, pairId?: string|null }} [opts]
 */
export function buildWorkflowAutorunUrl(originPath, mode, { now = Date.now(), launchId, pairId } = {}) {
  const normalized = normalizeMode(mode);
  if (!normalized) throw Error('autorun mode must be tronlink|wc');
  const url = new URL(originPath, 'https://localhost');
  url.searchParams.set('autorun', normalized);
  url.searchParams.set('launch', launchId || crypto.randomUUID());
  url.searchParams.set('started', String(now));
  if (isUuid(pairId)) {
    url.searchParams.set('wcPairId', pairId);
  }
  if (/^https?:\/\//i.test(originPath)) return url.href;
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * @param {{
 *   href: string,
 *   storage: Pick<Storage, 'getItem'|'setItem'>,
 *   replaceUrl: (href: string) => void,
 *   now?: number,
 * }} args
 * @returns {{ mode: 'tronlink'|'wc', pairId: string|null }|null}
 */
export function consumeWorkflowAutorun({
  href,
  storage,
  replaceUrl,
  now = Date.now(),
}) {
  const url = new URL(href, 'https://localhost');
  const mode = normalizeMode(url.searchParams.get('autorun'));
  const id = url.searchParams.get('launch');
  const timestamp = Number(url.searchParams.get('started'));
  const rawPairId = url.searchParams.get('wcPairId');
  const pairId = isUuid(rawPairId) ? rawPairId : null;

  url.searchParams.delete('autorun');
  url.searchParams.delete('launch');
  url.searchParams.delete('started');
  url.searchParams.delete('wcPairId');
  const cleaned = /^https?:\/\//i.test(href)
    ? url.href
    : `${url.pathname}${url.search}${url.hash}`;
  replaceUrl(cleaned);

  if (!mode) return null;
  if (!isUuid(id)) return null;
  if (!Number.isFinite(timestamp)) return null;
  if (timestamp > now + LAUNCH_FUTURE_SKEW_MS) return null;
  if (now - timestamp > LAUNCH_TTL_MS) return null;

  try {
    const key = `syncnode-v25-workflow-autorun:${id}`;
    if (storage.getItem(key)) return null;
    storage.setItem(key, mode);
    if (pairId) setPresetWcPairId(pairId);
    return { mode, pairId };
  } catch {
    return null;
  }
}
