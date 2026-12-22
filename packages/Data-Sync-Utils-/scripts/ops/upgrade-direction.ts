import { Contract, Interface, getAddress, type Provider } from 'ethers';
import { resolveEffectiveUpgradeTarget } from './canary-target';

/**
 * SyncNodeFactory only checks approval and code hash when upgrading a proxy;
 * it does not compare registry versions. A Factory upgrade can therefore move
 * a node to an older implementation (e.g. template still on DataNode v1 while
 * the node already runs SyncEngineV2 v2). These helpers detect that off-chain.
 */

export const ERC1967_IMPLEMENTATION_SLOT =
  '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';

export async function readErc1967Implementation(provider: Provider, proxy: string): Promise<string> {
  const raw = await provider.getStorage(proxy, ERC1967_IMPLEMENTATION_SLOT);
  return getAddress(`0x${raw.slice(-40)}`);
}

const FACTORY_UPGRADE_ABI = [
  'function implementationTemplate() view returns (address)',
  'function proxyUpgradeTarget(address) view returns (address)',
  'function implementations(address) view returns (bool approved, uint64 version, bytes32 codeHash)',
  'function getAllSpenders() view returns (address[])',
];

const factoryUpgradeCalls = new Interface([
  'function upgradeSpender(address proxy)',
  'function upgradeSpenderWithData(address proxy, bytes data)',
  'function batchUpgradeSpenders(address[] proxyAddresses, bytes data)',
  'function batchUpgradeAllSpenders()',
  'function upgradeSpendersPage(uint256 cursor, uint256 pageSize, bytes data)',
]);

const factoryConfigCalls = new Interface([
  'function setImplementationTemplate(address implementation)',
  'function setProxyUpgradeTarget(address proxy, address target)',
]);

export interface NodeUpgradeStep {
  node: string;
  currentImplementation: string;
  /** Factory registry version; 0 when the implementation is not registered. */
  currentVersion: bigint;
  target: string;
  targetVersion: bigint;
}

export function isDowngrade(step: NodeUpgradeStep): boolean {
  return (
    getAddress(step.target) !== getAddress(step.currentImplementation) &&
    step.targetVersion < step.currentVersion
  );
}

export function describeUpgradeStep(step: NodeUpgradeStep): string {
  return (
    `${getAddress(step.node)}: ${getAddress(step.currentImplementation)} (v${step.currentVersion})` +
    ` → ${getAddress(step.target)} (v${step.targetVersion})`
  );
}

export interface UpgradeStateReader {
  implementationTemplate(): Promise<string>;
  proxyUpgradeTarget(node: string): Promise<string>;
  implementationVersion(implementation: string): Promise<bigint>;
  liveImplementation(node: string): Promise<string>;
}

export function createFactoryUpgradeStateReader(
  factoryAddress: string,
  provider: Provider
): UpgradeStateReader & { getAllSpenders(): Promise<string[]> } {
  const factory = new Contract(factoryAddress, FACTORY_UPGRADE_ABI, provider);
  return {
    implementationTemplate: async () => getAddress(await factory.implementationTemplate()),
    proxyUpgradeTarget: async node => String(await factory.proxyUpgradeTarget(node)),
    implementationVersion: async implementation =>
      BigInt((await factory.implementations(implementation)).version),
    liveImplementation: node => readErc1967Implementation(provider, node),
    getAllSpenders: async () =>
      ((await factory.getAllSpenders()) as string[]).map(node => getAddress(node)),
  };
}

/** What each node would move to if the Factory upgraded it now. */
export async function planNodeUpgrades(
  reader: UpgradeStateReader,
  nodes: string[]
): Promise<NodeUpgradeStep[]> {
  const template = await reader.implementationTemplate();
  const versions = new Map<string, Promise<bigint>>();
  const versionOf = (implementation: string): Promise<bigint> => {
    const key = getAddress(implementation);
    let version = versions.get(key);
    if (!version) {
      version = reader.implementationVersion(key);
      versions.set(key, version);
    }
    return version;
  };

  return Promise.all(nodes.map(async node => {
    const [override, currentImplementation] = await Promise.all([
      reader.proxyUpgradeTarget(node),
      reader.liveImplementation(node),
    ]);
    const target = resolveEffectiveUpgradeTarget(template, override);
    const [currentVersion, targetVersion] = await Promise.all([
      versionOf(currentImplementation),
      versionOf(target),
    ]);
    return {
      node: getAddress(node),
      currentImplementation: getAddress(currentImplementation),
      currentVersion,
      target,
      targetVersion,
    };
  }));
}

/**
 * Nodes a Factory call would upgrade, or undefined when the calldata is not an
 * upgrade entrypoint. `registeredNodes` must be the Factory spenders array in
 * on-chain order (needed for batch-all and page calls).
 */
