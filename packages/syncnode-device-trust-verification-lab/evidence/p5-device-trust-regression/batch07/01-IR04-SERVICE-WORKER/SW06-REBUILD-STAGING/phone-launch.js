/** A homepage click carries one launch into TronLink; reload/back never resumes it. */
export function consumePhoneLaunch({ href, storage, replaceUrl, now = Date.now() }) {
  const url = new URL(href);
  const id = url.searchParams.get('launch');
  const timestamp = Number(url.searchParams.get('started'));
  const requested = url.searchParams.get('autorun') === '1';
  url.searchParams.delete('autorun');
  url.searchParams.delete('launch');
  url.searchParams.delete('started');
  replaceUrl(url.href);
  if (!requested || !/^[a-f0-9-]{36}$/i.test(id || '') || !Number.isFinite(timestamp)
    || timestamp > now + 30000 || now - timestamp > 300000) return false;
  try {
    const key = `syncnode-phone-launch:${id}`;
    if (storage.getItem(key)) return false;
    storage.setItem(key, 'consumed');
    return true;
  } catch { return false; }
}
