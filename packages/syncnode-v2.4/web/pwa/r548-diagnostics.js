/**
 * R5.48 non-invasive diagnostics.
 * Health + Provider run independently so one failure never leaves the UI on「加载中」.
 * No private keys, signatures, or broadcasts.
 */

export const DEFAULT_HEALTH = '/api/r548/health';

/**
 * Safe JSON for diagnostics only — never put raw Provider/tronWeb in logs.
 * Handles cyclic graphs without throwing.
 */
export function safeSerialize(value, space = 2) {
  const seen = new WeakSet();
  try {
    return JSON.stringify(
      value,
      (key, item) => {
        if (/^(privatekey|mnemonic|seed|seedphrase|recoveryphrase|password|passphrase|signature|signatures|authorization|token|accesstoken|refreshtoken|secret)$/i.test(key.replace(/[-_]/g, ''))) {
          return '[REDACTED]';
        }
        if (typeof item === 'function') return '[Function]';
        if (typeof item === 'bigint') return item.toString();
        if (item && typeof item === 'object') {
          if (seen.has(item)) return '[Circular]';
          // Strip known wallet injector roots (cyclic with tronWeb ↔ provider).
          if (item.isTronLink === true && typeof item.request === 'function') {
            return {
              __type: 'TronLinkProviderSnapshot',
              isTronLink: true,
              hasRequest: true,
              hasTronWeb: Boolean(item.tronWeb && item.tronWeb !== false),
            };
          }
          seen.add(item);
        }
        return item;
      },
      space,
    );
  } catch {
    return JSON.stringify({ safeSerializeError: 'SERIALIZATION_FAILED' });
  }
}

/** Flat, serializable provider discovery snapshot (no live object refs). */
export function providerDiscoverySnapshot(discovered) {
  return {
    source: discovered?.source ?? null,
    hasProvider: Boolean(discovered?.provider),
    probes: discovered?.probes && typeof discovered.probes === 'object'
      ? { ...discovered.probes }
      : null,
  };
}

export function withTimeout(promise, ms = 10000, label = 'request') {
  if (!Number.isFinite(ms) || ms <= 0) throw new Error('INVALID_TIMEOUT');
  let timer;
  return Promise.race([
    Promise.resolve(promise),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label}:TIMEOUT`)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

export async function getJson(url, { fetchImpl = globalThis.fetch, timeoutMs = 10000 } = {}) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new Error('INVALID_TIMEOUT');
  async function readResponse() {
    const response = await fetchImpl(url, {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { accept: 'application/json' },
      signal: controller?.signal,
    });
    if (!response.ok) {
      const err = new Error(`HTTP_${response.status}`);
      err.status = response.status;
      throw err;
    }
    const type = response.headers?.get?.('content-type') || '';
    if (type && !type.includes('application/json')) {
      throw new Error('NON_JSON_RESPONSE');
    }
    return response.json();
  }
  try {
    return await withTimeout(readResponse(), timeoutMs, 'REQUEST');
  } catch (error) {
    if (error?.name === 'AbortError' || error?.message === 'REQUEST:TIMEOUT') {
      controller?.abort();
      throw new Error('REQUEST_TIMEOUT');
    }
    throw error;
  }
}

/**
 * TIP-6963 first, then window.tron / window.tronLink (aligned with r548-task-runner).
 */
export async function discoverProvider({ win = globalThis, timeoutMs = 2500 } = {}) {
  if (!win) return { provider: null, source: 'NO_WINDOW' };
  let found = null;
  const handler = (event) => {
    const d = event?.detail;
    const info = d?.info;
    if (
      d?.provider
      && (
        info?.rdns === 'org.tronlink.www'
        || info?.name === 'TronLink'
        || info?.name === 'TronLink Wallet'
        || /tronlink/i.test(String(info?.name || ''))
        || d.provider?.isTronLink
      )
    ) {
      found = d.provider;
    }
  };
  try {
    win.addEventListener?.('TIP6963:announceProvider', handler);
    win.dispatchEvent?.(new Event('TIP6963:requestProvider'));
  } catch {
    /* ignore */
  }
  try {
    if (!found && timeoutMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, timeoutMs));
    }
    if (found) return { provider: found, source: 'TIP6963' };
    if (win.tron?.isTronLink) return { provider: win.tron, source: 'window.tron' };
    if (win.tronLink && (typeof win.tronLink.request === 'function' || win.tronLink.tronWeb || win.tronLink.ready)) {
      return { provider: win.tronLink, source: 'window.tronLink' };
    }
    return { provider: null, source: 'NOT_FOUND' };
  } finally {
    try { win.removeEventListener?.('TIP6963:announceProvider', handler); } catch { /* ignore */ }
  }
}

function diagnosticReason(error, fallback) {
  const message = error?.message;
  return typeof message === 'string' &&
    /^(HTTP_[1-5]\d{2}|NON_JSON_RESPONSE|REQUEST_TIMEOUT|HEALTH:TIMEOUT|PROVIDER:TIMEOUT|NO_PROVIDER)$/.test(message)
    ? message
    : fallback;
}

export async function runDiagnostics({
  healthUrl = DEFAULT_HEALTH,
  getJsonImpl = getJson,
  discoverImpl = discoverProvider,
} = {}) {
  const result = {
    time: new Date().toISOString(),
    health: { state: 'pending' },
    provider: { state: 'pending' },
  };
  await Promise.all([
    (async () => {
      try {
        const json = await withTimeout(getJsonImpl(healthUrl), 12000, 'HEALTH');
        result.health = {
          state: json?.ok === true ? 'ok' : 'invalid',
          phase: json?.phase ?? null,
          mode: json?.mode ?? null,
          prepareMode: json?.prepareMode ?? null,
          broadcastEnabled: json?.broadcastEnabled ?? null,
          signerConfigured: json?.signerConfigured ?? null,
          chainBuildConfigured: json?.chainBuildConfigured ?? null,
          PRODUCTION_E2E_SUCCESS: json?.PRODUCTION_E2E_SUCCESS === true,
        };
      } catch (e) {
        result.health = { state: 'error', reason: diagnosticReason(e, 'HEALTH_ERROR') };
      }
    })(),
    (async () => {
      try {
        const found = await withTimeout(discoverImpl(), 5000, 'PROVIDER');
        result.provider = {
          state: found?.provider ? 'found' : 'missing',
          source: found?.source ?? 'UNKNOWN',
        };
      } catch (e) {
        result.provider = { state: 'error', reason: diagnosticReason(e, 'PROVIDER_ERROR') };
      }
    })(),
  ]);
  return result;
}

export function attachDiagnostics({
  buttonId = 'r548-run-diagnostics',
  outputId = 'r548-diagnostics-output',
  doc = globalThis.document,
} = {}) {
  const button = doc.getElementById(buttonId);
  const output = doc.getElementById(outputId);
  if (!button || !output) throw new Error('DIAGNOSTICS_ELEMENTS_MISSING');
  button.addEventListener('click', async () => {
    button.disabled = true;
    output.textContent = '正在检查后端与 TronLink Provider（最多约 12 秒）…';
    try {
      output.textContent = safeSerialize(await runDiagnostics());
    } catch {
      output.textContent = '诊断失败，请重试';
    } finally {
      button.disabled = false;
    }
  });
}
