import { isBase58CheckAddress } from '../r565/gate.mjs';

import { networks } from '../../server/network-registry.mjs';

const approvedChains = Object.values(networks).map(network => network.caip2);
const decimalChains = new Map(approvedChains.map(chain => ['tron:' + Number(chain.split(':')[1]), chain]));

export function normalizeTronSessionChain(value) {
  if (typeof value !== 'string') return null;
  const name = value.toLowerCase();
  return approvedChains.includes(name) ? name : decimalChains.get(name) || null;
}

function list(input) {
  if (!Array.isArray(input) || input.length > 64 || input.some(item =>
    typeof item !== 'string' || !/^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(item))) return null;
  return [...new Set(input)].sort();
}

export function readTronScopes(namespaces) {
  if (!namespaces || typeof namespaces !== 'object' || Array.isArray(namespaces)) return null;
  const entries = Object.entries(namespaces);
  if (!entries.length || entries.length > 8) return null;
  const scopes = new Map();
  for (const [key, namespace] of entries) {
    const scopedChain = key === 'tron' ? null : normalizeTronSessionChain(key);
    if (key !== 'tron' && !scopedChain) return null;
    if (!namespace || !Array.isArray(namespace.accounts) || namespace.accounts.length > 64) return null;
    const methods = list(namespace.methods ?? []);
    const events = list(namespace.events ?? []);
    if (!methods || !events) return null;
    const chains = namespace.chains === undefined ? null :
      Array.isArray(namespace.chains) && namespace.chains.length <= 8 ? namespace.chains.map(normalizeTronSessionChain) : [null];
    if (chains?.some(chain => !chain || (scopedChain && chain !== scopedChain))) return null;
    for (const account of namespace.accounts) {
      if (typeof account !== 'string') return null;
      const parts = account.split(':');
      const chain = normalizeTronSessionChain(parts.slice(0, 2).join(':'));
      const address = parts[2];
      if (parts.length !== 3 || !chain || (scopedChain && chain !== scopedChain)
          || (chains && !chains.includes(chain)) || !isBase58CheckAddress(address)) return null;
      const identifier = chain + ':' + address;
      const previous = scopes.get(identifier);
      scopes.set(identifier, {chain, address,
        methods: [...new Set([...(previous?.methods ?? []), ...methods])].sort(),
        events: [...new Set([...(previous?.events ?? []), ...events])].sort()});
    }
  }
  return [...scopes.values()];
}

export function inspectSession(session, {chain, address, now = Date.now()} = {}) {
  if (!Number.isSafeInteger(session?.expiry) || session.expiry <= Math.floor(now / 1000)) {
    return {valid:false, reason:'SESSION_INVALID_OR_EXPIRED'};
  }
  const selectedChain = normalizeTronSessionChain(chain);
  const scopes = readTronScopes(session.namespaces);
  if (!scopes) return {valid:false, reason:'NAMESPACE_INVALID'};
  const scope = scopes.find(item => item.chain === selectedChain && (!address || item.address === address));
  if (!scope) return {valid:false, reason:'ACCOUNT_CHAIN_MISMATCH'};
  return {valid:true, scope, scopes, expiry:session.expiry};
}

