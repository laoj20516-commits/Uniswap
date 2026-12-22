import { Contract, getAddress, id, type Provider } from 'ethers';
import {
  describeNodeReinitializerData,
  encodeNodeReinitializer,
  type NodeReinitializer,
} from '../../utils/node-reinitializers';
import type { UpgradeDirectionReport } from './upgrade-direction';

/**
 * Every production upgrade must leave a node at the Initializable version its
 * implementation expects: DataNode → SyncEngineV2 runs initializeV2, anything
 * below 3 → SyncEngineV3 runs initializeV3 (reinitializer(3) also covers a
 * DataNode that skips V2). The reinitializers are factory-only, so they can
 * only run as the `data` of the Factory upgrade call; these helpers plan that
 * data from chain state and verify the result.
 */

/** ERC-7201 slot of OpenZeppelin v5 `Initializable` (`openzeppelin.storage.Initializable`). */
export const INITIALIZABLE_STORAGE_SLOT =
  '0xf0c57e16840df040f15088dc2f81fe391c3923bec73e23a9662efc9c229c6a00';

const UINT64_MASK = (1n << 64n) - 1n;

export interface ImplementationInitializer {
  /** Initializable version a node must reach once it runs this implementation. */
  initializedVersion: bigint;
  reinitializer?: NodeReinitializer;
}

/**
 * SyncEngine implementations expose `reinitializerVersion() returns (uint64)`,
 * the number their reinitializer modifier uses. Implementations deployed before
 * that getter (DataNode, EmptyLogic, earlier V2/V3 builds) lack it, so support
 * is detected from the runtime code (PUSH4 = 0x63 + selector) rather than from
 * a failed call, which cannot be told apart from an RPC error.
 */
export const REINITIALIZER_VERSION_SELECTOR = id('reinitializerVersion()').slice(0, 10);

export function implementationExposesReinitializerVersion(runtimeCode: string | undefined): boolean {
  if (!runtimeCode || runtimeCode === '0x') return false;
  return runtimeCode.toLowerCase().includes(`63${REINITIALIZER_VERSION_SELECTOR.slice(2)}`);
}

export interface ImplementationIdentity {
  /** Pure `version()`; logged, cross-checked, and the fallback for implementations without the getter. */
  versionString: string;
  /** `reinitializerVersion()`, undefined when the implementation has no such function. */
  reinitializerVersion?: bigint;
}

const REINITIALIZER_BY_VERSION: Readonly<Record<string, NodeReinitializer>> = {
  '2': 'initializeV2',
  '3': 'initializeV3',
};

/**
 * Initializer requirement of an implementation. `reinitializerVersion()` is
 * authoritative when present; `version()` (bound to the bytecode) identifies
 * implementations deployed before it and must not contradict it. Unknown
 * implementations are refused so a new generation cannot ship without mapping
 * its reinitializer here.
 */
export function implementationInitializer(identity: ImplementationIdentity): ImplementationInitializer {
  const { versionString, reinitializerVersion } = identity;
  const namedGeneration = generationNamedBy(versionString);

  if (reinitializerVersion === undefined) {
    if (namedGeneration === 1n) return { initializedVersion: 1n };
    const reinitializer =
      namedGeneration === undefined ? undefined : REINITIALIZER_BY_VERSION[namedGeneration.toString()];
    if (namedGeneration === undefined || !reinitializer) {
      throw new Error(
        `Unknown node implementation version "${versionString}"; ` +
          'map its reinitializer in scripts/ops/node-initializer.ts before upgrading to it'
      );
    }
    return { initializedVersion: namedGeneration, reinitializer };
  }

  if (namedGeneration !== undefined && namedGeneration !== reinitializerVersion) {
    throw new Error(
      `Implementation "${versionString}" reports reinitializerVersion() = ${reinitializerVersion}; ` +
        'a new generation must override reinitializerVersion() together with version()'
    );
  }
  const reinitializer = REINITIALIZER_BY_VERSION[reinitializerVersion.toString()];
  if (!reinitializer) {
    throw new Error(
      `Implementation "${versionString}" reports reinitializerVersion() = ${reinitializerVersion} ` +
        'with no mapped reinitializer; map it in scripts/ops/node-initializer.ts before upgrading to it'
    );
  }
  return { initializedVersion: reinitializerVersion, reinitializer };
}

