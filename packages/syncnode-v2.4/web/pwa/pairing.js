function exactHttpsOrigin(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.origin !== value || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

// Matches iOS PairingQR: {origin,code} or {origin,code,workflowOrigin} (R5.33-A Funnel deposit).
export function parsePairingQr(text, pageOrigin) {
  let parsed;
  try { parsed = JSON.parse(text); } catch { throw Error('无法识别的配对二维码'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw Error('无法识别的配对二维码');
  const keys = new Set(Object.keys(parsed));
  const allowed = keys.size === 2
    ? keys.has('code') && keys.has('origin')
    : keys.size === 3 && keys.has('code') && keys.has('origin') && keys.has('workflowOrigin');
  if (!allowed) throw Error('无法识别的配对二维码');
  if (parsed.origin !== pageOrigin) throw Error('二维码里的中继地址不是当前页面');
  if (!/^[A-Za-z0-9_-]{43}$/.test(parsed.code)) throw Error('无法识别的配对二维码');
  if (!exactHttpsOrigin(parsed.origin)) throw Error('无法识别的配对二维码');
  const out = { origin: parsed.origin, code: parsed.code };
  if (keys.has('workflowOrigin')) {
    if (typeof parsed.workflowOrigin !== 'string' || !exactHttpsOrigin(parsed.workflowOrigin)) {
      throw Error('无法识别的配对二维码');
    }
    out.workflowOrigin = parsed.workflowOrigin;
  }
  return out;
}

export function acceptPairingScan(text, pageOrigin) {
  try {
    return { stop: true, pairing: parsePairingQr(text, pageOrigin) };
  } catch (error) {
    if (error.message === '二维码里的中继地址不是当前页面') return { stop: true, error };
    return { stop: false };
  }
}
