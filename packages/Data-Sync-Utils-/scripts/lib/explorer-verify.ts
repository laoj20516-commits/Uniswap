/**
 * Verify Factory / implementations / ERC1967 node proxies on a block explorer
 * and link Proxy → Implementation so explorers show SyncEngineV2 / DataNode ABIs
 * (`sync`, `setOps`, …) instead of `ERC1967Proxy#<unrecognized-selector>`.
 *
 * Usage:
 *   yarn verify:explorer:sepolia
 *   yarn audit:sepolia   # same path; auto-links known node proxies
 *   PROXY_ADDRESS=0x... yarn verify:explorer:sepolia
 *   VERIFY_SPENDERS=true yarn verify:explorer:sepolia
 *   LINK_PROXIES=none yarn audit:sepolia   # impl/factory only
 *
 * Requires: ETHERSCAN_API_KEY, network RPC, compiled artifacts, deployment files.
 * Does not send chain transactions.
 */
import hre from 'hardhat';
import { ethers, network } from 'hardhat';
import fs from 'fs';
import path from 'path';
import { Contract, getAddress, isAddress } from 'ethers';
import {
  deploymentManifestPath,
  type SupportedChainId,
} from '../../utils/deployments';
import {
  findCreate2ProxyConstructorArgs,
  nodeInitializeData,
} from '../ops/proxy-constructor-args';
import { factorySupportsSpenderPrediction } from '../ops/spender-address-prediction';

const IMPLEMENTATION_SLOT =
  '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';

const ZERO = '0x0000000000000000000000000000000000000000';

const ERC1967_PROXY_FQN =
  '@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol:ERC1967Proxy';

export type ProxyLinkMode = 'auto' | 'opt-in' | 'none';

export interface ExplorerVerificationOptions {
  /**
   * auto: PROXY_ADDRESS if set, else all known spenders/nodes (audit default)
   * opt-in: only when PROXY_ADDRESS or VERIFY_SPENDERS=true (CLI default)
   * none: skip proxy source verify + ABI link
   */
  linkMode?: ProxyLinkMode;
}

interface DeploymentFile {
  chainId?: number;
  spenderFactory?: string;
  emptyLogicImpl?: string;
  syncEngineImpl?: string;
  syncEngineV2Impl?: string;
  syncEngineV2?: string;
  implementation?: string;
  dataNodeImpl?: string;
  spenders?: string[];
  admins?: string[];
  upgraders?: string[];
  contracts?: Record<string, string>;
}

interface ManifestV3Lite {
  chainId: number;
  contracts?: {
    emptyLogic?: string;
    factory?: string;
    syncEngineImplementation?: string;
  };
  nodes?: string[];
  evidence?: {
    contracts?: Record<
      string,
      { address?: string; constructorArguments?: unknown[] }
    >;
  };
}

interface EtherscanApiResponse {
  status: string;
  message: string;
  result: string;
}

function requireExplorerNetwork(): void {
  if (network.name === 'hardhat' || network.name === 'localhost') {
    throw new Error(
      'Explorer verification is for sepolia/mainnet only (use --network sepolia)'
    );
  }
  if (!process.env.ETHERSCAN_API_KEY?.trim()) {
    throw new Error('ETHERSCAN_API_KEY is required for explorer verification');
  }
}

function networkToChainId(name: string): SupportedChainId {
  if (name === 'mainnet') return 1;
  if (name === 'sepolia') return 11155111;
  throw new Error(`Unsupported explorer network: ${name}`);
}

function loadDeployment(): DeploymentFile {
  const file = path.join(
    __dirname,
    '../../deployments',
    `${network.name}-deployment.json`
  );
  if (!fs.existsSync(file)) {
    throw new Error(`Missing deployment file: ${file}`);
  }
  return JSON.parse(fs.readFileSync(file, 'utf8')) as DeploymentFile;
}

function loadManifest(chainId: SupportedChainId): ManifestV3Lite | undefined {
  const file = deploymentManifestPath(chainId);
  if (!fs.existsSync(file)) {
    return undefined;
  }
  return JSON.parse(fs.readFileSync(file, 'utf8')) as ManifestV3Lite;
}

