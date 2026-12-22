// Normalizes provider (TIP-1193), adapter and legacy TronLink postMessage events into one stream.
// Events only inform the UI: NileFlow re-reads wallet context before and after every signature regardless.
const PROVIDER_EVENTS = ['accountsChanged', 'chainChanged', 'connect', 'disconnect'];
const ADAPTER_EVENTS = ['accountsChanged', 'chainChanged', 'connect', 'disconnect', 'stateChanged'];
const LEGACY_ACTIONS = new Set(['setAccount', 'accountsChanged', 'setNode', 'connect', 'disconnect']);

function normalize(source, type, payload) {
  const e = { source, type };
  if (type === 'accountsChanged' || type === 'setAccount' || type === 'connect') {
    const address = Array.isArray(payload) ? payload[0] : typeof payload === 'string' ? payload : payload?.address;
    if (typeof address === 'string') e.address = address;
  }
  if (type === 'chainChanged' || (source === 'provider' && type === 'connect')) {
    if (typeof payload?.chainId === 'string') e.chainId = payload.chainId.toLowerCase();
  }
  if (type === 'setNode') e.nodeChanged = true;
  if (type === 'stateChanged' && typeof payload === 'string') e.state = payload;
  return e;
}

export function subscribeWalletEvents({ provider = null, adapter = null, window: win = null } = {}, handler) {
  if (typeof handler !== 'function') throw Error('Event handler required');
  const undo = [];
  const emit = (source, type) => payload => {
    try { handler(normalize(source, type, payload)); } catch { /* a faulty UI handler must not break wallet listeners */ }
  };
  if (typeof provider?.on === 'function' && typeof provider.removeListener === 'function') {
    for (const type of PROVIDER_EVENTS) {
      const fn = emit('provider', type); provider.on(type, fn); undo.push(() => provider.removeListener(type, fn));
    }
  }
  if (typeof adapter?.on === 'function' && typeof adapter.off === 'function') {
    for (const type of ADAPTER_EVENTS) {
      const fn = emit('adapter', type); adapter.on(type, fn); undo.push(() => adapter.off(type, fn));
    }
  }
  if (typeof win?.addEventListener === 'function') {
    const onMessage = event => {
      // Legacy TronLink posts from the content script into the page itself.
      if (event.source !== win || event.data?.isTronLink !== true) return;
      const action = event.data.message?.action;
      if (LEGACY_ACTIONS.has(action)) emit('legacy', action)(event.data.message.data);
    };
    win.addEventListener('message', onMessage); undo.push(() => win.removeEventListener('message', onMessage));
  }
  let active = true;
  return () => { if (!active) return; active = false; for (const fn of undo.splice(0)) fn(); };
}
