import { expect } from 'chai';
import { Interface, Signer } from 'ethers';
import { artifacts, ethers } from 'hardhat';
import { loadFixture } from '@nomicfoundation/hardhat-network-helpers';
import type {
  DataNode,
  SyncEngineV2,
  SyncNodeFactory,
} from '../types/generated';

const IMPLEMENTATION_SLOT =
  '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';

/** Factory slots move with its OZ parents' storage, so read them from the compiler output. */
async function factoryStorageSlot(label: string): Promise<bigint> {
  const buildInfo = await artifacts.getBuildInfo(
    'contracts/factory/SyncNodeFactory.sol:SyncNodeFactory'
  );
  const contract: unknown =
    buildInfo?.output.contracts['contracts/factory/SyncNodeFactory.sol']
      ?.SyncNodeFactory;
  const layout =
    typeof contract === 'object' && contract !== null && 'storageLayout' in contract
      ? contract.storageLayout
      : undefined;
  const storage =
    typeof layout === 'object' &&
    layout !== null &&
    'storage' in layout &&
    Array.isArray(layout.storage)
      ? layout.storage
      : [];
  for (const entry of storage) {
    if (
      typeof entry === 'object' &&
      entry !== null &&
      'label' in entry &&
      'slot' in entry &&
      entry.label === label
    ) {
      return BigInt(String(entry.slot));
    }
  }
  throw new Error(`SyncNodeFactory storageLayout has no ${label}`);
}

async function factoryMappingSlot(label: string, key: string): Promise<string> {
  return ethers.keccak256(
    ethers.AbiCoder.defaultAbiCoder().encode(
      ['address', 'uint256'],
      [key, await factoryStorageSlot(label)]
    )
  );
}

