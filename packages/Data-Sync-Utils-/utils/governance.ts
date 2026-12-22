import * as fs from 'fs';
import { AbiCoder, Interface, ZeroAddress, ZeroHash, getAddress, isAddress, keccak256, toUtf8Bytes } from 'ethers';

export const GOVERNANCE_ROLES = {
  defaultAdmin: ZeroHash,
  factoryAdmin: keccak256(toUtf8Bytes('ADMIN_ROLE')),
  factoryUpgrader: keccak256(toUtf8Bytes('UPGRADER_ROLE')),
  proposer: keccak256(toUtf8Bytes('PROPOSER_ROLE')),
  executor: keccak256(toUtf8Bytes('EXECUTOR_ROLE')),
  canceller: keccak256(toUtf8Bytes('CANCELLER_ROLE')),
} as const;

export interface GovernanceConfig {
  chainId: number;
  safe: string;
  timelock: string;
  factory: string;
  deployer: string;
  timelockAdmin: string;
  minDelay: number;
  executors: string[];
  allowOpenExecutor: boolean;
  safeOwners?: string[];
  safeThreshold?: number;
  safeCodeHash?: string;
  timelockCodeHash?: string;
  /**
   * Treasury / operations hot wallet that governed nodes must use as `ops`.
   * When set, node `owner` must be the Safe and node `ops` must be this address (owner ≠ ops).
   */
  treasury?: string;
}

export interface GovernanceOperation {
  target: string;
  value: string;
  data: string;
  predecessor: string;
  salt: string;
  delay: string;
}

export interface PlannedTransaction {
  stage: 'grant' | 'renounce';
  actor: string;
  to: string;
  value: string;
  data: string;
  description: string;
  requires: string[];
}

export interface SafeTransactionBuilderFile {
  version: '1.0';
  chainId: string;
  createdAt: number;
  meta: {
    name: string;
    description: string;
    txBuilderVersion: string;
    createdFromSafeAddress: string;
    createdFromOwnerAddress: string;
    checksum: string;
  };
  transactions: Array<{
    to: string;
    value: string;
    data: string;
    contractMethod: null;
    contractInputsValues: null;
  }>;
}

const accessControlInterface = new Interface([
  'function grantRole(bytes32 role,address account)',
  'function renounceRole(bytes32 role,address callerConfirmation)',
]);

