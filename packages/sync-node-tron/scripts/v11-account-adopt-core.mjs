// Pure helpers for explicitly adopting the reviewed SyncAccount v1.1 instance into the Nile passkey server
// working state. Legacy nile-account-manifest / TF2GG state is archived, never silently overwritten.
// Live chain checks use caller-supplied temporary ACC/AF/factory handles so a failed adopt never mutates
// the server's working factory pins.
import { AGENT_BIND } from './agent-bind-core.mjs';

export const V11_ADOPT_PINNED_ACCOUNT = AGENT_BIND.controller;
export const V11_ADOPT_PINNED_SIGNER = AGENT_BIND.signerId;

/**
 * Preconditions for adopting the v11 instance as the §8b working account.
 * Does not touch the filesystem or the chain — callers verify live code separately.
 */
export function assertV11AdoptPins({
  instance,
  factoryManifest,
  primary,
  expectedAccount = V11_ADOPT_PINNED_ACCOUNT,
  expectedSignerId = V11_ADOPT_PINNED_SIGNER,
  expectedOrigin = null,
}) {
  if (instance?.kind !== 'syncnode-account-v11-instance') throw Error('instance kind must be syncnode-account-v11-instance');
  if (instance?.network !== 'nile') throw Error('instance network must be nile');
  if (instance?.base58?.account !== expectedAccount) {
    throw Error(`instance account must be ${expectedAccount}, got ${instance?.base58?.account}`);
  }
  if (typeof instance?.provenance?.createTxID !== 'string' || instance.provenance.createTxID.length !== 64) {
    throw Error('instance must have an established createTxID');
  }
  const passkeys = instance?.configVerified?.passkeys;
  if (!Array.isArray(passkeys) || passkeys.length !== 1) throw Error('instance must record exactly one Passkey');
  if (String(passkeys[0].signerId).toLowerCase() !== expectedSignerId.toLowerCase()) {
    throw Error(`instance signerId must be ${expectedSignerId}`);
  }
  const origins = passkeys[0].origins;
  if (!Array.isArray(origins) || origins.length !== 1 || typeof origins[0] !== 'string' || !origins[0]) {
    throw Error('instance must record exactly one WebAuthn origin');
  }
  if (expectedOrigin != null && origins[0] !== expectedOrigin) {
    throw Error(`instance origin must be ${expectedOrigin}, got ${origins[0]}`);
  }
  if (!factoryManifest?.base58?.factory || !factoryManifest?.hex41?.factory) {
    throw Error('v11 factory manifest missing factory addresses');
  }
  if (!factoryManifest?.base58?.implementation || !factoryManifest?.hex41?.implementation) {
    throw Error('v11 factory manifest missing implementation addresses');
  }
  if (!factoryManifest?.runtimeHashes?.factory || !factoryManifest?.runtimeHashes?.implementation) {
    throw Error('v11 factory manifest missing runtimeHashes for factory and implementation');
  }
  const factoryBase58 = factoryManifest.base58.factory;
  if (instance.base58?.factory && instance.base58.factory !== factoryBase58) {
    throw Error('instance factory differs from v11 factory manifest');
  }
  if (instance.hex41?.factory && instance.hex41.factory !== factoryManifest.hex41.factory) {
    throw Error('instance factory hex41 differs from v11 factory manifest');
  }
  if (!primary || primary.role !== 'primary-windows-hello') throw Error('primary Windows Hello Passkey registration required');
  if (String(primary.signerId).toLowerCase() !== expectedSignerId.toLowerCase()) {
    throw Error(`registered primary signerId must be ${expectedSignerId}`);
  }
  if (primary.credentialId !== passkeys[0].credentialId) {
    throw Error('registration credentialId does not match the instance Passkey');
  }
  if (String(primary.qx).toLowerCase() !== String(passkeys[0].qx).toLowerCase()
    || String(primary.qy).toLowerCase() !== String(passkeys[0].qy).toLowerCase()) {
    throw Error('registration public key does not match the instance Passkey');
  }
  if (typeof primary.provedAt !== 'string' || !Number.isFinite(Date.parse(primary.provedAt))) {
    throw Error('primary Passkey must have completed UV prove');
  }
  return {
    accountBase58: expectedAccount,
    accountHex41: instance.hex41.account,
    factoryBase58,
    factoryHex41: factoryManifest.hex41?.factory ?? instance.hex41?.factory,
    implementationBase58: factoryManifest.base58.implementation,
    implementationHex41: factoryManifest.hex41?.implementation,
    factoryRuntimeHash: String(factoryManifest.runtimeHashes.factory).toLowerCase(),
    implementationRuntimeHash: String(factoryManifest.runtimeHashes.implementation).toLowerCase(),
    signerId: expectedSignerId,
    credentialId: primary.credentialId,
    qx: primary.qx,
    qy: primary.qy,
    origin: origins[0],
    createTxID: instance.provenance.createTxID,
  };
}

