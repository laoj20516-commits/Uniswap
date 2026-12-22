import { Interface } from 'ethers';

/**
 * Factory-only reinitializers a node runs inside `upgradeToAndCall` when it
 * moves to a new implementation generation (SyncEngineV2.initializeV2 →
 * reinitializer(2), SyncEngineV3.initializeV3 → reinitializer(3)).
 */
export const NODE_REINITIALIZERS = ['initializeV2', 'initializeV3'] as const;

export type NodeReinitializer = (typeof NODE_REINITIALIZERS)[number];

const reinitializerInterface = new Interface(
  NODE_REINITIALIZERS.map(name => `function ${name}()`)
);

export function isNodeReinitializer(value: string): value is NodeReinitializer {
  return (NODE_REINITIALIZERS as readonly string[]).includes(value);
}

/** Lower-case calldata for the reinitializer; '0x' when none should run. */
export function encodeNodeReinitializer(reinitializer: NodeReinitializer | undefined): string {
  return reinitializer
    ? reinitializerInterface.encodeFunctionData(reinitializer, []).toLowerCase()
    : '0x';
}

/** Name of the reinitializer `data` calls, '(none)' for '0x', or undefined for other calldata. */
export function describeNodeReinitializerData(data: string): string | undefined {
  if (data === '0x') return '(none)';
  try {
    return reinitializerInterface.parseTransaction({ data })?.name;
  } catch {
    return undefined;
  }
}
