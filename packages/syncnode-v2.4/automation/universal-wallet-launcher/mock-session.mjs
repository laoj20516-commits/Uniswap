import {simulate} from './core.mjs';

const chains = Object.freeze({Mainnet: 'tron:0x2b6653dc', Nile: 'tron:0xcd8690dc'});

export async function inspectMockSession(wallet, network, adapter) {
  simulate('opened', wallet, network);
  const chain = chains[network];
  const approved = await adapter.connect({optionalNamespaces: {tron: {chains: [chain], methods: [], events: []}}});
  const scope = approved?.namespaces?.tron;
  const accounts = scope?.accounts;
  const valid = Array.isArray(accounts) && accounts.some(account =>
    typeof account === 'string' && account.startsWith(chain + ':') && account.split(':').length === 3 &&
    /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(account.split(':')[2]));
  if (!valid || !Array.isArray(scope.methods) || scope.methods.length !== 0 ||
      !Array.isArray(scope.events) || scope.events.length !== 0) {
    return {mode: 'SIMULATION_ONLY', outcome: 'REJECTED_SCOPE'};
  }
  return {mode: 'SIMULATION_ONLY', outcome: 'APPROVED_FIXTURE', chain};
}
