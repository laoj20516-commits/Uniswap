/**
 * R5.48 authorize task store + evidence (broadcast gated).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { createPhoneBindings } from './phone-bindings.mjs';
import {
  DEFAULT_OWNER,
  deepLink,
  evidenceSkeleton,
  planRecord,
  validateCallback,
  validateUnsigned,
  checkUsdtPolicy,
} from './core.mjs';
import { writeWalletConnectionArtifact, writeOwnerSignatureArtifact } from '../r564/wallet-connection-artifact.mjs';
import { hexAddress } from '../../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import { openWalletEvidenceQueue } from './wallet-evidence-queue.mjs';

let connectionWrites = Promise.resolve();
let pendingConnectionWrites = 0;
let acceptingConnectionWrites = true;
let durableConnectionWrites;

export function startDurableWalletConnectionWrites(file) {
  if (durableConnectionWrites) throw new Error('Wallet evidence queue already initialized');
  durableConnectionWrites = openWalletEvidenceQueue(file, runConnectionWorker);
}

export function drainWalletConnectionWrites() {
  acceptingConnectionWrites = false;
  return durableConnectionWrites?.close() ?? connectionWrites;
}

function runConnectionWorker(input) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../r564/wallet-connection-worker.mjs', import.meta.url), {
      workerData: input,
    });
    worker.once('message', ({ written, error }) => {
      if (error) reject(Object.assign(new Error(error.message), { code: error.code }));
      else resolve(written);
    });
    worker.once('error', reject);
    worker.once('exit', code => reject(new Error('Wallet connection evidence worker exited (' + code + ')')));
  });
}

function writeConnectionOffThread(input) {
  if (!acceptingConnectionWrites || pendingConnectionWrites >= 8) {
    throw Object.assign(new Error('Wallet connection evidence queue is unavailable'), { code: 'EVIDENCE_BUSY' });
  }
  pendingConnectionWrites++;
  const write = connectionWrites.then(() => runConnectionWorker(input)).finally(() => { pendingConnectionWrites--; });
  connectionWrites = write.catch(() => {});
  return write;
}

export function defaultR548StorePath() {
  return process.env.SYNCNODE_R548_STORE
    || path.join(
      process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'),
      'SyncNode',
      'v25',
      'r548-authorize-tasks.json',
    );
}

function loadStore(storePath) {
  try {
    return JSON.parse(fs.readFileSync(storePath, 'utf8'));
  } catch {
    return { tasks: {} };
  }
}

function saveStore(storePath, data) {
  fs.mkdirSync(path.dirname(storePath), { recursive: true });
  fs.writeFileSync(storePath, `${JSON.stringify(data, null, 2)}\n`);
}

export function createR548Service(opts = {}) {
  const storePath = opts.storePath || defaultR548StorePath();
  const origin = opts.origin || process.env.PUBLIC_ORIGIN || process.env.DEVICE_WEBAUTHN_ORIGIN || '';
  const broadcastEnabled = opts.broadcastEnabled === true || process.env.SYNCNODE_R548_BROADCAST === '1';
  const pinnedOwner = opts.pinnedOwnerBase58
    || process.env.DEVICE_APPROVAL_OWNER
    || process.env.R545_OWNER_BASE58
    || DEFAULT_OWNER;
  const signerAddress = opts.signerAddress
    || process.env.SYNCNODE_SIGNER_BASE58
    || process.env.R536_SIGNER_BASE58
    || null;
  const autoBindOwner = opts.autoBindOwner === true;
  const phoneBindings = createPhoneBindings({ signer: signerAddress });
  function recordWalletConnection({ address, bindingId = null, chainId = '0xcd8690dc', source } = {}) {
    const writeArtifact = opts.writeWalletConnectionArtifact || writeWalletConnectionArtifact;
    return writeArtifact({ address, bindingId, chainId, ...(source ? { source } : {}) });
  }

  function recordWalletConnectionFromHttp({ address, bindingId = null, chainId = '0xcd8690dc', source } = {}) {
    const input = { address, bindingId, chainId, source };
    if (durableConnectionWrites && !opts.writeWalletConnectionArtifact) {
      if (typeof address !== 'string' || !address.startsWith('T') || !hexAddress(address)) {
        throw Object.assign(new Error('INVALID_ADDRESS'), { code: 'INVALID_ADDRESS' });
      }
      if ([bindingId, chainId, source].some(value => value != null && (typeof value !== 'string' || value.length > 256))) {
        throw Object.assign(new Error('INVALID_EVIDENCE_FIELDS'), { code: 'INVALID_EVIDENCE_FIELDS' });
      }
      return durableConnectionWrites.submit(input);
    }
    if (opts.writeWalletConnectionArtifact || process.platform !== 'win32') return recordWalletConnection(input);
    return writeConnectionOffThread(input);
  }

  function bindPhone(body, { waitForEvidence = false } = {}) {
    if (!autoBindOwner) throw Object.assign(new Error('AUTO_BIND_DISABLED'), { code: 'AUTO_BIND_DISABLED' });
    const binding = phoneBindings.bind(body);
    // Attributed TronLink provider callback artifact for R5.64 evidence (never from vision).
    try {
      const input = {
        address: binding.ownerBase58,
        bindingId: binding.bindingId,
        chainId: body?.chainId || '0xcd8690dc',
      };
      if (waitForEvidence) {
        return Promise.resolve(recordWalletConnectionFromHttp(input)).then(() => binding, () => binding);
      }
      recordWalletConnection(input);
    } catch {
      /* artifact write is best-effort; bind success is independent */
    }
    return binding;
  }

  /**
   * Promote a routing binding only after V2.5 Owner session proof for the same address.
   * @param {{ bindingId: string, address: string, authorization?: string }} body
   */
  function markOwnerSessionVerified(body = {}) {
    const { bindingId, address, authorization } = body;
    if (!bindingId || !address) {
      throw Object.assign(new Error('BINDING_AND_ADDRESS_REQUIRED'), { code: 'BINDING_AND_ADDRESS_REQUIRED' });
    }
    const token = typeof authorization === 'string'
      ? authorization.match(/^Bearer\s+([A-Za-z0-9_-]{43})$/)?.[1]
      : null;
    if (!token) {
      throw Object.assign(new Error('OWNER_SESSION_REQUIRED'), { code: 'OWNER_SESSION_REQUIRED' });
    }
    if (typeof opts.verifySessionToken !== 'function') {
      throw Object.assign(new Error('OWNER_SESSION_VERIFIER_UNAVAILABLE'), { code: 'OWNER_SESSION_VERIFIER_UNAVAILABLE' });
    }
    const session = opts.verifySessionToken(token);
    if (!session?.owner) {
      throw Object.assign(new Error('OWNER_SESSION_REJECTED'), { code: 'OWNER_SESSION_REJECTED' });
    }
    // session.owner is hex41 from V2.5; binding address is Base58.
    if (hexAddress(session.owner) !== hexAddress(address)) {
      throw Object.assign(new Error('OWNER_SESSION_MISMATCH'), { code: 'OWNER_SESSION_MISMATCH' });
    }
    return phoneBindings.markOwnershipVerified({ bindingId, address });
  }
  /** Optional: async (ownerBase58) => account permissions snapshot */
  const fetchAccount = opts.fetchAccount || null;
  /** Optional: async ({ owner, signer, plan, account }) => unsigned tx */
  const buildUnsignedTx = opts.buildUnsignedTx || null;
  /** Optional: async ({ owner, signer }) => { tx, plan, skipValidateAgainstCorePlan } — V2.5 Nile adapters */
  const prepareFromChain = opts.prepareFromChain || null;
  /** Optional: async (ownerBase58) => chain Active#3 / Signer S readiness */
  const readChainStatus = opts.readChainStatus || null;

  function getTask(id) {
    const all = loadStore(storePath);
    return all.tasks?.[id] || null;
  }

  function putTask(task) {
    const all = loadStore(storePath);
    all.tasks = all.tasks || {};
    all.tasks[task.actionId] = task;
    all.updatedAt = new Date().toISOString();
    saveStore(storePath, all);
    return task;
  }

  function health() {
    return {
      ok: true,
      phase: 'R5.48',
      mode: broadcastEnabled ? 'BROADCAST_ARMED' : 'SIGNATURE_ADAPTER_PROBE',
      broadcastEnabled: Boolean(broadcastEnabled),
      v3KeystoreHandoff: false,
      owner: autoBindOwner ? null : pinnedOwner,
      bindingMode: autoBindOwner ? 'CONNECTED_PHONE_ACCOUNT' : 'PINNED_OWNER',
      signerConfigured: Boolean(signerAddress),
      ownerSignatureVerificationConfigured: typeof opts.verifySignedOwner === 'function',
      chainBuildConfigured: Boolean(prepareFromChain || (fetchAccount && buildUnsignedTx)),
      prepareMode: prepareFromChain ? 'V25_TRON_ADAPTERS' : (fetchAccount && buildUnsignedTx ? 'NILE_TRONWEB' : 'MANUAL_TX'),
      PRODUCTION_E2E_SUCCESS: false,
      note: 'TronLink callback ≠ Nile SUCCESS; Active#3 and Signer S USDT still require chain evidence',
    };
  }

  function createPlan({ account, signer, ownerAddress } = {}) {
    const owner = ownerAddress || pinnedOwner;
    const s = signer || signerAddress;
    if (!s) {
      const err = new Error('Signer S address required (SYNCNODE_SIGNER_BASE58)');
      err.code = 'SIGNER_REQUIRED';
      throw err;
    }
    if (!account?.owner_permission) {
      const err = new Error('Account permission snapshot required');
      err.code = 'ACCOUNT_REQUIRED';
      throw err;
    }
    return planRecord({ ...account, ownerAddress: owner }, s, { ownerAddress: owner });
  }

  async function startAuthorize(body = {}, phoneBinding = null) {
    if (opts.requireOwnerVerification && typeof opts.verifySignedOwner !== 'function') {
      throw Object.assign(new Error('OWNER_VERIFIER_UNAVAILABLE'), { code: 'OWNER_VERIFIER_UNAVAILABLE' });
    }
    const owner = body.owner || pinnedOwner;
    if (owner !== (phoneBinding?.owner || pinnedOwner)) {
      const err = new Error('Owner mismatch with pinned wallet A');
      err.code = 'OWNER_MISMATCH';
      throw err;
    }

    let plan = null;
    let tx = body.tx || null;
    let skipValidate = false;
    let ownerValidationContext = null;

    if (!tx && prepareFromChain) {
      const built = await prepareFromChain({
        owner,
        signer: body.signer || signerAddress,
      });
      tx = built.tx;
      plan = built.plan;
      skipValidate = built.skipValidateAgainstCorePlan === true;
      ownerValidationContext = built.ownerValidationContext || null;
    } else {
      let account = body.account || null;
      if (!account && fetchAccount) {
        account = await fetchAccount(owner);
      }
      plan = createPlan({
        account,
        signer: body.signer || signerAddress,
        ownerAddress: owner,
      });
      if (!tx && buildUnsignedTx) {
        tx = await buildUnsignedTx({
          owner,
          signer: plan.signer,
          plan,
          account,
        });
      }
    }

    if (opts.requireOwnerVerification && !ownerValidationContext) {
      throw Object.assign(new Error('OWNER_VALIDATION_CONTEXT_REQUIRED'), { code: 'OWNER_VALIDATION_CONTEXT_REQUIRED' });
    }
    if (!tx?.txID || !plan?.planHash) {
      const err = new Error('Unsigned AccountPermissionUpdate tx required (provide tx or configure prepareFromChain / Nile build)');
      err.code = 'TX_REQUIRED';
      throw err;
    }

    const ownerHex = body.ownerHex
      || tx.raw_data?.contract?.[0]?.parameter?.value?.owner_address
      || null;
    if (ownerHex && !skipValidate) {
      validateUnsigned(tx, ownerHex, plan);
    }

    if (!origin.startsWith('https://')) {
      const err = new Error('PUBLIC_ORIGIN / DEVICE_WEBAUTHN_ORIGIN must be https for DeepLink');
      err.code = 'HTTPS_REQUIRED';
      throw err;
    }

    const actionId = randomUUID();
    const link = deepLink({ origin, actionId, tx, owner });
    const evidence = evidenceSkeleton({ actionId, planHash: plan.planHash, txid: tx.txID });
    const task = {
      actionId,
      status: 'AWAITING_TRONLINK',
      createdAt: Date.now(),
      owner,
      signer: plan.signer,
      ...(phoneBinding ? { phoneBindingId: phoneBinding.bindingId } : {}),
      planHash: plan.planHash,
      plan,
      txid: tx.txID,
      unsignedTx: tx,
      ownerValidationContext,
      deepLink: link,
      evidence,
      broadcastEnabled: Boolean(broadcastEnabled),
    };
    putTask(task);
    return {
      accepted: true,
      actionId,
      status: task.status,
      planHash: plan.planHash,
      plan,
      txid: tx.txID,
      tx,
      deepLink: link,
      broadcastEnabled: Boolean(broadcastEnabled),
      evidence,
      holderRisks: [
        'TronLink must show AccountPermissionUpdate and Owner must confirm',
        'SyncNode password is NOT TronLink wallet password',
        'Callback alone is not Nile SUCCESS',
        'Use tronWeb.trx.sign only — do not sendRawTransaction in probe mode',
      ],
    };
  }

  function handleCallback(payload = {}) {
    const task = getTask(payload.actionId);
    if (!task) {
      const err = new Error('UNKNOWN_ACTION');
      err.code = 'UNKNOWN_ACTION';
      throw err;
    }
    if (Date.now() - task.createdAt > 600000) {
      const err = new Error('EXPIRED');
      err.code = 'EXPIRED';
      throw err;
    }
    validateCallback(payload, payload.actionId, task.txid);
    task.status = 'CALLBACK_REPORTED';
    task.evidence = {
      ...task.evidence,
      tronlinkCallbackAccepted: true,
      ownerSignatureVerified: false,
      chainSuccess: false,
      note: 'Callback accepted. Independently query Nile before claiming SUCCESS. Wallet may have broadcast already — do not blindly rebroadcast.',
    };
    putTask(task);
    return {
      ok: true,
      status: task.status,
      actionId: task.actionId,
      txid: task.txid,
      evidence: task.evidence,
      next: [
        'Query Nile gettransactioninfobyid / gettransactionbyid',
        'Confirm receipt SUCCESS',
        'Read back active_permission id=3',
        'Only then arm Signer S USDT policy',
      ],
    };
  }

  function status(actionId) {
    const task = getTask(actionId);
    if (!task) {
      const err = new Error('NOT_FOUND');
      err.code = 'NOT_FOUND';
      throw err;
    }
    return {
      actionId: task.actionId,
      status: task.status,
      txid: task.txid,
      planHash: task.planHash,
      evidence: task.evidence,
      broadcastEnabled: task.broadcastEnabled,
      PRODUCTION_E2E_SUCCESS: false,
    };
  }

  function previewPolicy(body, policy) {
    checkUsdtPolicy(body, policy);
    return { ok: true, permissionId: 3, note: 'Policy preview only — no broadcast' };
  }

  async function chainStatus(ownerAddress) {
    const owner = ownerAddress || (autoBindOwner ? null : pinnedOwner);
    if (!owner) {
      const err = new Error('WALLET_A_UNBOUND');
      err.code = 'WALLET_A_UNBOUND';
      throw err;
    }
    if (!readChainStatus) {
      return {
        ok: true,
        owner,
        signerS: signerAddress,
        active3: null,
        permissionId: null,
        action: null,
        ready: false,
        autoTradeArmed: false,
        chainStatusConfigured: false,
        broadcastEnabled: Boolean(broadcastEnabled),
        PRODUCTION_E2E_SUCCESS: false,
        note: 'readChainStatus not wired — V2.5 services.readAccount required',
      };
    }
    const st = await readChainStatus(owner);
    const active3 = st.active3 === true || st.action === 'REUSE';
    const signerS = st.signer || signerAddress;
    // R5.66: presence of Active #3 alone is not activation proof. Optional bound evidence
    // (txid + planHash) must match before autoTradeArmed when requireActivationProof is set.
    let activation = null;
    let autoTradeArmed = active3 && Boolean(signerS) && !st.signerHasOtherAuthority;
    if (opts.requireActivationProof === true) {
      autoTradeArmed = false;
      const bound = st.activationProof || opts.activationProof || null;
      if (bound && active3) {
        try {
          const { assertSignerActivationProof } = await import('../r565/signer-activation.mjs');
          activation = assertSignerActivationProof(
            {
              ready: true,
              network: 'nile',
              permissionId: st.permissionId ?? 3,
              chainActive3: true,
              reuse: st.action === 'REUSE',
              ...bound,
            },
            {
              account: st.owner || owner,
              signer: signerS,
              planHash: bound.planHash,
              permissionId: 3,
            },
          );
          autoTradeArmed = activation.activated === true && !st.signerHasOtherAuthority;
        } catch (e) {
          activation = { activated: false, code: e.code || 'ACTIVATION_PROOF_REJECTED', message: e.message };
          autoTradeArmed = false;
        }
      }
    }
    return {
      ok: true,
      owner: st.owner || owner,
      signerS,
      active3,
      permissionId: st.permissionId ?? (active3 ? 3 : null),
      action: st.action || null,
      ready: st.ready === true,
      reason: st.reason || null,
      signerHasOtherAuthority: Boolean(st.signerHasOtherAuthority),
      autoTradeArmed,
      activation,
      requireActivationProof: opts.requireActivationProof === true,
      chainStatusConfigured: true,
      broadcastEnabled: Boolean(broadcastEnabled),
      v3KeystoreHandoff: false,
      PRODUCTION_E2E_SUCCESS: false,
      note: active3
        ? (autoTradeArmed
          ? 'Active #3 + activation proof accepted; Signer S may execute when policy + broadcast arms allow.'
          : (opts.requireActivationProof
            ? 'Active #3 on Nile but Signer S not armed — bind txid/account/signer/planHash activation proof.'
            : 'Active #3 present on Nile. Signer S may execute approved USDT when policy + broadcast arms allow.'))
        : 'Active #3 not present — complete Owner sign of AccountPermissionUpdate first.',
    };
  }

  function walletA() {
    return {
      ...(autoBindOwner ? { bindingMode: 'CONNECTED_PHONE_ACCOUNT' } : { bindingMode: 'PINNED_OWNER' }),
      ok: Boolean(pinnedOwner),
      ownerBase58: autoBindOwner ? null : (pinnedOwner || null),
      display: autoBindOwner ? '连接手机钱包后自动绑定本次账户' : pinnedOwner
        ? (pinnedOwner.length > 12 ? `${pinnedOwner.slice(0, 8)}…${pinnedOwner.slice(-6)}` : pinnedOwner)
        : null,
      signerConfigured: Boolean(signerAddress),
      chainBuildConfigured: Boolean(prepareFromChain || (fetchAccount && buildUnsignedTx)),
      prepareMode: prepareFromChain ? 'V25_TRON_ADAPTERS' : (fetchAccount && buildUnsignedTx ? 'NILE_TRONWEB' : 'MANUAL_TX'),
      broadcastEnabled: Boolean(broadcastEnabled),
      v3KeystoreHandoff: false,
      PRODUCTION_E2E_SUCCESS: false,
    };
  }

  /**
   * In-TronLink DApp path: connect address must be wallet A; build/plan via Nile hooks or supplied body.
   */
  async function prepareInDapp(body = {}) {
    const address = body.address || body.owner || pinnedOwner;
    const binding = autoBindOwner ? phoneBindings.resolve(body.bindingId, address) : null;
    if (!address || address !== (binding?.owner || pinnedOwner)) {
      const err = new Error('Connected address must equal pinned wallet A');
      err.code = 'WALLET_A_MISMATCH';
      throw err;
    }
    const out = await startAuthorize({
      owner: address,
      account: binding ? undefined : body.account,
      tx: binding ? undefined : body.tx,
      ownerHex: binding ? undefined : body.ownerHex,
      signer: binding ? signerAddress : (body.signer || signerAddress),
    }, binding);
    if (!out.tx?.txID) {
      const err = new Error('Unsigned tx missing from prepare');
      err.code = 'TX_REQUIRED';
      throw err;
    }
    return {
      ...out,
      entry: 'IN_DAPP_PROVIDER',
      broadcastEnabled: Boolean(broadcastEnabled),
      note: 'Sign with tronWeb.trx.sign only; do not call sendRawTransaction unless broadcast arm is on',
    };
  }

  /**
   * Accept signed AccountPermissionUpdate from in-dapp runner. Never auto-broadcasts.
   */
  function acceptSignedTx(payload = {}) {
    const task = getTask(payload.actionId);
    if (!task) {
      const err = new Error('UNKNOWN_ACTION');
      err.code = 'UNKNOWN_ACTION';
      throw err;
    }
    if (Date.now() - task.createdAt > 600000) {
      const err = new Error('EXPIRED');
      err.code = 'EXPIRED';
      throw err;
    }
    const address = payload.address;
    if (task.phoneBindingId) {
      if (payload.bindingId !== task.phoneBindingId) throw Object.assign(new Error('BINDING_MISMATCH'), { code: 'BINDING_MISMATCH' });
      phoneBindings.resolve(task.phoneBindingId, address);
    }
    if (address && address !== task.owner) {
      const err = new Error('WALLET_A_MISMATCH');
      err.code = 'WALLET_A_MISMATCH';
      throw err;
    }
    const signedTx = payload.signedTx;
    if (!signedTx?.txID || signedTx.txID !== task.txid) {
      const err = new Error('TXID_MISMATCH');
      err.code = 'TXID_MISMATCH';
      throw err;
    }
    if (!Array.isArray(signedTx.signature) || signedTx.signature.length < 1) {
      const err = new Error('SIGNATURE_MISSING');
      err.code = 'SIGNATURE_MISSING';
      throw err;
    }
    if (payload.broadcastAttempted === true) {
      const err = new Error('Client must not broadcast during probe; set SYNCNODE_R548_BROADCAST=1 only on Windows');
      err.code = 'BROADCAST_FORBIDDEN_FROM_CLIENT';
      throw err;
    }

    const commit = (ownerVerified) => {
    // Recheck after asynchronous node validation: a switched/expired binding cannot commit.
    if (Date.now() - task.createdAt > 600000) throw Object.assign(new Error('EXPIRED'), { code: 'EXPIRED' });
    if (task.phoneBindingId) phoneBindings.resolve(task.phoneBindingId, address);
    task.status = ownerVerified ? 'OWNER_SIGNATURE_VERIFIED' : 'SIGNATURE_RECEIVED';
    task.signedTx = {
      txID: signedTx.txID,
      signature: signedTx.signature,
      raw_data_hex: signedTx.raw_data_hex || null,
      signMethod: payload.signMethod || 'tronWeb.trx.sign',
    };
    task.evidence = {
      ...task.evidence,
      tronlinkCallbackAccepted: true,
      signatureReceived: true,
      ownerSignatureVerified: ownerVerified,
      chainSuccess: false,
      note: ownerVerified ? 'Production adapter verified Owner signatures and unchanged permission transaction; not broadcast or chain SUCCESS.'
        : 'Signed tx stored but not independently verified. Broadcast remains gated.',
    };
    if (ownerVerified) {
      const record = opts.writeOwnerSignatureArtifact || writeOwnerSignatureArtifact;
      task.evidence.ownerSignatureEvidenceFile = record({ task }).file;
    }
    putTask(task);

    return {
      ok: true,
      status: task.status,
      actionId: task.actionId,
      txid: task.txid,
      broadcastEnabled: Boolean(broadcastEnabled),
      broadcastPerformed: false,
      evidence: task.evidence,
      PRODUCTION_E2E_SUCCESS: false,
      next: [
        ownerVerified ? 'Owner signature verified by production adapter' : 'Verify signature meets Owner threshold (server-side)',
        'Broadcast only if SYNCNODE_R548_BROADCAST=1',
        'Query Nile SUCCESS + Active #3 readback',
        'Then arm Signer S USDT policy',
      ],
    };
    };
    if (opts.verifySignedOwner) {
      return (async () => {
        if (!task.ownerValidationContext) throw Object.assign(new Error('OWNER_VALIDATION_CONTEXT_REQUIRED'), { code: 'OWNER_VALIDATION_CONTEXT_REQUIRED' });
        const verified = await opts.verifySignedOwner({ context: task.ownerValidationContext, signedTx });
        if (!verified || verified.txID !== task.txid) throw Object.assign(new Error('OWNER_SIGNATURE_VERIFICATION_FAILED'), { code: 'OWNER_SIGNATURE_VERIFICATION_FAILED' });
        return commit(true);
      })();
    }
    if (opts.requireOwnerVerification) throw Object.assign(new Error('OWNER_VERIFIER_UNAVAILABLE'), { code: 'OWNER_VERIFIER_UNAVAILABLE' });
    return commit(false);
  }

  return {
    health,
    walletA,
    bindPhone,
    markOwnerSessionVerified,
    recordWalletConnection,
    recordWalletConnectionFromHttp,
    chainStatus,
    createPlan,
    startAuthorize,
    prepareInDapp,
    acceptSignedTx,
    handleCallback,
    status,
    previewPolicy,
    storePath,
  };
}