describe('Production contract coverage gaps', function () {
  async function factoryFixture() {
    const [deployer, admin, upgrader, owner, other, outsider] =
      await ethers.getSigners();
    const node = await ethers.deployContract('DataNode', [ethers.ZeroAddress]);
    await node.waitForDeployment();
    const factory = await ethers.deployContract('SyncNodeFactory', [
      await node.getAddress(),
      admin.address,
      upgrader.address,
    ]);
    await factory.waitForDeployment();
    const target = await ethers.deployContract('UpgradeBehaviorMock');
    await target.waitForDeployment();

    return {
      deployer,
      admin,
      upgrader,
      owner,
      other,
      outsider,
      node,
      factory,
      target,
    };
  }

  async function create(
    factory: SyncNodeFactory,
    admin: Signer,
    owner: string
  ): Promise<string> {
    await factory.connect(admin).createSpender(owner);
    return factory.userToSpender(owner);
  }

  async function approveImpl(
    factory: SyncNodeFactory,
    admin: Signer,
    impl: string
  ): Promise<void> {
    await factory.connect(admin).approveImplementation(impl, 2n);
  }

  describe('SyncNodeFactory strict APIs', function () {
    it('covers constructor defaults and rejects invalid implementations', async function () {
      const [deployer, eoa] = await ethers.getSigners();
      const node = await ethers.deployContract('DataNode', [ethers.ZeroAddress]);
      await node.waitForDeployment();
      const Factory = await ethers.getContractFactory('SyncNodeFactory');

      const defaults = await Factory.deploy(
        await node.getAddress(),
        ethers.ZeroAddress,
        ethers.ZeroAddress
      );
      await defaults.waitForDeployment();
      expect(
        await defaults.hasRole(await defaults.ADMIN_ROLE(), deployer.address)
      ).to.equal(true);
      expect(
        await defaults.hasRole(await defaults.UPGRADER_ROLE(), deployer.address)
      ).to.equal(false);

      await expect(
        Factory.deploy(ethers.ZeroAddress, deployer.address, deployer.address)
      ).to.be.revertedWith('Invalid implementation address');
      await expect(
        Factory.deploy(eoa.address, deployer.address, deployer.address)
      ).to.be.revertedWith('Implementation has no code');
    });

    it('sets, replaces, and clears per-proxy upgrade targets', async function () {
      const { admin, upgrader, owner, outsider, factory, node, target } =
        await loadFixture(factoryFixture);
      const proxy = await create(factory, admin, owner.address);

      await expect(
        factory
          .connect(outsider)
          .setProxyUpgradeTarget(proxy, await target.getAddress())
      ).to.be.reverted;
      await expect(
        factory
          .connect(admin)
          .setProxyUpgradeTarget(outsider.address, await target.getAddress())
      ).to.be.revertedWith('Proxy not registered');
      await expect(
        factory.connect(admin).setProxyUpgradeTarget(proxy, outsider.address)
      ).to.be.revertedWithCustomError(factory, 'ImplementationNotApproved');

      const targetAddr = await target.getAddress();
      const nodeAddr = await node.getAddress();
      await approveImpl(factory, admin, targetAddr);
      await expect(
        factory.connect(admin).setProxyUpgradeTarget(proxy, targetAddr)
      )
        .to.emit(factory, 'ProxyUpgradeTargetSet')
        .withArgs(proxy, ethers.ZeroAddress, targetAddr);
      await expect(factory.connect(upgrader).upgradeSpender(proxy))
        .to.emit(factory, 'SpenderUpgraded')
        .withArgs(proxy, nodeAddr, targetAddr, '0x');
      await expect(
        factory.connect(admin).setProxyUpgradeTarget(proxy, ethers.ZeroAddress)
      )
        .to.emit(factory, 'ProxyUpgradeTargetSet')
        .withArgs(proxy, await target.getAddress(), ethers.ZeroAddress);
      expect(await factory.proxyUpgradeTarget(proxy)).to.equal(
        ethers.ZeroAddress
      );
    });

    it('batch-upgrades all spenders across boundaries and handles an empty set', async function () {
      const { admin, upgrader, owner, other, outsider, factory, target } =
        await loadFixture(factoryFixture);

      await expect(
        factory.connect(upgrader).batchUpgradeAllSpenders()
      ).not.to.emit(factory, 'BatchOperationStarted');

      const proxies = [
        await create(factory, admin, owner.address),
        await create(factory, admin, other.address),
        await create(factory, admin, outsider.address),
      ];
      await factory.connect(admin).updateBatchLimit(2);
      const targetAddr = await target.getAddress();
      await approveImpl(factory, admin, targetAddr);
      await factory.connect(admin).setImplementationTemplate(targetAddr);

      await expect(factory.connect(upgrader).batchUpgradeAllSpenders())
        .to.emit(factory, 'BatchOperationCompleted')
        .withArgs(3, 3, 0);
      for (const proxy of proxies) {
        expect(await ethers.provider.getStorage(proxy, IMPLEMENTATION_SLOT)).to
          .equal(ethers.zeroPadValue(await target.getAddress(), 32));
      }
    });

    it('reports unregistered and reason/panic/low-level batch failures', async function () {
      const { admin, upgrader, owner, outsider, factory, target } =
        await loadFixture(factoryFixture);
      const proxy = await create(factory, admin, owner.address);
      const targetAddr = await target.getAddress();
      await approveImpl(factory, admin, targetAddr);
      await factory.connect(admin).setImplementationTemplate(targetAddr);
      const behavior = new Interface([
        'function succeed()',
        'function revertWithReason()',
        'function revertWithPanic()',
        'function revertWithPanicZero()',
        'function revertWithCustomError()',
        'function revertWithoutData()',
        'function revertWithShortData()',
        'function revertWithMalformedError()',
      ]);

      await expect(
        factory
          .connect(upgrader)
          .batchUpgradeSpenders([outsider.address], '0x')
      )
        .to.emit(factory, 'UpgradeFailed')
        .withArgs(outsider.address, ethers.ZeroAddress, 'Proxy not registered');

      await expect(
        factory
          .connect(upgrader)
          .batchUpgradeSpenders(
            [proxy],
            behavior.encodeFunctionData('succeed')
          )
      )
        .to.emit(factory, 'BatchOperationCompleted')
        .withArgs(1, 1, 0);

      const exactCases: Array<[string, string]> = [
        ['revertWithReason', 'expected reason'],
        ['revertWithPanic', 'Panic: 1'],
        ['revertWithPanicZero', 'Panic: 0'],
        ['revertWithCustomError', 'Custom error: 0xe7d7d4f1'],
      ];
      for (const [method, reason] of exactCases) {
        await expect(
          factory
            .connect(upgrader)
            .batchUpgradeSpenders(
              [proxy],
              behavior.encodeFunctionData(method)
            )
        )
          .to.emit(factory, 'UpgradeFailed')
          .withArgs(proxy, targetAddr, reason);
      }
      for (const method of [
        'revertWithoutData',
        'revertWithShortData',
        'revertWithMalformedError',
      ]) {
        await expect(
          factory
            .connect(upgrader)
            .batchUpgradeSpenders(
              [proxy],
              behavior.encodeFunctionData(method)
            )
        ).to.emit(factory, 'UpgradeFailed');
      }
    });

    it('validates batch controls, custom data, roles, and query edges', async function () {
      const { admin, upgrader, owner, outsider, factory, node, target } =
        await loadFixture(factoryFixture);
      expect(await factory.getSpenderCount()).to.equal(0);
      expect(await factory.getAllSpenders()).to.deep.equal([]);
      expect(await factory.getOpsSpenders(owner.address)).to.deep.equal([]);
      expect(await factory.getProxyOps(outsider.address)).to.equal(
        ethers.ZeroAddress
      );
      expect(await factory.isOpsOfProxy(owner.address, outsider.address)).to
        .equal(false);
      expect(await factory.isSpenderRegistered(outsider.address)).to.equal(
        false
      );

      await expect(
        factory.connect(outsider).updateBatchLimit(1)
      ).to.be.reverted;
      await expect(
        factory
          .connect(outsider)
          .setImplementationTemplate(await target.getAddress())
      ).to.be.reverted;
      await expect(
        factory.connect(admin).setImplementationTemplate(ethers.ZeroAddress)
      ).to.be.revertedWith('Invalid implementation');
      await expect(
        factory.connect(admin).updateBatchLimit(0)
      ).to.be.revertedWith('Invalid batch size');
      await expect(
        factory.connect(admin).updateBatchLimit(101)
      ).to.be.revertedWith('Invalid batch size');

      const proxy = await create(factory, admin, owner.address);
      expect(await factory.isOpsOfProxy(owner.address, proxy)).to.equal(true);
      const targetAddr = await target.getAddress();
      const nodeAddr = await node.getAddress();
      await approveImpl(factory, admin, targetAddr);
      await factory.connect(admin).setImplementationTemplate(targetAddr);
      const data = target.interface.encodeFunctionData('succeed');
      await expect(
        factory.connect(outsider).upgradeSpenderWithData(proxy, data)
      ).to.be.reverted;
      await expect(
        factory
          .connect(upgrader)
          .upgradeSpenderWithData(outsider.address, data)
      ).to.be.revertedWith('Proxy not registered');
      await expect(factory.connect(upgrader).upgradeSpenderWithData(proxy, data))
        .to.emit(factory, 'SpenderUpgraded')
        .withArgs(proxy, nodeAddr, targetAddr, data);
    });

    it('repairs mappings for same-owner and non-last owner moves', async function () {
      const { admin, owner, other, outsider, node, factory } =
        await loadFixture(factoryFixture);
      const first = await create(factory, admin, owner.address);
      const second = await create(factory, admin, owner.address);
      const third = await create(factory, admin, owner.address);
      const firstNode = node.attach(first) as DataNode;

      // DataNode V1: identical ops is a no-op (no Factory callback)
      await firstNode.connect(owner).setOps(owner.address);
      expect(await firstNode.ops()).to.equal(owner.address);

      // Factory still accepts same-ops syncOps from the registered proxy
      await ethers.provider.send('hardhat_setBalance', [
        first,
        '0x1000000000000000',
      ]);
      const firstSigner = await ethers.getImpersonatedSigner(first);
      await expect(
        factory.connect(firstSigner).syncOps(owner.address, owner.address)
      )
        .to.emit(factory, 'OpsSynced')
        .withArgs(owner.address, owner.address, first);
      await ethers.provider.send('hardhat_stopImpersonatingAccount', [first]);

      await firstNode.connect(owner).setOps(other.address);
      expect(await factory.getOpsSpenders(owner.address)).to.deep.equal([
        third,
        second,
      ]);
      expect(await factory.userToSpender(owner.address)).to.equal(third);

      await expect(
        factory.connect(outsider).syncOps(owner.address, other.address)
      ).to.be.revertedWith('Caller not registered proxy');
      await ethers.provider.send('hardhat_setBalance', [
        second,
        '0x1000000000000000',
      ]);
      const secondSigner = await ethers.getImpersonatedSigner(second);
      await expect(
        factory
          .connect(secondSigner)
          .syncOps(owner.address, ethers.ZeroAddress)
      ).to.be.revertedWith('Invalid new ops');
      await ethers.provider.send('hardhat_stopImpersonatingAccount', [second]);
    });
  });

  describe('DataNode validation', function () {
    it('rejects EOA Permit2 overrides and invalid proxy initialization', async function () {
      const [owner, other] = await ethers.getSigners();
      const Node = await ethers.getContractFactory('DataNode');
      await expect(Node.deploy(other.address)).to.be.revertedWithCustomError(
        Node,
        'InvalidContractAddress'
      );
      const implementation = await Node.deploy(ethers.ZeroAddress);
      await implementation.waitForDeployment();
      const Proxy = await ethers.getContractFactory('ERC1967Proxy');

      await expect(
        Proxy.deploy(
          await implementation.getAddress(),
          Node.interface.encodeFunctionData('initialize', [
            owner.address,
            ethers.ZeroAddress,
          ])
        )
      ).to.be.revertedWith('Factory cannot be zero address');
      await expect(
        Proxy.deploy(
          await implementation.getAddress(),
          Node.interface.encodeFunctionData('initialize', [
            ethers.ZeroAddress,
            owner.address,
          ])
        )
      ).to.be.revertedWith('Owner cannot be zero address');
    });

    it('enforces node owner configuration and factory-only upgrades', async function () {
      const { admin, owner, other, outsider, node, factory } =
        await loadFixture(factoryFixture);
      const proxyAddress = await create(factory, admin, owner.address);
      const proxy = node.attach(proxyAddress) as DataNode;

      await expect(proxy.connect(outsider).setOps(other.address)).to.be.reverted;
      await expect(
        proxy.connect(owner).setOps(ethers.ZeroAddress)
      ).to.be.revertedWith('Operations address cannot be zero');
      // No-op when ops unchanged (skips Factory syncOps)
      await proxy.connect(owner).setOps(owner.address);
      expect(await proxy.ops()).to.equal(owner.address);
      await expect(proxy.connect(owner).pause()).to.not.be.reverted;
      expect(await proxy.paused()).to.equal(true);
      await expect(proxy.connect(outsider).unpause()).to.be.reverted;
      await expect(proxy.connect(owner).unpause()).to.not.be.reverted;
      expect(await proxy.paused()).to.equal(false);
      await expect(proxy.connect(outsider).pause()).to.be.reverted;
      await expect(
        proxy.connect(outsider).setMaxBatchSize(2)
      ).to.be.reverted;
      await expect(
        proxy.connect(owner).setMaxBatchSize(0)
      ).to.be.revertedWith('Batch size cannot be zero');
      await proxy.connect(owner).setMaxBatchSize(2);
      expect(await proxy.maxBatchSize()).to.equal(2);

      await ethers.provider.send('hardhat_setBalance', [
        await factory.getAddress(),
        '0x1000000000000000',
      ]);
      const factorySigner = await ethers.getImpersonatedSigner(
        await factory.getAddress()
      );
      await expect(
        proxy
          .connect(factorySigner)
          .upgradeToAndCall(ethers.ZeroAddress, '0x')
      ).to.be.revertedWith('Invalid implementation: Zero address');
      await ethers.provider.send('hardhat_stopImpersonatingAccount', [
        await factory.getAddress(),
      ]);
    });
  });

  describe('EmptyLogic lifecycle', function () {
    it('covers version, receive, initialize edges, and factory-only upgrades', async function () {
      const [owner, outsider] = await ethers.getSigners();
      const logic = await ethers.deployContract('EmptyLogic');
      await logic.waitForDeployment();
      expect(await logic.version()).to.equal('EmptyLogic v1.3-RG-Layout');

      const Proxy = await ethers.getContractFactory('ERC1967Proxy');
      await expect(
        Proxy.deploy(
          await logic.getAddress(),
          logic.interface.encodeFunctionData('initialize', [
            owner.address,
            ethers.ZeroAddress,
          ])
        )
      ).to.be.revertedWith('Factory=0');
      await expect(
        Proxy.deploy(
          await logic.getAddress(),
          logic.interface.encodeFunctionData('initialize', [
            ethers.ZeroAddress,
            owner.address,
          ])
        )
      ).to.be.revertedWith('Owner=0');

      const factory = await ethers.deployContract('SyncNodeFactory', [
        await logic.getAddress(),
        owner.address,
        owner.address,
      ]);
      await factory.waitForDeployment();
      await factory.createSpender(owner.address);
      const proxyAddress = await factory.userToSpender(owner.address);
      const proxy = logic.attach(proxyAddress) as typeof logic;

      await owner.sendTransaction({ to: proxyAddress, value: 1n });
      expect(await ethers.provider.getBalance(proxyAddress)).to.equal(1n);

      await expect(
        proxy.connect(outsider).upgradeToAndCall(await logic.getAddress(), '0x')
      ).to.be.reverted;

      await ethers.provider.send('hardhat_setBalance', [
        await factory.getAddress(),
        '0x1000000000000000',
      ]);
      const factorySigner = await ethers.getImpersonatedSigner(
        await factory.getAddress()
      );
      await expect(
        proxy
          .connect(factorySigner)
          .upgradeToAndCall(ethers.ZeroAddress, '0x')
      ).to.be.revertedWithCustomError(proxy, 'InvalidImplementation');
      await ethers.provider.send('hardhat_stopImpersonatingAccount', [
        await factory.getAddress(),
      ]);
    });
  });

  describe('DataNode custom Permit2 constructor', function () {
    it('accepts a contract Permit2 override', async function () {
      const permit2 = await ethers.deployContract('Permit2Mock');
      await permit2.waitForDeployment();
      const node = await ethers.deployContract('DataNode', [
        await permit2.getAddress(),
      ]);
      await node.waitForDeployment();
      expect(await node.permit2()).to.equal(await permit2.getAddress());
    });
  });

  describe('SyncEngineV2 query and validation edges', function () {
    it('covers calculate, empty maintenance, and config failures', async function () {
      const [owner, other] = await ethers.getSigners();
      const permit2 = await ethers.deployContract('Permit2Mock');
      await permit2.waitForDeployment();
      const Engine = await ethers.getContractFactory('SyncEngineV2');
      await expect(
        Engine.deploy(other.address)
      ).to.be.revertedWithCustomError(Engine, 'InvalidContractAddress');

      const engineImpl = await ethers.deployContract('SyncEngineV2', [
        await permit2.getAddress(),
      ]);
      await engineImpl.waitForDeployment();
      const Proxy = await ethers.getContractFactory('ERC1967Proxy');
      await expect(
        Proxy.deploy(
          await engineImpl.getAddress(),
          Engine.interface.encodeFunctionData('initialize', [owner.address, ethers.ZeroAddress])
        )
      ).to.be.revertedWithCustomError(Engine, 'InvalidParams');
      await expect(
        Proxy.deploy(
          await engineImpl.getAddress(),
          Engine.interface.encodeFunctionData('initialize', [ethers.ZeroAddress, owner.address])
        )
      ).to.be.revertedWithCustomError(Engine, 'InvalidParams');
      const factory = await ethers.deployContract('SyncNodeFactory', [
        await engineImpl.getAddress(),
        owner.address,
        owner.address,
      ]);
      await factory.waitForDeployment();
      await factory.createSpender(owner.address);
      const engine = engineImpl.attach(
        await factory.userToSpender(owner.address)
      ) as SyncEngineV2;
      const token = await ethers.deployContract('TestToken', ['Token', 'TOK']);
      await token.waitForDeployment();

      expect(await engine.calculate(ethers.ZeroAddress, owner.address)).to.equal(
        0
      );
      expect(await engine.calculate(await token.getAddress(), owner.address)).to
        .equal(0);
      expect(await engine.calculate(await token.getAddress(), other.address)).to
        .equal(0);
      expect(await engine.calculate(await token.getAddress(), ethers.ZeroAddress))
        .to.equal(0);
      expect(await engine.maintain.staticCall([], [])).to.deep.equal([]);
      expect(
        await engine.maintain.staticCall(
          [await token.getAddress()],
          [other.address]
        )
      ).to.deep.equal([0n]);

      await expect(engine.config(ethers.ZeroAddress)).to.be.revertedWithCustomError(
        engine,
        'InvalidParams'
      );
      await expect(
        engine.connect(other).transferOps(owner.address)
      ).to.be.revertedWithCustomError(engine, 'OnlyOps');
      await expect(
        engine.transferOps(ethers.ZeroAddress)
      ).to.be.revertedWithCustomError(engine, 'InvalidParams');
      await expect(
        engine.rescueERC20(ethers.ZeroAddress, other.address)
      ).to.be.revertedWithCustomError(engine, 'InvalidParams');
      await expect(
        engine.rescueERC20(await token.getAddress(), ethers.ZeroAddress)
      ).to.be.revertedWithCustomError(engine, 'InvalidParams');
      await expect(
        engine.rescueERC20(await token.getAddress(), other.address)
      ).to.be.revertedWithCustomError(engine, 'InvalidParams');

      await ethers.provider.send('hardhat_setBalance', [
        await factory.getAddress(),
        '0x1000000000000000',
      ]);
      const factorySigner = await ethers.getImpersonatedSigner(
        await factory.getAddress()
      );
      await expect(
        engine
          .connect(factorySigner)
          .upgradeToAndCall(ethers.ZeroAddress, '0x')
      ).to.be.revertedWithCustomError(engine, 'InvalidImplementation');
      await ethers.provider.send('hardhat_stopImpersonatingAccount', [
        await factory.getAddress(),
      ]);
    });
  });

  describe('SyncNodeFactory owner-sync edges', function () {
    it('rejects mismatched oldOwner and emits overwrite when target already mapped', async function () {
      const { admin, owner, other, outsider, node, factory } =
        await loadFixture(factoryFixture);
      const first = await create(factory, admin, owner.address);
      const second = await create(factory, admin, other.address);
      const firstNode = node.attach(first) as DataNode;

      await ethers.provider.send('hardhat_setBalance', [
        first,
        '0x1000000000000000',
      ]);
      const firstSigner = await ethers.getImpersonatedSigner(first);
      await expect(
        factory.connect(firstSigner).syncOps(outsider.address, other.address)
      ).to.be.revertedWithCustomError(factory, 'InvalidOpsUpdate');
      await ethers.provider.send('hardhat_stopImpersonatingAccount', [first]);

      await firstNode.connect(owner).setOps(other.address);
      expect(await factory.userToSpender(other.address)).to.equal(first);
      expect(await factory.getOpsSpenders(other.address)).to.include(second);
    });

    it('reverts when proxyIndex storage is corrupted', async function () {
      const { admin, owner, other, factory } = await loadFixture(factoryFixture);
      const proxy = await create(factory, admin, owner.address);
      const indexSlot = await factoryMappingSlot('proxyIndex', proxy);
      await ethers.provider.send('hardhat_setStorageAt', [
        await factory.getAddress(),
        indexSlot,
        ethers.zeroPadValue('0x00', 32),
      ]);

      await ethers.provider.send('hardhat_setBalance', [
        proxy,
        '0x1000000000000000',
      ]);
      const proxySigner = await ethers.getImpersonatedSigner(proxy);
      await expect(
        factory.connect(proxySigner).syncOps(owner.address, other.address)
      ).to.be.revertedWithCustomError(factory, 'OpsIndexCorrupted');
      await ethers.provider.send('hardhat_stopImpersonatingAccount', [proxy]);
    });

    it('reverts when proxyIndex points past the owner array', async function () {
      const { admin, owner, other, factory } = await loadFixture(factoryFixture);
      const proxy = await create(factory, admin, owner.address);
      const indexSlot = await factoryMappingSlot('proxyIndex', proxy);
      await ethers.provider.send('hardhat_setStorageAt', [
        await factory.getAddress(),
        indexSlot,
        ethers.zeroPadValue('0x63', 32),
      ]);

      await ethers.provider.send('hardhat_setBalance', [
        proxy,
        '0x1000000000000000',
      ]);
      const proxySigner = await ethers.getImpersonatedSigner(proxy);
      await expect(
        factory.connect(proxySigner).syncOps(owner.address, other.address)
      ).to.be.revertedWithCustomError(factory, 'OpsIndexCorrupted');
      await ethers.provider.send('hardhat_stopImpersonatingAccount', [proxy]);
    });

    it('reverts when proxyIndex points at a different proxy slot', async function () {
      const { admin, owner, other, factory } = await loadFixture(factoryFixture);
      const first = await create(factory, admin, owner.address);
      const second = await create(factory, admin, owner.address);
      // Keep proxyIndex[first]=1 but put second at slot 0 → oldOwnerSpenders[0] != first
      const arraySlot = await factoryMappingSlot('opsToSpenders', owner.address);
      const element0 = ethers.keccak256(arraySlot);
      await ethers.provider.send('hardhat_setStorageAt', [
        await factory.getAddress(),
        element0,
        ethers.zeroPadValue(second, 32),
      ]);

      await ethers.provider.send('hardhat_setBalance', [
        first,
        '0x1000000000000000',
      ]);
      const proxySigner = await ethers.getImpersonatedSigner(first);
      await expect(
        factory.connect(proxySigner).syncOps(owner.address, other.address)
      ).to.be.revertedWithCustomError(factory, 'OpsIndexCorrupted');
      await ethers.provider.send('hardhat_stopImpersonatingAccount', [first]);
    });

    it('repairs when userToSpender is already zero before owner move', async function () {
      const { admin, owner, other, factory } = await loadFixture(factoryFixture);
      const proxy = await create(factory, admin, owner.address);
      const userSlot = await factoryMappingSlot('userToSpender', owner.address);
      await ethers.provider.send('hardhat_setStorageAt', [
        await factory.getAddress(),
        userSlot,
        ethers.zeroPadValue(ethers.ZeroAddress, 32),
      ]);
      expect(await factory.userToSpender(owner.address)).to.equal(
        ethers.ZeroAddress
      );

      const node = (await ethers.getContractAt('DataNode', proxy)) as DataNode;
      await node.connect(owner).setOps(other.address);
      expect(await factory.userToSpender(owner.address)).to.equal(
        ethers.ZeroAddress
      );
      expect(await factory.userToSpender(other.address)).to.equal(proxy);
    });

    it('repairs stale userToSpender pointing at an unregistered address', async function () {
      const { admin, owner, other, factory } = await loadFixture(factoryFixture);
      const proxy = await create(factory, admin, owner.address);
      const userSlot = await factoryMappingSlot('userToSpender', owner.address);
      await ethers.provider.send('hardhat_setStorageAt', [
        await factory.getAddress(),
        userSlot,
        ethers.zeroPadValue(other.address, 32),
      ]);
      expect(await factory.userToSpender(owner.address)).to.equal(other.address);

      const node = (await ethers.getContractAt('DataNode', proxy)) as DataNode;
      await node.connect(owner).setOps(other.address);
      expect(await factory.userToSpender(owner.address)).to.equal(
        ethers.ZeroAddress
      );
      expect(await factory.userToSpender(other.address)).to.equal(proxy);
    });
  });

  describe('initializer and factory reentrancy branches', function () {
    it('rejects double initialize on EmptyLogic and DataNode proxies', async function () {
      const { admin, owner, node, factory } = await loadFixture(factoryFixture);
      const proxyAddress = await create(factory, admin, owner.address);
      const proxy = node.attach(proxyAddress) as DataNode;
      await expect(
        proxy.initialize(owner.address, await factory.getAddress())
      ).to.be.reverted;

      const logic = await ethers.deployContract('EmptyLogic');
      await logic.waitForDeployment();
      const emptyFactory = await ethers.deployContract('SyncNodeFactory', [
        await logic.getAddress(),
        admin.address,
        admin.address,
      ]);
      await emptyFactory.waitForDeployment();
      await emptyFactory.connect(admin).createSpender(owner.address);
      const emptyProxy = logic.attach(
        await emptyFactory.userToSpender(owner.address)
      ) as typeof logic;
      await expect(
        emptyProxy.initialize(owner.address, await emptyFactory.getAddress())
      ).to.be.reverted;
    });

    it('blocks reentrant createSpender during initialize', async function () {
      const [admin, owner] = await ethers.getSigners();
      const initLogic = await ethers.deployContract('ReentrantInitLogic');
      await initLogic.waitForDeployment();
      const factory = await ethers.deployContract('SyncNodeFactory', [
        await initLogic.getAddress(),
        admin.address,
        admin.address,
      ]);
      await factory.waitForDeployment();
      await expect(factory.connect(admin).createSpender(owner.address)).to.emit(
        factory,
        'SpenderCreated'
      );
    });

    it('blocks reentrant upgrades across factory entrypoints', async function () {
      const { admin, upgrader, owner, outsider, factory } =
        await loadFixture(factoryFixture);
      const proxy = await create(factory, admin, owner.address);
      const target = await ethers.deployContract('ReentrantUpgradeMock');
      await target.waitForDeployment();
      const targetAddr = await target.getAddress();
      await approveImpl(factory, admin, targetAddr);
      await factory.connect(admin).setImplementationTemplate(targetAddr);

      await expect(
        factory.connect(outsider).batchUpgradeAllSpenders()
      ).to.be.reverted;
      await expect(
        factory.connect(outsider).batchUpgradeSpenders([proxy], '0x')
      ).to.be.reverted;
      await expect(factory.connect(outsider).upgradeSpender(proxy)).to.be
        .reverted;
      await expect(
        factory.connect(outsider).upgradeSpendersPage(0, 1, '0x')
      ).to.be.reverted;

      const factoryAddress = await factory.getAddress();
      const reenterUpgrade = target.interface.encodeFunctionData('reenter', [
        factoryAddress,
        factory.interface.encodeFunctionData('upgradeSpender', [proxy]),
      ]);
      await expect(
        factory.connect(upgrader).upgradeSpenderWithData(proxy, reenterUpgrade)
      ).to.emit(factory, 'SpenderUpgraded');

      const reenterWithData = target.interface.encodeFunctionData('reenter', [
        factoryAddress,
        factory.interface.encodeFunctionData('upgradeSpenderWithData', [
          proxy,
          '0x',
        ]),
      ]);
      await expect(
        factory.connect(upgrader).upgradeSpenderWithData(proxy, reenterWithData)
      ).to.emit(factory, 'SpenderUpgraded');

      const reenterBatch = target.interface.encodeFunctionData('reenter', [
        factoryAddress,
        factory.interface.encodeFunctionData('batchUpgradeSpenders', [
          [proxy],
          '0x',
        ]),
      ]);
      await expect(
        factory.connect(upgrader).batchUpgradeSpenders([proxy], reenterBatch)
      ).to.emit(factory, 'BatchOperationCompleted');

      const reenterPage = target.interface.encodeFunctionData('reenter', [
        factoryAddress,
        factory.interface.encodeFunctionData('upgradeSpendersPage', [
          0,
          1,
          '0x',
        ]),
      ]);
      await expect(
        factory.connect(upgrader).upgradeSpendersPage(0, 1, reenterPage)
      ).to.emit(factory, 'UpgradePageProcessed');

      await factory.connect(admin).setProxyUpgradeTarget(proxy, targetAddr);
      const reenterAll = target.interface.encodeFunctionData('reenter', [
        factoryAddress,
        factory.interface.encodeFunctionData('batchUpgradeAllSpenders'),
      ]);
      await expect(
        factory.connect(upgrader).batchUpgradeSpenders([proxy], reenterAll)
      ).to.emit(factory, 'BatchOperationCompleted');
    });

    it('uses per-proxy upgrade target inside error-handled batch upgrades', async function () {
      const { admin, upgrader, owner, factory, node } =
        await loadFixture(factoryFixture);
      const proxy = await create(factory, admin, owner.address);
      const target = await ethers.deployContract('UpgradeBehaviorMock');
      await target.waitForDeployment();
      const targetAddr = await target.getAddress();
      const nodeAddr = await node.getAddress();
      await approveImpl(factory, admin, targetAddr);
      await factory.connect(admin).setProxyUpgradeTarget(proxy, targetAddr);
      const succeedData = target.interface.encodeFunctionData('succeed');
      await expect(
        factory
          .connect(upgrader)
          .batchUpgradeSpenders([proxy], succeedData)
      )
        .to.emit(factory, 'SpenderUpgraded')
        .withArgs(proxy, nodeAddr, targetAddr, succeedData);
    });

    it('reports Error(string) with an oversized length field as undecodable', async function () {
      const { admin, upgrader, owner, factory } = await loadFixture(factoryFixture);
      const proxy = await create(factory, admin, owner.address);
      const target = await ethers.deployContract('UpgradeBehaviorMock');
      await target.waitForDeployment();
      const targetAddr = await target.getAddress();
      await approveImpl(factory, admin, targetAddr);
      await factory.connect(admin).setImplementationTemplate(targetAddr);
      await expect(
        factory
          .connect(upgrader)
          .batchUpgradeSpenders(
            [proxy],
            target.interface.encodeFunctionData('revertWithOversizedErrorLength')
          )
      )
        .to.emit(factory, 'UpgradeFailed')
        .withArgs(proxy, targetAddr, 'Error (undecodable)');
    });
  });

  describe('Implementation registry', function () {
    it('approves, queries latestSpenderByOps, and revokes soft-upgrade targets', async function () {
      const { admin, upgrader, owner, factory, node, target } =
        await loadFixture(factoryFixture);
      const proxy = await create(factory, admin, owner.address);
      const nodeAddr = await node.getAddress();
      const targetAddr = await target.getAddress();

      expect(await factory.latestSpenderByOps(owner.address)).to.equal(proxy);

      await expect(
        factory.connect(admin).approveImplementation(ethers.ZeroAddress, 2n)
      ).to.be.revertedWith('Invalid implementation');
      await expect(
        factory.connect(admin).revokeImplementation(ethers.ZeroAddress)
      ).to.be.revertedWith('Invalid implementation');
      await expect(
        factory.connect(admin).approveImplementation(targetAddr, 0n)
      ).to.be.revertedWith('Invalid version');

      await approveImpl(factory, admin, targetAddr);
      const info = await factory.implementations(targetAddr);
      expect(info.approved).to.equal(true);
      expect(info.version).to.equal(2n);

      await factory.connect(admin).setImplementationTemplate(targetAddr);
      await factory.connect(admin).revokeImplementation(targetAddr);
      const revoked = await factory.implementations(targetAddr);
      expect(revoked.approved).to.equal(false);

      await expect(
        factory.connect(admin).setImplementationTemplate(targetAddr)
      ).to.be.revertedWithCustomError(factory, 'ImplementationNotApproved');

      // Soft path: canary target revoked → UpgradeFailed, not hard revert
      await approveImpl(factory, admin, targetAddr);
      await factory.connect(admin).setProxyUpgradeTarget(proxy, targetAddr);
      await factory.connect(admin).revokeImplementation(targetAddr);
      await expect(
        factory.connect(upgrader).batchUpgradeSpenders([proxy], '0x')
      )
        .to.emit(factory, 'UpgradeFailed')
        .withArgs(proxy, targetAddr, 'Implementation not approved');

      // Atomic path still hard-reverts when template/target unapproved
      await expect(
        factory.connect(upgrader).upgradeSpender(proxy)
      ).to.be.revertedWithCustomError(factory, 'ImplementationNotApproved');

      // Restore approved template for fixture hygiene
      await approveImpl(factory, admin, nodeAddr);
      await factory.connect(admin).setImplementationTemplate(nodeAddr);
    });

    it('covers registry access control and UUID edge rejects', async function () {
      const { admin, owner, outsider, factory } = await loadFixture(factoryFixture);
      const [deployer] = await ethers.getSigners();

      await expect(
        factory.connect(outsider).approveImplementation(owner.address, 2n)
      ).to.be.reverted;
      await expect(
        factory.connect(outsider).revokeImplementation(owner.address)
      ).to.be.reverted;

      await expect(
        factory.connect(admin).approveImplementation(owner.address, 2n)
      ).to.be.revertedWith('Implementation has no code');

      const shortRet = await ethers.deployContract('BadProxiableUUIDShortReturn');
      await shortRet.waitForDeployment();
      await expect(
        factory
          .connect(admin)
          .approveImplementation(await shortRet.getAddress(), 2n)
      ).to.be.revertedWith('Implementation is not UUPS compatible');

      const reverter = await ethers.deployContract('BadProxiableUUIDRevert');
      await reverter.waitForDeployment();
      await expect(
        factory
          .connect(admin)
          .approveImplementation(await reverter.getAddress(), 2n)
      ).to.be.revertedWith('Implementation is not UUPS compatible');

      const wrongUuid = await ethers.deployContract('BadProxiableUUIDWrongValue');
      await wrongUuid.waitForDeployment();
      await expect(
        factory
          .connect(admin)
          .approveImplementation(await wrongUuid.getAddress(), 2n)
      ).to.be.revertedWith('Implementation is not UUPS compatible');

      const seed = await ethers.deployContract('EmptyLogic');
      await seed.waitForDeployment();
      const factoryZeroRoles = await ethers.deployContract('SyncNodeFactory', [
        await seed.getAddress(),
        ethers.ZeroAddress,
        ethers.ZeroAddress,
      ]);
      await factoryZeroRoles.waitForDeployment();
      expect(
        await factoryZeroRoles.hasRole(
          await factoryZeroRoles.ADMIN_ROLE(),
          deployer.address
        )
      ).to.equal(true);
    });

    it('enforces monotonic approve versions and registry views', async function () {
      const { admin, upgrader, owner, factory, node, target } =
        await loadFixture(factoryFixture);
      const proxy = await create(factory, admin, owner.address);
      const nodeAddr = await node.getAddress();
      const targetAddr = await target.getAddress();

      const [approved0, version0] = await factory.getImplementationInfo(nodeAddr);
      expect(approved0).to.equal(true);
      expect(version0).to.equal(1n);
      expect(await factory.getProxyImplementation(proxy)).to.equal(nodeAddr);
      await expect(
        factory.getProxyImplementation(owner.address)
      ).to.be.revertedWith('Proxy not registered');

      await approveImpl(factory, admin, targetAddr);
      await expect(
        factory.connect(admin).approveImplementation(targetAddr, 2n)
      ).to.be.revertedWith('Version must increase');
      await factory.connect(admin).approveImplementation(targetAddr, 3n);
      const [, version3, codeHash] = await factory.getImplementationInfo(targetAddr);
      expect(version3).to.equal(3n);
      expect(codeHash).to.not.equal(ethers.ZeroHash);

      // Swap runtime code after approval → hard and soft paths reject hash drift
      await factory.connect(admin).setProxyUpgradeTarget(proxy, targetAddr);
      const other = await ethers.deployContract('EmptyLogic');
      await other.waitForDeployment();
      const otherCode = await ethers.provider.getCode(await other.getAddress());
      await ethers.provider.send('hardhat_setCode', [targetAddr, otherCode]);

      await expect(
        factory.connect(admin).setImplementationTemplate(targetAddr)
      ).to.be.revertedWith('Implementation code hash changed');
      await expect(
        factory.connect(upgrader).batchUpgradeSpenders([proxy], '0x')
      )
        .to.emit(factory, 'UpgradeFailed')
        .withArgs(proxy, targetAddr, 'Implementation code hash changed');
      await expect(
        factory.connect(upgrader).upgradeSpender(proxy)
      ).to.be.revertedWith('Implementation code hash changed');

      // Wipe code after approval → hard + soft "has no code" paths
      const target2 = await ethers.deployContract('UpgradeBehaviorMock');
      await target2.waitForDeployment();
      const target2Addr = await target2.getAddress();
      await factory.connect(admin).approveImplementation(target2Addr, 2n);
      await factory.connect(admin).setProxyUpgradeTarget(proxy, target2Addr);
      await ethers.provider.send('hardhat_setCode', [target2Addr, '0x']);
      await expect(
        factory.connect(admin).setImplementationTemplate(target2Addr)
      ).to.be.revertedWith('Implementation has no code');
      await expect(
        factory.connect(upgrader).batchUpgradeSpenders([proxy], '0x')
      )
        .to.emit(factory, 'UpgradeFailed')
        .withArgs(proxy, target2Addr, 'Implementation has no code');
    });

    it('rejects initializeV2 from non-factory callers and when already at reinitializer version 2', async function () {
      const { admin, owner, upgrader, factory } = await loadFixture(factoryFixture);
      const syncEngine = await ethers.deployContract('SyncEngineV2', [
        ethers.ZeroAddress,
      ]);
      await syncEngine.waitForDeployment();
      const syncAddr = await syncEngine.getAddress();
      await approveImpl(factory, admin, syncAddr);
      await factory.connect(admin).setImplementationTemplate(syncAddr);
      await factory.connect(admin).createSpender(owner.address);
      const proxy = await factory.userToSpender(owner.address);

      const engine = syncEngine.attach(proxy) as SyncEngineV2;
      await expect(engine.connect(owner).initializeV2()).to.be.revertedWithCustomError(
        engine,
        'Unauthorized'
      );

      const initV2 = engine.interface.encodeFunctionData('initializeV2');
      await factory.connect(upgrader).upgradeSpenderWithData(proxy, initV2);
      await expect(
        factory.connect(upgrader).upgradeSpenderWithData(proxy, initV2)
      ).to.be.revertedWithCustomError(engine, 'InvalidInitialization');
    });
  });
});
