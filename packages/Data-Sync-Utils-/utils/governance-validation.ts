import { Contract, ZeroAddress, getAddress, keccak256, type Provider } from 'ethers';
import { GOVERNANCE_ROLES, type GovernanceConfig } from './governance';
import { readNodeOwnership } from './node-ops-policy';
import {
  SAFE_PROXY_RUNTIME_CODE_HASH,
  SAFE_VERSION,
  canonicalSafeContracts,
  readSafeState,
} from './governance-safe';

const accessControlAbi = ['function hasRole(bytes32 role,address account) view returns (bool)'];
const timelockAbi = [...accessControlAbi, 'function getMinDelay() view returns (uint256)'];
const factoryNodesAbi = ['function getAllSpenders() view returns (address[])'];

export interface GovernanceCheck {
  name: string;
  ok: boolean;
  actual?: string;
  required: boolean;
}

export interface GovernanceValidationReport {
  dryRun: true;
  config: GovernanceConfig;
  topologyReady: boolean;
  renunciationComplete: boolean;
  observations: {
    blockNumber: number;
    safeVersion: string;
    safeSingleton: string;
    safeFallbackHandler: string;
    safeOwners: string[];
    safeThreshold: string;
    codeHashes: Record<string, string>;
    nodeSeparation: Array<{ node: string; owner: string; ops: string; separated: boolean }>;
  };
  checks: GovernanceCheck[];
}

/**
 * Read-only verification that the on-chain topology is Safe (official v1.5.0 multisig) →
 * TimelockController → SyncNodeFactory. Throws when the Safe/Timelock are missing or the Safe
 * address is not a canonical Safe proxy; otherwise reports each check.
 */