function resolveLinkMode(
  explicit?: ProxyLinkMode
): ProxyLinkMode {
  if (explicit) {
    return explicit;
  }
  const fromEnv = process.env.LINK_PROXIES?.trim().toLowerCase();
  if (fromEnv === 'auto' || fromEnv === 'opt-in' || fromEnv === 'none') {
    return fromEnv;
  }
  // Dedicated explorer CLI stays opt-in unless env overrides.
  return 'opt-in';
}

async function alreadyVerifiedMessage(error: unknown): Promise<boolean> {
  const text = error instanceof Error ? error.message : String(error);
  return /already verified|Already Verified/i.test(text);
}

async function verifyContract(
  label: string,
  address: string,
  constructorArguments: unknown[] = [],
  contract?: string
): Promise<void> {
  console.log(`\n→ Verifying ${label} at ${address}`);
  try {
    await hre.run('verify:verify', {
      address: getAddress(address),
      constructorArguments,
      ...(contract ? { contract } : {}),
    });
    console.log(`✅ ${label} verified`);
  } catch (error: unknown) {
    if (await alreadyVerifiedMessage(error)) {
      console.log(`✅ ${label} already verified`);
      return;
    }
    console.error(
      `❌ ${label} verify failed:`,
      error instanceof Error ? error.message : error
    );
    throw error;
  }
}

async function readImplementation(proxy: string): Promise<string> {
  const raw = await ethers.provider.getStorage(proxy, IMPLEMENTATION_SLOT);
  const impl = getAddress(`0x${raw.slice(-40)}`);
  if (impl === ZERO) {
    throw new Error(`Proxy ${proxy} has empty ERC-1967 implementation slot`);
  }
  return impl;
}

/**
 * ERC1967Proxy constructor arguments (implementation, initialize calldata).
 * CREATE2 factories: matched against the proxy address (see
 * findCreate2ProxyConstructorArgs). Older CREATE factories cannot be checked
 * that way and keep the previous reconstruction (current implementation,
 * proxyToOps as owner).
 */
async function reconstructProxyConstructorArgs(
  proxy: string,
  factoryAddress: string,
  currentImplementation: string,
  knownImplementations: readonly string[]
): Promise<[string, string]> {
  const factory = await ethers.getContractAt('SyncNodeFactory', factoryAddress);
  const ops = (await factory.proxyToOps(proxy)) as string;

  if (factorySupportsSpenderPrediction(await ethers.provider.getCode(factoryAddress))) {
    const node = new Contract(proxy, ['function owner() view returns (address)'], ethers.provider);
    const owners = [...new Set(
      [(await node.getFunction('owner')()) as string, ops]
        .filter(address => address && address !== ZERO)
        .map(address => getAddress(address))
    )];
    const candidates = await Promise.all(owners.map(async owner => ({
      owner,
      ownerNonceCount: BigInt(await factory.spenderNonces(owner)),
    })));
    const proxyArtifact = await hre.artifacts.readArtifact(ERC1967_PROXY_FQN);
    const match = findCreate2ProxyConstructorArgs({
      proxy,
      factory: factoryAddress,
      proxyCreationCode: proxyArtifact.bytecode,
      candidates,
      implementations: [
        ...knownImplementations,
        (await factory.implementationTemplate()) as string,
        currentImplementation,
      ],
    });
    if (!match) {
      throw new Error(
        `Cannot reconstruct constructor arguments of ${proxy}: no owner ` +
          `(${owners.join(', ')}) / implementation candidate reproduces its CREATE2 address`
      );
    }
    console.log(
      `  CREATE2 match: owner ${match.owner} (nonce ${match.ownerNonce}), ` +
        `initial implementation ${match.implementation}`
    );
    return [match.implementation, match.initData];
  }

  if (!ops || ops === ZERO) {
    throw new Error(
      `Cannot reconstruct initialize calldata: proxyToOps(${proxy}) is empty`
    );
  }
  return [currentImplementation, nodeInitializeData(ops, factoryAddress)];
}

async function etherscanApi(
  chainId: number,
  action: string,
  params: Record<string, string>,
  method: 'GET' | 'POST' = 'GET'
): Promise<EtherscanApiResponse> {
  const apiKey = process.env.ETHERSCAN_API_KEY!.trim();
  const query = new URLSearchParams({
    chainid: String(chainId),
    module: 'contract',
    action,
    apikey: apiKey,
  });

  const url = `https://api.etherscan.io/v2/api?${query.toString()}`;
  const init: RequestInit =
    method === 'POST'
      ? {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(params).toString(),
      }
      : {
        method: 'GET',
      };

  const finalUrl =
    method === 'GET'
      ? `${url}&${new URLSearchParams(params).toString()}`
      : url;

  const response = await fetch(finalUrl, init);
  if (!response.ok) {
    throw new Error(`Etherscan HTTP ${response.status} for action=${action}`);
  }
  return (await response.json()) as EtherscanApiResponse;
}

