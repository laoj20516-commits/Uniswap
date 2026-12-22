import {setTimeout as delay} from 'node:timers/promises';
const deployed = 'https://syncnode.tail99c1b6.ts.net:8443';
const explorer = 'https://api.web3modal.org/getWallets';
const networks = new Set(['tron:0x2b6653dc', 'tron:0xcd8690dc']);

export function createIntegration({fetcher = fetch, now = Date.now, projectId = process.env.SYNCNODE_WALLETGUIDE_PROJECT_ID, sleep = delay} = {}) {
  async function request(url, json = true) {
    for (let attempt = 0; ; attempt++) {
      let response;
      try {
        response = await fetcher(url, {redirect: 'error', signal: AbortSignal.timeout(3000)});
        if (!response.ok) {
          await response.body?.cancel();
          throw Object.assign(Error('Upstream unavailable'), {status: response.status});
        }
        if (json) return await response.json();
        await response.body?.cancel();
        return true;
      } catch (error) {
        const retryable = [429, 502, 503, 504].includes(error.status) ||
          error.name === 'TimeoutError' || error.cause?.code === 'EAI_AGAIN';
        if (!retryable || attempt === 1) throw error;
        const header = response?.headers.get('Retry-After');
        const seconds = header == null ? NaN : Number(header);
        const wait = Number.isFinite(seconds) ? seconds * 1000 : header ? Date.parse(header) - now() : 300;
        if (wait > 1000) throw error;
        await sleep(Number.isFinite(wait) ? Math.max(300, wait) : 300);
      }
    }
  }

  function cached(read, ttl, maxAge) {
    let previous;
    let nextAttempt = -Infinity;
    let pending;
    let failures = 0;
    function snapshot() {
      if (previous?.data && now() - previous.checkedAt >= maxAge) {
        return {status: 'expired', data: null, checkedAt: previous.checkedAt};
      }
      return previous;
    }
    return () => {
      if (pending) return pending;
      if (previous && now() < nextAttempt) return Promise.resolve(snapshot());
      pending = Promise.resolve().then(read).then(result => {
        failures = 0;
        nextAttempt = now() + ttl;
        previous = result;
      }).catch(error => {
        failures++;
        const code = error.cause?.code || error.name;
        const failure = Number.isInteger(error.status) ? 'HTTP_' + error.status
          : ['EAI_AGAIN', 'ENOTFOUND', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'TimeoutError'].includes(code) ? code : 'UPSTREAM_ERROR';
        nextAttempt = now() + Math.min(ttl, 1000 * 2 ** Math.min(failures - 1, 6));
        previous = previous?.data ? {...previous, status: 'stale', failure} : {status: 'unavailable', data: null, failure};
      }).then(snapshot).finally(() => { pending = null; });
      return pending;
    };
  }

  const directory = cached(async () => {
    let id = projectId;
    if (!id) id = (await request(deployed + '/api/walletconnect/config')).projectId;
    if (typeof id !== 'string' || !/^[\da-f]{32}$/i.test(id)) throw Error('Project configuration unavailable');
    const url = new URL(explorer);
    url.search = new URLSearchParams({projectId: id, st: 'appkit', sv: 'html-tron-2.5.0',
      chains: [...networks].join(','), page: '1', entries: '40'});
    const {data} = await request(url);
    if (!Array.isArray(data)) throw Error('Invalid wallet catalogue');
    const seen = new Set();
    const wallets = [];
    for (const row of data.slice(0, 40)) {
      const name = typeof row?.name === 'string' ? row.name.trim() : '';
      const key = name.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
      if (!/^[\p{L}\p{N} .()+_-]{1,60}$/u.test(name) || seen.has(key) ||
          row.supports_wc === false || !Array.isArray(row.chains)) continue;
      const chains = [...new Set(row.chains.filter(chain => networks.has(chain)))];
      if (!chains.length) continue;
      seen.add(key);
      wallets.push({name, chains, source: 'WalletGuide', compatibility: 'TEST_NOT_VERIFIED'});
    }
    return {status: 'live', data: wallets, checkedAt: now()};
  }, 60_000, 300_000);

  const syncnode = cached(async () => {
    const [, workflow, config] = await Promise.all([
      request(deployed + '/pwa/', false),
      request(deployed + '/api/status'),
      request(deployed + '/api/walletconnect/config'),
    ]);
    if (workflow.version !== '2.5' || typeof workflow.broadcastEnabled !== 'boolean' ||
        typeof config.enabled !== 'boolean') throw Error('Upstream response invalid');
    return {status: 'live', checkedAt: now(), data: {
      relayPageAvailable: true, workflowVersion: workflow.version,
      broadcastEnabled: workflow.broadcastEnabled, walletConnectConfigured: config.enabled,
    }};
  }, 10_000, 30_000);
  const session = cached(async () => {
    const {unified} = await request(deployed + '/api/v25/desktop-pipeline');
    if (typeof unified?.sessionSync !== 'boolean' ||
        !['IDLE', 'PAIRING', 'CONNECTED'].includes(unified.v24Relay) ||
        !['IDLE', 'WAITING_OWNER_SESSION', 'OWNER_SESSION', 'CONNECTED'].includes(unified.v25Workflow)) {
      throw Error('Invalid upstream session status');
    }
    return {status: 'live', checkedAt: now(), data: {
      synchronized: unified.sessionSync, relay: unified.v24Relay, workflow: unified.v25Workflow,
    }};
  }, 5000, 15_000);
  return {directory, syncnode, session};
}
