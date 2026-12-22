import { getAddress, isAddress, ZeroAddress } from 'ethers';

export const DEPLOYMENT_SCHEMA_VERSION = 2 as const;
export const DEPLOYMENT_EVIDENCE_SCHEMA_VERSION = 3 as const;
export const CANONICAL_PERMIT2 = getAddress(
  '0x000000000022D473030F116dDEE9F6B43aC78BA3'
);

export type SupportedChainId = 1 | 11155111 | 31337;

export interface DeploymentContracts {
  emptyLogic: string;
  factory: string;
  syncEngineImplementation?: string;
  permit2: string;
}

export interface DeploymentGovernance {
  safe?: string;
  timelock?: string;
  minDelaySeconds?: number;
}

export interface DeploymentTransaction {
  deployer: string;
  transactionHash?: string;
  blockNumber?: number;
  timestamp: string;
  confirmations: number;
}

export interface DeploymentManifestV2 {
  schemaVersion: typeof DEPLOYMENT_SCHEMA_VERSION;
  chainId: SupportedChainId;
  network: string;
  environment: 'development' | 'testnet' | 'mainnet';
  contracts: DeploymentContracts;
  governance: DeploymentGovernance;
  deployment: DeploymentTransaction;
  roles: {
    admins: string[];
    upgraders: string[];
  };
  nodes: string[];
}

export interface ContractDeploymentEvidence {
  address: string;
  constructorArguments: unknown[];
  transactionHash: string;
  blockNumber: number;
  blockHash: string;
  codeHash: string;
}

export interface RoleObservation {
  contract: string;
  role: string;
  account: string;
  granted: boolean;
}

export interface DeploymentManifestV3
  extends Omit<DeploymentManifestV2, 'schemaVersion'> {
  schemaVersion: typeof DEPLOYMENT_EVIDENCE_SCHEMA_VERSION;
  evidence: {
    capturedAt: string;
    observedBlockNumber: number;
    observedBlockHash: string;
    contracts: Record<string, ContractDeploymentEvidence>;
    roles: RoleObservation[];
  };
}

export type DeploymentManifest = DeploymentManifestV2 | DeploymentManifestV3;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireString(
  value: unknown,
  field: string,
  allowEmpty = false
): string {
  if (typeof value !== 'string' || (!allowEmpty && value.length === 0)) {
    throw new Error(`Deployment manifest field "${field}" must be a string`);
  }
  return value;
}

function requireAddress(
  value: unknown,
  field: string,
  allowEmpty = false
): string {
  const address = requireString(value, field, allowEmpty);
  if (allowEmpty && address === '') {
    return address;
  }
  if (!isAddress(address)) {
    throw new Error(`Deployment manifest field "${field}" is not an address`);
  }
  const checksumAddress = getAddress(address);
  if (checksumAddress === ZeroAddress) {
    throw new Error(`Deployment manifest field "${field}" must not be zero`);
  }
  return checksumAddress;
}

function requireNumber(value: unknown, field: string): number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < 0
  ) {
    throw new Error(
      `Deployment manifest field "${field}" must be a non-negative integer`
    );
  }
  return value;
}

function requireAddresses(value: unknown, field: string): string[] {
  if (!Array.isArray(value)) {
    throw new Error(`Deployment manifest field "${field}" must be an array`);
  }
  return value.map((item, index) =>
    requireAddress(item, `${field}[${index}]`)
  );
}

function requireHash(value: unknown, field: string): string {
  const hash = requireString(value, field);
  if (!/^0x[0-9a-fA-F]{64}$/.test(hash)) {
    throw new Error(`Deployment manifest field "${field}" must be 32 bytes`);
  }
  return hash;
}

