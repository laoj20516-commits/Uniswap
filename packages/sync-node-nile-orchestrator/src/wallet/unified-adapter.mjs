import { ProviderSigner, AdapterSigner } from './signers.mjs';
import { SignerRouter } from './router.mjs';
import { PINNED_PROBE } from './pinned-evidence.mjs';

/**
 * Unified wallet surface for SyncNode R5.42.
 * Uses existing ProviderSigner + CapabilityRegistry + SignerRouter — does not invent an adapter layer
 * when evidence shows adapter.* as absent-layer.
 */
export class UnifiedWalletAdapter {
  #registry;
  #entryKey;
  #source = null;
  #router;
  #realSignatureVerified;
  #account = null;

  constructor({ registry, entryKey = PINNED_PROBE.registryKey, realSignatureVerified = false } = {}) {
    if (!registry || typeof registry.supports !== 'function') throw Error('Capability registry required');
    if (!registry.get(entryKey)) throw Error(`Registry entry missing: ${entryKey}`);
    this.#registry = registry;
    this.#entryKey = entryKey;
    this.#realSignatureVerified = realSignatureVerified === true;
    this.#router = new SignerRouter({ registry });
  }

  get entryKey() { return this.#entryKey; }
  get realSignatureVerified() { return this.#realSignatureVerified; }
  get account() { return this.#account; }

  capabilityStatus(id) { return this.#registry.status(this.#entryKey, id); }
  supports(id) { return this.#registry.supports(this.#entryKey, id); }

  /** Prefer injected TronWeb / TIP-1193 provider. Adapter path refused when absent-layer. */
  bindSource(source, { preferAdapter = false } = {}) {
    if (preferAdapter) {
      const st = this.capabilityStatus('adapter.signTransaction');
      if (st === 'absent-layer' || st === 'missing' || st === 'unknown') {
        throw Error('ADAPTER_LAYER_ABSENT: pinned evidence has no adapter.signTransaction; use provider/tronWeb');
      }
      const signer = new AdapterSigner(source);
      this.#router.unregister(this.#entryKey);
      this.#router.register(this.#entryKey, signer);
      this.#source = { kind: 'adapter', source };
      return this;
    }
    if (!this.supports('tronWeb.trx.sign')) {
      throw Error(`SIGN_NOT_USABLE: tronWeb.trx.sign is ${this.capabilityStatus('tronWeb.trx.sign')}`);
    }
    const signer = new ProviderSigner(source);
    this.#router.unregister(this.#entryKey);
    this.#router.register(this.#entryKey, signer);
    this.#source = { kind: 'provider', source };
    return this;
  }

  async connectAccounts({ request } = {}) {
    if (this.capabilityStatus('rpc.eth_requestAccounts') === 'unknown') {
      throw Error('eth_requestAccounts not in registry');
    }
    const req = request ?? (typeof this.#source?.source?.request === 'function'
      ? (args) => this.#source.source.request(args)
      : null);
    if (typeof req !== 'function') throw Error('Provider request() required for connect');
    const accounts = await req({ method: 'eth_requestAccounts' });
    if (!Array.isArray(accounts) || typeof accounts[0] !== 'string' || !accounts[0]) {
      throw Error('eth_requestAccounts returned no account');
    }
    this.#account = accounts[0];
    return Object.freeze({ accounts: Object.freeze([...accounts]), account: this.#account });
  }

  assertOwnerA({ ownerBase58 = PINNED_PROBE.ownerBase58 } = {}) {
    if (!this.#account) throw Error('No connected account');
    if (this.#account !== ownerBase58) {
      throw Error(`OWNER_MISMATCH: connected ${this.#account} !== pinned ${ownerBase58}`);
    }
    return true;
  }

  /**
   * Route a NileFlow-compatible {context,sign} wallet.
   * Refuses to claim production-verified signing when evidence.realSignatureVerified is false
   * unless allowUnverifiedSignProbe is explicitly true (lab only).
   */
  routeTransactionSigner({ allowUnverifiedSignProbe = false } = {}) {
    if (!this.#realSignatureVerified && !allowUnverifiedSignProbe) {
      throw Error('REAL_SIGNATURE_UNVERIFIED: pinned evidence has realSignatureVerified=false; refuse production route');
    }
    return this.#router.route(this.#entryKey, 'sign.transaction');
  }

  snapshot() {
    return Object.freeze({
      entryKey: this.#entryKey,
      account: this.#account,
      sourceKind: this.#source?.kind ?? null,
      realSignatureVerified: this.#realSignatureVerified,
      signStatus: this.capabilityStatus('tronWeb.trx.sign'),
      adapterSignStatus: this.capabilityStatus('adapter.signTransaction'),
      connectVerified: this.capabilityStatus('rpc.eth_requestAccounts') === 'verified',
      genesisReadVerified: this.capabilityStatus('tronWeb.trx.getBlockByNumber') === 'verified',
    });
  }
}