const timelockInterface = new Interface([
  'function schedule(address target,uint256 value,bytes data,bytes32 predecessor,bytes32 salt,uint256 delay)',
  'function execute(address target,uint256 value,bytes payload,bytes32 predecessor,bytes32 salt) payable',
  'function cancel(bytes32 id)',
]);

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${label} must be a JSON object`);
  }
  return value as Record<string, unknown>;
}

function requireAddress(value: unknown, label: string, allowZero = false): string {
  if (typeof value !== 'string' || !isAddress(value)) {
    throw new Error(`${label} must be a valid address`);
  }
  const address = getAddress(value);
  if (!allowZero && address === ZeroAddress) {
    throw new Error(`${label} must not be the zero address`);
  }
  return address;
}

function requireInteger(value: unknown, label: string, minimum: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < minimum) {
    throw new Error(`${label} must be an integer >= ${minimum}`);
  }
  return value;
}

export function parseGovernanceConfig(value: unknown): GovernanceConfig {
  const input = asRecord(value, 'governance config');
  const allowOpenExecutor = input.allowOpenExecutor;
  if (typeof allowOpenExecutor !== 'boolean') {
    throw new Error('allowOpenExecutor must be explicitly true or false');
  }
  if (!Array.isArray(input.executors)) {
    throw new Error('executors must be an array');
  }

  const executors = input.executors.map((executor, index) =>
    requireAddress(executor, `executors[${index}]`, allowOpenExecutor));
  if (executors.length === 0) {
    throw new Error('at least one explicit executor is required');
  }
  if (executors.includes(ZeroAddress) && !allowOpenExecutor) {
    throw new Error('zero-address executor requires allowOpenExecutor=true');
  }
  if (allowOpenExecutor && executors.some(executor => executor !== ZeroAddress)) {
    throw new Error('open execution must use only the zero-address executor');
  }

  const safeOwners = input.safeOwners === undefined
    ? undefined
    : Array.isArray(input.safeOwners)
      ? input.safeOwners.map((owner, index) =>
        requireAddress(owner, `safeOwners[${index}]`))
      : (() => { throw new Error('safeOwners must be an array'); })();
  const requireBytes32 = (value: unknown, label: string): string | undefined => {
    if (value === undefined) return undefined;
    if (typeof value !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(value)) {
      throw new Error(`${label} must be a bytes32 hex value`);
    }
    return value;
  };
  const safeThreshold = input.safeThreshold === undefined
    ? undefined
    : requireInteger(input.safeThreshold, 'safeThreshold', 1);
  if (safeOwners && safeThreshold && safeThreshold > safeOwners.length) {
    throw new Error('safeThreshold must not exceed safeOwners length');
  }

  const safe = requireAddress(input.safe, 'safe');
  const treasury = input.treasury === undefined
    ? undefined
    : requireAddress(input.treasury, 'treasury');
  if (treasury && treasury === safe) {
    throw new Error('treasury (node ops) must differ from safe (node owner)');
  }

  return {
    chainId: requireInteger(input.chainId, 'chainId', 1),
    safe,
    timelock: requireAddress(input.timelock, 'timelock'),
    factory: requireAddress(input.factory, 'factory'),
    deployer: requireAddress(input.deployer, 'deployer'),
    timelockAdmin: requireAddress(input.timelockAdmin, 'timelockAdmin'),
    minDelay: requireInteger(input.minDelay, 'minDelay', 1),
    executors: [...new Set(executors)],
    allowOpenExecutor,
    safeOwners: safeOwners ? [...new Set(safeOwners)] : undefined,
    safeThreshold,
    safeCodeHash: requireBytes32(input.safeCodeHash, 'safeCodeHash'),
    timelockCodeHash: requireBytes32(input.timelockCodeHash, 'timelockCodeHash'),
    treasury,
  };
}

export function loadGovernanceConfig(filePath: string): GovernanceConfig {
  return parseGovernanceConfig(JSON.parse(fs.readFileSync(filePath, 'utf8')) as unknown);
}

export function parseOperation(value: unknown, minDelay: number): GovernanceOperation {
  const input = asRecord(value, 'operation');
  const data = input.data;
  if (typeof data !== 'string' || !/^0x(?:[0-9a-fA-F]{2})*$/.test(data)) {
    throw new Error('operation.data must be even-length hex calldata');
  }
  const valueString = input.value === undefined ? '0' : String(input.value);
  const delayString = input.delay === undefined ? String(minDelay) : String(input.delay);
  if (!/^\d+$/.test(valueString) || !/^\d+$/.test(delayString)) {
    throw new Error('operation value and delay must be unsigned decimal integers');
  }
  if (BigInt(delayString) < BigInt(minDelay)) {
    throw new Error(`operation delay must be at least the configured minDelay (${minDelay})`);
  }
  const predecessor = input.predecessor === undefined ? ZeroHash : String(input.predecessor);
  const salt = input.salt === undefined ? ZeroHash : String(input.salt);
  if (!/^0x[0-9a-fA-F]{64}$/.test(predecessor) || !/^0x[0-9a-fA-F]{64}$/.test(salt)) {
    throw new Error('operation predecessor and salt must be bytes32 hex values');
  }
  return {
    target: requireAddress(input.target, 'operation.target'),
    value: valueString,
    data,
    predecessor,
    salt,
    delay: delayString,
  };
}

export function hashOperation(operation: GovernanceOperation): string {
  return keccak256(
    AbiCoder.defaultAbiCoder().encode(
      ['address', 'uint256', 'bytes', 'bytes32', 'bytes32'],
      [operation.target, operation.value, operation.data, operation.predecessor, operation.salt],
    ),
  );
}

export function buildTimelockPayloads(operation: GovernanceOperation): {
  operationId: string;
  schedule: string;
  execute: string;
  cancel: string;
} {
  const operationId = hashOperation(operation);
  return {
    operationId,
    schedule: timelockInterface.encodeFunctionData('schedule', [
      operation.target,
      operation.value,
      operation.data,
      operation.predecessor,
      operation.salt,
      operation.delay,
    ]),
    execute: timelockInterface.encodeFunctionData('execute', [
      operation.target,
      operation.value,
      operation.data,
      operation.predecessor,
      operation.salt,
    ]),
    cancel: timelockInterface.encodeFunctionData('cancel', [operationId]),
  };
}

function grant(actor: string, to: string, role: string, account: string, description: string): PlannedTransaction {
  return {
    stage: 'grant',
    actor,
    to,
    value: '0',
    data: accessControlInterface.encodeFunctionData('grantRole', [role, account]),
    description,
    requires: [],
  };
}

function renounce(
  actor: string,
  to: string,
  role: string,
  description: string,
  requires: string[],
): PlannedTransaction {
  return {
    stage: 'renounce',
    actor,
    to,
    value: '0',
    data: accessControlInterface.encodeFunctionData('renounceRole', [role, actor]),
    description,
    requires,
  };
}

export function buildRoleHandoffPlan(config: GovernanceConfig): PlannedTransaction[] {
  const factoryAcceptance = [
    'Timelock has Factory DEFAULT_ADMIN_ROLE',
    'Timelock has Factory ADMIN_ROLE',
    'Timelock has Factory UPGRADER_ROLE',
  ];
  const timelockAcceptance = [
    'Timelock retains its own DEFAULT_ADMIN_ROLE',
    'Safe has Timelock PROPOSER_ROLE',
    'Safe has Timelock CANCELLER_ROLE',
    'Every configured executor has Timelock EXECUTOR_ROLE',
    'Zero-address executor is absent unless explicitly opted in',
  ];
  const grants = [
    grant(config.timelockAdmin, config.timelock, GOVERNANCE_ROLES.proposer, config.safe,
      'Grant Safe the Timelock proposer role'),
    grant(config.timelockAdmin, config.timelock, GOVERNANCE_ROLES.canceller, config.safe,
      'Grant Safe the Timelock canceller role'),
    ...config.executors.map(executor =>
      grant(config.timelockAdmin, config.timelock, GOVERNANCE_ROLES.executor, executor,
        executor === ZeroAddress ? 'Explicitly opt in to open Timelock execution' : `Allowlist executor ${executor}`)),
    grant(config.deployer, config.factory, GOVERNANCE_ROLES.defaultAdmin, config.timelock,
      'Grant Timelock the Factory default admin role'),
    grant(config.deployer, config.factory, GOVERNANCE_ROLES.factoryAdmin, config.timelock,
      'Grant Timelock the Factory admin role'),
    grant(config.deployer, config.factory, GOVERNANCE_ROLES.factoryUpgrader, config.timelock,
      'Grant Timelock the Factory upgrader role'),
  ];
  const renounces = [
    renounce(config.deployer, config.factory, GOVERNANCE_ROLES.factoryAdmin,
      'Deployer renounces Factory admin role', [...factoryAcceptance, ...timelockAcceptance]),
    renounce(config.deployer, config.factory, GOVERNANCE_ROLES.factoryUpgrader,
      'Deployer renounces Factory upgrader role', [...factoryAcceptance, ...timelockAcceptance]),
    renounce(config.deployer, config.factory, GOVERNANCE_ROLES.defaultAdmin,
      'Deployer renounces Factory default admin role', [...factoryAcceptance, ...timelockAcceptance]),
  ];
  if (config.timelockAdmin !== config.timelock) {
    renounces.push(renounce(config.timelockAdmin, config.timelock, GOVERNANCE_ROLES.defaultAdmin,
      'Bootstrap Timelock admin renounces after self-administration is validated',
      [...factoryAcceptance, ...timelockAcceptance]));
  }
  return [...grants, ...renounces];
}

export function buildSafeTransactionBuilder(
  config: GovernanceConfig,
  name: string,
  transactions: Array<Pick<PlannedTransaction, 'actor' | 'to' | 'value' | 'data'>>,
): SafeTransactionBuilderFile {
  const nonSafe = transactions.find(transaction => getAddress(transaction.actor) !== config.safe);
  if (nonSafe) {
    throw new Error(`Safe bundle contains transaction requiring actor ${nonSafe.actor}`);
  }
  return {
    version: '1.0',
    chainId: String(config.chainId),
    createdAt: Date.now(),
    meta: {
      name,
      description: 'Dry-run governance payload; review addresses, roles, ordering, and simulation before signing',
      txBuilderVersion: '1.16.5',
      createdFromSafeAddress: config.safe,
      createdFromOwnerAddress: '',
      checksum: '',
    },
    transactions: transactions.map(transaction => ({
      to: transaction.to,
      value: transaction.value,
      data: transaction.data,
      contractMethod: null,
      contractInputsValues: null,
    })),
  };
}