export function parseDeploymentManifestV2(
  value: unknown,
  expectedChainId?: number
): DeploymentManifestV2 {
  if (!isRecord(value)) {
    throw new Error('Deployment manifest must be a JSON object');
  }
  if (value.schemaVersion !== DEPLOYMENT_SCHEMA_VERSION) {
    throw new Error('Unsupported deployment manifest schema version');
  }

  const chainId = requireNumber(value.chainId, 'chainId');
  if (![1, 11155111, 31337].includes(chainId)) {
    throw new Error(`Unsupported deployment manifest chainId: ${chainId}`);
  }
  if (expectedChainId !== undefined && chainId !== expectedChainId) {
    throw new Error(
      `Deployment manifest chainId ${chainId} does not match ${expectedChainId}`
    );
  }

  const environment = requireString(value.environment, 'environment');
  if (!['development', 'testnet', 'mainnet'].includes(environment)) {
    throw new Error(`Invalid deployment environment: ${environment}`);
  }
  if (!isRecord(value.contracts)) {
    throw new Error('Deployment manifest contracts must be an object');
  }
  if (!isRecord(value.governance)) {
    throw new Error('Deployment manifest governance must be an object');
  }
  if (!isRecord(value.deployment)) {
    throw new Error('Deployment manifest deployment must be an object');
  }
  if (!isRecord(value.roles)) {
    throw new Error('Deployment manifest roles must be an object');
  }

  const permit2 = requireAddress(value.contracts.permit2, 'contracts.permit2');
  if ((chainId === 1 || chainId === 11155111) && permit2 !== CANONICAL_PERMIT2) {
    throw new Error('Public networks require the canonical Permit2 address');
  }

  const timestamp = requireString(
    value.deployment.timestamp,
    'deployment.timestamp'
  );
  if (Number.isNaN(Date.parse(timestamp))) {
    throw new Error('Deployment timestamp must be an ISO-8601 date');
  }

  const manifest: DeploymentManifestV2 = {
    schemaVersion: DEPLOYMENT_SCHEMA_VERSION,
    chainId: chainId as SupportedChainId,
    network: requireString(value.network, 'network'),
    environment: environment as DeploymentManifestV2['environment'],
    contracts: {
      emptyLogic: requireAddress(
        value.contracts.emptyLogic,
        'contracts.emptyLogic'
      ),
      factory: requireAddress(value.contracts.factory, 'contracts.factory'),
      permit2,
    },
    governance: {},
    deployment: {
      deployer: requireAddress(
        value.deployment.deployer,
        'deployment.deployer'
      ),
      timestamp,
      confirmations: requireNumber(
        value.deployment.confirmations,
        'deployment.confirmations'
      ),
    },
    roles: {
      admins: requireAddresses(value.roles.admins, 'roles.admins'),
      upgraders: requireAddresses(value.roles.upgraders, 'roles.upgraders'),
    },
    nodes: requireAddresses(value.nodes, 'nodes'),
  };

  if (value.contracts.syncEngineImplementation !== undefined) {
    manifest.contracts.syncEngineImplementation = requireAddress(
      value.contracts.syncEngineImplementation,
      'contracts.syncEngineImplementation'
    );
  }
  if (value.governance.safe !== undefined) {
    manifest.governance.safe = requireAddress(
      value.governance.safe,
      'governance.safe'
    );
  }
  if (value.governance.timelock !== undefined) {
    manifest.governance.timelock = requireAddress(
      value.governance.timelock,
      'governance.timelock'
    );
  }
  if (value.governance.minDelaySeconds !== undefined) {
    manifest.governance.minDelaySeconds = requireNumber(
      value.governance.minDelaySeconds,
      'governance.minDelaySeconds'
    );
  }
  if (value.deployment.transactionHash !== undefined) {
    const hash = requireString(
      value.deployment.transactionHash,
      'deployment.transactionHash'
    );
    if (!/^0x[0-9a-fA-F]{64}$/.test(hash)) {
      throw new Error('Deployment transactionHash must be 32 bytes');
    }
    manifest.deployment.transactionHash = hash;
  }
  if (value.deployment.blockNumber !== undefined) {
    manifest.deployment.blockNumber = requireNumber(
      value.deployment.blockNumber,
      'deployment.blockNumber'
    );
  }

  if (
    (chainId === 1 || chainId === 11155111) &&
    (!manifest.governance.safe ||
      !manifest.governance.timelock ||
      !manifest.governance.minDelaySeconds)
  ) {
    throw new Error(
      'Public deployment manifests require Safe, Timelock, and minDelaySeconds'
    );
  }

  return manifest;
}

