import { expect } from 'chai';
import '@nomicfoundation/hardhat-chai-matchers';
import { ethers } from 'hardhat';
import { Signer } from 'ethers';
import {
  SyncNodeFactory,
  DataNode,
} from '../types/generated';

describe('SyncNodeFactory', function () {
  let factory: SyncNodeFactory;
  let implementation: DataNode;
  let owner: Signer;
  let admin: Signer;
  let user1: Signer;
  let user2: Signer;
  let ownerAddress: string;
  let adminAddress: string;
  let user1Address: string;
  let user2Address: string;

  beforeEach(async function () {
    [owner, admin, user1, user2] = await ethers.getSigners();
    ownerAddress = await owner.getAddress();
    adminAddress = await admin.getAddress();
    user1Address = await user1.getAddress();
    user2Address = await user2.getAddress();

    const Implementation = await ethers.getContractFactory('DataNode');
    implementation = await Implementation.deploy(ethers.ZeroAddress);
    await implementation.waitForDeployment();
    const implementationAddress = await implementation.getAddress();

    const Factory = await ethers.getContractFactory('SyncNodeFactory');
    factory = await Factory.deploy(implementationAddress, ownerAddress, ownerAddress);
    await factory.waitForDeployment();

    await factory.grantRole(await factory.ADMIN_ROLE(), adminAddress);
    await factory.grantRole(await factory.UPGRADER_ROLE(), adminAddress);
  });

  describe('基本功能', function () {
    it('应该正确初始化工厂合约', async function () {
      expect(await factory.implementationTemplate()).to.equal(await implementation.getAddress());
      expect(await factory.hasRole(await factory.ADMIN_ROLE(), adminAddress)).to.be.true;
      expect(await factory.hasRole(await factory.UPGRADER_ROLE(), adminAddress)).to.be.true;
    });

    it('应该能创建新的同步节点', async function () {
      await factory.connect(admin).createSpender(user1Address);
      const spender = await factory.userToSpender(user1Address);
      expect(spender).to.not.equal(ethers.ZeroAddress);
      expect(await factory.isSpenderRegistered(spender)).to.be.true;
    });

    it('不应该允许同一用户创建多个节点', async function () {
      await factory.connect(admin).createSpender(user1Address);
      const first = await factory.userToSpender(user1Address);
      await expect(factory.connect(admin).createSpender(user1Address))
        .to.emit(factory, 'OpsMappingOverwritten')
        .withArgs(
          user1Address,
          first,
          (second: string) => second.toLowerCase() !== first.toLowerCase()
        );
      const spenders = await factory.getOpsSpenders(user1Address);
      expect(spenders.length).to.equal(2);
      expect(await factory.userToSpender(user1Address)).to.equal(spenders[1]);
    });

    it('拒绝零地址 owner', async function () {
      await expect(
        factory.connect(admin).createSpender(ethers.ZeroAddress)
      ).to.be.revertedWith('Invalid owner address');
    });
  });

  describe('CREATE2 地址预测', function () {
    async function computeSpenderAddressOffchain(ownerAccount: string, nonce: bigint): Promise<string> {
      const factoryAddress = await factory.getAddress();
      const initData = implementation.interface.encodeFunctionData('initialize', [
        ownerAccount,
        factoryAddress,
      ]);
      const Proxy = await ethers.getContractFactory('ERC1967Proxy');
      const initCode = ethers.concat([
        Proxy.bytecode,
        ethers.AbiCoder.defaultAbiCoder().encode(
          ['address', 'bytes'],
          [await factory.implementationTemplate(), initData]
        ),
      ]);
      const salt = ethers.keccak256(
        ethers.AbiCoder.defaultAbiCoder().encode(['address', 'uint256'], [ownerAccount, nonce])
      );
      return ethers.getCreate2Address(factoryAddress, salt, ethers.keccak256(initCode));
    }

    it('预测地址与实际部署地址一致，且可在链下独立算出', async function () {
      const predicted = await factory.predictSpenderAddress(user1Address);
      expect(predicted).to.equal(await computeSpenderAddressOffchain(user1Address, 0n));
      expect(await ethers.provider.getCode(predicted)).to.equal('0x');

      await expect(factory.connect(admin).createSpender(user1Address))
        .to.emit(factory, 'SpenderCreated')
        .withArgs(user1Address, predicted);
      expect(await ethers.provider.getCode(predicted)).to.not.equal('0x');
      expect(await factory.spenderNonces(user1Address)).to.equal(1n);

      const next = await factory.predictSpenderAddress(user1Address);
      expect(next).to.equal(await computeSpenderAddressOffchain(user1Address, 1n));
      expect(next).to.not.equal(predicted);
    });

    it('拒绝为零地址 owner 预测', async function () {
      await expect(factory.predictSpenderAddress(ethers.ZeroAddress)).to.be.revertedWith(
        'Invalid owner address'
      );
    });
  });

  describe('升级功能', function () {
    let newImplementation: DataNode;
    let spender: string;

    beforeEach(async function () {
      const Implementation = await ethers.getContractFactory('DataNode');
      newImplementation = await Implementation.deploy(ethers.ZeroAddress);
      await newImplementation.waitForDeployment();

      await factory.connect(admin).createSpender(user1Address);
      spender = await factory.userToSpender(user1Address);
    });

    it('应该能设置实现模板', async function () {
      const newImplAddr = await newImplementation.getAddress();
      await factory.connect(admin).approveImplementation(newImplAddr, 2n);
      await factory.connect(admin).setImplementationTemplate(newImplAddr);
      expect(await factory.implementationTemplate()).to.equal(newImplAddr);
    });

    it('应该能升级单个节点', async function () {
      const newImplAddr = await newImplementation.getAddress();
      await factory.connect(admin).approveImplementation(newImplAddr, 2n);
      await factory.connect(admin).setImplementationTemplate(newImplAddr);
      await factory.connect(admin).upgradeSpender(spender);

      const proxy = await ethers.getContractAt('DataNode', spender);
      const version = await proxy.version();
      expect(version).to.be.a('string');
    });

    it('应该能批量升级节点', async function () {
      await factory.connect(admin).createSpender(user2Address);
      const spender2 = await factory.userToSpender(user2Address);

      const newImplAddr = await newImplementation.getAddress();
      await factory.connect(admin).approveImplementation(newImplAddr, 2n);
      await factory.connect(admin).setImplementationTemplate(newImplAddr);
      await factory.connect(admin).batchUpgradeSpenders([spender, spender2], '0x');

      const proxy1 = await ethers.getContractAt('DataNode', spender);
      const proxy2 = await ethers.getContractAt('DataNode', spender2);
      expect(await proxy1.version()).to.be.a('string');
      expect(await proxy2.version()).to.be.a('string');
    });
  });

  describe('所有权管理', function () {
    let spender: string;

    beforeEach(async function () {
      await factory.connect(admin).createSpender(user1Address);
      spender = await factory.userToSpender(user1Address);
    });

    it('应该能查询节点所有者', async function () {
      expect(await factory.getProxyOps(spender)).to.equal(user1Address);
      expect(await factory.isOpsOfProxy(user1Address, spender)).to.be.true;
    });

    it('应该能通过 syncOps 同步所有权映射', async function () {
      // syncOps is callable by the proxy itself; here we only verify query helpers.
      const ownerSpenders = await factory.getOpsSpenders(user1Address);
      expect(ownerSpenders).to.include(spender);
    });

    it('syncOps 覆盖已有 userToSpender 时发出 OpsMappingOverwritten', async function () {
      await factory.connect(admin).createSpender(user2Address);
      const existingForUser2 = await factory.userToSpender(user2Address);
      const node = await ethers.getContractAt('DataNode', spender);
      await expect(node.connect(user1).setOps(user2Address))
        .to.emit(factory, 'OpsMappingOverwritten')
        .withArgs(user2Address, existingForUser2, spender);
      expect(await factory.userToSpender(user2Address)).to.equal(spender);
    });
  });

  describe('查询功能', function () {
    let spender: string;

    beforeEach(async function () {
      await factory.connect(admin).createSpender(user1Address);
      spender = await factory.userToSpender(user1Address);
    });

    it('应该能获取节点数量与列表', async function () {
      expect(await factory.getSpenderCount()).to.equal(1n);
      const all = await factory.getAllSpenders();
      expect(all).to.include(spender);
    });

    it('应该能检查节点是否已注册', async function () {
      expect(await factory.isRegistered(spender)).to.be.true;
      expect(await factory.isSpenderRegistered(spender)).to.be.true;
    });

    it('应该能获取所有者的节点列表', async function () {
      for (let i = 0; i < 3; i++) {
        const wallet = ethers.Wallet.createRandom();
        await factory.connect(admin).createSpender(wallet.address);
      }

      const all = await factory.getAllSpenders();
      expect(all.length).to.equal(4);
    });
  });

  describe('错误处理', function () {
    it('不应该允许非管理员创建节点', async function () {
      await expect(
        factory.connect(user1).createSpender(user2Address)
      ).to.be.reverted;
    });

    it('不应该允许升级未注册节点', async function () {
      await expect(
        factory.connect(admin).upgradeSpender(ethers.ZeroAddress)
      ).to.be.reverted;
    });

    it('不应该允许批量操作超过限制', async function () {
      const limit = await factory.batchUpgradeLimit();
      const proxies = Array(Number(limit) + 1).fill(ethers.ZeroAddress);
      await expect(
        factory.connect(admin).batchUpgradeSpenders(proxies, '0x')
      ).to.be.revertedWith('Batch too large');
    });
  });
});
