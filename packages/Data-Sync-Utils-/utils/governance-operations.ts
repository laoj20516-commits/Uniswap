import { Interface, ZeroAddress, ZeroHash, getAddress, id, isAddress } from 'ethers';
import { hashOperation, type GovernanceOperation } from './governance';
import {
  NODE_REINITIALIZERS,
  encodeNodeReinitializer,
  isNodeReinitializer,
  type NodeReinitializer,
} from './node-reinitializers';

const factoryInterface = new Interface([
  'function createSpender(address owner)',
  'function approveImplementation(address implementation, uint64 version)',
  'function setProxyUpgradeTarget(address proxy, address target)',
  'function upgradeSpender(address proxy)',
  'function upgradeSpenderWithData(address proxy, bytes data)',
  'function setImplementationTemplate(address implementation)',
  'function batchUpgradeAllSpenders()',
  'function upgradeSpendersPage(uint256 cursor, uint256 pageSize, bytes data)',
  'function updateBatchLimit(uint96 newLimit)',
]);

export type FactoryOperationKind =
  | 'create-spender'
  | 'approve-implementation'
  | 'canary-set'
  | 'canary-clear'
  | 'canary-upgrade'
  | 'set-template'
  | 'batch-upgrade-all'
  | 'upgrade-page'
  | 'update-batch-limit';

export interface EncodeFactoryOperationInput {
  kind: FactoryOperationKind;
  factory: string;
  delay: string | number;
  /** create-spender: owner of the new node. */
  owner?: string;
  node?: string;
  implementation?: string;
  implementationVersion?: string | number;
  batchLimit?: number;
  /** canary-upgrade / upgrade-page: reinitializer to run inside upgradeToAndCall. */
  initializer?: string;
  /** upgrade-page: first index into the Factory spenders array. */
  cursor?: number;
  /** upgrade-page: nodes per page (1..batchUpgradeLimit). */
  pageSize?: number;
  predecessor?: string;
  salt?: string;
}

function optionalReinitializer(value: string | undefined): NodeReinitializer | undefined {
  if (value === undefined || value === '' || value === 'none') return undefined;
  if (!isNodeReinitializer(value)) {
    throw new Error(`initializer must be one of ${NODE_REINITIALIZERS.join(', ')} or none`);
  }
  return value;
}

function requireIntegerAtLeast(value: number | undefined, label: string, min: number): number {
  if (value === undefined || !Number.isSafeInteger(value) || value < min) {
    throw new Error(`${label} must be an integer >= ${min}`);
  }
  return value;
}

function requireAddress(value: string | undefined, label: string, allowZero = false): string {
  if (!value || !isAddress(value)) {
    throw new Error(`${label} must be a valid address`);
  }
  const address = getAddress(value);
  if (!allowZero && address === ZeroAddress) {
    throw new Error(`${label} must not be the zero address`);
  }
  return address;
}

function requireDelay(value: string | number): string {
  const delay = String(value);
  if (!/^\d+$/.test(delay) || BigInt(delay) < 1n) {
    throw new Error('delay must be an unsigned integer >= 1');
  }
  return delay;
}

const MAX_UINT64 = (1n << 64n) - 1n;

function requireImplementationVersion(value: string | number | undefined): bigint {
  const raw = value === undefined ? '' : String(value);
  if (!/^\d+$/.test(raw)) {
    throw new Error('implementationVersion must be an unsigned integer in [1, 2^64-1]');
  }
  const version = BigInt(raw);
  if (version < 1n || version > MAX_UINT64) {
    throw new Error('implementationVersion must be an unsigned integer in [1, 2^64-1]');
  }
  return version;
}

