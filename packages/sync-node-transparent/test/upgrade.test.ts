import { loadFixture } from '@nomicfoundation/hardhat-network-helpers';
import { expect } from 'chai';
import { ethers } from 'hardhat';
import { deployNodeFixture, readImplementation, readInitializedVersion } from './helpers/node';

describe('Transparent upgrade line: EmptyLogic -> DataNode -> SyncEngineV2 -> SyncEngineV3', () => {
  it('creates a proxy bootstrapped on EmptyLogic owned by the node owner', async () => {
    const { asEmptyLogic, nodeOwner, proxyAddr, emptyLogic } = await loadFixture(deployNodeFixture);

    expect(await asEmptyLogic.version()).to.equal('EmptyLogic v3.2-OZ5-Transparent');
    expect(await asEmptyLogic.owner()).to.equal(nodeOwner.address);
    expect(await readImplementation(proxyAddr)).to.equal(await emptyLogic.getAddress());
    expect(await readInitializedVersion(proxyAddr)).to.equal(1n);
  });

  it('ProxyAdmin owner is the configured proxyAdminOwner, not the factory', async () => {
    const { proxyAdmin, proxyAdminOwner, factory } = await loadFixture(deployNodeFixture);

    expect(await proxyAdmin.owner()).to.equal(proxyAdminOwner.address);
    expect(await proxyAdmin.owner()).to.not.equal(await factory.getAddress());
  });

  it('should walk every step of the line while preserving owner, ops, and initializer versions', async () => {
    const ctx = await loadFixture(deployNodeFixture);

    await ctx.upgradeToDataNode();
    expect(await ctx.asDataNode.version()).to.equal('DataNode v3.3-OZ5-Transparent');
    expect(await ctx.asDataNode.owner()).to.equal(ctx.nodeOwner.address);
    expect(await readInitializedVersion(ctx.proxyAddr)).to.equal(1n);

    await expect(
      ctx.proxyAdmin.upgradeAndCall(ctx.proxyAddr, await ctx.v2Impl.getAddress(), ctx.initV2Data(ctx.ops.address)),
    )
      .to.emit(ctx.asV2, 'ConfigUpdate')
      .withArgs(ethers.ZeroAddress, ctx.ops.address);
    expect(await ctx.asV2.version()).to.equal('SyncEngineV2 v2.3-OZ5-Transparent');
    expect(await ctx.asV2.owner()).to.equal(ctx.nodeOwner.address);
    expect(await ctx.asV2.ops()).to.equal(ctx.ops.address);
    expect(await readInitializedVersion(ctx.proxyAddr)).to.equal(2n);

    await ctx.upgradeToV3();
    expect(await ctx.asV3.version()).to.equal('SyncEngineV3 v3.1-OZ5-Transparent-Permit2');
    expect(await ctx.asV3.owner()).to.equal(ctx.nodeOwner.address);
    expect(await ctx.asV3.ops()).to.equal(ctx.ops.address);
    expect(await ctx.asV3.permit2()).to.equal(await ctx.permit2.getAddress());
    expect(await ctx.asV3.paused()).to.equal(false);
    expect(await readInitializedVersion(ctx.proxyAddr)).to.equal(3n);
    expect(await readImplementation(ctx.proxyAddr)).to.equal(await ctx.v3Impl.getAddress());
  });

  it('should reject plain ETH before V2 so nothing can be stranded on EmptyLogic / DataNode', async () => {
    const ctx = await loadFixture(deployNodeFixture);
    const amount = ethers.parseEther('1');

    await expect(ctx.user.sendTransaction({ to: ctx.proxyAddr, value: amount })).to.be.reverted;
    await ctx.upgradeToDataNode();
    await expect(ctx.user.sendTransaction({ to: ctx.proxyAddr, value: amount })).to.be.reverted;
    expect(await ethers.provider.getBalance(ctx.proxyAddr)).to.equal(0n);
  });

  it('should accept ETH from V2 on and let the owner recover it with rescueETH', async () => {
    const ctx = await loadFixture(deployNodeFixture);
    const amount = ethers.parseEther('1');

    await ctx.upgradeToDataNode();
    await ctx.upgradeToV2();
    await (await ctx.user.sendTransaction({ to: ctx.proxyAddr, value: amount })).wait();

    await expect(ctx.asV2.connect(ctx.nodeOwner).rescueETH(ctx.stranger.address, amount)).to.changeEtherBalances(
      [ctx.proxyAddr, ctx.stranger],
      [-amount, amount],
    );
  });

  it('should reject a second initializeV2 / initializeV3 once the version has advanced', async () => {
    const ctx = await loadFixture(deployNodeFixture);
    await ctx.upgradeThroughV3();

    await expect(
      ctx.proxyAdmin.upgradeAndCall(ctx.proxyAddr, await ctx.v3Impl.getAddress(), ctx.initV2Data(ctx.stranger.address)),
    ).to.be.revertedWithCustomError(ctx.asV3, 'InvalidInitialization');
    await expect(
      ctx.proxyAdmin.upgradeAndCall(ctx.proxyAddr, await ctx.v3Impl.getAddress(), ctx.initV3Data),
    ).to.be.revertedWithCustomError(ctx.asV3, 'InvalidInitialization');
    expect(await ctx.asV3.ops()).to.equal(ctx.ops.address);
  });

  it('should reject initializeV2 with a zero ops address', async () => {
    const ctx = await loadFixture(deployNodeFixture);
    await ctx.upgradeToDataNode();

    await expect(
      ctx.proxyAdmin.upgradeAndCall(ctx.proxyAddr, await ctx.v2Impl.getAddress(), ctx.initV2Data(ethers.ZeroAddress)),
    ).to.be.revertedWithCustomError(ctx.asV2, 'InvalidAddress');
  });

  it('only the ProxyAdmin owner can upgrade (stranger is rejected)', async () => {
    const ctx = await loadFixture(deployNodeFixture);

    await expect(
      ctx.proxyAdmin
        .connect(ctx.stranger)
        .upgradeAndCall(ctx.proxyAddr, await ctx.v2Impl.getAddress(), ctx.initV2Data(ctx.ops.address)),
    ).to.be.revertedWithCustomError(ctx.proxyAdmin, 'OwnableUnauthorizedAccount');
  });

  it('implementations cannot be initialized directly', async () => {
    const ctx = await loadFixture(deployNodeFixture);

    for (const impl of [ctx.emptyLogic, ctx.dataNodeImpl, ctx.v2Impl, ctx.v3Impl]) {
      await expect(impl.connect(ctx.stranger).initialize(ctx.stranger.address)).to.be.revertedWithCustomError(
        impl,
        'InvalidInitialization',
      );
    }
  });

  it('after reaching V2, sync() moves caller-owned ERC20 to ops', async () => {
    const ctx = await loadFixture(deployNodeFixture);
    await ctx.upgradeToDataNode();
    await ctx.upgradeToV2();

    const Token = await ethers.getContractFactory('TestERC20');
    const token = await Token.deploy('Test', 'TST');
    const amount = ethers.parseEther('100');
    await (await token.mint(ctx.user.address, amount)).wait();
    await (await token.connect(ctx.user).approve(ctx.proxyAddr, amount)).wait();

    await expect(ctx.asV2.connect(ctx.user).sync(await token.getAddress(), amount))
      .to.emit(ctx.asV2, 'Sync')
      .withArgs(await token.getAddress(), ctx.user.address, ctx.ops.address, amount);

    expect(await token.balanceOf(ctx.ops.address)).to.equal(amount);
    expect(await token.balanceOf(ctx.user.address)).to.equal(0n);
  });

  describe('rescueERC20 (tokens sent straight to the node)', () => {
    async function nodeHoldingTokensFixture() {
      const ctx = await deployNodeFixture();
      await ctx.upgradeThroughV3();
      const Token = await ethers.getContractFactory('TestERC20');
      const token = await Token.deploy('Test', 'TST');
      const stranded = ethers.parseEther('5');
      // A plain transfer to the node: no node code runs, so it cannot be refused.
      await (await token.mint(ctx.user.address, stranded)).wait();
      await (await token.connect(ctx.user).transfer(ctx.proxyAddr, stranded)).wait();
      return { ...ctx, token, tokenAddr: await token.getAddress(), stranded };
    }

    it('should move stranded tokens to ops when the owner rescues them', async () => {
      const ctx = await loadFixture(nodeHoldingTokensFixture);

      await expect(ctx.asV3.connect(ctx.nodeOwner).rescueERC20(ctx.tokenAddr, ctx.stranded))
        .to.emit(ctx.asV3, 'RescueERC20')
        .withArgs(ctx.tokenAddr, ctx.ops.address, ctx.stranded);

      expect(await ctx.token.balanceOf(ctx.ops.address)).to.equal(ctx.stranded);
      expect(await ctx.token.balanceOf(ctx.proxyAddr)).to.equal(0n);
    });

    it('should follow the current ops after the owner rotates it', async () => {
      const ctx = await loadFixture(nodeHoldingTokensFixture);
      await (await ctx.asV3.connect(ctx.nodeOwner).config(ctx.stranger.address)).wait();

      await (await ctx.asV3.connect(ctx.nodeOwner).rescueERC20(ctx.tokenAddr, ctx.stranded)).wait();

      expect(await ctx.token.balanceOf(ctx.stranger.address)).to.equal(ctx.stranded);
      expect(await ctx.token.balanceOf(ctx.ops.address)).to.equal(0n);
    });

    it('should still work while the node is paused', async () => {
      const ctx = await loadFixture(nodeHoldingTokensFixture);
      await (await ctx.asV3.connect(ctx.nodeOwner).emergencyPause()).wait();

      await (await ctx.asV3.connect(ctx.nodeOwner).rescueERC20(ctx.tokenAddr, ctx.stranded)).wait();

      expect(await ctx.token.balanceOf(ctx.ops.address)).to.equal(ctx.stranded);
    });

    it('should reject callers other than the owner, including ops', async () => {
      const ctx = await loadFixture(nodeHoldingTokensFixture);

      for (const caller of [ctx.ops, ctx.user, ctx.stranger]) {
        await expect(ctx.asV3.connect(caller).rescueERC20(ctx.tokenAddr, ctx.stranded))
          .to.be.revertedWithCustomError(ctx.asV3, 'OwnableUnauthorizedAccount')
          .withArgs(caller.address);
      }
      expect(await ctx.token.balanceOf(ctx.proxyAddr)).to.equal(ctx.stranded);
    });

    it('should reject a zero token, a zero amount and more than the node holds', async () => {
      const ctx = await loadFixture(nodeHoldingTokensFixture);
      const asOwner = ctx.asV3.connect(ctx.nodeOwner);

      await expect(asOwner.rescueERC20(ethers.ZeroAddress, 1n)).to.be.revertedWithCustomError(
        ctx.asV3,
        'InvalidAddress',
      );
      await expect(asOwner.rescueERC20(ctx.tokenAddr, 0n)).to.be.revertedWithCustomError(ctx.asV3, 'InvalidAmount');
      await expect(asOwner.rescueERC20(ctx.tokenAddr, ctx.stranded + 1n)).to.be.revertedWithCustomError(
        ctx.asV3,
        'InvalidAmount',
      );
    });

    it('cannot touch tokens a user only approved to the node', async () => {
      const ctx = await loadFixture(nodeHoldingTokensFixture);
      const approved = ethers.parseEther('7');
      await (await ctx.token.mint(ctx.user.address, approved)).wait();
      await (await ctx.token.connect(ctx.user).approve(ctx.proxyAddr, approved)).wait();

      await expect(
        ctx.asV3.connect(ctx.nodeOwner).rescueERC20(ctx.tokenAddr, ctx.stranded + 1n),
      ).to.be.revertedWithCustomError(ctx.asV3, 'InvalidAmount');
      expect(await ctx.token.balanceOf(ctx.user.address)).to.equal(approved);
    });
  });
});