async function linkProxyImplementation(
  chainId: number,
  proxy: string,
  implementation: string
): Promise<void> {
  console.log(
    `\n→ Linking explorer Proxy ABI: ${proxy} → implementation ${implementation}`
  );
  const submit = await etherscanApi(
    chainId,
    'verifyproxycontract',
    {
      address: proxy,
      expectedimplementation: implementation,
    },
    'POST'
  );

  if (submit.status !== '1') {
    throw new Error(
      `verifyproxycontract failed: ${submit.message} / ${submit.result}`
    );
  }

  const guid = submit.result;
  for (let attempt = 0; attempt < 20; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    const status = await etherscanApi(chainId, 'checkproxyverification', {
      guid,
    });
    if (status.status === '1') {
      console.log(`✅ Proxy linked to implementation (${status.result})`);
      console.log(
        '   Explorer Contract tab should now offer Read/Write as Proxy ' +
          'with SyncEngineV2/DataNode ABI.'
      );
      return;
    }
    if (!/pending/i.test(status.result)) {
      throw new Error(
        `checkproxyverification failed: ${status.message} / ${status.result}`
      );
    }
    console.log('  …proxy link pending');
  }
  throw new Error('Timed out waiting for Etherscan proxy verification');
}

async function verifyProxyAsErc1967(
  chainId: number,
  proxy: string,
  factoryAddress: string,
  skipSourceVerify: boolean,
  knownImplementations: readonly string[]
): Promise<void> {
  const impl = await readImplementation(proxy);
  console.log(`\nNode proxy ${proxy}`);
  console.log(`  ERC-1967 implementation slot → ${impl}`);

  if (!skipSourceVerify) {
    const constructorArguments = await reconstructProxyConstructorArgs(
      proxy,
      factoryAddress,
      impl,
      knownImplementations
    );
    console.log(
      `  reconstructed initialize calldata length=${(constructorArguments[1].length - 2) / 2} bytes`
    );
    await verifyContract(
      'ERC1967Proxy (node)',
      proxy,
      constructorArguments,
      ERC1967_PROXY_FQN
    );
  } else {
    console.log('  SKIP_PROXY_SOURCE_VERIFY=true — source verify skipped');
  }

  await linkProxyImplementation(chainId, getAddress(proxy), impl);
}

function resolveFactoryCtorArgs(
  deployment: DeploymentFile,
  manifest: ManifestV3Lite | undefined
): unknown[] | undefined {
  const fromEvidence =
    manifest?.evidence?.contracts?.factory?.constructorArguments;
  if (Array.isArray(fromEvidence) && fromEvidence.length === 3) {
    return fromEvidence;
  }

  const emptyLogic =
    deployment.emptyLogicImpl ||
    deployment.contracts?.EmptyLogic ||
    manifest?.contracts?.emptyLogic;
  const admin =
    process.env.FACTORY_CTOR_ADMIN?.trim() || deployment.admins?.[0];
  const upgrader =
    process.env.FACTORY_CTOR_UPGRADER?.trim() || deployment.upgraders?.[0];

  if (emptyLogic && admin && upgrader) {
    return [emptyLogic, admin, upgrader];
  }
  return undefined;
}

function collectProxies(
  linkMode: ProxyLinkMode,
  deployment: DeploymentFile,
  manifest: ManifestV3Lite | undefined
): string[] {
  if (linkMode === 'none') {
    return [];
  }

  const proxyEnv = process.env.PROXY_ADDRESS?.trim();
  if (proxyEnv) {
    return [getAddress(proxyEnv)];
  }

  const verifySpenders = process.env.VERIFY_SPENDERS === 'true';
  if (linkMode === 'opt-in' && !verifySpenders) {
    return [];
  }

  // auto, or opt-in with VERIFY_SPENDERS=true
  const fromDeploy = deployment.spenders ?? [];
  const fromManifest = manifest?.nodes ?? [];
  const merged = [...fromDeploy, ...fromManifest];
  const unique = [
    ...new Set(
      merged.filter((p) => isAddress(p)).map((p) => getAddress(p).toLowerCase())
    ),
  ];
  return unique.map((p) => getAddress(p));
}