/**
 * Generation named by `version()`. DataNode's string mentions "SyncEngine
 * v2.3 compatible" but it is generation 1, so only the prefix counts.
 */
function generationNamedBy(versionString: string): bigint | undefined {
  const engine = /^SyncEngine v(\d+)\./.exec(versionString);
  if (engine) return BigInt(engine[1]);
  return /^(DataNode|EmptyLogic) v1\./.test(versionString) ? 1n : undefined;
}

/**
 * Whether the implementation is a SyncEngine generation (V2 or V3, which
 * inherits the V2 sync API); unknown or inconsistent implementations are not.
 */
export function isSyncEngineImplementation(identity: ImplementationIdentity): boolean {
  try {
    return implementationInitializer(identity).reinitializer !== undefined;
  } catch {
    return false;
  }
}

export function decodeInitializedVersion(rawSlot: string): bigint {
  return BigInt(rawSlot) & UINT64_MASK;
}

/** Upgrade `data` that brings a node from `currentInitializedVersion` to what `requirement` needs. */
export function upgradeDataFor(
  requirement: ImplementationInitializer,
  currentInitializedVersion: bigint
): string {
  return requirement.reinitializer && currentInitializedVersion < requirement.initializedVersion
    ? encodeNodeReinitializer(requirement.reinitializer)
    : '0x';
}

export interface InitializerStateReader {
  implementationIdentity(implementation: string): Promise<ImplementationIdentity>;
  initializedVersion(node: string): Promise<bigint>;
}

export function createInitializerStateReader(provider: Provider): InitializerStateReader {
  return {
    implementationIdentity: async implementation => {
      const address = getAddress(implementation);
      const contract = new Contract(
        address,
        [
          'function version() view returns (string)',
          'function reinitializerVersion() view returns (uint64)',
        ],
        provider
      );
      try {
        const [versionString, code] = await Promise.all([
          contract.getFunction('version')(),
          provider.getCode(address),
        ]);
        return {
          versionString: String(versionString),
          reinitializerVersion: implementationExposesReinitializerVersion(code)
            ? BigInt(await contract.getFunction('reinitializerVersion')())
            : undefined,
        };
      } catch (error: unknown) {
        const reason = error instanceof Error ? error.message : String(error);
        throw new Error(`Cannot identify implementation ${address}: ${reason}`);
      }
    },
    initializedVersion: async node =>
      decodeInitializedVersion(await provider.getStorage(node, INITIALIZABLE_STORAGE_SLOT)),
  };
}

export interface NodeInitializerStep {
  node: string;
  target: string;
  targetVersionString: string;
  requirement: ImplementationInitializer;
  currentInitializedVersion: bigint;
  /** Lower-case `upgradeToAndCall` data the Factory must pass for this node. */
  upgradeData: string;
}

export async function planNodeInitializers(
  reader: InitializerStateReader,
  targets: readonly { node: string; target: string }[]
): Promise<NodeInitializerStep[]> {
  const identities = new Map<string, Promise<ImplementationIdentity>>();
  const identityOf = (implementation: string): Promise<ImplementationIdentity> => {
    const key = getAddress(implementation);
    let identity = identities.get(key);
    if (!identity) {
      identity = reader.implementationIdentity(key);
      identities.set(key, identity);
    }
    return identity;
  };

  return Promise.all(targets.map(async ({ node, target }) => {
    const [targetIdentity, currentInitializedVersion] = await Promise.all([
      identityOf(target),
      reader.initializedVersion(node),
    ]);
    const requirement = implementationInitializer(targetIdentity);
    return {
      node: getAddress(node),
      target: getAddress(target),
      targetVersionString: targetIdentity.versionString,
      requirement,
      currentInitializedVersion,
      upgradeData: upgradeDataFor(requirement, currentInitializedVersion),
    };
  }));
}

export function initializerPending(step: NodeInitializerStep): boolean {
  return step.currentInitializedVersion < step.requirement.initializedVersion;
}

export function describeInitializerStep(step: NodeInitializerStep): string {
  return (
    `${step.node}: initialized v${step.currentInitializedVersion} → ` +
    `${step.target} "${step.targetVersionString}" (needs v${step.requirement.initializedVersion}, ` +
    `data ${describeNodeReinitializerData(step.upgradeData) ?? step.upgradeData})`
  );
}

