/**
 * Deploy the full Transparent SyncNode governance stack:
 *
 *   Safe 2/3  ->  TimelockController  ->  ProxyAdmin (per node)  ->  TransparentUpgradeableProxy
 *                                                                      (bootstrapped on EmptyLogic)
 *   + SyncNodeFactory, + the upgrade-line implementations DataNode / SyncEngineV2 / SyncEngineV3
 *     (deployed only; each node is moved along the line later through governance)
 *
 * SyncEngineV3 binds Permit2 immutably: canonical Permit2 (or PERMIT2_ADDRESS) on public networks,
 * a MockPermit2 on local networks.
 *
 * Local run (ephemeral chain, no secrets):
 *   npx hardhat run scripts/deploy.ts
 *
 * Public network (GUARDED — requires explicit confirm + an existing Safe):
 *   $env:SEPOLIA_RPC_URL=...; $env:DEPLOYER_PRIVATE_KEY=...; $env:SAFE_ADDRESS=0x...;
 *   $env:PUBLIC_NETWORK_CONFIRM='sepolia';
 *   npx hardhat run scripts/deploy.ts --network sepolia
 *
 * It never writes to a public network unless PUBLIC_NETWORK_CONFIRM matches the
 * selected network name.
 */
import * as fs from 'fs';
import * as path from 'path';
import hre, { ethers } from 'hardhat';
import { CANONICAL_PERMIT2 } from './lib/mainnetFork';

const MIN_DELAY = Number(process.env.MIN_DELAY ?? 2 * 24 * 60 * 60); // default 2 days

function isLocalNetwork(name: string): boolean {
  return name === 'hardhat' || name === 'localhost';
}

async function resolveSafe(networkName: string): Promise<{ address: string; mock: boolean }> {
  if (isLocalNetwork(networkName)) {
    const signers = await ethers.getSigners();
    const owners = [signers[2], signers[3], signers[4]].map((s) => s.address);
    const MockSafe = await ethers.getContractFactory('MockSafe');
    const safe = await MockSafe.deploy(owners, 2);
    await safe.waitForDeployment();
    return { address: await safe.getAddress(), mock: true };
  }
  const external = process.env.SAFE_ADDRESS?.trim();
  if (!external) {
    throw new Error('SAFE_ADDRESS (existing Gnosis Safe) is required on public networks');
  }
  return { address: ethers.getAddress(external), mock: false };
}

async function resolvePermit2(networkName: string): Promise<{ address: string; mock: boolean }> {
  if (isLocalNetwork(networkName)) {
    const MockPermit2 = await ethers.getContractFactory('MockPermit2');
    const permit2 = await MockPermit2.deploy();
    await permit2.waitForDeployment();
    return { address: await permit2.getAddress(), mock: true };
  }
  const address = ethers.getAddress(process.env.PERMIT2_ADDRESS?.trim() || CANONICAL_PERMIT2);
  if ((await ethers.provider.getCode(address)) === '0x') {
    throw new Error(`No Permit2 code at ${address} on ${networkName}`);
  }
  return { address, mock: false };
}

async function deployImpl(name: string, args: unknown[] = []): Promise<string> {
  const Impl = await ethers.getContractFactory(name);
  const impl = await Impl.deploy(...args);
  await impl.waitForDeployment();
  return impl.getAddress();
}

async function main(): Promise<void> {
  const networkName = hre.network.name;

  if (!isLocalNetwork(networkName) && process.env.PUBLIC_NETWORK_CONFIRM !== networkName) {
    throw new Error(
      `Refusing to deploy to public network "${networkName}" without PUBLIC_NETWORK_CONFIRM=${networkName}`,
    );
  }

  const [deployer] = await ethers.getSigners();
  const factoryAdmin = isLocalNetwork(networkName) ? (await ethers.getSigners())[1] : deployer;

  console.log(`Network: ${networkName}`);
  console.log(`Deployer: ${deployer.address}`);

  const safe = await resolveSafe(networkName);
  console.log(`Safe (2/3): ${safe.address}${safe.mock ? ' [mock]' : ''}`);

  // Timelock: Safe is sole proposer + executor; no admin backdoor.
  const Timelock = await ethers.getContractFactory('TimelockController');
  const timelock = await Timelock.deploy(MIN_DELAY, [safe.address], [safe.address], ethers.ZeroAddress);
  await timelock.waitForDeployment();
  const timelockAddr = await timelock.getAddress();
  console.log(`TimelockController: ${timelockAddr} (minDelay=${MIN_DELAY}s)`);

  // Bootstrap implementation + factory (each node's ProxyAdmin owned by Timelock).
  const EmptyLogic = await ethers.getContractFactory('EmptyLogic');
  const emptyLogic = await EmptyLogic.deploy();
  await emptyLogic.waitForDeployment();
  const emptyLogicAddr = await emptyLogic.getAddress();
  console.log(`EmptyLogic (bootstrap impl): ${emptyLogicAddr}`);

  const Factory = await ethers.getContractFactory('SyncNodeFactory');
  const factory = await Factory.deploy(emptyLogicAddr, factoryAdmin.address, timelockAddr);
  await factory.waitForDeployment();
  const factoryAddr = await factory.getAddress();
  console.log(`SyncNodeFactory: ${factoryAddr}`);

  // Upgrade-line implementations (deployed now; wired in later via governance, one step at a time).
  const dataNodeImpl = await deployImpl('DataNode');
  console.log(`DataNode (upgrade step 1 impl): ${dataNodeImpl}`);
  const syncEngineV2Impl = await deployImpl('SyncEngineV2');
  console.log(`SyncEngineV2 (upgrade step 2 impl): ${syncEngineV2Impl}`);
  const permit2 = await resolvePermit2(networkName);
  console.log(`Permit2: ${permit2.address}${permit2.mock ? ' [mock]' : ''}`);
  const syncEngineV3Impl = await deployImpl('SyncEngineV3', [permit2.address]);
  console.log(`SyncEngineV3 (upgrade step 3 impl): ${syncEngineV3Impl}`);

  // Create one node (bootstrapped on EmptyLogic) for the configured owner.
  const nodeOwner = ethers.getAddress(process.env.NODE_OWNER?.trim() || deployer.address);
  await (await factory.connect(factoryAdmin).createSpenderFor(nodeOwner)).wait();
  const nodeProxy = await factory.getSpender(nodeOwner);
  console.log(`Node proxy for ${nodeOwner}: ${nodeProxy}`);

  const record = {
    network: networkName,
    chainId: Number((await ethers.provider.getNetwork()).chainId),
    deployedAt: new Date().toISOString(),
    deployer: deployer.address,
    safe: { address: safe.address, mock: safe.mock, threshold: 2 },
    timelock: { address: timelockAddr, minDelaySeconds: MIN_DELAY },
    factory: { address: factoryAddr, admin: factoryAdmin.address },
    emptyLogic: emptyLogicAddr,
    implementations: { dataNode: dataNodeImpl, syncEngineV2: syncEngineV2Impl, syncEngineV3: syncEngineV3Impl },
    permit2,
    node: { owner: nodeOwner, proxy: nodeProxy },
  };

  const outDir = path.join(__dirname, '..', 'deployments');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, `${networkName}.json`);
  fs.writeFileSync(outPath, JSON.stringify(record, null, 2) + '\n');
  console.log(`Deployment record written: ${path.relative(process.cwd(), outPath)}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
