// Pure helpers for the V3 (CREATE2) Policy factory. Addresses are 0x-prefixed 20-byte EVM hex here;
// callers convert TRON base58 at their boundary.
export const POLICY_FIELDS = ['owner', 'token', 'treasury', 'operator', 'maxPerOperation', 'maxPerDay', 'lifetimeBudget', 'validAfter', 'expiration', 'activationDeadline', 'policyId'];
export const POLICY_TUPLE = 'tuple(address,address,address,address,uint160,uint160,uint160,uint48,uint48,uint48,bytes32)';
export const TVM_CREATE2_PREFIX = '0x41';
export const EVM_CREATE2_PREFIX = '0xff';

export function policyValues(policy, toEvm) {
  return POLICY_FIELDS.map((k, i) => (i < 4 ? toEvm(policy[k]) : String(policy[k])));
}

/** Same encoding as Permit2PolicyFactoryV3.policyHashOf and the Spender constructor (VERSION 3). */
export function policyHashV3(ethers, { networkId, factory, permit2, permit2RuntimeHash, values }) {
  return ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(
    ['bytes32', 'address', 'uint256', 'address', 'bytes32', POLICY_TUPLE],
    [networkId, factory, 3, permit2, permit2RuntimeHash, values],
  ));
}

export function spenderInitCode(ethers, spenderArtifact, { values, permit2, networkId, permit2RuntimeHash }) {
  const args = new ethers.Interface(spenderArtifact.abi).encodeDeploy([values, permit2, networkId, permit2RuntimeHash]);
  return ethers.concat(['0x' + spenderArtifact.evm.bytecode.object.replace(/^0x/, ''), args]);
}

/** CREATE2 address; TVM hashes 0x41 where the EVM hashes 0xff, with the same layout otherwise. */
export function create2Address(ethers, { prefix, deployer, salt, initCode }) {
  const h = ethers.keccak256(ethers.concat([prefix, deployer, salt, ethers.keccak256(initCode)]));
  return '0x' + h.slice(-40);
}

/** Deployed bytecode with immutable references filled, as the node returns it from eth_getCode. */
export function runtimeWithImmutables(ethers, artifact, values) {
  const coder = ethers.AbiCoder.defaultAbiCoder();
  let runtime = artifact.evm.deployedBytecode.object.replace(/^0x/, '');
  for (const [astId, refs] of Object.entries(artifact.evm.deployedBytecode.immutableReferences ?? {})) {
    const name = artifact.immutableNames[astId];
    const v = values[name];
    if (!v) throw Error('Missing immutable ' + name);
    const encoded = coder.encode([v.type], [v.value]).slice(2);
    for (const r of refs) {
      if (r.length !== 32) throw Error('Immutable width');
      runtime = runtime.slice(0, r.start * 2) + encoded + runtime.slice((r.start + r.length) * 2);
    }
  }
  return '0x' + runtime;
}