/**
 * Canonical public-chain explorer verification (source + optional Proxy↔Impl).
 * Used by `yarn verify:explorer:*` and `yarn audit:sepolia` / public `audit`.
 */
export async function runExplorerVerification(
  options: ExplorerVerificationOptions = {}
): Promise<void> {
  requireExplorerNetwork();
  await hre.run('compile');

  const linkMode = resolveLinkMode(options.linkMode);
  const chainId = networkToChainId(network.name);
  const deployment = loadDeployment();
  const manifest = loadManifest(chainId);

  const factory =
    deployment.spenderFactory ||
    deployment.contracts?.SyncNodeFactory ||
    manifest?.contracts?.factory;
  const emptyLogic =
    deployment.emptyLogicImpl ||
    deployment.contracts?.EmptyLogic ||
    manifest?.contracts?.emptyLogic;
  const syncEngine =
    deployment.syncEngineImpl ||
    deployment.syncEngineV2Impl ||
    deployment.syncEngineV2 ||
    deployment.implementation ||
    deployment.contracts?.SyncEngineV2 ||
    manifest?.contracts?.syncEngineImplementation;
  const dataNode = deployment.dataNodeImpl || deployment.contracts?.DataNode;

  if (!factory || !isAddress(factory)) {
    throw new Error('deployment file / manifest missing factory address');
  }

  console.log(`Network: ${network.name} (chainId=${chainId})`);
  console.log(`Factory: ${factory}`);
  console.log(`Proxy link mode: ${linkMode}`);

  const factoryCtor = resolveFactoryCtorArgs(deployment, manifest);
  if (factoryCtor) {
    // Must use EmptyLogic seed from deploy evidence — NOT current template.
    await verifyContract(
      'SyncNodeFactory',
      factory,
      factoryCtor,
      'contracts/factory/SyncNodeFactory.sol:SyncNodeFactory'
    );
  } else {
    console.log(
      '\n⚠️  Skipping SyncNodeFactory verify ' +
        '(need evidence.factory.constructorArguments or emptyLogic + ' +
        'FACTORY_CTOR_ADMIN/UPGRADER).'
    );
  }

  if (emptyLogic && isAddress(emptyLogic)) {
    await verifyContract(
      'EmptyLogic',
      emptyLogic,
      [],
      'contracts/logic/EmptyLogic.sol:EmptyLogic'
    );
  }

  if (syncEngine && isAddress(syncEngine)) {
    // deploy.ts always deploys SyncEngineV2(address(0)) → immutable canonical Permit2.
    await verifyContract(
      'SyncEngineV2',
      syncEngine,
      [ZERO],
      'contracts/logic/SyncEngineV2.sol:SyncEngineV2'
    );
  }

  if (dataNode && isAddress(dataNode)) {
    await verifyContract(
      'DataNode',
      dataNode,
      [ZERO],
      'contracts/proxy/DataNode.sol:DataNode'
    );
  }

  const skipSourceVerify = process.env.SKIP_PROXY_SOURCE_VERIFY === 'true';
  const proxies = collectProxies(linkMode, deployment, manifest);

  if (proxies.length === 0) {
    if (linkMode === 'none') {
      console.log('\nProxy link mode=none — skipped node Proxy↔Impl linking.');
    } else if (linkMode === 'opt-in') {
      console.log(`
No node proxies linked in this run.
  Set PROXY_ADDRESS=0x... or VERIFY_SPENDERS=true, or use yarn audit:sepolia
  (auto-links known nodes) so explorers show sync / setOps by name.
`);
    } else {
      console.log(`
No known node proxies in deployment/manifest to link.
  Create nodes first, or set PROXY_ADDRESS=0x... for a single proxy.
`);
    }
  } else {
    console.log(`\nLinking ${proxies.length} node proxy(ies)…`);
    for (const proxy of proxies) {
      await verifyProxyAsErc1967(
        chainId,
        proxy,
        getAddress(factory),
        skipSourceVerify,
        [emptyLogic, dataNode, syncEngine].filter(
          (address): address is string => !!address && isAddress(address)
        )
      );
    }
  }

  console.log(
    '\nDone. Explorer source / proxy ABI linking ≠ on-chain behavior tests ' +
      '(use yarn node:verify:sepolia for that).'
  );
}
