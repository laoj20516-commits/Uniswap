import fs from 'fs';
import path from 'path';
import {
  Contract,
  JsonRpcProvider,
  Provider,
  ZeroAddress,
  getAddress,
  isError,
  keccak256,
} from 'ethers';
import {
  loadDeploymentManifest,
  type DeploymentManifest,
  type SupportedChainId,
} from '../../utils/deployments';
import { GOVERNANCE_ROLES } from '../../utils/governance';
import {
  classifyNodeImplementation,
  resolveEffectiveUpgradeTarget,
} from '../ops/canary-target';
import {
  evaluateImplementationTemplate,
  evaluateManifestRoleHolder,
  evaluateNodeEmergencySurface,
  evaluateNodeUpgradeDirection,
  evaluateNodeUpgradeOverride,
  evaluateSyncEngineRegistration,
  nodeImplementationCheck,
  type ImplementationRegistration,
} from './readiness-rules';

export const IMPLEMENTATION_SLOT =
  '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';

const SUPPORTED_CHAIN_IDS = new Set<number>([1, 11155111, 31337]);

export const FACTORY_ABI = [
  'function hasRole(bytes32,address) view returns (bool)',
  'function implementationTemplate() view returns (address)',
  'function getAllSpenders() view returns (address[])',
  'function implementations(address) view returns (bool approved, uint64 version, bytes32 codeHash)',
  'function proxyUpgradeTarget(address) view returns (address)',
  'function getProxyImplementation(address) view returns (address)',
];

export const NODE_ABI = [
  'function owner() view returns (address)',
  'function factory() view returns (address)',
  'function paused() view returns (bool)',
  'function hasRole(bytes32,address) view returns (bool)',
  'function version() view returns (string)',
];

export const TIMELOCK_ABI = [
  'function getMinDelay() view returns (uint256)',
  'function hasRole(bytes32,address) view returns (bool)',
];

export interface RuntimeContext {
  provider: Provider;
  chainId: SupportedChainId;
  manifest: DeploymentManifest;
}

export interface Check {
  name: string;
  status: 'pass' | 'warning' | 'fail';
  message: string;
  evidence?: unknown;
}

