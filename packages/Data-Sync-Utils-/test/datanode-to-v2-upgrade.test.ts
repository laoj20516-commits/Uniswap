import { expect } from 'chai';
import '@nomicfoundation/hardhat-chai-matchers';
import { ethers } from 'hardhat';
import { loadFixture } from '@nomicfoundation/hardhat-network-helpers';
import type { DataNode, SyncEngineV2, SyncNodeFactory } from '../types/generated';

describe('DataNode to SyncEngineV2 upgrade path', function () {
  async function fixture() {
    const [admin, upgrader, owner] = await ethers.getSigners();

    const emptyLogic = await ethers.deployContract('EmptyLogic');
    await emptyLogic.waitForDeployment();
    const emptyAddr = await emptyLogic.getAddress();

    const factory = (await ethers.deployContract('SyncNodeFactory', [
      emptyAddr,
      admin.address,
      upgrader.address,
    ])) as SyncNodeFactory;
    await factory.waitForDeployment();

    const dataNode = await ethers.deployContract('DataNode', [
      ethers.ZeroAddress,
    ]);
    await dataNode.waitForDeployment();
    const dataNodeAddr = await dataNode.getAddress();

    const syncEngineV2 = await ethers.deployContract('SyncEngineV2', [
      ethers.ZeroAddress,
    ]);
    await syncEngineV2.waitForDeployment();
    const syncEngineAddr = await syncEngineV2.getAddress();

    return {
      admin,
      upgrader,
      owner,
      factory,
      dataNode,
      dataNodeAddr,
      syncEngineV2,
      syncEngineAddr,
    };
  }

  it('preserves ops, maxBatchSize, factory; DataNode pause works before and after initializeV2', async function () {
    const {
      admin,
      upgrader,
      owner,
      factory,
      dataNode,
      dataNodeAddr,
      syncEngineV2,
      syncEngineAddr,
    } = await loadFixture(fixture);

    await factory.connect(admin).approveImplementation(dataNodeAddr, 2n);
    await factory.connect(admin).setImplementationTemplate(dataNodeAddr);
    await factory.connect(admin).createSpender(owner.address);
    const proxy = await factory.userToSpender(owner.address);

    const nodeProxy = dataNode.attach(proxy) as DataNode;
    await nodeProxy.connect(owner).setMaxBatchSize(42);
    await nodeProxy.connect(owner).pause();
    expect(await nodeProxy.paused()).to.equal(true);
    await nodeProxy.connect(owner).unpause();
    expect(await nodeProxy.paused()).to.equal(false);

    const opsBefore = await nodeProxy.ops();
    const batchBefore = await nodeProxy.maxBatchSize();
    const factoryBefore = await nodeProxy.factory();
    expect(opsBefore).to.equal(owner.address);
    expect(batchBefore).to.equal(42n);
    expect(factoryBefore).to.equal(await factory.getAddress());

    await factory.connect(admin).approveImplementation(syncEngineAddr, 2n);
    await factory.connect(admin).setImplementationTemplate(syncEngineAddr);

    const initV2 = syncEngineV2.interface.encodeFunctionData('initializeV2');
    await expect(
      factory.connect(upgrader).upgradeSpenderWithData(proxy, initV2)
    )
      .to.emit(factory, 'SpenderUpgraded')
      .withArgs(proxy, dataNodeAddr, syncEngineAddr, initV2);

    const engine = syncEngineV2.attach(proxy) as SyncEngineV2;
    expect(await engine.ops()).to.equal(opsBefore);
    expect(await engine.maxBatchSize()).to.equal(batchBefore);
    expect(await engine.factory()).to.equal(factoryBefore);
    expect(await engine.version()).to.include('SyncEngine');
    expect(await engine.paused()).to.equal(false);

    await expect(engine.connect(owner).emergencyPause())
      .to.emit(engine, 'PauseStatusChanged')
      .withArgs(true, owner.address);
    expect(await engine.paused()).to.equal(true);
    expect(await factory.proxyImplementation(proxy)).to.equal(syncEngineAddr);
  });
});