export function nodesUpgradedByFactoryCall(
  data: string,
  registeredNodes: string[]
): string[] | undefined {
  let call;
  try {
    call = factoryUpgradeCalls.parseTransaction({ data });
  } catch {
    return undefined;
  }
  if (!call) return undefined;
  switch (call.name) {
  case 'upgradeSpender':
  case 'upgradeSpenderWithData':
    return [getAddress(call.args[0] as string)];
  case 'batchUpgradeSpenders':
    return (call.args[0] as string[]).map(node => getAddress(node));
  case 'batchUpgradeAllSpenders':
    return registeredNodes.map(node => getAddress(node));
  case 'upgradeSpendersPage': {
    const cursor = Number(call.args[0] as bigint);
    const pageSize = Number(call.args[1] as bigint);
    return registeredNodes.slice(cursor, cursor + pageSize).map(node => getAddress(node));
  }
  default:
    return undefined;
  }
}

/**
 * The `upgradeToAndCall` data a Factory upgrade call passes to every node it
 * upgrades ('0x' for the entrypoints without a data argument), or undefined
 * when the calldata is not an upgrade entrypoint.
 */
export function upgradeDataOfFactoryCall(data: string): string | undefined {
  let call;
  try {
    call = factoryUpgradeCalls.parseTransaction({ data });
  } catch {
    return undefined;
  }
  if (!call) return undefined;
  switch (call.name) {
  case 'upgradeSpender':
  case 'batchUpgradeAllSpenders':
    return '0x';
  case 'upgradeSpenderWithData':
  case 'batchUpgradeSpenders':
    return String(call.args[1]).toLowerCase();
  case 'upgradeSpendersPage':
    return String(call.args[2]).toLowerCase();
  default:
    return undefined;
  }
}

/** A Factory call that changes where future upgrades go without upgrading anything. */
export type FactoryConfigChange =
  | { kind: 'template'; implementation: string }
  | { kind: 'override'; node: string; target: string };

export function factoryConfigChange(data: string): FactoryConfigChange | undefined {
  let call;
  try {
    call = factoryConfigCalls.parseTransaction({ data });
  } catch {
    return undefined;
  }
  if (!call) return undefined;
  if (call.name === 'setImplementationTemplate') {
    return { kind: 'template', implementation: getAddress(call.args[0] as string) };
  }
  return {
    kind: 'override',
    node: getAddress(call.args[0] as string),
    target: getAddress(call.args[1] as string),
  };
}

/** The reader as it would look after `change` executes. */
export function withConfigChange(
  reader: UpgradeStateReader,
  change: FactoryConfigChange
): UpgradeStateReader {
  return {
    ...reader,
    implementationTemplate: change.kind === 'template'
      ? async () => change.implementation
      : () => reader.implementationTemplate(),
    proxyUpgradeTarget: async node =>
      change.kind === 'override' && getAddress(node) === change.node
        ? change.target
        : reader.proxyUpgradeTarget(node),
  };
}

export function nodesAffectedByConfigChange(
  change: FactoryConfigChange,
  registeredNodes: string[]
): string[] {
  return change.kind === 'template'
    ? registeredNodes.map(node => getAddress(node))
    : [change.node];
}

export interface UpgradeDirectionReport {
  /** true: template/override change — the steps describe the next upgrade after execution. */
  afterConfigChange: boolean;
  steps: NodeUpgradeStep[];
}

/**
 * Where a Timelock operation would move each node, read from current chain state.
 * Undefined when the operation does not target the Factory or is neither an
 * upgrade entrypoint nor a template/override change.
 */
export async function analyzeFactoryOperation(
  factoryAddress: string,
  operation: { target: string; data: string },
  provider: Provider
): Promise<UpgradeDirectionReport | undefined> {
  if (getAddress(operation.target) !== getAddress(factoryAddress)) return undefined;
  const reader = createFactoryUpgradeStateReader(factoryAddress, provider);
  const registeredNodes = await reader.getAllSpenders();
  const upgradedNodes = nodesUpgradedByFactoryCall(operation.data, registeredNodes);
  if (upgradedNodes) {
    return { afterConfigChange: false, steps: await planNodeUpgrades(reader, upgradedNodes) };
  }
  const change = factoryConfigChange(operation.data);
  if (!change) return undefined;
  return {
    afterConfigChange: true,
    steps: await planNodeUpgrades(
      withConfigChange(reader, change),
      nodesAffectedByConfigChange(change, registeredNodes)
    ),
  };
}

/**
 * Refuse a downgrade unless ALLOW_DOWNGRADE names this network. Set it only in
 * the shell of a deliberate rollback session, never in .env.
 */
export function assertNoDowngrade(
  steps: NodeUpgradeStep[],
  input: { networkName: string; allowDowngrade?: string }
): void {
  const downgrades = steps.filter(isDowngrade);
  if (downgrades.length === 0 || input.allowDowngrade === input.networkName) return;
  throw new Error(
    `拒绝降级升级（目标实现的 Factory 版本低于节点当前实现）:\n  ${
      downgrades.map(describeUpgradeStep).join('\n  ')}\n` +
      '先用 canary-set 给这些节点设置不低于当前版本的 proxyUpgradeTarget，或把模板换成更高版本；' +
      `如确需回滚，在当前 shell 设置 ALLOW_DOWNGRADE=${input.networkName}`
  );
}
