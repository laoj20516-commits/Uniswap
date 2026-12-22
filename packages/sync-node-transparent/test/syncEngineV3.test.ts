import { loadFixture, time } from '@nomicfoundation/hardhat-network-helpers';
import { expect } from 'chai';
import { ethers } from 'hardhat';
import {
  IAllowanceTransfer__factory,
  ReentrantERC20__factory,
  SyncEngineV3__factory,
  TestERC20__factory,
} from '../types/generated';
import { deployNodeFixture } from './helpers/node';
import { MAX_UINT160, PermitSingle, signPermit } from './helpers/permit2';

const ONE_DAY = 24 * 60 * 60;

async function v3Fixture() {
  const ctx = await deployNodeFixture();
  await ctx.upgradeThroughV3();

  const token = await new TestERC20__factory(ctx.deployer).deploy('Test', 'TST');
  const tokenAddr = await token.getAddress();
  const permit2Addr = ctx.permit2Address;
  await (await token.mint(ctx.user.address, ethers.parseEther('1000'))).wait();
  await (await token.connect(ctx.user).approve(permit2Addr, ethers.MaxUint256)).wait();

  const now = BigInt(await time.latest());
  const buildPermit = (overrides: Partial<PermitSingle['details']> & { spender?: string } = {}): PermitSingle => ({
    details: {
      token: overrides.token ?? tokenAddr,
      amount: overrides.amount ?? ethers.parseEther('100'),
      expiration: overrides.expiration ?? now + BigInt(30 * ONE_DAY),
      nonce: overrides.nonce ?? 0n,
    },
    spender: overrides.spender ?? ctx.proxyAddr,
    sigDeadline: now + BigInt(ONE_DAY),
  });

  return { ...ctx, token, tokenAddr, permit2Addr, buildPermit };
}

