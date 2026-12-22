import { Contract, Interface, ZeroAddress, getAddress, isAddress, type Provider } from 'ethers';

/**
 * Separation-of-duties policy for a node's on-chain roles.
 *
 * - `owner` (`Ownable.owner()`) holds governance power: config/setOps, pause, rescue, maxBatchSize.
 *   In production it must be the governance Safe multisig.
 * - `ops` receives synced funds (user → ops); it is the treasury or an operations hot wallet.
 *
 * This mirrors the Safe/OpenZeppelin production standard: the separation is enforced at the
 * deployment/validation layer, not with a brittle on-chain `require(owner != ops)`. The on-chain
 * contract keeps `ops` freely configurable (non-zero only), and this helper is the single source
 * of truth used both by the local drill and by the pre-Sepolia governance validator.
 */
export interface NodeOwnershipPolicy {
  owner: string;
  ops: string;
}

/** Throws unless owner and ops are distinct non-zero addresses; returns the checksummed pair. */
export function assertNodeOwnershipPolicy(policy: NodeOwnershipPolicy): NodeOwnershipPolicy {
  if (!isAddress(policy.owner) || !isAddress(policy.ops)) {
    throw new Error('Node ownership policy requires valid owner and ops addresses');
  }
  const owner = getAddress(policy.owner);
  const ops = getAddress(policy.ops);
  if (owner === ZeroAddress || ops === ZeroAddress) {
    throw new Error('Node owner and ops must be non-zero addresses');
  }
  if (owner === ops) {
    throw new Error(
      `Node owner (governance Safe) must differ from ops (treasury/hot wallet); both are ${owner}`
    );
  }
  return { owner, ops };
}

export interface NodeOwnership {
  node: string;
  owner: string;
  ops: string;
  separated: boolean;
}

const nodeOwnershipAbi = [
  'function owner() view returns (address)',
  'function ops() view returns (address)',
];

/** Reads `owner()` / `ops()` from a live node and reports whether the two roles are separated. */
export async function readNodeOwnership(provider: Provider, node: string): Promise<NodeOwnership> {
  const contract = new Contract(node, nodeOwnershipAbi, provider);
  const owner: unknown = await contract.getFunction('owner')();
  const ops: unknown = await contract.getFunction('ops')();
  if (typeof owner !== 'string' || typeof ops !== 'string') {
    throw new Error(`${node} did not expose owner()/ops()`);
  }
  const normalizedOwner = getAddress(owner);
  const normalizedOps = getAddress(ops);
  return {
    node: getAddress(node),
    owner: normalizedOwner,
    ops: normalizedOps,
    separated: normalizedOwner !== normalizedOps,
  };
}

/** Owner-only ops setters: SyncEngineV2 exposes `config`, DataNode exposes `setOps`. */
const nodeOpsSetterInterface = new Interface([
  'function config(address _ops)',
  'function setOps(address newOps)',
]);
export type NodeOpsSetter = 'config' | 'setOps';
const NODE_OPS_SETTERS: readonly NodeOpsSetter[] = ['config', 'setOps'];

/**
 * Encodes the owner call that moves a node's ops to `newOps`, choosing the setter the live
 * implementation actually exposes. Throws when neither or both selectors are present.
 */
export function encodeNodeOpsUpdate(
  implementationBytecode: string,
  newOps: string
): { method: NodeOpsSetter; data: string } {
  if (!isAddress(newOps) || getAddress(newOps) === ZeroAddress) {
    throw new Error('New ops must be a valid non-zero address');
  }
  const code = implementationBytecode.toLowerCase();
  const present = NODE_OPS_SETTERS.filter(method => {
    const fragment = nodeOpsSetterInterface.getFunction(method);
    return fragment !== null && code.includes(fragment.selector.slice(2));
  });
  if (present.length !== 1) {
    throw new Error(
      `Implementation must expose exactly one ops setter (config or setOps); found ${present.length}`
    );
  }
  const [method] = present;
  return {
    method,
    data: nodeOpsSetterInterface.encodeFunctionData(method, [getAddress(newOps)]),
  };
}

/** Verifies a live node satisfies the separation policy and, when given, the expected owner/ops. */
export async function verifyNodeOwnership(
  provider: Provider,
  node: string,
  expected?: Partial<NodeOwnershipPolicy>,
): Promise<NodeOwnership> {
  const observed = await readNodeOwnership(provider, node);
  assertNodeOwnershipPolicy(observed);
  if (expected?.owner && getAddress(expected.owner) !== observed.owner) {
    throw new Error(
      `Node ${observed.node} owner ${observed.owner} does not match expected ${getAddress(expected.owner)}`
    );
  }
  if (expected?.ops && getAddress(expected.ops) !== observed.ops) {
    throw new Error(
      `Node ${observed.node} ops ${observed.ops} does not match expected ${getAddress(expected.ops)}`
    );
  }
  return observed;
}
