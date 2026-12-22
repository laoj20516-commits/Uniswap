import { loadFixture } from '@nomicfoundation/hardhat-network-helpers';
import { expect } from 'chai';
import { ethers } from 'hardhat';
import { deployNodeFixture, readInitializedVersion } from './helpers/node';

/**
 * Permanent regression for the reinitializer front-run.
 *
 * Scenario: governance upgrades with ProxyAdmin.upgradeAndCall(proxy, impl, "") (non-atomic) and
 * plans to call the reinitializer in a later transaction. If the reinitializer were public, an
 * attacker could call initializeV2(attacker) in between and permanently own `ops`
 * (reinitializer(2) can never run again). The onlyProxyAdmin guard closes this window.
 */
describe('Migration initializers are ProxyAdmin-only (front-run regression)', () => {
  describe('initializeV2', () => {
    async function nonAtomicV2Fixture() {
      const ctx = await deployNodeFixture();
      await ctx.upgradeToDataNode();
      await (await ctx.proxyAdmin.upgradeAndCall(ctx.proxyAddr, await ctx.v2Impl.getAddress(), '0x')).wait();
      return ctx;
    }

    it('should reject an attacker front-running initializeV2 after a non-atomic upgrade', async () => {
      const ctx = await loadFixture(nonAtomicV2Fixture);
      const attacker = ctx.stranger;

      await expect(ctx.asV2.connect(attacker).initializeV2(attacker.address)).to.be.revertedWithCustomError(
        ctx.asV2,
        'OnlyProxyAdmin',
      );
      expect(await ctx.asV2.ops()).to.equal(ethers.ZeroAddress);
      expect(await readInitializedVersion(ctx.proxyAddr)).to.equal(1n);
    });

    it('should reject the node owner and the ProxyAdmin owner calling initializeV2 directly', async () => {
      const ctx = await loadFixture(nonAtomicV2Fixture);

      await expect(ctx.asV2.connect(ctx.nodeOwner).initializeV2(ctx.ops.address)).to.be.revertedWithCustomError(
        ctx.asV2,
        'OnlyProxyAdmin',
      );
      await expect(
        ctx.asV2.connect(ctx.proxyAdminOwner).initializeV2(ctx.ops.address),
      ).to.be.revertedWithCustomError(ctx.asV2, 'OnlyProxyAdmin');
    });

    it('should keep sync() unusable until governance completes initializeV2', async () => {
      const ctx = await loadFixture(nonAtomicV2Fixture);
      const token = await (await ethers.getContractFactory('TestERC20')).deploy('Test', 'TST');

      await expect(ctx.asV2.connect(ctx.user).sync(await token.getAddress(), 1n)).to.be.revertedWithCustomError(
        ctx.asV2,
        'InvalidAddress',
      );
    });

    it('should let governance recover with a second upgradeAndCall carrying initializeV2', async () => {
      const ctx = await loadFixture(nonAtomicV2Fixture);
      await expect(ctx.asV2.connect(ctx.stranger).initializeV2(ctx.stranger.address)).to.be.reverted;

      await (
        await ctx.proxyAdmin.upgradeAndCall(ctx.proxyAddr, await ctx.v2Impl.getAddress(), ctx.initV2Data(ctx.ops.address))
      ).wait();

      expect(await ctx.asV2.ops()).to.equal(ctx.ops.address);
      expect(await ctx.asV2.owner()).to.equal(ctx.nodeOwner.address);
      expect(await readInitializedVersion(ctx.proxyAddr)).to.equal(2n);
    });
  });

  describe('initializeV3', () => {
    async function nonAtomicV3Fixture() {
      const ctx = await deployNodeFixture();
      await ctx.upgradeToDataNode();
      await ctx.upgradeToV2();
      await (await ctx.proxyAdmin.upgradeAndCall(ctx.proxyAddr, await ctx.v3Impl.getAddress(), '0x')).wait();
      return ctx;
    }

    it('should reject anyone but the ProxyAdmin calling initializeV3 after a non-atomic upgrade', async () => {
      const ctx = await loadFixture(nonAtomicV3Fixture);

      for (const caller of [ctx.stranger, ctx.nodeOwner, ctx.ops, ctx.proxyAdminOwner]) {
        await expect(ctx.asV3.connect(caller).initializeV3()).to.be.revertedWithCustomError(ctx.asV3, 'OnlyProxyAdmin');
      }
      expect(await readInitializedVersion(ctx.proxyAddr)).to.equal(2n);
    });

    it('should let governance complete initializeV3 with a second upgradeAndCall', async () => {
      const ctx = await loadFixture(nonAtomicV3Fixture);

      await (await ctx.proxyAdmin.upgradeAndCall(ctx.proxyAddr, await ctx.v3Impl.getAddress(), ctx.initV3Data)).wait();

      expect(await readInitializedVersion(ctx.proxyAddr)).to.equal(3n);
      expect(await ctx.asV3.ops()).to.equal(ctx.ops.address);
    });
  });
});
