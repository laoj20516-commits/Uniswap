/**
 * Load and inject verifiable RealIctrlAdapter bindings.
 * Fail-closed: no invented endpoints; no silent mock upgrade to REAL.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { RealIctrlAdapter } from './adapters.mjs';

const reject = (code, message) => Object.assign(Error(message), { code });

export const MANIFEST_KIND = 'syncnode-ictrl-verified-bindings';
export const MANIFEST_SCHEMA = 1;

/**
 * @typedef {object} IctrlVerifiedManifest
 * @property {number} schema
 * @property {string} kind
 * @property {string} runnerId
 * @property {string} observedAt
 * @property {boolean} realDeviceVerified
 * @property {string} attestationNote  operator note: how status/navigate were verified on device
 * @property {string} [statusModule]   file URL or path exporting { status }
 * @property {string} [navigateModule] file URL or path exporting { navigate }
 * @property {string} [httpBaseUrl]    verified Runner base (not mock :8794 unless explicitly attested mock=false)
 * @property {object} [httpPaths]      { status, navigate } relative paths
 * @property {boolean} [allowLoopback] must be true to use 127.0.0.1 in REAL mode
 */

export function parseVerifiedManifest(doc) {
  if (!doc || typeof doc !== 'object') throw reject('ICTRL_MANIFEST_REQUIRED', 'Verified bindings manifest required');
  if (doc.kind !== MANIFEST_KIND) throw reject('ICTRL_MANIFEST_KIND', 'Unsupported manifest kind');
  if (doc.schema !== MANIFEST_SCHEMA) throw reject('ICTRL_MANIFEST_SCHEMA', 'Unsupported manifest schema');
  if (typeof doc.runnerId !== 'string' || !doc.runnerId.trim()) {
    throw reject('ICTRL_MANIFEST_RUNNER', 'runnerId required');
  }
  if (typeof doc.observedAt !== 'string' || !doc.observedAt.trim()) {
    throw reject('ICTRL_MANIFEST_TIME', 'observedAt required');
  }
  if (typeof doc.attestationNote !== 'string' || doc.attestationNote.trim().length < 16) {
    throw reject('ICTRL_MANIFEST_ATTESTATION', 'attestationNote must describe how device control was verified');
  }
  if (doc.realDeviceVerified !== true) {
    throw reject('ICTRL_NOT_DEVICE_VERIFIED', 'realDeviceVerified must be true to inject RealIctrlAdapter');
  }
  if (doc.mode === 'MOCK_ONLY' || doc.mock === true) {
    throw reject('ICTRL_MANIFEST_MOCK', 'Cannot inject RealIctrlAdapter from MOCK_ONLY manifest');
  }

  const hasModules = typeof doc.statusModule === 'string' && typeof doc.navigateModule === 'string';
  const hasHttp = typeof doc.httpBaseUrl === 'string' && doc.httpBaseUrl.trim();
  if (!hasModules && !hasHttp) {
    throw reject('ICTRL_MANIFEST_BINDINGS', 'Provide statusModule+navigateModule or httpBaseUrl');
  }
  if (hasHttp) {
    let u;
    try { u = new URL(doc.httpBaseUrl); } catch {
      throw reject('ICTRL_MANIFEST_URL', 'httpBaseUrl must be absolute URL');
    }
    const loopback = u.hostname === '127.0.0.1' || u.hostname === 'localhost';
    if (loopback && doc.allowLoopback !== true) {
      throw reject(
        'ICTRL_MANIFEST_LOOPBACK',
        'Loopback Runner requires allowLoopback:true and non-mock attestation (refuse silent mock)',
      );
    }
  }
  return Object.freeze(structuredClone(doc));
}

export async function loadVerifiedManifest(filePath, { readFile = fs.promises.readFile } = {}) {
  if (!filePath) throw reject('ICTRL_MANIFEST_PATH', 'SYNCNODE_ICTRL_VERIFIED_MANIFEST path required');
  const text = await readFile(filePath, 'utf8');
  return parseVerifiedManifest(JSON.parse(String(text).replace(/^\uFEFF/, '')));
}

function toModuleHref(p) {
  if (/^file:|^https?:/i.test(p)) return p;
  return pathToFileURL(path.resolve(p)).href;
}

