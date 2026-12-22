const REFUSED = Object.freeze({
  'sign.multisig':'Multisig signing unsupported in v1 (NileFlow requires a single-key owner)',
  'sign.message':'Message signing is verify-only and never routed: it is not a transaction confirmation',
  'broadcast':'REAL_BROADCAST_DISABLED: wallets are never asked to broadcast',
});

// Picks a registered signer for a capability and hands NileFlow a plain {context, sign} wallet.
// Routing is refused unless the registry shows the signer's underlying wallet function as detected/verified on Nile.
export class SignerRouter {
  #registry; #signers = new Map();
  constructor({ registry }) {
    if (!registry || typeof registry.supports !== 'function') throw Error('Capability registry required');
    this.#registry = registry;
  }
  register(key, signer) {
    if (!key.endsWith('/nile')) throw Error('Only Nile registry entries can sign');
    if (typeof signer?.context !== 'function' || typeof signer.sign !== 'function' || !signer.constructor?.requirements) throw Error('Unsupported signer');
    if (this.#signers.has(key)) throw Error('Signer already registered for this wallet');
    this.#signers.set(key, signer);
  }
  unregister(key) { this.#signers.delete(key); }
  route(key, need = 'sign.transaction') {
    if (REFUSED[need]) throw Error(REFUSED[need]);
    const signer = this.#signers.get(key);
    if (!signer) throw Error('No signer registered for this wallet');
    const requirement = signer.constructor.requirements[need];
    if (!requirement) throw Error(`Signer cannot provide ${need}`);
    if (!this.#registry.supports(key, requirement)) throw Error(`Wallet capability ${requirement} is ${this.#registry.status(key, requirement)}`);
    return Object.freeze({ context:() => signer.context(), sign:tx => signer.sign(tx) });
  }
}
