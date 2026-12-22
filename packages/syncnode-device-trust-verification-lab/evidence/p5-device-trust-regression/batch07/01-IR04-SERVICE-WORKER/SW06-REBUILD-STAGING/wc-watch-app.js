/**
 * Keep Safari open. Auto ensure-active (print-url analogue) then jump to wc-nile.
 * Mirrors onboarding autoFetchPairingQr — phone triggers server createPair when idle.
 */
const POLL_MS = 1200;
const ENSURE_RETRY_MS = 2_500;
const params = new URLSearchParams(location.search);

function resolveWorkflowOrigin() {
  const fromQuery = params.get('workflowOrigin');
  if (typeof fromQuery === 'string' && fromQuery.trim()) {
    try { return new URL(fromQuery.trim()).origin; } catch { /* fall */ }
  }
  return location.origin;
}

const workflowOrigin = resolveWorkflowOrigin();
const statusEl = document.getElementById('status');
let lastPairId = null;
let ensureInFlight = false;
let missCount = 0;

function setStatus(text) {
  if (statusEl) statusEl.textContent = text;
}

async function ensureActive() {
  if (ensureInFlight) return null;
  ensureInFlight = true;
  try {
    const res = await fetch(`${workflowOrigin}/api/walletconnect/ensure-active`, {
      method: 'POST',
      cache: 'no-store',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: '{}',
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 429) {
      const wait = Number(data.retryAfterMs) || ENSURE_RETRY_MS;
      setStatus(`自动出码冷却 ${Math.ceil(wait / 1000)}s…`);
      await new Promise((r) => setTimeout(r, wait));
      return null;
    }
    if (!res.ok) {
      setStatus(`ensure-active 失败：${data.detail || data.error || res.status}`);
      return null;
    }
    return data;
  } catch (e) {
    setStatus(`ensure-active 出错：${e?.message || e}`);
    return null;
  } finally {
    ensureInFlight = false;
  }
}

async function tick() {
  try {
    const res = await fetch(`${workflowOrigin}/api/walletconnect/phone-handoff`, {
      cache: 'no-store',
      headers: { accept: 'application/json' },
    });
    if (res.status === 404) {
      missCount += 1;
      setStatus(`守望中…（尚无 handoff，自动出码中 ${missCount}）`);
      // First miss or every ~3 polls → ensure (cooldown handled server-side).
      if (missCount === 1 || missCount % 3 === 0) {
        const ensured = await ensureActive();
        if (ensured?.phoneHref) {
          if (ensured.pairId && ensured.pairId === lastPairId) return;
          lastPairId = ensured.pairId || ensured.phoneHref;
          setStatus('已自动出码，打开 wc-nile…');
          location.assign(ensured.phoneHref);
        }
      }
      return;
    }
    missCount = 0;
    const data = await res.json();
    if (!data?.phoneHref || typeof data.phoneHref !== 'string') return;
    if (data.pairId && data.pairId === lastPairId) return;
    lastPairId = data.pairId || data.phoneHref;
    setStatus('收到 handoff，正在打开 wc-nile…');
    location.assign(data.phoneHref);
  } catch (e) {
    setStatus(`守望出错：${e?.message || e}`);
  }
}

setStatus(`守望 ${workflowOrigin} …（将自动 ensure-active）`);
void tick();
setInterval(() => { void tick(); }, POLL_MS);
