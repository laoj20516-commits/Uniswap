export const TIP6963_ANNOUNCE = 'TIP6963:announceProvider';
export const TIP6963_REQUEST = 'TIP6963:requestProvider';

const isProvider = p => p && typeof p === 'object' && typeof p.request === 'function';
const tronWebOf = p => (p && typeof p.tronWeb === 'object' && p.tronWeb) || null;

// TIP-6963 first; legacy globals only for wallets that did not announce. Discovery never requests accounts.
export function discoverTronWallets({ window: win = globalThis.window, timeoutMs = 300, signal } = {}) {
  if (!win || typeof win.addEventListener !== 'function') return Promise.resolve([]);
  return new Promise(resolve => {
    const found = new Map();
    const onAnnounce = event => {
      const d = event?.detail;
      if (!isProvider(d?.provider) || typeof d.info?.uuid !== 'string' || typeof d.info?.name !== 'string' || found.has(d.info.uuid)) return;
      found.set(d.info.uuid, { info:{ uuid:d.info.uuid, name:d.info.name, icon:typeof d.info.icon === 'string' ? d.info.icon : null, rdns:typeof d.info.rdns === 'string' ? d.info.rdns : null },
        provider:d.provider, tronWeb:tronWebOf(d.provider), source:'tip6963' });
    };
    let timer = null;
    const finish = () => {
      if (timer === null) return;
      clearTimeout(timer); timer = null;
      win.removeEventListener(TIP6963_ANNOUNCE, onAnnounce);
      signal?.removeEventListener?.('abort', finish);
      const out = [...found.values()];
      const announced = new Set(out.map(w => w.provider));
      if (isProvider(win.tron) && !announced.has(win.tron)) out.push({ info:{ uuid:'legacy:window.tron', name:win.tron.isTronLink ? 'TronLink' : 'unknown', icon:null, rdns:null }, provider:win.tron, tronWeb:tronWebOf(win.tron), source:'window.tron' });
      else if (isProvider(win.tronLink) && !out.length) out.push({ info:{ uuid:'legacy:window.tronLink', name:'TronLink', icon:null, rdns:null }, provider:win.tronLink, tronWeb:tronWebOf(win.tronLink), source:'window.tronLink' });
      if (!out.length && win.tronWeb && typeof win.tronWeb === 'object') out.push({ info:{ uuid:'legacy:window.tronWeb', name:'unknown', icon:null, rdns:null }, provider:null, tronWeb:win.tronWeb, source:'window.tronWeb' });
      resolve(out);
    };
    win.addEventListener(TIP6963_ANNOUNCE, onAnnounce);
    timer = setTimeout(finish, timeoutMs);
    if (signal?.aborted) { finish(); return; }
    signal?.addEventListener?.('abort', finish);
    win.dispatchEvent(new (win.Event ?? Event)(TIP6963_REQUEST));
  });
}