export function option(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

export function requireOption(name: string): string {
  const value = option(name);
  if (!value) throw new Error(`Missing required --${name} option`);
  return value;
}

export function createReadOnlyProvider(): Provider {
  const rpcUrl = option('rpc-url') ?? process.env.RPC_URL;
  if (!rpcUrl) {
    throw new Error('Set RPC_URL or pass --rpc-url; monitoring never loads a signer');
  }
  return new JsonRpcProvider(rpcUrl);
}

export async function loadRuntimeContext(
  provider = createReadOnlyProvider()
): Promise<RuntimeContext> {
  const network = await provider.getNetwork();
  const chainId = Number(network.chainId);
  if (!SUPPORTED_CHAIN_IDS.has(chainId)) {
    throw new Error(`Unsupported chain ID ${chainId}; refusing cross-chain manifest fallback`);
  }
  return {
    provider,
    chainId: chainId as SupportedChainId,
    manifest: loadDeploymentManifest(chainId as SupportedChainId),
  };
}

export interface CodeEvidence {
  address: string;
  present: boolean;
  codeHash: string | null;
  byteLength: number;
}

export async function codeEvidence(provider: Provider, address: string): Promise<CodeEvidence> {
  const code = await provider.getCode(address);
  return {
    address: getAddress(address),
    present: code !== '0x',
    codeHash: code === '0x' ? null : keccak256(code),
    byteLength: code === '0x' ? 0 : (code.length - 2) / 2,
  };
}

async function readRegistration(
  provider: Provider,
  factory: Contract,
  address: string
): Promise<ImplementationRegistration> {
  const [code, info] = await Promise.all([
    codeEvidence(provider, address),
    factory.implementations(address) as Promise<{ approved: boolean; codeHash: string }>,
  ]);
  return {
    address: getAddress(address),
    liveCodeHash: code.codeHash,
    approved: Boolean(info.approved),
    approvedCodeHash: String(info.codeHash),
  };
}

async function readRegistryVersion(factory: Contract, address: string): Promise<bigint> {
  const info = (await factory.implementations(address)) as { version: bigint };
  return BigInt(info.version);
}

function roleCheck(
  actual: boolean,
  label: string,
  account: string,
  role: string
): Check {
  return {
    name: label,
    status: actual ? 'pass' : 'fail',
    message: actual
      ? `${account} has ${role}`
      : `${account} is missing ${role}`,
    evidence: { account, role },
  };
}

export async function inspectOperations(context: RuntimeContext): Promise<{
  generatedAt: string;
  chainId: number;
  finalizedBlock: number;
  manifest: DeploymentManifest;
  checks: Check[];
  code: unknown[];
  nodes: unknown[];
}> {
  const { provider, manifest, chainId } = context;
  const checks: Check[] = [];
  const code: unknown[] = [];
  const nodes: unknown[] = [];
  const latest = await provider.getBlockNumber();
  const confirmations = Math.max(1, manifest.deployment.confirmations);
  const finalizedBlock = Math.max(0, latest - confirmations);
  const factory = new Contract(manifest.contracts.factory, FACTORY_ABI, provider);

  const factoryCode = await codeEvidence(provider, manifest.contracts.factory);
  const factoryExpectedCodeHash = manifest.schemaVersion === 3
    ? Object.values(manifest.evidence.contracts)
      .find(item => getAddress(item.address) === getAddress(manifest.contracts.factory))
      ?.codeHash
    : undefined;
  code.push({ label: 'factory', ...factoryCode });
  checks.push({
    name: 'factory_code',
    status: !factoryCode.present || (factoryExpectedCodeHash &&
      factoryExpectedCodeHash !== factoryCode.codeHash)
      ? 'fail'
      : factoryExpectedCodeHash ? 'pass' : 'warning',
    message: !factoryCode.present
      ? 'Factory has no bytecode'
      : factoryExpectedCodeHash
        ? 'Factory bytecode matches manifest evidence'
        : 'Factory bytecode is present but the manifest has no pinned code hash',
    evidence: {
      ...factoryCode,
      expected: factoryExpectedCodeHash ?? null,
    },
  });

  for (const [name, roleName, role, accounts] of [
    ['factory_admin_role', 'ADMIN_ROLE', GOVERNANCE_ROLES.factoryAdmin, manifest.roles.admins],
    ['factory_upgrader_role', 'UPGRADER_ROLE', GOVERNANCE_ROLES.factoryUpgrader, manifest.roles.upgraders],
  ] as const) {
    for (const account of accounts) {
      checks.push(evaluateManifestRoleHolder({
        name,
        roleName,
        account,
        held: Boolean(await factory.hasRole(role, account)),
        timelock: manifest.governance.timelock,
        environment: manifest.environment,
      }));
    }
  }

  if (manifest.governance.timelock) {
    const timelockAddress = manifest.governance.timelock;
    const timelock = new Contract(timelockAddress, TIMELOCK_ABI, provider);
    const timelockCode = await codeEvidence(provider, timelockAddress);
    code.push({ label: 'timelock', ...timelockCode });
    const actualDelay = BigInt(await timelock.getMinDelay());
    const expectedDelay = BigInt(manifest.governance.minDelaySeconds ?? 0);
    checks.push({
      name: 'timelock_delay',
      status: actualDelay >= expectedDelay && expectedDelay > 0n ? 'pass' : 'fail',
      message: `Timelock delay is ${actualDelay} seconds; manifest requires ${expectedDelay}`,
      evidence: { actual: actualDelay.toString(), expected: expectedDelay.toString() },
    });
    checks.push(roleCheck(
      Boolean(await timelock.hasRole(GOVERNANCE_ROLES.defaultAdmin, timelockAddress)),
      'timelock_self_admin',
      timelockAddress,
      'DEFAULT_ADMIN_ROLE'
    ));
    const openExecutor = Boolean(
      await timelock.hasRole(GOVERNANCE_ROLES.executor, ZeroAddress)
    );
    checks.push({
      name: 'timelock_open_executor',
      status: openExecutor ? 'warning' : 'pass',
      message: openExecutor
        ? 'Timelock execution is open to every account'
        : 'Timelock does not grant EXECUTOR_ROLE to the zero address',
    });
    if (manifest.governance.safe) {
      for (const [name, role] of [
        ['PROPOSER_ROLE', GOVERNANCE_ROLES.proposer],
        ['CANCELLER_ROLE', GOVERNANCE_ROLES.canceller],
      ] as const) {
        checks.push(roleCheck(
          Boolean(await timelock.hasRole(role, manifest.governance.safe)),
          `safe_timelock_${name.toLowerCase()}`,
          manifest.governance.safe,
          name
        ));
      }
    }
    for (const [roleName, role] of [
      ['DEFAULT_ADMIN_ROLE', GOVERNANCE_ROLES.defaultAdmin],
      ['ADMIN_ROLE', GOVERNANCE_ROLES.factoryAdmin],
      ['UPGRADER_ROLE', GOVERNANCE_ROLES.factoryUpgrader],
    ] as const) {
      checks.push(roleCheck(
        Boolean(await factory.hasRole(role, timelockAddress)),
        `timelock_factory_${roleName.toLowerCase()}`,
        timelockAddress,
        roleName
      ));
    }
  } else {
    checks.push({
      name: 'timelock_configuration',
      status: manifest.environment === 'development' ? 'warning' : 'fail',
      message: 'Manifest has no timelock; production governance checks are unavailable',
    });
  }

  const template = getAddress(await factory.implementationTemplate());
  const templateCode = await codeEvidence(provider, template);
  code.push({ label: 'implementationTemplate', ...templateCode });
  const syncEngine = manifest.contracts.syncEngineImplementation;
  checks.push(evaluateImplementationTemplate({
    template: await readRegistration(provider, factory, template),
    manifestDataNode: manifest.schemaVersion === 3
      ? manifest.evidence.contracts.dataNode?.address
      : undefined,
    manifestSyncEngine: syncEngine,
  }));
  checks.push(evaluateSyncEngineRegistration(
    syncEngine ? await readRegistration(provider, factory, syncEngine) : undefined
  ));

  const registered = (await factory.getAllSpenders()) as string[];
  const manifestNodes = new Set(manifest.nodes.map(address => getAddress(address)));
  const runtimeNodes = new Set(registered.map(address => getAddress(address)));
  checks.push({
    name: 'node_inventory',
    status: manifestNodes.size === runtimeNodes.size &&
      [...manifestNodes].every(address => runtimeNodes.has(address)) ? 'pass' : 'fail',
    message: `Manifest has ${manifestNodes.size} nodes; factory reports ${runtimeNodes.size}`,
  });

  let referenceProxyCodeHash: string | null = null;
  for (const address of manifest.nodes) {
    const node = new Contract(address, NODE_ABI, provider);
    const nodeCode = await codeEvidence(provider, address);
    if (referenceProxyCodeHash === null && nodeCode.codeHash) referenceProxyCodeHash = nodeCode.codeHash;
    const owner = getAddress(await node.owner());
    const factoryAddress = getAddress(await node.factory());
    // An implementation without Pausable reverts on paused(); record it as unsupported.
    // RPC failures must not be mistaken for that.
    let paused = false;
    let pauseSupported = false;
    try {
      paused = Boolean(await node.paused());
      pauseSupported = true;
    } catch (error) {
      if (!isError(error, 'CALL_EXCEPTION')) throw error;
    }
    const implementationWord = await provider.getStorage(address, IMPLEMENTATION_SLOT);
    const implementation = getAddress(`0x${implementationWord.slice(-40)}`);
    const implementationCode = implementation === ZeroAddress
      ? { address: implementation, present: false, codeHash: null, byteLength: 0 }
      : await codeEvidence(provider, implementation);
    const implementationBytecode = await provider.getCode(implementation);
    const ownerIsAdmin = Boolean(await node.hasRole(GOVERNANCE_ROLES.defaultAdmin, owner));
    const ownerIsUpgrader = Boolean(await node.hasRole(GOVERNANCE_ROLES.factoryUpgrader, owner));

    nodes.push({
      address: getAddress(address),
      owner,
      factory: factoryAddress,
      paused,
      pauseSupported,
      ownerIsDefaultAdmin: ownerIsAdmin,
      ownerIsUpgrader,
      proxyCodeHash: nodeCode.codeHash,
      implementation,
      implementationCodeHash: implementationCode.codeHash,
    });
    checks.push({
      name: 'node_controls',
      status: nodeCode.present && factoryAddress === getAddress(manifest.contracts.factory) &&
        ownerIsAdmin && ownerIsUpgrader ? 'pass' : 'fail',
      message: `${address}: owner-only emergency authority and factory binding ${
        ownerIsAdmin && ownerIsUpgrader && factoryAddress === getAddress(manifest.contracts.factory)
          ? 'verified' : 'failed'}`,
      evidence: {
        owner,
        factoryAddress,
        paused,
        pauseSupported,
        ownerIsAdmin,
        ownerIsUpgrader,
      },
    });
    checks.push({
      name: 'node_proxy_codehash',
      status: nodeCode.codeHash !== null && nodeCode.codeHash === referenceProxyCodeHash
        ? 'pass' : 'fail',
      message: `${address}: proxy runtime code hash ${
        nodeCode.codeHash === referenceProxyCodeHash ? 'matches fleet' : 'differs from fleet'}`,
      evidence: nodeCode,
    });
    if (!implementationCode.codeHash) {
      checks.push({
        name: 'node_implementation_code',
        status: 'fail',
        message: `${address}: implementation ${implementation} has no bytecode`,
        evidence: implementationCode,
      });
    } else if (!runtimeNodes.has(getAddress(address))) {
      checks.push({
        name: 'node_implementation_code',
        status: 'fail',
        message: `${address}: node is not registered in the Factory`,
        evidence: implementationCode,
      });
    } else {
      const [override, recorded, registration] = await Promise.all([
        factory.proxyUpgradeTarget(address) as Promise<string>,
        factory.getProxyImplementation(address) as Promise<string>,
        readRegistration(provider, factory, implementation),
      ]);
      const effectiveTarget = resolveEffectiveUpgradeTarget(template, override);
      const classification = classifyNodeImplementation({
        liveImplementation: implementation,
        effectiveTarget,
        factoryRecordedImplementation: recorded,
        approved: registration.approved,
        approvedCodeHash: registration.approvedCodeHash,
        liveCodeHash: implementationCode.codeHash,
      });
      checks.push(nodeImplementationCheck({
        node: address,
        implementation,
        effectiveTarget,
        ...classification,
      }));
      checks.push(evaluateNodeUpgradeOverride({
        node: address,
        liveImplementation: implementation,
        template,
        override,
      }));
      const [currentVersion, targetVersion] = await Promise.all([
        readRegistryVersion(factory, implementation),
        readRegistryVersion(factory, effectiveTarget),
      ]);
      checks.push(evaluateNodeUpgradeDirection({
        node: address,
        currentImplementation: implementation,
        currentVersion,
        target: effectiveTarget,
        targetVersion,
      }));
    }
    checks.push(evaluateNodeEmergencySurface({
      node: address,
      implementationBytecode,
      evidence: { owner, paused, pauseSupported },
    }));
  }

  return {
    generatedAt: new Date().toISOString(),
    chainId,
    finalizedBlock,
    manifest,
    checks,
    code,
    nodes,
  };
}

export function writeJson(filePath: string, value: unknown): string {
  const resolved = path.resolve(filePath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  fs.writeFileSync(resolved, `${JSON.stringify(value, null, 2)}\n`, {
    encoding: 'utf8',
    mode: 0o600,
  });
  return resolved;
}
