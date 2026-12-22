/**
 * R5.44 controller contract → OpenMinis/iCTRL JSON-RPC methods.
 *
 * activateApp → launch_app / activate_app
 * snapshot    → page_source
 * find        → find_element (element_id = selector label / accessibility id)
 * tap         → tap { ref } or { x, y }
 */
import {
  createOpenminisClient,
  fetchSchema,
  fetchWhoami,
  loadToken,
  deviceStoreKey,
  defaultTokenStorePath,
  normalizeHost,
} from './openminis-ictrl-client.mjs';

const reject = (code, message) => Object.assign(Error(message), { code });

function env(name, fallback = '') {
  const v = process.env[name];
  return v == null || v === '' ? fallback : String(v);
}

/**
 * probeTool — GET /schema (official unauthenticated readiness).
 */
export function createOpenminisProbeTool({
  baseUrl = env('SYNCNODE_ICTRL_BASE_URL'),
  fetchImpl = globalThis.fetch,
} = {}) {
  return async function probeTool() {
    if (!baseUrl) {
      return {
        available: false,
        version: null,
        reason: 'ICTRL_BASE_URL_MISSING',
        backend: 'OPENMINIS_ICTRL',
        protocol: 'openminis-jsonrpc-v1',
        hint: 'Set SYNCNODE_ICTRL_BASE_URL to phone IP:8200 (OpenMinis Runner with Remote Access)',
      };
    }
    try {
      const schema = await fetchSchema(baseUrl, { fetchImpl });
      const version = schema?.server_version || schema?.version || schema?.skill_version || null;
      const methods = Array.isArray(schema?.methods)
        ? schema.methods.map((m) => (typeof m === 'string' ? m : m?.name)).filter(Boolean)
        : Object.keys(schema?.methods || {});
      const hasCore = methods.length === 0
        || methods.includes('launch_app')
        || methods.includes('page_source')
        || methods.includes('find_element')
        || methods.includes('tap');
      return {
        available: hasCore,
        version,
        reason: hasCore ? null : 'ICTRL_SCHEMA_INCOMPLETE',
        backend: 'OPENMINIS_ICTRL',
        protocol: 'openminis-jsonrpc-v1',
        baseUrl: String(baseUrl).replace(/\/$/, ''),
        methodCount: methods.length,
      };
    } catch (e) {
      return {
        available: false,
        version: null,
        reason: e.code || 'ICTRL_SCHEMA_UNREACHABLE',
        backend: 'OPENMINIS_ICTRL',
        protocol: 'openminis-jsonrpc-v1',
        baseUrl: String(baseUrl).replace(/\/$/, ''),
        error: String(e.message || e).slice(0, 240),
      };
    }
  };
}

/**
 * discoverSession — /whoami + local paired token (or SYNCNODE_ICTRL_PAIRED=1 after evidence).
 */
export function createOpenminisDiscoverSession({
  baseUrl = env('SYNCNODE_ICTRL_BASE_URL'),
  pairedFlag = env('SYNCNODE_ICTRL_PAIRED', ''),
  fetchImpl = globalThis.fetch,
  storePath = defaultTokenStorePath(),
  now = () => Date.now(),
} = {}) {
  return async function discoverSession() {
    if (!baseUrl) return null;
    const host = normalizeHost(baseUrl);
    const who = await fetchWhoami(host, { fetchImpl });
    const deviceId = who?.device_id
      || env('SYNCNODE_ICTRL_DEVICE_ID')
      || env('R537_UDID')
      || env('IOS_UDID')
      || null;
    if (!deviceId) return null;

    const token = loadToken(storePath, deviceStoreKey(deviceId)) || loadToken(storePath, host);
    const explicitPaired = pairedFlag === '1' || pairedFlag === 'true';
    const paired = Boolean(token) || explicitPaired;
    const verified = Boolean(token) || (explicitPaired && paired);

    return {
      deviceId,
      udid: deviceId,
      paired,
      verified,
      connectedAt: now(),
      runnerSessionId: who?.name || null,
      backend: 'OPENMINIS_ICTRL',
      protocol: 'openminis-jsonrpc-v1',
      deviceName: who?.name || null,
      note: verified
        ? (token ? 'OpenMinis paired key present' : 'SYNCNODE_ICTRL_PAIRED=1 (operator attestation)')
        : 'Not paired — run npm run r545:ictrl-pair and approve on phone',
    };
  };
}

/**
 * R5.44-shaped controller over OpenMinis RPC.
 */
export function createOpenminisIctrlController({
  baseUrl = env('SYNCNODE_ICTRL_BASE_URL'),
  fetchImpl = globalThis.fetch,
  storePath = defaultTokenStorePath(),
  client = null,
  controlSession = null,
} = {}) {
  if (!baseUrl && !client) {
    throw reject('ICTRL_BASE_URL_MISSING', 'SYNCNODE_ICTRL_BASE_URL required for OpenMinis controller');
  }
  const rpc = client || createOpenminisClient({ host: baseUrl, fetchImpl, storePath });

  return {
    backend: 'OPENMINIS_ICTRL',
    protocol: 'openminis-jsonrpc-v1',

    async activateApp({ bundleId } = {}) {
      if (!bundleId) throw reject('BUNDLE_ID_REQUIRED', 'bundleId required');
      try {
        await rpc.call('launch_app', { bundle_id: bundleId });
      } catch {
        await rpc.call('activate_app', { bundle_id: bundleId });
      }
    },

    async snapshot() {
      const page = await rpc.call('page_source', {
        visible_only: true,
        max_children: 50,
      });
      const source = typeof page === 'string' ? page : JSON.stringify(page ?? {});
      if (!source || source === '{}' || source === 'null') {
        throw reject('SCREEN_EVIDENCE_MISSING', 'OpenMinis page_source empty');
      }
      return Object.freeze({
        source,
        at: Date.now(),
        kind: 'openminis-page_source',
        raw: page,
      });
    },

    async find({ selector } = {}) {
      if (!selector) return null;
      const elementId = typeof selector === 'string'
        ? selector.replace(/^~/, '')
        : (selector.element_id || selector.label || selector.name);
      if (!elementId) return null;
      try {
        const hit = await rpc.call('find_element', {
          element_id: elementId,
          match: 'contains',
        });
        if (!hit || hit.ref == null || hit.ref === '') return null;
        return Object.freeze({
          ref: hit.ref,
          selector: elementId,
          visibility: hit.visibility,
          raw: hit,
        });
      } catch {
        return null;
      }
    },

    async tap({ match } = {}) {
      if (!match) throw reject('NAVIGATION_BLOCKED', 'tap requires match');
      if (match.ref) {
        await rpc.call('tap', { ref: match.ref });
        return;
      }
      if (typeof match.x === 'number' && typeof match.y === 'number') {
        await rpc.call('tap', { x: match.x, y: match.y });
        return;
      }
      throw reject('NAVIGATION_BLOCKED', 'OpenMinis tap needs ref or x/y');
    },
  };
}
