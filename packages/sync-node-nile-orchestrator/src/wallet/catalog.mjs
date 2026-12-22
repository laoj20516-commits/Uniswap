// Declared public wallet surface (TronLink docs, TronWeb 6, @tronweb3/tronwallet-abstract-adapter 1.3).
// Runtime inspection can only confirm JS functions; RPC methods and events stay "declared" until a host test verifies them.
//
// effect:  what invoking it does on-chain / in the wallet.
// prompt:  the wallet itself asks the user (SyncNode cannot see or forge that gesture).
// policy:  what SyncNode permits — read/build: free; connect/network: user-initiated only;
//          sign-transaction: only through NileFlow.sign with a proposal-bound confirmation;
//          verify-only: fixed evidence orchestration (EVIDENCE confirmation), never routed to NileFlow;
//          unsupported-v1: multiSign uses that same evidence orchestration; NileFlow v1 does not route it;
//          blocked: never invoked by SyncNode (broadcast).

const cap = (id, layer, category, effect, prompt, policy, path, extra = {}) =>
  Object.freeze({ id, layer, category, effect, prompt, policy, path:Object.freeze(path), detectable:true, ...extra });
const rpc = (id, category, effect, policy) =>
  Object.freeze({ id, layer:'provider-rpc', category, effect, prompt:true, policy, path:Object.freeze(['request']), detectable:false, method:id.slice('rpc.'.length) });
const event = (id, layer, name) =>
  Object.freeze({ id, layer, category:'event', effect:'none', prompt:false, policy:'read', path:Object.freeze([]), detectable:false, event:name });

