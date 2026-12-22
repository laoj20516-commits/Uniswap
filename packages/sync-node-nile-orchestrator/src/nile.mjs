import { NILE_GENESIS, NILE_ORIGIN, check, address } from './policy.mjs';

// A fixed-origin, allowlisted read/build client. No generic endpoint passthrough or broadcast escape hatch.
export class NileNode {
  #fetch;
  constructor({ fetchImpl = globalThis.fetch } = {}) { this.#fetch = fetchImpl; }
  async #post(route, body) {
    const res = await this.#fetch(`${NILE_ORIGIN}/${route}`, {method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(body), signal:AbortSignal.timeout(10000), redirect:'error'});
    check(res.ok, `Nile HTTP ${res.status}`);
    const result = await res.json(); check(!result.Error && !result.error, 'Nile RPC error'); return result;
  }
  async identity() {
    const genesis = await this.#post('walletsolidity/getblockbynum', {num:0});
    check(genesis.blockID === NILE_GENESIS, 'Wrong Nile genesis'); return genesis.blockID;
  }
  async nodeVersion() {
    const info = await this.#post('wallet/getnodeinfo', {});
    return info.configNodeInfo?.codeVersion ?? null;
  }
  account(owner) { return this.#post('wallet/getaccount', {address:address(owner), visible:false}); }
  solidAccount(owner) { return this.#post('walletsolidity/getaccount', {address:address(owner), visible:false}); }
  async feeQuote() {
    const reply = await this.#post('wallet/getchainparameters', {});
    const fee = reply.chainParameter?.find(p => p.key === 'getUpdateAccountPermissionFee')?.value;
    check(Number.isSafeInteger(fee) && fee >= 0, 'Permission fee unavailable');
    return { permissionUpdateFeeSun:fee, additionalBandwidthAndMultisigFees:'not estimated; wallet/resource review required' };
  }
  build(type, value) {
    const endpoint = {TransferContract:'wallet/createtransaction', AccountPermissionUpdateContract:'wallet/accountpermissionupdate'}[type];
    check(endpoint, 'Unsupported transaction');
    return this.#post(endpoint, {...value, visible:false});
  }
  transaction(id) { return this.#post('walletsolidity/gettransactionbyid', {value:id}); }
  receipt(id) { return this.#post('walletsolidity/gettransactioninfobyid', {value:id}); }
  solidHead() { return this.#post('walletsolidity/getnowblock', {}); }
  broadcast() { throw Error('REAL_BROADCAST_DISABLED: this package cannot submit real transactions'); }
}

// Wallet network is identified by genesis, not hostname; see src/wallet/network.mjs.
export { ProviderSigner as TronLinkSigner } from './wallet/signers.mjs';
