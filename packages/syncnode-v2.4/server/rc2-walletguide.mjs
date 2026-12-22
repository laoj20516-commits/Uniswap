const endpoint = 'https://api.web3modal.org/getWallets';
const supported = new Set(['tron:0x2b6653dc', 'tron:0xcd8690dc']);
const tronLink = Object.freeze({id: 'tronlink', name: 'TronLink', source: 'curated_entry'});

export function filterWalletGuide(data) {
  if (!Array.isArray(data)) throw new Error('invalid WalletGuide response');
  const output = [tronLink];
  const ids = new Set(['tronlink']);
  const names = new Set(['tronlink']);
  for (const wallet of data) {
    const name = typeof wallet?.name === 'string' ? wallet.name.trim() : '';
    const nameKey = name.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!/^[\p{L}\p{N} .()+_-]{1,60}$/u.test(name) || !nameKey ||
        typeof wallet.id !== 'string' || !/^[a-z0-9_-]{1,100}$/i.test(wallet.id) ||
        !Array.isArray(wallet.chains) || !wallet.chains.some(chain => supported.has(chain)) ||
        wallet.supports_wc === false || names.has(nameKey) || ids.has(wallet.id.toLowerCase())) continue;
    names.add(nameKey);
    ids.add(wallet.id.toLowerCase());
    const chains = [...new Set(wallet.chains.filter(chain => supported.has(chain)))];
    output.push({id:wallet.id, name, source:'walletguide', chains});
  }
  return output;
}

export function createWalletGuide(projectId, {fetcher = fetch, now = Date.now} = {}) {
  const configured = /^[a-f\d]{32}$/i.test(projectId ?? '');
  let cached, refreshedAt, pending;
  return async () => {
    if (!configured) return {status:'disabled', wallets:[tronLink]};
    if (cached && now() - refreshedAt < 300_000) return {status:'cached', wallets:cached};
    pending ??= Promise.resolve().then(async () => {
      try {
        const url = new URL(endpoint);
        url.search = new URLSearchParams({projectId, st:'appkit', sv:'html-tron-2.5.0',
          chains:[...supported].join(','), page:'1', entries:'40'}).toString();
        const response = await fetcher(url, {signal:AbortSignal.timeout(3500), redirect:'error'});
        if (!response.ok) throw new Error('WalletGuide request failed');
        cached = filterWalletGuide((await response.json()).data);
        refreshedAt = now();
        return {status:'live', wallets:cached};
      } catch {
        return cached && now() - refreshedAt <= 3600_000
          ? {status:'stale', wallets:cached} : {status:'unavailable', wallets:[tronLink]};
      } finally { pending = undefined; }
    });
    return pending;
  };
}