export function parseDeploymentManifestV3(
  value: unknown,
  expectedChainId?: number
): DeploymentManifestV3 {
  if (!isRecord(value) ||
      value.schemaVersion !== DEPLOYMENT_EVIDENCE_SCHEMA_VERSION) {
    throw new Error('Unsupported deployment manifest schema version');
  }
  const base = parseDeploymentManifestV2(
    { ...value, schemaVersion: DEPLOYMENT_SCHEMA_VERSION },
    expectedChainId
  );
  if (!isRecord(value.evidence)) {
    throw new Error('Deployment manifest evidence must be an object');
  }
  if (!isRecord(value.evidence.contracts)) {
    throw new Error('Deployment manifest evidence.contracts must be an object');
  }
  if (!Array.isArray(value.evidence.roles)) {
    throw new Error('Deployment manifest evidence.roles must be an array');
  }
  const capturedAt = requireString(value.evidence.capturedAt, 'evidence.capturedAt');
  if (Number.isNaN(Date.parse(capturedAt))) {
    throw new Error('Evidence capturedAt must be an ISO-8601 date');
  }

  const contracts: Record<string, ContractDeploymentEvidence> = {};
  for (const [name, rawEvidence] of Object.entries(value.evidence.contracts)) {
    if (!isRecord(rawEvidence)) {
      throw new Error(`Deployment evidence contract "${name}" must be an object`);
    }
    if (!Array.isArray(rawEvidence.constructorArguments)) {
      throw new Error(
        `Deployment manifest field "evidence.contracts.${name}.constructorArguments" must be an array`
      );
    }
    contracts[name] = {
      address: requireAddress(rawEvidence.address, `evidence.contracts.${name}.address`),
      constructorArguments: rawEvidence.constructorArguments,
      transactionHash: requireHash(
        rawEvidence.transactionHash,
        `evidence.contracts.${name}.transactionHash`
      ),
      blockNumber: requireNumber(
        rawEvidence.blockNumber,
        `evidence.contracts.${name}.blockNumber`
      ),
      blockHash: requireHash(rawEvidence.blockHash, `evidence.contracts.${name}.blockHash`),
      codeHash: requireHash(rawEvidence.codeHash, `evidence.contracts.${name}.codeHash`),
    };
  }
  if (Object.keys(contracts).length === 0) {
    throw new Error('Deployment evidence must contain at least one contract');
  }

  const roles = value.evidence.roles.map((rawRole, index): RoleObservation => {
    if (!isRecord(rawRole) || typeof rawRole.granted !== 'boolean') {
      throw new Error(`Deployment evidence role ${index} is malformed`);
    }
    return {
      contract: requireAddress(rawRole.contract, `evidence.roles[${index}].contract`),
      role: requireHash(rawRole.role, `evidence.roles[${index}].role`),
      account: requireAddress(rawRole.account, `evidence.roles[${index}].account`),
      granted: rawRole.granted,
    };
  });

  return {
    ...base,
    schemaVersion: DEPLOYMENT_EVIDENCE_SCHEMA_VERSION,
    evidence: {
      capturedAt,
      observedBlockNumber: requireNumber(
        value.evidence.observedBlockNumber,
        'evidence.observedBlockNumber'
      ),
      observedBlockHash: requireHash(
        value.evidence.observedBlockHash,
        'evidence.observedBlockHash'
      ),
      contracts,
      roles,
    },
  };
}

export function parseDeploymentManifest(
  value: unknown,
  expectedChainId?: number
): DeploymentManifest {
  if (!isRecord(value)) {
    throw new Error('Deployment manifest must be a JSON object');
  }
  if (value.schemaVersion === DEPLOYMENT_SCHEMA_VERSION) {
    return parseDeploymentManifestV2(value, expectedChainId);
  }
  if (value.schemaVersion === DEPLOYMENT_EVIDENCE_SCHEMA_VERSION) {
    return parseDeploymentManifestV3(value, expectedChainId);
  }
  throw new Error('Unsupported deployment manifest schema version');
}
