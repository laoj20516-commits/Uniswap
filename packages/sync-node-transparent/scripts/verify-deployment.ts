/**
 * Post-deploy topology verification for the Transparent SyncNode stack.
 *
 * Reads deployments/<network>.json (written by deploy.ts) and asserts the governance
 * invariants that make the stack safe to hand off:
 *
 *   - each node proxy's ProxyAdmin is owned by the TimelockController (not the factory,
 *     not the deployer);
 *   - the Timelock grants PROPOSER_ROLE and EXECUTOR_ROLE to the Safe, and its minDelay
 *     matches the manifest;
 *   - the node proxy is bootstrapped on EmptyLogic and owned by the configured node owner;
 *   - the factory registry agrees (getSpender / isRegisteredSpender);
 *   - the upgrade-line implementations report the expected versions, and SyncEngineV3 is
 *     bound to the recorded Permit2 (which has code).
 *
 * Usage:
 *   npx hardhat run scripts/verify-deployment.ts                 # reads deployments/hardhat.json
 *   npx hardhat run scripts/verify-deployment.ts --network sepolia
 *
 * Read-only: performs no transactions.
 */
import * as fs from 'fs';
import * as path from 'path';
import hre, { ethers } from 'hardhat';
import { EmptyLogic__factory, SyncEngineV3__factory } from '../types/generated';

const EXPECTED_VERSIONS = {
  emptyLogic: 'EmptyLogic v3.2-OZ5-Transparent',
  dataNode: 'DataNode v3.3-OZ5-Transparent',
  syncEngineV2: 'SyncEngineV2 v2.3-OZ5-Transparent',
  syncEngineV3: 'SyncEngineV3 v3.1-OZ5-Transparent-Permit2',
} as const;

// ERC-1967 admin slot: bytes32(uint256(keccak256('eip1967.proxy.admin')) - 1)
const ADMIN_SLOT = '0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103';

interface DeploymentRecord {
  network: string;
  chainId: number;
  safe: { address: string; mock: boolean; threshold: number };
  timelock: { address: string; minDelaySeconds: number };
  factory: { address: string; admin: string };
  emptyLogic: string;
  implementations: { dataNode: string; syncEngineV2: string; syncEngineV3: string };
  permit2: { address: string; mock: boolean };
  node: { owner: string; proxy: string };
}

async function readProxyAdmin(proxyAddr: string): Promise<string> {
  const raw = await ethers.provider.getStorage(proxyAddr, ADMIN_SLOT);
  return ethers.getAddress('0x' + raw.slice(26));
}

const checks: { name: string; ok: boolean; detail: string }[] = [];
function check(name: string, ok: boolean, detail: string): void {
  checks.push({ name, ok, detail });
  console.log(`${ok ? '  ok ' : ' FAIL'}  ${name} — ${detail}`);
}

async function main(): Promise<void> {
  const networkName = hre.network.name;
  const file = path.join(__dirname, '..', 'deployments', `${networkName}.json`);
  if (!fs.existsSync(file)) {
    throw new Error(`No deployment record at ${path.relative(process.cwd(), file)} (run deploy first)`);
  }
  const record = JSON.parse(fs.readFileSync(file, 'utf8')) as DeploymentRecord;
  console.log(`Verifying deployment: ${path.relative(process.cwd(), file)}\n`);

  // 1) ProxyAdmin ownership of the node proxy.
  const proxyAdminAddr = await readProxyAdmin(record.node.proxy);
  const proxyAdmin = await ethers.getContractAt('ProxyAdmin', proxyAdminAddr);
  const proxyAdminOwner = await proxyAdmin.owner();
  check(
    'ProxyAdmin owned by Timelock',
    proxyAdminOwner.toLowerCase() === record.timelock.address.toLowerCase(),
    `admin=${proxyAdminAddr} owner=${proxyAdminOwner}`,
  );
  check(
    'ProxyAdmin not owned by factory',
    proxyAdminOwner.toLowerCase() !== record.factory.address.toLowerCase(),
    `factory=${record.factory.address}`,
  );

  // 2) Timelock roles + delay.
  const timelock = await ethers.getContractAt('TimelockController', record.timelock.address);
  const proposerRole = await timelock.PROPOSER_ROLE();
  const executorRole = await timelock.EXECUTOR_ROLE();
  check(
    'Safe has PROPOSER_ROLE',
    await timelock.hasRole(proposerRole, record.safe.address),
    `safe=${record.safe.address}`,
  );
  check(
    'Safe has EXECUTOR_ROLE',
    await timelock.hasRole(executorRole, record.safe.address),
    `safe=${record.safe.address}`,
  );
  const minDelay = await timelock.getMinDelay();
  check(
    'Timelock minDelay matches manifest',
    minDelay === BigInt(record.timelock.minDelaySeconds),
    `onchain=${minDelay}s manifest=${record.timelock.minDelaySeconds}s`,
  );

  // 3) Node proxy bootstrap state.
  const node = EmptyLogic__factory.connect(record.node.proxy, ethers.provider);
  const nodeVersion = await node.version();
  check(
    'Node bootstrapped on EmptyLogic',
    nodeVersion === EXPECTED_VERSIONS.emptyLogic,
    `version="${nodeVersion}"`,
  );
  const nodeOwner = await node.owner();
  check(
    'Node owner is configured owner',
    nodeOwner.toLowerCase() === record.node.owner.toLowerCase(),
    `owner=${nodeOwner}`,
  );

  // 4) Factory registry agreement.
  const factory = await ethers.getContractAt('SyncNodeFactory', record.factory.address);
  const registered = await factory.getSpender(record.node.owner);
  check(
    'Factory getSpender matches node proxy',
    registered.toLowerCase() === record.node.proxy.toLowerCase(),
    `getSpender=${registered}`,
  );
  check(
    'Factory isRegisteredSpender(node)',
    await factory.isRegisteredSpender(record.node.proxy),
    `node=${record.node.proxy}`,
  );

  // 5) Upgrade-line implementations.
  for (const key of ['dataNode', 'syncEngineV2', 'syncEngineV3'] as const) {
    const implVersion = await EmptyLogic__factory.connect(record.implementations[key], ethers.provider).version();
    check(`${key} impl version`, implVersion === EXPECTED_VERSIONS[key], `version="${implVersion}"`);
  }
  const boundPermit2 = await SyncEngineV3__factory.connect(record.implementations.syncEngineV3, ethers.provider).permit2();
  check(
    'SyncEngineV3 bound to recorded Permit2',
    boundPermit2.toLowerCase() === record.permit2.address.toLowerCase(),
    `permit2=${boundPermit2}${record.permit2.mock ? ' [mock]' : ''}`,
  );
  check(
    'Permit2 has code',
    (await ethers.provider.getCode(boundPermit2)) !== '0x',
    `permit2=${boundPermit2}`,
  );

  const failed = checks.filter((c) => !c.ok);
  console.log('');
  if (failed.length > 0) {
    throw new Error(`${failed.length} governance invariant(s) failed: ${failed.map((c) => c.name).join(', ')}`);
  }
  console.log(`All ${checks.length} governance invariants hold for ${networkName}.`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
