import { readTronWebNetwork, readAdapterNetwork, assertNile } from './network.mjs';

// Both signers expose only {context, sign}: the NileFlow wallet contract. They deliberately have no broadcast,
// message-signing or multiSign entry points; NileFlow re-validates the returned transaction and recovers the signer.
const fail = message => { throw Error(message); };

export class ProviderSigner {
  static requirements = Object.freeze({ 'sign.transaction':'tronWeb.trx.sign' });
  #source;
  // Accepts an injected TronWeb (window.tronWeb) or a TIP-1193 provider whose tronWeb appears after connect.
  constructor(source) { this.#source = source; }
  #tronWeb() {
    const s = this.#source;
    const t = s && typeof s.request === 'function' ? s.tronWeb : s;
    return t && typeof t === 'object' ? t : fail('TronLink unavailable, locked or unauthorized');
  }
  async context() {
    const t = this.#tronWeb();
    if (t.ready === false || typeof t.defaultAddress?.hex !== 'string') fail('TronLink unavailable, locked or unauthorized');
    const net = assertNile(await readTronWebNetwork(t));
    return { account:t.defaultAddress.hex, network:'nile', chainId:net.chainId, fullNode:net.fullNode, solidityNode:net.solidityNode };
  }
  async sign(tx) {
    await this.context();
    const t = this.#tronWeb();
    if (typeof t.trx?.sign !== 'function') fail('Wallet cannot sign transactions');
    return t.trx.sign(tx);
  }
}

export class AdapterSigner {
  static requirements = Object.freeze({ 'sign.transaction':'adapter.signTransaction' });
  #adapter;
  constructor(adapter) { this.#adapter = adapter; }
  async context() {
    const a = this.#adapter;
    if (!a?.connected || typeof a.address !== 'string') fail('Wallet adapter not connected');
    const net = assertNile(await readAdapterNetwork(a));
    return { account:a.address, network:'nile', chainId:net.chainId, fullNode:net.fullNode, solidityNode:net.solidityNode };
  }
  async sign(tx) {
    await this.context();
    if (typeof this.#adapter.signTransaction !== 'function') fail('Wallet adapter cannot sign transactions');
    return this.#adapter.signTransaction(tx);
  }
}
