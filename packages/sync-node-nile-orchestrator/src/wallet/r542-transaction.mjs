/**
 * R5.42 daily one-click transaction gate.
 * Fail-closed: no TronWeb broadcast, no SignPort call, unless host injects production adapters
 * AND authorization.dailyModeAllowed() is true.
 */
export class R542TransactionEngine {
  #auth;
  #adapter;
  #signAndBroadcast;
  #verifyApproval;
  #audit;
  #clock;

  constructor({
    authorization,
    adapter = null,
    signAndBroadcast = null,
    verifyApproval = null,
    audit = async () => {},
    clock = () => Date.now(),
  } = {}) {
    if (!authorization || typeof authorization.dailyModeAllowed !== 'function') {
      throw Error('R542AuthorizationEngine required');
    }
    this.#auth = authorization;
    this.#adapter = adapter;
    this.#signAndBroadcast = signAndBroadcast;
    this.#verifyApproval = verifyApproval;
    this.#audit = audit;
    this.#clock = clock;
  }

  prepare(plan) {
    if (!plan || typeof plan !== 'object') throw Error('plan required');
    if (plan.network && plan.network !== 'nile') throw Error('Only Nile plans accepted');
    return Object.freeze({
      ...plan,
      preparedAt: this.#clock(),
      dailyModeAllowed: this.#auth.dailyModeAllowed(),
    });
  }

  async confirmAndExecute({ plan, approval }) {
    const prepared = this.prepare(plan);
    if (!prepared.dailyModeAllowed) {
      throw Error('DAILY_MODE_BLOCKED: complete R5.42 first-run production gates before one-click execute');
    }
    if (typeof this.#verifyApproval !== 'function' || typeof this.#signAndBroadcast !== 'function') {
      throw Error('PRODUCTION_ADAPTERS_REQUIRED: inject verifyApproval + signAndBroadcast (DeviceApproval + Independent Signer)');
    }
    if (this.#adapter && this.#adapter.realSignatureVerified !== true) {
      throw Error('REAL_SIGNATURE_UNVERIFIED: refuse execute while wallet evidence realSignatureVerified=false');
    }
    const ok = await this.#verifyApproval({ plan: prepared, approval });
    if (ok !== true) throw Error('APPROVAL_NOT_VERIFIED');
    let result;
    try {
      result = await this.#signAndBroadcast(prepared);
    } catch (e) {
      await this.#audit({ status: 'ERROR', plan: prepared, error: String(e?.message ?? e) });
      throw e;
    }
    if (!['SUCCESS', 'PENDING', 'FAILED'].includes(result?.status)) {
      throw Error('INVALID_EXECUTION_RESULT');
    }
    const record = Object.freeze({
      status: result.status,
      txID: result.txID ?? null,
      receipt: result.receipt ?? null,
      at: this.#clock(),
    });
    await this.#audit({ ...record, plan: prepared });
    return record;
  }
}
