import { CAPABILITIES } from './catalog.mjs';

// Inspection reads property descriptors only: it never calls a wallet function and never triggers a getter,
// so it cannot open a wallet prompt, sign, or broadcast. Accessor-backed members are reported as present, not read.
function descriptor(target, name) {
  for (let o = target; o && o !== Object.prototype && o !== Function.prototype; o = Object.getPrototypeOf(o)) {
    let d;
    try { d = Object.getOwnPropertyDescriptor(o, name); } catch { return undefined; }
    if (d) return d;
  }
  return undefined;
}

export function listFunctions(target) {
  if (!target || (typeof target !== 'object' && typeof target !== 'function')) return [];
  const names = new Set();
  for (let o = target; o && o !== Object.prototype && o !== Function.prototype; o = Object.getPrototypeOf(o)) {
    let own;
    try { own = Object.getOwnPropertyNames(o); } catch { break; }
    for (const name of own) {
      if (name === 'constructor' || names.has(name)) continue;
      const d = descriptor(target, name);
      if (d && 'value' in d && typeof d.value === 'function') names.add(name);
    }
  }
  return [...names].sort();
}

// Walks data properties only; an accessor in the middle of a path ends the walk as "accessor".
export function probePath(root, path) {
  let current = root;
  for (const [i, name] of path.entries()) {
    if (!current || (typeof current !== 'object' && typeof current !== 'function')) return 'missing';
    const d = descriptor(current, name);
    if (!d) return 'missing';
    if (!('value' in d)) return i === path.length - 1 ? 'accessor' : 'accessor-path';
    current = d.value;
  }
  return typeof current === 'function' ? 'function' : current === undefined ? 'missing' : 'value';
}

function dataValue(target, name) {
  const d = target ? descriptor(target, name) : undefined;
  return d && 'value' in d ? d.value : undefined;
}

// tronWeb.version is the injected TronWeb library, not the wallet build (TronLink 4.11.2 injects TronWeb 6.5.1);
// TronLink does not expose its extension version to pages, so hosts fill `version` from chrome://extensions.
function walletInfo(info, provider, tronWeb) {
  const flags = provider ? Object.fromEntries(['isTronLink'].map(k => [k, dataValue(provider, k) === true])) : {};
  const text = v => typeof v === 'string' && v ? v : null;
  return {
    name:typeof info?.name === 'string' ? info.name : flags.isTronLink ? 'TronLink' : 'unknown',
    rdns:typeof info?.rdns === 'string' ? info.rdns : null,
    uuid:typeof info?.uuid === 'string' ? info.uuid : null,
    version:text(dataValue(provider, 'version')),
    tronWebVersion:text(dataValue(tronWeb, 'version')),
    flags,
  };
}

export function inspectWallet({ info, provider = null, tronWeb = null, adapter = null, source = 'unknown', now = Date.now } = {}) {
  const roots = { provider, tronWeb, adapter, 'provider-rpc':provider, legacy:null };
  const capabilities = CAPABILITIES.map(c => {
    const root = roots[c.layer];
    let detection;
    if (!root && c.layer !== 'legacy') detection = 'absent-layer';
    else if (!c.detectable) {
      // RPC methods / events need a host-run verification; only the transport is checked here.
      // Legacy postMessage needs no injected object (TronLink 4.11 still posts it to TIP-6963 pages).
      const transport = c.layer === 'provider-rpc' ? probePath(root, ['request'])
        : c.layer === 'legacy' ? 'function'
        : probePath(root, ['on']);
      detection = transport === 'function' ? 'declared' : 'missing';
    } else {
      const found = probePath(root, c.path);
      detection = found === 'function' ? 'detected' : found === 'accessor' ? 'accessor' : 'missing';
    }
    return { id:c.id, layer:c.layer, category:c.category, effect:c.effect, prompt:c.prompt, policy:c.policy, detection };
  });
  return {
    schema:1,
    inspectedAt:now(),
    source,
    wallet:walletInfo(info, provider, tronWeb),
    surfaces:{
      provider:listFunctions(provider),
      tronWeb:listFunctions(tronWeb),
      trx:listFunctions(dataValue(tronWeb, 'trx')),
      transactionBuilder:listFunctions(dataValue(tronWeb, 'transactionBuilder')),
      adapter:listFunctions(adapter),
    },
    capabilities,
    limits:'Runtime JS surface only; RPC methods, events, private protocols and wallet-internal features are not discoverable here.',
  };
}
