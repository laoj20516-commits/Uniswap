import { ethers } from 'hardhat';
import {
  DataNode__factory,
  EmptyLogic__factory,
  MockPermit2__factory,
  ProxyAdmin__factory,
  SyncEngineV2__factory,
  SyncEngineV3__factory,
  SyncNodeFactory__factory,
} from '../../types/generated';

// ERC-1967 admin slot: bytes32(uint256(keccak256('eip1967.proxy.admin')) - 1)
const ADMIN_SLOT = '0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103';
// ERC-1967 implementation slot: bytes32(uint256(keccak256('eip1967.proxy.implementation')) - 1)
const IMPLEMENTATION_SLOT = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';

// OZ Initializable namespaced storage: keccak256(abi.encode(uint256(keccak256("openzeppelin.storage.Initializable")) - 1)) & ~0xff
const INITIALIZABLE_SLOT = '0xf0c57e16840df040f15088dc2f81fe391c3923bec73e23a9662efc9c229c6a00';

async function readAddressSlot(proxyAddr: string, slot: string): Promise<string> {
  const raw = await ethers.provider.getStorage(proxyAddr, slot);
  return ethers.getAddress('0x' + raw.slice(26));
}

export function readProxyAdmin(proxyAddr: string): Promise<string> {
  return readAddressSlot(proxyAddr, ADMIN_SLOT);
}

export function readImplementation(proxyAddr: string): Promise<string> {
  return readAddressSlot(proxyAddr, IMPLEMENTATION_SLOT);
}

/** Lower 8 bytes of the Initializable struct = `_initialized` (uint64). */
export async function readInitializedVersion(proxyAddr: string): Promise<bigint> {
  const raw = await ethers.provider.getStorage(proxyAddr, INITIALIZABLE_SLOT);
  return BigInt(raw) & 0xffffffffffffffffn;
}

/**
 * Deploys the strict upgrade line once (EmptyLogic, DataNode, SyncEngineV2, SyncEngineV3) and one
 * factory-created node still on EmptyLogic. SyncEngineV3 binds `permit2Address` when given (e.g.
 * canonical Permit2 on a mainnet fork), otherwise a freshly deployed MockPermit2. `permit2` is
 * always typed with the MockPermit2 ABI, which mirrors canonical Permit2's functions and errors.
 * ProxyAdmin is owned by an EOA here; the Safe -> Timelock path is covered in governance tests.
 */
export async function deployNodeFixtureWith(options: { permit2Address?: string } = {}) {
  const [deployer, factoryAdmin, proxyAdminOwner, nodeOwner, ops, user, stranger] = await ethers.getSigners();

  const emptyLogic = await new EmptyLogic__factory(deployer).deploy();
  const dataNodeImpl = await new DataNode__factory(deployer).deploy();
  const v2Impl = await new SyncEngineV2__factory(deployer).deploy();
  const permit2Address =
    options.permit2Address ?? (await (await new MockPermit2__factory(deployer).deploy()).getAddress());
  const permit2 = MockPermit2__factory.connect(permit2Address, deployer);
  const v3Impl = await new SyncEngineV3__factory(deployer).deploy(permit2Address);

  const factory = await new SyncNodeFactory__factory(deployer).deploy(
    await emptyLogic.getAddress(),
    factoryAdmin.address,
    proxyAdminOwner.address,
  );
  await (await factory.connect(factoryAdmin).createSpenderFor(nodeOwner.address)).wait();
  const proxyAddr = await factory.getSpender(nodeOwner.address);
  const proxyAdmin = ProxyAdmin__factory.connect(await readProxyAdmin(proxyAddr), proxyAdminOwner);

  const initV2Data = (opsAddr: string): string =>
    SyncEngineV2__factory.createInterface().encodeFunctionData('initializeV2', [opsAddr]);
  const initV3Data = SyncEngineV3__factory.createInterface().encodeFunctionData('initializeV3');

  const upgradeToDataNode = async (): Promise<void> => {
    await (await proxyAdmin.upgradeAndCall(proxyAddr, await dataNodeImpl.getAddress(), '0x')).wait();
  };
  const upgradeToV2 = async (opsAddr: string = ops.address): Promise<void> => {
    await (await proxyAdmin.upgradeAndCall(proxyAddr, await v2Impl.getAddress(), initV2Data(opsAddr))).wait();
  };
  const upgradeToV3 = async (): Promise<void> => {
    await (await proxyAdmin.upgradeAndCall(proxyAddr, await v3Impl.getAddress(), initV3Data)).wait();
  };
  const upgradeThroughV3 = async (): Promise<void> => {
    await upgradeToDataNode();
    await upgradeToV2();
    await upgradeToV3();
  };

  return {
    deployer,
    factoryAdmin,
    proxyAdminOwner,
    nodeOwner,
    ops,
    user,
    stranger,
    emptyLogic,
    dataNodeImpl,
    v2Impl,
    v3Impl,
    permit2,
    permit2Address,
    factory,
    proxyAddr,
    proxyAdmin,
    initV2Data,
    initV3Data,
    upgradeToDataNode,
    upgradeToV2,
    upgradeToV3,
    upgradeThroughV3,
    asEmptyLogic: EmptyLogic__factory.connect(proxyAddr, ethers.provider),
    asDataNode: DataNode__factory.connect(proxyAddr, ethers.provider),
    asV2: SyncEngineV2__factory.connect(proxyAddr, ethers.provider),
    asV3: SyncEngineV3__factory.connect(proxyAddr, ethers.provider),
  };
}

export function deployNodeFixture() {
  return deployNodeFixtureWith();
}
