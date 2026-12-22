import { Contract, getAddress, isAddress, type Provider } from 'ethers';
import type { GovernanceConfig } from '../../utils/governance';
import {
  assertNodeOwnershipPolicy,
  encodeNodeOpsUpdate,
  readNodeOwnership,
  type NodeOpsSetter,
} from '../../utils/node-ops-policy';
import { ERC1967_IMPLEMENTATION_SLOT } from '../ops/upgrade-direction';

export function requireAddressArg(name: string, value: unknown): string {
  if (typeof value !== 'string' || !isAddress(value)) {
    throw new Error(`--${name} must be a valid address`);
  }
  return getAddress(value);
}

export interface NodeSetOpsTransaction {
  to: string;
  data: string;
  method: NodeOpsSetter;
  currentOps: string;
  newOps: string;
  implementation: string;
}

/**
 * Safe → node owner call moving ops (node-level, not via Timelock). Reads the live node to
 * confirm Factory registration and Safe ownership, picks config/setOps from the live
 * implementation, and simulates the call from the Safe.
 */
export async function buildNodeSetOpsTransaction(
  config: GovernanceConfig,
  provider: Provider,
  nodeArg: unknown,
  opsArg: unknown
): Promise<NodeSetOpsTransaction> {
  const node = requireAddressArg('node', nodeArg);
  const newOps = requireAddressArg('ops', opsArg);
  const factory = new Contract(
    config.factory,
    ['function isRegistered(address) view returns (bool)'],
    provider
  );
  if (!(await factory.getFunction('isRegistered')(node))) {
    throw new Error(`${node} is not registered in Factory ${config.factory}`);
  }
  const ownership = await readNodeOwnership(provider, node);
  if (ownership.owner !== config.safe) {
    throw new Error(`Node owner ${ownership.owner} is not the governance Safe ${config.safe}`);
  }
  assertNodeOwnershipPolicy({ owner: ownership.owner, ops: newOps });
  if (ownership.ops === newOps) {
    throw new Error(`Node ops is already ${newOps}; nothing to change`);
  }
  const slot = await provider.getStorage(node, ERC1967_IMPLEMENTATION_SLOT);
  const implementation = getAddress(`0x${slot.slice(-40)}`);
  const { method, data } = encodeNodeOpsUpdate(await provider.getCode(implementation), newOps);
  await provider.call({ from: config.safe, to: node, data });
  return { to: node, data, method, currentOps: ownership.ops, newOps, implementation };
}