/**
 * Live Nile checks for adopt. Uses temporary ACC/AF and address pins only — must not mutate server globals.
 * Throws on the first mismatch. Idempotent re-adopt must call this every time.
 */
export async function verifyV11AdoptOnChain({
  chain,
  ACC,
  AF,
  pins,
  expectedRpIdHash,
  expectedOriginHash,
  implementationSlot,
  signerKindP256,
  toEvmFn,
  registryCheck = null,
}) {
  const factoryCode = await chain.runtimeHash(pins.factoryHex41);
  if (String(factoryCode ?? '').toLowerCase() !== pins.factoryRuntimeHash) {
    throw Error(`v11 factory runtime hash mismatch: got ${factoryCode}, want ${pins.factoryRuntimeHash}`);
  }
  const implCode = await chain.runtimeHash(pins.implementationHex41);
  if (String(implCode ?? '').toLowerCase() !== pins.implementationRuntimeHash) {
    throw Error(`v11 implementation runtime hash mismatch: got ${implCode}, want ${pins.implementationRuntimeHash}`);
  }
  const factoryImpl = String(await chain.view(pins.factoryHex41, AF, 'accountImplementation')).toLowerCase();
  if (factoryImpl !== toEvmFn(pins.implementationHex41).toLowerCase()) {
    throw Error('factory.accountImplementation differs from v11 manifest implementation');
  }
  if ((await chain.runtimeHash(pins.accountHex41)) === null) {
    throw Error(`v11 account ${pins.accountBase58} is not deployed on Nile`);
  }
  const slotVal = await chain.storageAt(pins.accountHex41, implementationSlot);
  if (BigInt(slotVal) !== BigInt(toEvmFn(pins.implementationHex41))) {
    throw Error('account TRC1967 implementation slot differs from v11 implementation');
  }
  if ((await chain.view(pins.factoryHex41, AF, 'isAccount', [toEvmFn(pins.accountHex41)])) !== true) {
    throw Error(`v11 factory.isAccount(${pins.accountBase58}) is false`);
  }
  const version = String(await chain.view(pins.accountHex41, ACC, 'version'));
  if (!version.includes('v1.1')) throw Error(`account version is not v1.1: ${version}`);
  const threshold = BigInt(await chain.view(pins.accountHex41, ACC, 'threshold'));
  if (threshold !== 1n) throw Error(`on-chain threshold is ${threshold}, expected 1`);
  const totalWeight = BigInt(await chain.view(pins.accountHex41, ACC, 'totalWeight'));
  if (totalWeight !== 1n) throw Error(`on-chain totalWeight is ${totalWeight}, expected 1`);
  const [ids, kinds, weights] = await chain.view(pins.accountHex41, ACC, 'getSigners');
  if (ids.length !== 1 || kinds.length !== 1 || weights.length !== 1) {
    throw Error(`account must have exactly one signer, got ${ids.length}`);
  }
  if (Number(kinds[0]) !== Number(signerKindP256)) throw Error('unique signer must be P256');
  if (BigInt(weights[0]) !== 1n) throw Error(`unique P256 weight is ${weights[0]}, expected 1`);
  if (String(ids[0]).toLowerCase() !== pins.signerId.toLowerCase()) {
    throw Error(`unique signerId is ${ids[0]}, expected ${pins.signerId}`);
  }
  const [qx, qy] = await chain.view(pins.accountHex41, ACC, 'p256Key', [pins.signerId]);
  if (String(qx).toLowerCase() !== String(pins.qx).toLowerCase()
    || String(qy).toLowerCase() !== String(pins.qy).toLowerCase()) {
    throw Error('on-chain p256Key does not match the reviewed primary public key');
  }
  const [rpIdHash, originHashes] = await chain.view(pins.accountHex41, ACC, 'webAuthnPolicy', [pins.signerId]);
  if (String(rpIdHash).toLowerCase() !== String(expectedRpIdHash).toLowerCase()) {
    throw Error('on-chain WebAuthn rpIdHash does not match the reviewed rpId');
  }
  const hashes = [...originHashes].map((h) => String(h).toLowerCase());
  if (hashes.length !== 1) {
    throw Error(`on-chain WebAuthn must have exactly one origin, got ${hashes.length}`);
  }
  if (hashes[0] !== String(expectedOriginHash).toLowerCase()) {
    throw Error('on-chain WebAuthn unique origin does not match the reviewed draft origin');
  }
  if (registryCheck) {
    const controllerOnChain = String(await chain.view(
      registryCheck.registryHex41,
      registryCheck.REG,
      'controllerOf',
      [toEvmFn(registryCheck.ownerHex41)],
    )).toLowerCase();
    if (controllerOnChain !== toEvmFn(pins.accountHex41).toLowerCase()) {
      throw Error(`registry.controllerOf(A) is not ${pins.accountBase58}; finish A bind before adopt`);
    }
  }
  return {
    version,
    origin: pins.origin,
    originHash: hashes[0],
    factoryRuntimeHash: String(factoryCode).toLowerCase(),
    implementationRuntimeHash: String(implCode).toLowerCase(),
    signerId: pins.signerId,
    accountBase58: pins.accountBase58,
  };
}

