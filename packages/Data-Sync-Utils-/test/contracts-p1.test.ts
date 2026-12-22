import { expect } from 'chai';
import '@nomicfoundation/hardhat-chai-matchers';
import { ethers } from 'hardhat';
import {
  DataNode,
  EmptyLogic,
  SyncEngineV2,
  SyncNodeFactory,
} from '../types/generated';

const IMPLEMENTATION_SLOT =
  '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';

describe('contracts-p1 upgrade and ownership invariants', function () {
  async function deployFixture() {
    const [deployer, owner, other, third] = await ethers.getSigners();

    const DataNodeFactory = await ethers.getContractFactory('DataNode');
    const implementation = await DataNodeFactory.deploy(ethers.ZeroAddress);
    await implementation.waitForDeployment();

    const Factory = await ethers.getContractFactory('SyncNodeFactory');
    const factory = await Factory.deploy(
      await implementation.getAddress(),
      deployer.address,
      deployer.address
    );
    await factory.waitForDeployment();

    return {
      deployer,
      owner,
      other,
      third,
      DataNodeFactory,
      implementation,
      factory,
    };
  }

  async function createSpender(factory: SyncNodeFactory, owner: string): Promise<string> {
    await factory.createSpender(owner);
    const spenders = await factory.getOpsSpenders(owner);
    return spenders[spenders.length - 1];
  }

  it('uses standard notDelegated proxiableUUID behavior', async function () {
    const { owner, implementation, factory } = await deployFixture();
    const spender = await createSpender(factory, owner.address);
    const proxy = implementation.attach(spender) as DataNode;

    expect(await implementation.proxiableUUID()).to.equal(IMPLEMENTATION_SLOT);
    await expect(proxy.proxiableUUID()).to.be.revertedWithCustomError(
      implementation,
      'UUPSUnauthorizedCallContext'
    );
  });

  it('keeps EmptyLogic and SyncEngineV2 on the same guarded UUPS path', async function () {
    const [, owner] = await ethers.getSigners();
    const EmptyLogicFactory = await ethers.getContractFactory('EmptyLogic');
    const emptyLogic = await EmptyLogicFactory.deploy();
    await emptyLogic.waitForDeployment();
    const SyncEngineFactory = await ethers.getContractFactory('SyncEngineV2');
    const syncEngine = await SyncEngineFactory.deploy(ethers.ZeroAddress);
    await syncEngine.waitForDeployment();
    const Factory = await ethers.getContractFactory('SyncNodeFactory');
    const factory = await Factory.deploy(
      await emptyLogic.getAddress(),
      owner.address,
      owner.address
    );
    await factory.waitForDeployment();
    const spender = await createSpender(factory.connect(owner), owner.address);
    const proxy = emptyLogic.attach(spender) as EmptyLogic;

    expect(await emptyLogic.proxiableUUID()).to.equal(IMPLEMENTATION_SLOT);
    expect(await syncEngine.proxiableUUID()).to.equal(IMPLEMENTATION_SLOT);
    await expect(proxy.proxiableUUID()).to.be.revertedWithCustomError(
      emptyLogic,
      'UUPSUnauthorizedCallContext'
    );
    await expect(
      proxy.connect(owner).upgradeToAndCall(await syncEngine.getAddress(), '0x')
    ).to.be.revertedWithCustomError(emptyLogic, 'InvalidImplementation');

    const syncEngineAddr = await syncEngine.getAddress();
    await factory.connect(owner).approveImplementation(syncEngineAddr, 2n);
    await factory.connect(owner).setImplementationTemplate(syncEngineAddr);
    await factory.connect(owner).upgradeSpender(spender);
    await expect(
      (syncEngine.attach(spender) as SyncEngineV2).proxiableUUID()
    ).to.be.revertedWithCustomError(syncEngine, 'UUPSUnauthorizedCallContext');
  });

  it('authorizes node upgrades only when called through the factory', async function () {
    const { deployer, owner, DataNodeFactory, implementation, factory } =
      await deployFixture();
    const spender = await createSpender(factory, owner.address);
    const proxy = implementation.attach(spender) as DataNode;
    const replacement = await DataNodeFactory.deploy(ethers.ZeroAddress);
    await replacement.waitForDeployment();

    expect(await proxy.canUpgrade(owner.address)).to.equal(false);
    expect(await proxy.canUpgrade(await factory.getAddress())).to.equal(true);

    await expect(
      proxy
        .connect(owner)
        .upgradeToAndCall(await replacement.getAddress(), '0x')
    ).to.be.revertedWith('Unauthorized upgrade');

    await proxy.connect(owner).grantRole(await proxy.UPGRADER_ROLE(), deployer.address);
    await expect(
      proxy
        .connect(deployer)
        .upgradeToAndCall(await replacement.getAddress(), '0x')
    ).to.be.revertedWith('Unauthorized upgrade');

    const replacementAddr = await replacement.getAddress();
    await factory.approveImplementation(replacementAddr, 2n);
    await factory.setImplementationTemplate(replacementAddr);
    await expect(factory.upgradeSpender(spender))
      .to.emit(factory, 'SpenderUpgraded')
      .withArgs(
        spender,
        await implementation.getAddress(),
        replacementAddr,
        '0x'
      );
  });

  it('preserves ops, maxBatchSize, factory and gap slots across upgrades', async function () {
    const { owner, DataNodeFactory, factory } = await deployFixture();
    const spender = await createSpender(factory, owner.address);
    const replacement = await DataNodeFactory.deploy(ethers.ZeroAddress);
    await replacement.waitForDeployment();

    expect(await ethers.provider.getStorage(spender, 0)).to.equal(
      ethers.zeroPadValue(owner.address, 32)
    );
    expect(BigInt(await ethers.provider.getStorage(spender, 1))).to.equal(50n);
    expect(await ethers.provider.getStorage(spender, 2)).to.equal(
      ethers.zeroPadValue(await factory.getAddress(), 32)
    );
    expect(BigInt(await ethers.provider.getStorage(spender, 3))).to.equal(0n);

    const replacementAddr = await replacement.getAddress();
    await factory.approveImplementation(replacementAddr, 2n);
    await factory.setImplementationTemplate(replacementAddr);
    await factory.upgradeSpender(spender);

    expect(await ethers.provider.getStorage(spender, 0)).to.equal(
      ethers.zeroPadValue(owner.address, 32)
    );
    expect(BigInt(await ethers.provider.getStorage(spender, 1))).to.equal(50n);
    expect(await ethers.provider.getStorage(spender, 2)).to.equal(
      ethers.zeroPadValue(await factory.getAddress(), 32)
    );
    expect(BigInt(await ethers.provider.getStorage(spender, 3))).to.equal(0n);
  });

  it('validates oldOwner and repairs one-to-many compatibility mappings', async function () {
    const { owner, other, third, implementation, factory } = await deployFixture();
    const first = await createSpender(factory, owner.address);
    const second = await createSpender(factory, owner.address);
    const secondNode = implementation.attach(second) as DataNode;

    expect(await factory.userToSpender(owner.address)).to.equal(second);
    await secondNode.connect(owner).setOps(other.address);

    expect(await factory.userToSpender(owner.address)).to.equal(first);
    expect(await factory.userToSpender(other.address)).to.equal(second);
    expect(await factory.getOpsSpenders(owner.address)).to.deep.equal([first]);
    expect(await factory.getOpsSpenders(other.address)).to.deep.equal([second]);
    expect(await factory.getProxyOps(second)).to.equal(other.address);

    await ethers.provider.send('hardhat_setBalance', [
      second,
      '0x56BC75E2D63100000',
    ]);
    const proxySigner = await ethers.getImpersonatedSigner(second);
    await expect(
      factory.connect(proxySigner).syncOps(owner.address, third.address)
    )
      .to.be.revertedWithCustomError(factory, 'InvalidOpsUpdate')
      .withArgs(second, other.address, owner.address);
    await ethers.provider.send('hardhat_stopImpersonatingAccount', [second]);

    expect(await factory.userToSpender(owner.address)).to.equal(first);
    expect(await factory.userToSpender(other.address)).to.equal(second);
  });

  it('reverts a failed single-node upgrade', async function () {
    const { owner, DataNodeFactory, factory } = await deployFixture();
    const spender = await createSpender(factory, owner.address);
    const replacement = await DataNodeFactory.deploy(ethers.ZeroAddress);
    await replacement.waitForDeployment();
    const replacementAddr = await replacement.getAddress();
    await factory.approveImplementation(replacementAddr, 2n);
    await factory.setImplementationTemplate(replacementAddr);

    const before = await ethers.provider.getStorage(spender, IMPLEMENTATION_SLOT);
    await expect(
      factory.upgradeSpenderWithData(spender, '0xdeadbeef')
    ).to.be.reverted;
    expect(await ethers.provider.getStorage(spender, IMPLEMENTATION_SLOT)).to.equal(
      before
    );
  });

  it('upgrades atomically across caller-managed cursor pages', async function () {
    const { owner, DataNodeFactory, factory } = await deployFixture();
    for (let i = 0; i < 5; i++) {
      await createSpender(factory, ethers.Wallet.createRandom().address);
    }

    const replacement = await DataNodeFactory.deploy(ethers.ZeroAddress);
    await replacement.waitForDeployment();
    const replacementAddr = await replacement.getAddress();
    await factory.approveImplementation(replacementAddr, 2n);
    await factory.setImplementationTemplate(replacementAddr);
    await factory.updateBatchLimit(2);

    expect(
      await factory.upgradeSpendersPage.staticCall(0, 2, '0x')
    ).to.deep.equal([2n, 2n]);
    await expect(factory.upgradeSpendersPage(0, 2, '0x'))
      .to.emit(factory, 'UpgradePageProcessed')
      .withArgs(0, 2, 5, 2);

    await factory.upgradeSpendersPage(2, 2, '0x');
    expect(
      await factory.upgradeSpendersPage.staticCall(4, 2, '0x')
    ).to.deep.equal([5n, 1n]);
    await factory.upgradeSpendersPage(4, 2, '0x');
    expect(
      await factory.upgradeSpendersPage.staticCall(5, 2, '0x')
    ).to.deep.equal([5n, 0n]);

    await expect(
      factory.upgradeSpendersPage(6, 2, '0x')
    ).to.be.revertedWithCustomError(factory, 'InvalidUpgradeCursor');
    await expect(
      factory.upgradeSpendersPage(0, 0, '0x')
    ).to.be.revertedWithCustomError(factory, 'InvalidUpgradePageSize');
    await expect(
      factory.upgradeSpendersPage(0, 3, '0x')
    ).to.be.revertedWithCustomError(factory, 'InvalidUpgradePageSize');

    const first = (await factory.getAllSpenders())[0];
    const before = await ethers.provider.getStorage(first, IMPLEMENTATION_SLOT);
    await expect(
      factory.upgradeSpendersPage(0, 2, '0xdeadbeef')
    ).to.be.reverted;
    expect(await ethers.provider.getStorage(first, IMPLEMENTATION_SLOT)).to.equal(
      before
    );

    // Keep owner referenced so linting does not obscure the fixture's intent.
    expect(owner.address).to.not.equal(ethers.ZeroAddress);
  });
});
