import { expect } from 'chai';
import '@nomicfoundation/hardhat-chai-matchers';
import hre, { ethers } from 'hardhat';
import { loadFixture } from '@nomicfoundation/hardhat-network-helpers';
import {
  findCreate2ProxyConstructorArgs,
  nodeInitializeData,
} from '../scripts/ops/proxy-constructor-args';
import type { DataNode, SyncEngineV2, SyncNodeFactory } from '../types/generated';

const ERC1967_PROXY_FQN = '@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol:ERC1967Proxy';

describe('findCreate2ProxyConstructorArgs', function () {
  async function upgradedNodeFixture() {
    const [admin, upgrader, owner, treasury] = await ethers.getSigners();
    const emptyLogic = await ethers.deployContract('EmptyLogic');
    const emptyLogicAddress = await emptyLogic.getAddress();
    const factory = (await ethers.deployContract('SyncNodeFactory', [
      emptyLogicAddress,
      admin.address,
      upgrader.address,
    ])) as SyncNodeFactory;
    const factoryAddress = await factory.getAddress();
    const dataNode = (await ethers.deployContract('DataNode', [ethers.ZeroAddress])) as DataNode;
    const dataNodeAddress = await dataNode.getAddress();
    const syncEngineV2 = (await ethers.deployContract('SyncEngineV2', [ethers.ZeroAddress])) as SyncEngineV2;
    const syncEngineV2Address = await syncEngineV2.getAddress();

    await factory.connect(admin).approveImplementation(dataNodeAddress, 2n);
    await factory.connect(admin).setImplementationTemplate(dataNodeAddress);
    await factory.connect(admin).createSpender(owner.address);
    const proxy = await factory.userToSpender(owner.address);

    await (dataNode.attach(proxy) as DataNode).connect(owner).setOps(treasury.address);
    await factory.connect(admin).approveImplementation(syncEngineV2Address, 2n);
    await factory.connect(admin).setImplementationTemplate(syncEngineV2Address);
    await factory
      .connect(upgrader)
      .upgradeSpenderWithData(proxy, syncEngineV2.interface.encodeFunctionData('initializeV2'));

    const proxyCreationCode = (await hre.artifacts.readArtifact(ERC1967_PROXY_FQN)).bytecode;
    const ownerNonceCount = await factory.spenderNonces(owner.address);
    const treasuryNonceCount = await factory.spenderNonces(treasury.address);
    return {
      owner,
      treasury,
      factory,
      factoryAddress,
      proxy,
      proxyCreationCode,
      emptyLogicAddress,
      dataNodeAddress,
      syncEngineV2Address,
      ownerNonceCount,
      treasuryNonceCount,
    };
  }

  it('should recover the creation template and original owner after ops change and upgrade', async function () {
    const f = await loadFixture(upgradedNodeFixture);
    expect(await f.factory.proxyToOps(f.proxy)).to.equal(f.treasury.address);
    expect(await f.factory.proxyImplementation(f.proxy)).to.equal(f.syncEngineV2Address);

    const match = findCreate2ProxyConstructorArgs({
      proxy: f.proxy,
      factory: f.factoryAddress,
      proxyCreationCode: f.proxyCreationCode,
      candidates: [
        { owner: f.treasury.address, ownerNonceCount: f.treasuryNonceCount },
        { owner: f.owner.address, ownerNonceCount: f.ownerNonceCount },
      ],
      implementations: [f.emptyLogicAddress, f.syncEngineV2Address, f.dataNodeAddress],
    });

    expect(match).to.deep.equal({
      implementation: f.dataNodeAddress,
      initData: nodeInitializeData(f.owner.address, f.factoryAddress),
      owner: f.owner.address,
      ownerNonce: 0n,
    });
  });

  it('should not match the current implementation with the current ops as owner', async function () {
    const f = await loadFixture(upgradedNodeFixture);

    expect(
      findCreate2ProxyConstructorArgs({
        proxy: f.proxy,
        factory: f.factoryAddress,
        proxyCreationCode: f.proxyCreationCode,
        candidates: [{ owner: f.treasury.address, ownerNonceCount: 1n }],
        implementations: [f.syncEngineV2Address],
      })
    ).to.equal(undefined);
  });

  it('should return undefined when the owner has no recorded nonce or the proxy is unrelated', async function () {
    const f = await loadFixture(upgradedNodeFixture);
    const base = {
      factory: f.factoryAddress,
      proxyCreationCode: f.proxyCreationCode,
      implementations: [f.dataNodeAddress],
    };

    expect(
      findCreate2ProxyConstructorArgs({
        ...base,
        proxy: f.proxy,
        candidates: [{ owner: f.owner.address, ownerNonceCount: 0n }],
      })
    ).to.equal(undefined);
    expect(
      findCreate2ProxyConstructorArgs({
        ...base,
        proxy: f.treasury.address,
        candidates: [{ owner: f.owner.address, ownerNonceCount: f.ownerNonceCount }],
      })
    ).to.equal(undefined);
  });
});