/**
 * Commit order for adopt: copy the old working file to an archive, atomically persist `nextState` over the
 * working file, then run the in-memory `commit` (state + loaded factory objects). If persisting fails, the
 * archive copy is discarded, the working file stays the old one, and `commit` never runs.
 * `commit` must be assignment-only (no IO) so nothing can fail between disk and memory switching.
 */
export function persistThenCommitAdoption({ stateFile, nextState, writeAtomic, copyFile, removeFile, exists, archivePath, commit }) {
  let archivedTo = null;
  if (exists(stateFile)) {
    copyFile(stateFile, archivePath);
    archivedTo = archivePath;
  }
  try {
    writeAtomic(stateFile, nextState);
  } catch (e) {
    if (archivedTo) {
      try { removeFile(archivedTo); } catch { /* leftover archive copy is harmless; working file untouched */ }
    }
    throw e;
  }
  commit();
  return { archivedTo };
}

/**
 * Compare §0 registration credentials with the working-account Passkey used for Execute / AGENT_GRANT.
 * Display-only: never mutates registration or working state.
 */
export function describeV11CredentialAlignment({ primary = null, workingPasskey = null, workingAccountBase58 = null } = {}) {
  const registration = primary
    ? {
      label: '当前注册凭据（§0）',
      role: primary.role ?? null,
      signerId: primary.signerId ?? null,
      credentialId: primary.credentialId ?? null,
      provedAt: primary.provedAt ?? null,
      registeredAt: primary.registeredAt ?? null,
    }
    : null;
  const working = workingPasskey
    ? {
      label: '工作账户凭据（签名 / AGENT_GRANT）',
      account: workingAccountBase58 ?? null,
      signerId: workingPasskey.signerId ?? null,
      credentialId: workingPasskey.credentialId ?? null,
    }
    : null;

  const bothPresent = !!(registration?.signerId && registration?.credentialId && working?.signerId && working?.credentialId);
  const signerMatch = bothPresent
    && String(registration.signerId).toLowerCase() === String(working.signerId).toLowerCase();
  const credentialMatch = bothPresent
    && String(registration.credentialId) === String(working.credentialId);
  const aligned = bothPresent && signerMatch && credentialMatch;

  let warning = null;
  if (bothPresent && !aligned) {
    warning = '当前注册凭据与工作账户凭据不一致。Execute / AGENT_GRANT 使用工作账户凭据，不会自动替换；'
      + '§0 重新注册不会改动已接入账户。广播前请核对工作签名人，勿用 §0 新凭据当作链上签名人。';
  } else if (working && !registration) {
    warning = '工作账户已接入，但 §0 尚无主 Passkey 注册记录；签名仍使用工作账户凭据。';
  } else if (registration && !working) {
    warning = '§0 已有注册记录，但尚未接入工作账户；先完成审阅账户接入后再做 AGENT_GRANT。';
  }

  return {
    registrationCredential: registration,
    workingCredential: working,
    credentialsAligned: aligned,
    credentialsMismatch: bothPresent && !aligned,
    warning,
  };
}

/** Build the passkey-server state object after on-chain verification succeeded. */
export function buildV11AdoptedState({ pins, spkiHex, chainId, archivedFrom, adoptedAt }) {
  if (!/^[0-9a-f]+$/i.test(String(spkiHex ?? '')) || String(spkiHex).length < 80) {
    throw Error('spkiHex is required to sign with the adopted Passkey');
  }
  return {
    version: 1,
    chainId,
    accountSource: 'v11-instance',
    factoryHex41: pins.factoryHex41,
    implementationHex41: pins.implementationHex41,
    passkey: {
      credentialId: pins.credentialId,
      spki: String(spkiHex).toLowerCase(),
      qx: pins.qx,
      qy: pins.qy,
      signerId: pins.signerId,
    },
    recovery: null,
    threshold: 1,
    salt: null,
    signers: null,
    webAuthnPolicies: null,
    account: { hex41: pins.accountHex41, base58: pins.accountBase58 },
    steps: {},
    executions: {},
    adoptedAt,
    createTxID: pins.createTxID,
    archivedPreviousState: archivedFrom ?? null,
    note: 'Adopted reviewed SyncAccount v1.1 for §8b AGENT_GRANT; legacy TF2GG state was archived, not deleted',
  };
}