/**
 * Build status/navigate from verified ES modules.
 */
export async function loadModuleBindings(manifest, { importFn = (u) => import(u) } = {}) {
  const statusHref = toModuleHref(manifest.statusModule);
  const navigateHref = toModuleHref(manifest.navigateModule);
  const statusMod = await importFn(statusHref);
  const navigateMod = await importFn(navigateHref);
  const status = statusMod.status || statusMod.default?.status;
  const navigate = navigateMod.navigate || navigateMod.default?.navigate;
  if (typeof status !== 'function' || typeof navigate !== 'function') {
    throw reject('ICTRL_MODULE_EXPORTS', 'Modules must export status() and navigate()');
  }
  return { status, navigate, source: 'MODULES', statusHref, navigateHref };
}

/**
 * Build status/navigate against a verified HTTP Runner (paths from manifest).
 * Default paths match a documented Runner surface — only used when manifest attests them.
 */
export function createHttpRunnerBindings(manifest, { fetchImpl = globalThis.fetch } = {}) {
  const base = String(manifest.httpBaseUrl).replace(/\/$/, '');
  const paths = {
    status: manifest.httpPaths?.status || '/v1/device/status',
    navigate: manifest.httpPaths?.navigate || '/v1/navigate',
  };

  async function httpJson(method, url, body) {
    const res = await fetchImpl(url, {
      method,
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw reject(json.code || 'ICTRL_RUNNER_HTTP', json.error || `HTTP ${res.status}`);
    if (json.mode === 'MOCK_ONLY') {
      throw reject('ICTRL_RUNNER_MOCK', 'Runner returned MOCK_ONLY — refuse RealIctrlAdapter');
    }
    return json;
  }

  return {
    source: 'HTTP_RUNNER',
    baseUrl: base,
    async status(deviceId) {
      const q = new URL(base + paths.status);
      if (deviceId) q.searchParams.set('deviceId', deviceId);
      const out = await httpJson('GET', q.href);
      if (!out?.ready || !out?.deviceId) throw reject('ICTRL_NOT_READY', 'Runner status not ready');
      return { ready: true, deviceId: out.deviceId, raw: out };
    },
    async navigate(task) {
      const out = await httpJson('POST', base + paths.navigate, task);
      if (!out?.ok || out.step !== task.step || out.deviceId !== task.deviceId) {
        throw reject('NAVIGATION_NOT_VERIFIED', `Runner navigate failed: ${task.step}`);
      }
      return { ok: true, deviceId: out.deviceId, step: out.step, raw: out };
    },
  };
}

/**
 * Resolve RealIctrlAdapter from a verified manifest (modules and/or HTTP).
 */
export async function createRealIctrlAdapterFromManifest(manifestOrPath, deps = {}) {
  const manifest = typeof manifestOrPath === 'string'
    ? await loadVerifiedManifest(manifestOrPath, deps)
    : parseVerifiedManifest(manifestOrPath);

  let bindings;
  if (manifest.statusModule && manifest.navigateModule) {
    bindings = await loadModuleBindings(manifest, deps);
  } else {
    bindings = createHttpRunnerBindings(manifest, deps);
  }

  const adapter = new RealIctrlAdapter({
    status: (deviceId) => bindings.status(deviceId),
    navigate: (task) => bindings.navigate(task),
  });

  return Object.freeze({
    mode: 'REAL_INJECTED',
    realDeviceVerified: true,
    adapter,
    manifest,
    bindings: Object.freeze({
      source: bindings.source,
      baseUrl: bindings.baseUrl || null,
      statusHref: bindings.statusHref || null,
      navigateHref: bindings.navigateHref || null,
    }),
  });
}

/**
 * Env-driven resolve for Bridge server / CLI.
 * SYNCNODE_ICTRL_VERIFIED_MANIFEST → REAL_INJECTED
 * else → null (caller may use Mock for lab only)
 */
export async function tryResolveRealIctrlInjection({
  manifestPath = process.env.SYNCNODE_ICTRL_VERIFIED_MANIFEST,
  ...deps
} = {}) {
  if (!manifestPath) return null;
  return createRealIctrlAdapterFromManifest(manifestPath, deps);
}