/** Nodes grouped by the `data` they need; batch/page calls carry one `data` for every node. */
export function groupByUpgradeData(steps: readonly NodeInitializerStep[]): Map<string, string[]> {
  const groups = new Map<string, string[]>();
  for (const step of steps) {
    groups.set(step.upgradeData, [...(groups.get(step.upgradeData) ?? []), step.node]);
  }
  return groups;
}

export function initializerMismatches(
  steps: readonly NodeInitializerStep[],
  data: string
): NodeInitializerStep[] {
  const normalized = data.toLowerCase();
  return steps.filter(step => step.upgradeData !== normalized);
}

/**
 * Refuse an upgrade whose `data` differs from what any node needs: '0x' would
 * leave a reinitializer unrun, a reinitializer the node already ran reverts
 * with InvalidInitialization.
 */
export function assertUpgradeDataMatchesPlan(
  steps: readonly NodeInitializerStep[],
  data: string
): void {
  const mismatches = initializerMismatches(steps, data);
  if (mismatches.length === 0) return;
  throw new Error(
    `拒绝升级：调用携带的 data ${describeNodeReinitializerData(data) ?? data} ` +
      `与以下节点所需的 initializer 不一致:\n  ${mismatches.map(describeInitializerStep).join('\n  ')}\n` +
      '整批只能共用一个 data；按所需 data 分组提交（单节点用 upgradeSpenderWithData / canary-upgrade --initializer）'
  );
}

/** Post-upgrade check: every node reached the Initializable version of its implementation. */
export async function assertNodesInitialized(
  reader: InitializerStateReader,
  steps: readonly NodeInitializerStep[]
): Promise<void> {
  const observed = await Promise.all(steps.map(step => reader.initializedVersion(step.node)));
  const failures = steps.flatMap((step, index) =>
    observed[index] < step.requirement.initializedVersion
      ? [`${step.node}: initialized v${observed[index]}, expected ≥ v${step.requirement.initializedVersion}`]
      : []);
  if (failures.length > 0) {
    throw new Error(`升级后 initializer 未执行:\n  ${failures.join('\n  ')}`);
  }
}

export type OperationInitializerReport =
  /** Template/override change: steps describe what the next upgrade must pass. */
  | { afterConfigChange: true; steps: NodeInitializerStep[] }
  | {
      afterConfigChange: false;
      steps: NodeInitializerStep[];
      /** Data the upgrade call passes to every node it upgrades. */
      callData: string;
      mismatches: NodeInitializerStep[];
    };

/** Initializer plan for the nodes a governance operation upgrades (or will upgrade next). */
export async function analyzeOperationInitializers(
  direction: UpgradeDirectionReport,
  callData: string | undefined,
  reader: InitializerStateReader
): Promise<OperationInitializerReport> {
  const steps = await planNodeInitializers(reader, direction.steps);
  if (direction.afterConfigChange || callData === undefined) {
    return { afterConfigChange: true, steps };
  }
  return {
    afterConfigChange: false,
    steps,
    callData,
    mismatches: initializerMismatches(steps, callData),
  };
}

/**
 * Enforce the plan when the operation upgrades now from settled state; otherwise
 * return warnings (config change, or a pending predecessor may change the state).
 */
export function checkOperationInitializers(
  report: OperationInitializerReport,
  input: { predecessorPending: boolean }
): string[] {
  if (report.afterConfigChange) {
    const pending = report.steps.filter(initializerPending);
    return pending.length === 0
      ? []
      : [
        '执行后下一次升级必须携带 initializer（batch-upgrade-all 不带 data，' +
          `请用 upgrade-page --initializer 或 canary-upgrade --initializer）: ${
            pending.map(describeInitializerStep).join('; ')}`,
      ];
  }
  if (!input.predecessorPending) {
    assertUpgradeDataMatchesPlan(report.steps, report.callData);
    return [];
  }
  return report.mismatches.length === 0
    ? []
    : [
      `按当前状态，调用携带的 data 与以下节点所需 initializer 不一致: ${
        report.mismatches.map(describeInitializerStep).join('; ')}`,
    ];
}