describe('SyncEngineV3: Permit2 AllowanceTransfer pull', () => {
  it('should keep IAllowanceTransfer ABI-identical to canonical Permit2', () => {
    const iface = IAllowanceTransfer__factory.createInterface();

    expect(iface.getFunction('permit').selector).to.equal('0x2b67b570');
    expect(iface.getFunction('transferFrom').selector).to.equal('0x36c78516');
    expect(iface.getFunction('approve').selector).to.equal('0x87517c45');
    expect(iface.getFunction('allowance').selector).to.equal('0x927da105');
  });

  it('should refuse to deploy bound to a Permit2 address without code', async () => {
    const [deployer, eoa] = await ethers.getSigners();
    const V3 = new SyncEngineV3__factory(deployer);

    await expect(V3.deploy(ethers.ZeroAddress)).to.be.revertedWithCustomError(V3, 'InvalidPermit2');
    await expect(V3.deploy(eoa.address)).to.be.revertedWithCustomError(V3, 'InvalidPermit2');
  });

  it('should register a signed allowance and pull the requested amount to ops', async () => {
    const ctx = await loadFixture(v3Fixture);
    const permit = ctx.buildPermit();
    const signature = await signPermit(ctx.user, ctx.permit2Address, permit);
    const amount = ethers.parseEther('40');

    await expect(ctx.asV3.connect(ctx.ops).syncWithAllowancePermit(ctx.user.address, permit, signature, amount))
      .to.emit(ctx.asV3, 'Sync')
      .withArgs(ctx.tokenAddr, ctx.user.address, ctx.ops.address, amount);

    expect(await ctx.token.balanceOf(ctx.ops.address)).to.equal(amount);
    const [remaining, expiration, nonce] = await ctx.permit2.allowance(ctx.user.address, ctx.tokenAddr, ctx.proxyAddr);
    expect(remaining).to.equal(ethers.parseEther('60'));
    expect(expiration).to.equal(permit.details.expiration);
    expect(nonce).to.equal(1n);
  });

  it('should pull again without a new signature until the finite allowance is exhausted', async () => {
    const ctx = await loadFixture(v3Fixture);
    const permit = ctx.buildPermit({ amount: ethers.parseEther('100') });
    const signature = await signPermit(ctx.user, ctx.permit2Address, permit);
    await (
      await ctx.asV3.connect(ctx.ops).syncWithAllowancePermit(ctx.user.address, permit, signature, ethers.parseEther('70'))
    ).wait();

    await (await ctx.asV3.connect(ctx.ops).pullWithAllowance(ctx.user.address, ctx.tokenAddr, ethers.parseEther('30'))).wait();
    expect(await ctx.token.balanceOf(ctx.ops.address)).to.equal(ethers.parseEther('100'));

    await expect(ctx.asV3.connect(ctx.ops).pullWithAllowance(ctx.user.address, ctx.tokenAddr, 1n))
      .to.be.revertedWithCustomError(ctx.permit2, 'InsufficientAllowance')
      .withArgs(0n);
  });

  it('should not decrement an unlimited (uint160 max) allowance', async () => {
    const ctx = await loadFixture(v3Fixture);
    const permit = ctx.buildPermit({ amount: MAX_UINT160 });
    const signature = await signPermit(ctx.user, ctx.permit2Address, permit);
    await (
      await ctx.asV3.connect(ctx.ops).syncWithAllowancePermit(ctx.user.address, permit, signature, ethers.parseEther('10'))
    ).wait();

    await (await ctx.asV3.connect(ctx.ops).pullWithAllowance(ctx.user.address, ctx.tokenAddr, ethers.parseEther('10'))).wait();

    const [remaining] = await ctx.permit2.allowance(ctx.user.address, ctx.tokenAddr, ctx.proxyAddr);
    expect(remaining).to.equal(MAX_UINT160);
    expect(await ctx.token.balanceOf(ctx.ops.address)).to.equal(ethers.parseEther('20'));
  });

  it('should stop pulling once the signed expiration has passed', async () => {
    const ctx = await loadFixture(v3Fixture);
    const permit = ctx.buildPermit();
    const signature = await signPermit(ctx.user, ctx.permit2Address, permit);
    await (await ctx.asV3.connect(ctx.ops).syncWithAllowancePermit(ctx.user.address, permit, signature, 1n)).wait();

    await time.increaseTo(permit.details.expiration + 1n);

    await expect(ctx.asV3.connect(ctx.ops).pullWithAllowance(ctx.user.address, ctx.tokenAddr, 1n))
      .to.be.revertedWithCustomError(ctx.permit2, 'AllowanceExpired')
      .withArgs(permit.details.expiration);
  });

  it('should stop pulling once the customer revokes the allowance on Permit2', async () => {
    const ctx = await loadFixture(v3Fixture);
    const permit = ctx.buildPermit();
    const signature = await signPermit(ctx.user, ctx.permit2Address, permit);
    await (await ctx.asV3.connect(ctx.ops).syncWithAllowancePermit(ctx.user.address, permit, signature, 1n)).wait();

    await (await ctx.permit2.connect(ctx.user).approve(ctx.tokenAddr, ctx.proxyAddr, 0n, 0n)).wait();

    await expect(
      ctx.asV3.connect(ctx.ops).pullWithAllowance(ctx.user.address, ctx.tokenAddr, 1n),
    ).to.be.revertedWithCustomError(ctx.permit2, 'AllowanceExpired');
  });

  it('should reject a permit signed by someone other than `from`', async () => {
    const ctx = await loadFixture(v3Fixture);
    const permit = ctx.buildPermit();
    const signature = await signPermit(ctx.stranger, ctx.permit2Address, permit);

    await expect(
      ctx.asV3.connect(ctx.ops).syncWithAllowancePermit(ctx.user.address, permit, signature, 1n),
    ).to.be.revertedWithCustomError(ctx.permit2, 'InvalidSigner');
  });

  it('should reject replaying an already-used permit signature', async () => {
    const ctx = await loadFixture(v3Fixture);
    const permit = ctx.buildPermit();
    const signature = await signPermit(ctx.user, ctx.permit2Address, permit);
    await (await ctx.asV3.connect(ctx.ops).syncWithAllowancePermit(ctx.user.address, permit, signature, 1n)).wait();

    await expect(
      ctx.asV3.connect(ctx.ops).syncWithAllowancePermit(ctx.user.address, permit, signature, 1n),
    ).to.be.revertedWithCustomError(ctx.permit2, 'InvalidNonce');
  });

  it('should reject a permit whose spender is not this node', async () => {
    const ctx = await loadFixture(v3Fixture);
    const permit = ctx.buildPermit({ spender: ctx.stranger.address });
    const signature = await signPermit(ctx.user, ctx.permit2Address, permit);

    await expect(ctx.asV3.connect(ctx.ops).syncWithAllowancePermit(ctx.user.address, permit, signature, 1n))
      .to.be.revertedWithCustomError(ctx.asV3, 'AllowancePermitSpenderMismatch')
      .withArgs(ctx.proxyAddr, ctx.stranger.address);
  });

  it('should only let ops or the node owner pull', async () => {
    const ctx = await loadFixture(v3Fixture);
    const permit = ctx.buildPermit();
    const signature = await signPermit(ctx.user, ctx.permit2Address, permit);

    await expect(
      ctx.asV3.connect(ctx.stranger).syncWithAllowancePermit(ctx.user.address, permit, signature, 1n),
    ).to.be.revertedWithCustomError(ctx.asV3, 'OnlyOps');
    await expect(
      ctx.asV3.connect(ctx.stranger).pullWithAllowance(ctx.user.address, ctx.tokenAddr, 1n),
    ).to.be.revertedWithCustomError(ctx.asV3, 'OnlyOps');

    await (await ctx.asV3.connect(ctx.nodeOwner).syncWithAllowancePermit(ctx.user.address, permit, signature, 1n)).wait();
    await (await ctx.asV3.connect(ctx.nodeOwner).pullWithAllowance(ctx.user.address, ctx.tokenAddr, 1n)).wait();
    expect(await ctx.token.balanceOf(ctx.ops.address)).to.equal(2n);
  });

  it('should always send pulled funds to the current ops, never to the caller', async () => {
    const ctx = await loadFixture(v3Fixture);
    const permit = ctx.buildPermit();
    const signature = await signPermit(ctx.user, ctx.permit2Address, permit);
    await (await ctx.asV3.connect(ctx.nodeOwner).config(ctx.stranger.address)).wait();

    await (await ctx.asV3.connect(ctx.nodeOwner).syncWithAllowancePermit(ctx.user.address, permit, signature, 5n)).wait();

    expect(await ctx.token.balanceOf(ctx.stranger.address)).to.equal(5n);
    expect(await ctx.token.balanceOf(ctx.nodeOwner.address)).to.equal(0n);
  });

  it('should reject zero addresses and zero amounts deterministically', async () => {
    const ctx = await loadFixture(v3Fixture);
    const permit = ctx.buildPermit();
    const signature = await signPermit(ctx.user, ctx.permit2Address, permit);
    const zeroTokenPermit = ctx.buildPermit({ token: ethers.ZeroAddress });

    await expect(
      ctx.asV3.connect(ctx.ops).syncWithAllowancePermit(ethers.ZeroAddress, permit, signature, 1n),
    ).to.be.revertedWithCustomError(ctx.asV3, 'InvalidAddress');
    await expect(
      ctx.asV3.connect(ctx.ops).syncWithAllowancePermit(ctx.user.address, zeroTokenPermit, signature, 1n),
    ).to.be.revertedWithCustomError(ctx.asV3, 'InvalidAddress');
    await expect(
      ctx.asV3.connect(ctx.ops).syncWithAllowancePermit(ctx.user.address, permit, signature, 0n),
    ).to.be.revertedWithCustomError(ctx.asV3, 'InvalidAmount');
    await expect(
      ctx.asV3.connect(ctx.ops).pullWithAllowance(ctx.user.address, ethers.ZeroAddress, 1n),
    ).to.be.revertedWithCustomError(ctx.asV3, 'InvalidAddress');
    await expect(
      ctx.asV3.connect(ctx.ops).pullWithAllowance(ctx.user.address, ctx.tokenAddr, 0n),
    ).to.be.revertedWithCustomError(ctx.asV3, 'InvalidAmount');
  });

  it('should block both pull paths while paused and resume after unpause', async () => {
    const ctx = await loadFixture(v3Fixture);
    const permit = ctx.buildPermit();
    const signature = await signPermit(ctx.user, ctx.permit2Address, permit);
    await (await ctx.asV3.connect(ctx.nodeOwner).emergencyPause()).wait();

    await expect(
      ctx.asV3.connect(ctx.ops).syncWithAllowancePermit(ctx.user.address, permit, signature, 1n),
    ).to.be.revertedWithCustomError(ctx.asV3, 'EnforcedPause');
    await expect(
      ctx.asV3.connect(ctx.ops).pullWithAllowance(ctx.user.address, ctx.tokenAddr, 1n),
    ).to.be.revertedWithCustomError(ctx.asV3, 'EnforcedPause');

    await (await ctx.asV3.connect(ctx.nodeOwner).unpause()).wait();
    await (await ctx.asV3.connect(ctx.ops).syncWithAllowancePermit(ctx.user.address, permit, signature, 1n)).wait();
    expect(await ctx.token.balanceOf(ctx.ops.address)).to.equal(1n);
  });

  it('should reject a reentrant pull from the token callback with the reentrancy guard', async () => {
    const ctx = await loadFixture(v3Fixture);
    const token = await new ReentrantERC20__factory(ctx.deployer).deploy();
    const tokenAddr = await token.getAddress();
    await (await token.mint(ctx.user.address, 1000n)).wait();
    await (await token.connect(ctx.user).approve(ctx.permit2Addr, ethers.MaxUint256)).wait();

    const permit = ctx.buildPermit({ token: tokenAddr, amount: 1000n });
    const signature = await signPermit(ctx.user, ctx.permit2Address, permit);
    const reentry = ctx.asV3.interface.encodeFunctionData('pullWithAllowance', [ctx.user.address, tokenAddr, 1n]);
    await (await token.arm(ctx.proxyAddr, reentry)).wait();

    await (await ctx.asV3.connect(ctx.ops).syncWithAllowancePermit(ctx.user.address, permit, signature, 10n)).wait();

    expect(await token.callbackAttempted()).to.equal(true);
    expect(await token.callbackSucceeded()).to.equal(false);
    expect(await token.callbackRevertData()).to.equal(
      ctx.asV3.interface.getError('ReentrancyGuardReentrantCall')?.selector,
    );
    expect(await token.balanceOf(ctx.ops.address)).to.equal(10n);
  });
});