export const CAPABILITIES = Object.freeze([
  // TIP-1193 provider (window.tron / TIP-6963 announced provider)
  cap('provider.request', 'provider', 'connection', 'none', false, 'read', ['request']),
  cap('provider.on', 'provider', 'event', 'none', false, 'read', ['on']),
  cap('provider.removeListener', 'provider', 'event', 'none', false, 'read', ['removeListener']),
  rpc('rpc.eth_requestAccounts', 'connection', 'connect', 'user-initiated'),
  rpc('rpc.wallet_switchEthereumChain', 'network', 'network-change', 'user-initiated'),
  rpc('rpc.wallet_watchAsset', 'asset', 'asset', 'verify-only'),
  event('event.provider.accountsChanged', 'provider', 'accountsChanged'),
  event('event.provider.chainChanged', 'provider', 'chainChanged'),
  event('event.provider.connect', 'provider', 'connect'),
  event('event.provider.disconnect', 'provider', 'disconnect'),
  // Legacy desktop TronLink window.postMessage actions
  event('event.legacy.setAccount', 'legacy', 'setAccount'),
  event('event.legacy.accountsChanged', 'legacy', 'accountsChanged'),
  event('event.legacy.setNode', 'legacy', 'setNode'),
  event('event.legacy.connect', 'legacy', 'connect'),
  event('event.legacy.disconnect', 'legacy', 'disconnect'),

  // Injected TronWeb — reads
  cap('tronWeb.trx.getAccount', 'tronWeb', 'account', 'read', false, 'read', ['trx','getAccount']),
  cap('tronWeb.trx.getBalance', 'tronWeb', 'balance', 'read', false, 'read', ['trx','getBalance']),
  cap('tronWeb.trx.getAccountResources', 'tronWeb', 'resource', 'read', false, 'read', ['trx','getAccountResources']),
  cap('tronWeb.trx.getBlockByNumber', 'tronWeb', 'network', 'read', false, 'read', ['trx','getBlockByNumber']),
  cap('tronWeb.trx.getTransaction', 'tronWeb', 'transaction', 'read', false, 'read', ['trx','getTransaction']),
  cap('tronWeb.trx.getTransactionInfo', 'tronWeb', 'transaction', 'read', false, 'read', ['trx','getTransactionInfo']),
  cap('tronWeb.trx.getChainParameters', 'tronWeb', 'network', 'read', false, 'read', ['trx','getChainParameters']),
  cap('tronWeb.contract', 'tronWeb', 'contract', 'read', false, 'read', ['contract'], { note:'TRC20 balanceOf etc.; state-changing .send() is a broadcast' }),
  // Injected TronWeb — unsigned builders (SyncNode builds through NileNode; listed for completeness)
  cap('tronWeb.transactionBuilder.sendTrx', 'tronWeb', 'transaction', 'build', false, 'build', ['transactionBuilder','sendTrx']),
  cap('tronWeb.transactionBuilder.triggerSmartContract', 'tronWeb', 'contract', 'build', false, 'build', ['transactionBuilder','triggerSmartContract']),
  cap('tronWeb.transactionBuilder.updateAccountPermissions', 'tronWeb', 'permission', 'build', false, 'build', ['transactionBuilder','updateAccountPermissions'],
    { note:'Builds AccountPermissionUpdateContract; the change only happens after the owner signs and it is broadcast' }),
  cap('tronWeb.transactionBuilder.freezeBalanceV2', 'tronWeb', 'resource', 'build', false, 'build', ['transactionBuilder','freezeBalanceV2'],
    { note:'Resource proposal only: preview, then RESOURCE-SIGN, then sign. No broadcast in that proposal.' }),
  cap('tronWeb.transactionBuilder.unfreezeBalanceV2', 'tronWeb', 'resource', 'build', false, 'build', ['transactionBuilder','unfreezeBalanceV2'],
    { note:'Resource proposal only: preview, then RESOURCE-SIGN, then sign. No broadcast in that proposal.' }),
  cap('tronWeb.transactionBuilder.delegateResource', 'tronWeb', 'resource', 'build', false, 'build', ['transactionBuilder','delegateResource'],
    { note:'Resource proposal only: preview, then RESOURCE-SIGN, then sign. No broadcast in that proposal.' }),
  cap('tronWeb.transactionBuilder.undelegateResource', 'tronWeb', 'resource', 'build', false, 'build', ['transactionBuilder','undelegateResource'],
    { note:'Resource proposal only: preview, then RESOURCE-SIGN, then sign. No broadcast in that proposal.' }),
  // Injected TronWeb — signing / broadcast
  cap('tronWeb.trx.sign', 'tronWeb', 'sign', 'sign-transaction', true, 'flow-gated', ['trx','sign']),
  cap('tronWeb.trx.multiSign', 'tronWeb', 'multisig', 'sign-transaction', true, 'unsupported-v1', ['trx','multiSign'],
    { note:'Fixed evidence orchestration. Confirmation is EVIDENCE multisign plus the preview txID. Never routed.' }),
  cap('tronWeb.trx.signMessageV2', 'tronWeb', 'sign', 'sign-message', true, 'verify-only', ['trx','signMessageV2'],
    { note:'Fixed evidence orchestration. Confirmation is EVIDENCE message plus the payload digest. Never routed.' }),
  cap('tronWeb.trx.signTypedData', 'tronWeb', 'sign', 'sign-message', true, 'verify-only', ['trx','_signTypedData'],
    { note:'TIP-712 fixed evidence orchestration. Confirmation is EVIDENCE typed-data plus the payload digest. Never routed.' }),
  cap('tronWeb.trx.sendRawTransaction', 'tronWeb', 'broadcast', 'broadcast', false, 'blocked', ['trx','sendRawTransaction']),
  cap('tronWeb.trx.sendTransaction', 'tronWeb', 'broadcast', 'broadcast', true, 'blocked', ['trx','sendTransaction']),

  // TronWallet Adapter (AdapterProps + AddonAdapter)
  cap('adapter.connect', 'adapter', 'connection', 'connect', true, 'user-initiated', ['connect']),
  cap('adapter.disconnect', 'adapter', 'connection', 'none', false, 'read', ['disconnect']),
  cap('adapter.network', 'adapter', 'network', 'read', false, 'read', ['network']),
  cap('adapter.switchChain', 'adapter', 'network', 'network-change', true, 'user-initiated', ['switchChain']),
  cap('adapter.signTransaction', 'adapter', 'sign', 'sign-transaction', true, 'flow-gated', ['signTransaction']),
  cap('adapter.multiSign', 'adapter', 'multisig', 'sign-transaction', true, 'unsupported-v1', ['multiSign'],
    { note:'Fixed evidence orchestration, separate from tronWeb.trx.multiSign. Never routed.' }),
  cap('adapter.signMessage', 'adapter', 'sign', 'sign-message', true, 'verify-only', ['signMessage'],
    { note:'Fixed evidence orchestration, separate from tronWeb.trx.signMessageV2. Never routed.' }),
  cap('adapter.signTypedData', 'adapter', 'sign', 'sign-message', true, 'verify-only', ['signTypedData'],
    { note:'TIP-712 fixed evidence orchestration, separate from tronWeb.trx.signTypedData. Never routed.' }),
  cap('adapter.on', 'adapter', 'event', 'none', false, 'read', ['on']),
  event('event.adapter.connect', 'adapter', 'connect'),
  event('event.adapter.disconnect', 'adapter', 'disconnect'),
  event('event.adapter.accountsChanged', 'adapter', 'accountsChanged'),
  event('event.adapter.chainChanged', 'adapter', 'chainChanged'),
  event('event.adapter.stateChanged', 'adapter', 'stateChanged'),
]);

const byId = new Map(CAPABILITIES.map(c => [c.id, c]));
export function capability(id) {
  const c = byId.get(id);
  if (!c) throw Error(`Unknown capability ${id}`);
  return c;
}