/** Encode Factory admin/upgrader calldata into a Timelock GovernanceOperation. */
export function encodeFactoryOperation(
  input: EncodeFactoryOperationInput
): GovernanceOperation & { kind: FactoryOperationKind } {
  const factory = requireAddress(input.factory, 'factory');
  const delay = requireDelay(input.delay);
  const predecessor = input.predecessor ?? ZeroHash;
  const salt = input.salt ?? id(`${input.kind}-${Date.now()}`);
  if (!/^0x[0-9a-fA-F]{64}$/.test(predecessor) || !/^0x[0-9a-fA-F]{64}$/.test(salt)) {
    throw new Error('predecessor and salt must be bytes32 hex values');
  }

  let data: string;
  switch (input.kind) {
  case 'create-spender': {
    const owner = requireAddress(input.owner, 'owner');
    data = factoryInterface.encodeFunctionData('createSpender', [owner]);
    break;
  }
  case 'approve-implementation': {
    const implementation = requireAddress(input.implementation, 'implementation');
    const version = requireImplementationVersion(input.implementationVersion);
    data = factoryInterface.encodeFunctionData('approveImplementation', [
      implementation,
      version,
    ]);
    break;
  }
  case 'canary-set': {
    const node = requireAddress(input.node, 'node');
    const implementation = requireAddress(input.implementation, 'implementation');
    data = factoryInterface.encodeFunctionData('setProxyUpgradeTarget', [
      node,
      implementation,
    ]);
    break;
  }
  case 'canary-clear': {
    const node = requireAddress(input.node, 'node');
    data = factoryInterface.encodeFunctionData('setProxyUpgradeTarget', [
      node,
      ZeroAddress,
    ]);
    break;
  }
  case 'canary-upgrade': {
    const node = requireAddress(input.node, 'node');
    const initializer = optionalReinitializer(input.initializer);
    data = initializer
      ? factoryInterface.encodeFunctionData('upgradeSpenderWithData', [
        node,
        encodeNodeReinitializer(initializer),
      ])
      : factoryInterface.encodeFunctionData('upgradeSpender', [node]);
    break;
  }
  case 'upgrade-page': {
    const cursor = requireIntegerAtLeast(input.cursor, 'cursor', 0);
    const pageSize = requireIntegerAtLeast(input.pageSize, 'pageSize', 1);
    data = factoryInterface.encodeFunctionData('upgradeSpendersPage', [
      cursor,
      pageSize,
      encodeNodeReinitializer(optionalReinitializer(input.initializer)),
    ]);
    break;
  }
  case 'set-template': {
    const implementation = requireAddress(input.implementation, 'implementation');
    data = factoryInterface.encodeFunctionData('setImplementationTemplate', [
      implementation,
    ]);
    break;
  }
  case 'batch-upgrade-all':
    data = factoryInterface.encodeFunctionData('batchUpgradeAllSpenders', []);
    break;
  case 'update-batch-limit': {
    if (
      input.batchLimit === undefined ||
        !Number.isSafeInteger(input.batchLimit) ||
        input.batchLimit < 1
    ) {
      throw new Error('batchLimit must be a positive integer');
    }
    data = factoryInterface.encodeFunctionData('updateBatchLimit', [
      input.batchLimit,
    ]);
    break;
  }
  default:
    throw new Error(`Unsupported kind: ${String(input.kind)}`);
  }

  return {
    kind: input.kind,
    target: factory,
    value: '0',
    data,
    predecessor,
    salt,
    delay,
  };
}

/** OZ TimelockController marks executed operations with timestamp 1. */
const TIMELOCK_DONE_TIMESTAMP = 1n;

export type TimelockOperationState =
  | { state: 'unset' }
  | { state: 'done' }
  | { state: 'waiting'; readyAt: bigint; secondsRemaining: bigint }
  | { state: 'ready'; readyAt: bigint };

/** Interpret TimelockController.getTimestamp(id) against the latest block time. */
export function timelockOperationState(
  timestamp: bigint,
  blockTimestamp: bigint
): TimelockOperationState {
  if (timestamp === 0n) return { state: 'unset' };
  if (timestamp === TIMELOCK_DONE_TIMESTAMP) return { state: 'done' };
  if (timestamp > blockTimestamp) {
    return {
      state: 'waiting',
      readyAt: timestamp,
      secondsRemaining: timestamp - blockTimestamp,
    };
  }
  return { state: 'ready', readyAt: timestamp };
}

const UPGRADE_KINDS = new Set<FactoryOperationKind>([
  'canary-upgrade',
  'batch-upgrade-all',
  'upgrade-page',
]);