export async function validateGovernanceTopology(
  provider: Provider,
  config: GovernanceConfig,
): Promise<GovernanceValidationReport> {
  const network = await provider.getNetwork();
  const checks: GovernanceCheck[] = [{
    name: 'connected chain matches config',
    ok: network.chainId === BigInt(config.chainId),
    actual: network.chainId.toString(),
    required: true,
  }];

  const observedCode: Record<string, string> = {};
  for (const [name, address] of [['Safe', config.safe], ['Timelock', config.timelock], ['Factory', config.factory]]) {
    const code = await provider.getCode(address);
    observedCode[name] = code;
    checks.push({ name: `${name} has deployed code`, ok: code !== '0x', required: true });
  }
  if (observedCode.Safe === '0x') {
    throw new Error(
      `Safe ${config.safe} has no code on chain ${config.chainId}. ` +
        'Create the Safe on Sepolia (app.safe.global), update SAFE_ADDRESS / governance/sepolia.json, then retry.'
    );
  }
  if (observedCode.Timelock === '0x') {
    throw new Error(
      `Timelock ${config.timelock} has no code on chain ${config.chainId}. ` +
        'Deploy Timelock (yarn governance:deploy-timelock:sepolia) or sync predicted address first.'
    );
  }
  if (observedCode.Factory === '0x') {
    throw new Error(
      `Factory ${config.factory} has no code on chain ${config.chainId}. ` +
        'Deploy the Factory (yarn init:sepolia), set "factory" in the governance config, then retry.'
    );
  }
  const safeProxyHash = keccak256(observedCode.Safe);
  if (safeProxyHash !== SAFE_PROXY_RUNTIME_CODE_HASH) {
    throw new Error(
      `${config.safe} is not an official Safe v${SAFE_VERSION} proxy (runtime code hash ${safeProxyHash}, ` +
        `expected ${SAFE_PROXY_RUNTIME_CODE_HASH}). ` +
        'Create the Safe with Safe{Wallet} or the canonical SafeProxyFactory.'
    );
  }

  const canonical = canonicalSafeContracts();
  const safeState = await readSafeState(provider, config.safe);
  checks.push({
    name: `Safe singleton is canonical SafeL2/Safe v${SAFE_VERSION}`,
    ok: safeState.singleton === canonical.safeL2.address || safeState.singleton === canonical.safe.address,
    actual: safeState.singleton,
    required: true,
  });
  const singletonCode = await provider.getCode(safeState.singleton);
  checks.push({
    name: 'Safe singleton runtime code matches the Safe registry',
    ok: [canonical.safeL2.codeHash, canonical.safe.codeHash].includes(keccak256(singletonCode)),
    actual: keccak256(singletonCode),
    required: true,
  });
  checks.push({
    name: `Safe reports VERSION ${SAFE_VERSION}`,
    ok: safeState.version === SAFE_VERSION,
    actual: safeState.version,
    required: true,
  });

  const safeOwners = safeState.owners.map(owner => owner.toLowerCase()).sort();
  const safeThreshold = safeState.threshold;
  checks.push({
    name: 'Safe owner set is non-empty',
    ok: safeOwners.length > 0,
    actual: safeOwners.join(','),
    required: true,
  });
  checks.push({
    name: 'Safe threshold is valid',
    ok: safeThreshold > 0n && safeThreshold <= BigInt(safeOwners.length),
    actual: safeThreshold.toString(),
    required: true,
  });
  if (config.safeOwners) {
    const expectedOwners = config.safeOwners.map(owner => owner.toLowerCase()).sort();
    checks.push({
      name: 'Safe owners match config',
      ok: JSON.stringify(safeOwners) === JSON.stringify(expectedOwners),
      actual: safeOwners.join(','),
      required: true,
    });
  }
  if (config.safeThreshold !== undefined) {
    checks.push({
      name: 'Safe threshold matches config',
      ok: safeThreshold === BigInt(config.safeThreshold),
      actual: safeThreshold.toString(),
      required: true,
    });
  }
  if (config.safeCodeHash) {
    checks.push({
      name: 'Safe runtime code hash matches config',
      ok: safeProxyHash === config.safeCodeHash,
      actual: safeProxyHash,
      required: true,
    });
  }
  if (config.timelockCodeHash) {
    checks.push({
      name: 'Timelock runtime code hash matches config',
      ok: keccak256(observedCode.Timelock) === config.timelockCodeHash,
      actual: keccak256(observedCode.Timelock),
      required: true,
    });
  }

  const timelock = new Contract(config.timelock, timelockAbi, provider);
  const factory = new Contract(config.factory, accessControlAbi, provider);
  const addRoleCheck = async (
    contract: Contract,
    role: string,
    account: string,
    name: string,
    required = true,
    expected = true,
  ): Promise<void> => {
    const present = Boolean(await contract.getFunction('hasRole')(role, account));
    checks.push({ name, ok: present === expected, actual: String(present), required });
  };

  await addRoleCheck(timelock, GOVERNANCE_ROLES.defaultAdmin, config.timelock,
    'Timelock is self-administered');
  await addRoleCheck(timelock, GOVERNANCE_ROLES.proposer, config.safe, 'Safe is a Timelock proposer');
  await addRoleCheck(timelock, GOVERNANCE_ROLES.canceller, config.safe, 'Safe is a Timelock canceller');
  for (const executor of config.executors) {
    await addRoleCheck(timelock, GOVERNANCE_ROLES.executor, executor,
      executor === ZeroAddress ? 'Open execution is explicitly enabled' : `Executor is allowlisted: ${executor}`);
  }
  if (!config.allowOpenExecutor) {
    await addRoleCheck(timelock, GOVERNANCE_ROLES.executor, ZeroAddress,
      'Timelock execution is not open', true, false);
  }

  await addRoleCheck(factory, GOVERNANCE_ROLES.defaultAdmin, config.timelock,
    'Timelock holds Factory DEFAULT_ADMIN_ROLE');
  await addRoleCheck(factory, GOVERNANCE_ROLES.factoryAdmin, config.timelock,
    'Timelock holds Factory ADMIN_ROLE');
  await addRoleCheck(factory, GOVERNANCE_ROLES.factoryUpgrader, config.timelock,
    'Timelock holds Factory UPGRADER_ROLE');

  const minDelay: unknown = await timelock.getFunction('getMinDelay')();
  checks.push({
    name: 'Timelock delay matches config',
    ok: typeof minDelay === 'bigint' && minDelay === BigInt(config.minDelay),
    actual: String(minDelay),
    required: true,
  });

  for (const [name, role] of [
    ['DEFAULT_ADMIN_ROLE', GOVERNANCE_ROLES.defaultAdmin],
    ['ADMIN_ROLE', GOVERNANCE_ROLES.factoryAdmin],
    ['UPGRADER_ROLE', GOVERNANCE_ROLES.factoryUpgrader],
  ] as const) {
    await addRoleCheck(factory, role, config.deployer, `Deployer has renounced Factory ${name}`, false, false);
  }
  if (getAddress(config.timelockAdmin) !== getAddress(config.timelock)) {
    await addRoleCheck(timelock, GOVERNANCE_ROLES.defaultAdmin, config.timelockAdmin,
      'Bootstrap Timelock admin has renounced', false, false);
  }

  // Node separation of duties: every governed node must have owner = Safe and ops = treasury,
  // with owner ≠ ops. Only enforced when a treasury is configured (opt-in per deployment).
  const nodeSeparation: Array<{ node: string; owner: string; ops: string; separated: boolean }> = [];
  if (config.treasury) {
    const treasury = getAddress(config.treasury);
    const nodes: unknown = await new Contract(config.factory, factoryNodesAbi, provider)
      .getFunction('getAllSpenders')();
    if (!Array.isArray(nodes)) {
      throw new Error(`Factory ${config.factory} did not return a node list`);
    }
    for (const entry of nodes) {
      const ownership = await readNodeOwnership(provider, String(entry));
      nodeSeparation.push(ownership);
      checks.push({
        name: `Node ${ownership.node} owner is the Safe`,
        ok: ownership.owner === getAddress(config.safe),
        actual: ownership.owner,
        required: true,
      });
      checks.push({
        name: `Node ${ownership.node} ops is the treasury`,
        ok: ownership.ops === treasury,
        actual: ownership.ops,
        required: true,
      });
      checks.push({
        name: `Node ${ownership.node} separates owner from ops`,
        ok: ownership.separated,
        actual: `${ownership.owner}/${ownership.ops}`,
        required: true,
      });
    }
  }

  return {
    dryRun: true,
    config,
    topologyReady: checks.filter(check => check.required).every(check => check.ok),
    renunciationComplete: checks.filter(check => !check.required).every(check => check.ok),
    observations: {
      blockNumber: await provider.getBlockNumber(),
      safeVersion: safeState.version,
      safeSingleton: safeState.singleton,
      safeFallbackHandler: safeState.fallbackHandler,
      safeOwners,
      safeThreshold: safeThreshold.toString(),
      codeHashes: Object.fromEntries(
        Object.entries(observedCode).map(([name, code]) => [name, keccak256(code)])
      ),
      nodeSeparation,
    },
    checks,
  };
}