/**
 * CREATE2 address a create-spender operation was scheduled with. The address is
 * fixed by (owner, spenderNonces[owner], implementationTemplate), so it holds at
 * execute time only while neither the owner's nonce nor the template moves.
 */
export interface ScheduledSpender {
  owner: string;
  address: string;
  /** spenderNonces(owner) at prediction time, decimal. */
  ownerNonce: string;
  template: string;
}

export type FactoryOperationArtifact = GovernanceOperation & {
  kind: FactoryOperationKind;
  operationId: string;
  expectedSpender?: ScheduledSpender;
  notes: string[];
};

/** Validates the optional `expectedSpender` block of an operation.json. */
export function parseExpectedSpender(artifact: unknown): ScheduledSpender | undefined {
  if (typeof artifact !== 'object' || artifact === null || !('expectedSpender' in artifact)) {
    return undefined;
  }
  const value: unknown = artifact.expectedSpender;
  if (value === undefined) return undefined;
  if (typeof value !== 'object' || value === null) {
    throw new Error('operation.expectedSpender must be an object');
  }
  const record: Record<string, unknown> = { ...value };
  const field = (key: string): string | undefined => {
    const raw = record[key];
    return typeof raw === 'string' ? raw : undefined;
  };
  const ownerNonce = field('ownerNonce');
  if (ownerNonce === undefined || !/^\d+$/.test(ownerNonce)) {
    throw new Error('operation.expectedSpender.ownerNonce must be an unsigned decimal integer');
  }
  return {
    owner: requireAddress(field('owner'), 'operation.expectedSpender.owner'),
    address: requireAddress(field('address'), 'operation.expectedSpender.address'),
    ownerNonce,
    template: requireAddress(field('template'), 'operation.expectedSpender.template'),
  };
}

/** The operation.json written by encode-operation / safe:prepare and read by governance:execute. */
export function buildOperationArtifact(
  operation: GovernanceOperation & { kind: FactoryOperationKind },
  options: { expectedSpender?: ScheduledSpender } = {}
): FactoryOperationArtifact {
  return {
    ...operation,
    operationId: hashOperation(operation),
    ...(options.expectedSpender ? { expectedSpender: options.expectedSpender } : {}),
    notes: [
      'Post-handoff Factory ADMIN/UPGRADER should live on Timelock only.',
      'Schedule via Safe (PROPOSER), wait minDelay, execute via allowlisted Executor.',
      'yarn update / yarn canary:* / node:create with deployer EOA are bootstrap-only.',
      ...(operation.kind === 'create-spender'
        ? [
          'The node is deployed with CREATE2: its address depends on the owner, ' +
            'spenderNonces(owner) and implementationTemplate, so safe:prepare records it as ' +
            'expectedSpender before scheduling.',
          'governance:execute re-predicts before sending and refuses if the address moved ' +
            '(template changed or another node for this owner was created first); after ' +
            'execution it checks SpenderCreated against expectedSpender.',
        ]
        : []),
      ...(UPGRADE_KINDS.has(operation.kind)
        ? [
          'The Factory does not reject downgrades. Before scheduling, run ' +
            'governance:execute:<network> as a probe: it compares registry versions ' +
            'and refuses a downgrade unless ALLOW_DOWNGRADE=<network>.',
          'The probe also plans initializeV2/initializeV3 per node from its Initializable ' +
            'version and refuses calldata that would skip a pending reinitializer or rerun ' +
            'one; batch-upgrade-all carries no data, use upgrade-page --initializer instead.',
        ]
        : []),
    ],
  };
}

/** Human-readable `name(args)` for Factory calldata produced by encodeFactoryOperation. */
export function describeFactoryCall(data: string): string {
  const call = factoryInterface.parseTransaction({ data });
  if (!call) throw new Error(`Unknown Factory calldata ${data.slice(0, 10)}`);
  return `${call.name}(${call.args.map(String).join(', ')})`;
}

export const FACTORY_OPERATION_KINDS: FactoryOperationKind[] = [
  'create-spender',
  'approve-implementation',
  'canary-set',
  'canary-clear',
  'canary-upgrade',
  'set-template',
  'batch-upgrade-all',
  'upgrade-page',
  'update-batch-limit',
];
