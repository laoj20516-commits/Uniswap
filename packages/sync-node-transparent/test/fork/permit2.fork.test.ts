import { loadFixture, impersonateAccount, setBalance, time } from '@nomicfoundation/hardhat-network-helpers';
import { expect } from 'chai';
import { Contract, TypedDataEncoder } from 'ethers';
import { ethers } from 'hardhat';
import { CANONICAL_PERMIT2, MAINNET_FORK_BLOCK, USDT, USDT_HOLDER } from '../../scripts/lib/mainnetFork';
import { TestERC20__factory } from '../../types/generated';
import { deployNodeFixtureWith } from '../helpers/node';
import { MAX_UINT160, PermitSingle, permit2Domain, signPermit } from '../helpers/permit2';

const ONE_DAY = 24 * 60 * 60;

const describeFork = process.env.MAINNET_FORK === '1' ? describe : describe.skip;

/**
 * Release gate #11: SyncEngineV3 against the canonical Permit2 bytecode on a pinned mainnet fork.
 * Run with `npm run test:fork` (needs MAINNET_RPC_URL). Every Permit2 revert is decoded through
 * the MockPermit2 ABI, so these tests also prove the local mock's errors match canonical Permit2.
 */
describeFork('Mainnet fork: SyncEngineV3 against canonical Permit2', () => {
  async function forkFixture() {
    const ctx = await deployNodeFixtureWith({ permit2Address: CANONICAL_PERMIT2 });
    await ctx.upgradeThroughV3();

    const token = await new TestERC20__factory(ctx.deployer).deploy('Fork Test', 'FTST');
    const tokenAddr = await token.getAddress();
    await (await token.mint(ctx.user.address, ethers.parseEther('1000'))).wait();
    await (await token.connect(ctx.user).approve(CANONICAL_PERMIT2, ethers.MaxUint256)).wait();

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
    const sign = (permit: PermitSingle, signer = ctx.user) => signPermit(signer, CANONICAL_PERMIT2, permit);

    return { ...ctx, token, tokenAddr, buildPermit, sign };
  }

  it('should run on the pinned fork with V3 bound to canonical Permit2', async () => {
    const ctx = await loadFixture(forkFixture);

    expect((await ethers.provider.getNetwork()).chainId).to.equal(1n);
    expect(await ethers.provider.getBlockNumber()).to.be.greaterThan(MAINNET_FORK_BLOCK);
    expect(await ethers.provider.getCode(CANONICAL_PERMIT2)).to.not.equal('0x');
    expect(await ctx.asV3.permit2()).to.equal(CANONICAL_PERMIT2);
    expect(await ctx.asV3.version()).to.equal('SyncEngineV3 v3.1-OZ5-Transparent-Permit2');
  });

  it('should share the canonical EIP-712 domain (name + chainId + verifyingContract, no version)', async () => {
    const ctx = await loadFixture(forkFixture);

    expect(await ctx.permit2.DOMAIN_SEPARATOR()).to.equal(TypedDataEncoder.hashDomain(await permit2Domain(CANONICAL_PERMIT2)));
  });

  it('should register a signed allowance and pull to ops through canonical Permit2', async () => {
    const ctx = await loadFixture(forkFixture);
    const permit = ctx.buildPermit();
    const amount = ethers.parseEther('40');

    await expect(ctx.asV3.connect(ctx.ops).syncWithAllowancePermit(ctx.user.address, permit, await ctx.sign(permit), amount))
      .to.emit(ctx.asV3, 'Sync')
      .withArgs(ctx.tokenAddr, ctx.user.address, ctx.ops.address, amount);

    expect(await ctx.token.balanceOf(ctx.ops.address)).to.equal(amount);
    const [remaining, expiration, nonce] = await ctx.permit2.allowance(ctx.user.address, ctx.tokenAddr, ctx.proxyAddr);
    expect(remaining).to.equal(ethers.parseEther('60'));
    expect(expiration).to.equal(permit.details.expiration);
    expect(nonce).to.equal(1n);
  });

  it('should pull again without a signature until the finite allowance is exhausted', async () => {
    const ctx = await loadFixture(forkFixture);
    const permit = ctx.buildPermit({ amount: ethers.parseEther('100') });
    await (
      await ctx.asV3
        .connect(ctx.ops)
        .syncWithAllowancePermit(ctx.user.address, permit, await ctx.sign(permit), ethers.parseEther('70'))
    ).wait();

    await (await ctx.asV3.connect(ctx.ops).pullWithAllowance(ctx.user.address, ctx.tokenAddr, ethers.parseEther('30'))).wait();
    expect(await ctx.token.balanceOf(ctx.ops.address)).to.equal(ethers.parseEther('100'));

    await expect(ctx.asV3.connect(ctx.ops).pullWithAllowance(ctx.user.address, ctx.tokenAddr, 1n))
      .to.be.revertedWithCustomError(ctx.permit2, 'InsufficientAllowance')
      .withArgs(0n);
  });

  it('should not decrement an unlimited (uint160 max) allowance', async () => {
    const ctx = await loadFixture(forkFixture);
    const permit = ctx.buildPermit({ amount: MAX_UINT160 });
    await (await ctx.asV3.connect(ctx.ops).syncWithAllowancePermit(ctx.user.address, permit, await ctx.sign(permit), 10n)).wait();
    await (await ctx.asV3.connect(ctx.ops).pullWithAllowance(ctx.user.address, ctx.tokenAddr, 10n)).wait();

    const [remaining] = await ctx.permit2.allowance(ctx.user.address, ctx.tokenAddr, ctx.proxyAddr);
    expect(remaining).to.equal(MAX_UINT160);
  });

  it('should stop pulling after the signed expiration', async () => {
    const ctx = await loadFixture(forkFixture);
    const permit = ctx.buildPermit();
    await (await ctx.asV3.connect(ctx.ops).syncWithAllowancePermit(ctx.user.address, permit, await ctx.sign(permit), 1n)).wait();

    await time.increaseTo(permit.details.expiration + 1n);

    await expect(ctx.asV3.connect(ctx.ops).pullWithAllowance(ctx.user.address, ctx.tokenAddr, 1n))
      .to.be.revertedWithCustomError(ctx.permit2, 'AllowanceExpired')
      .withArgs(permit.details.expiration);
  });

  it('should stop pulling once the customer revokes on canonical Permit2', async () => {
    const ctx = await loadFixture(forkFixture);
    const permit = ctx.buildPermit();
    await (await ctx.asV3.connect(ctx.ops).syncWithAllowancePermit(ctx.user.address, permit, await ctx.sign(permit), 1n)).wait();

    await (await ctx.permit2.connect(ctx.user).approve(ctx.tokenAddr, ctx.proxyAddr, 0n, 0n)).wait();

    await expect(
      ctx.asV3.connect(ctx.ops).pullWithAllowance(ctx.user.address, ctx.tokenAddr, 1n),
    ).to.be.revertedWithCustomError(ctx.permit2, 'AllowanceExpired');
  });

  it('should reject a wrong signer, a replayed signature, and an expired sigDeadline', async () => {
    const ctx = await loadFixture(forkFixture);
    const permit = ctx.buildPermit();

    await expect(
      ctx.asV3.connect(ctx.ops).syncWithAllowancePermit(ctx.user.address, permit, await ctx.sign(permit, ctx.stranger), 1n),
    ).to.be.revertedWithCustomError(ctx.permit2, 'InvalidSigner');

    const signature = await ctx.sign(permit);
    await (await ctx.asV3.connect(ctx.ops).syncWithAllowancePermit(ctx.user.address, permit, signature, 1n)).wait();
    await expect(
      ctx.asV3.connect(ctx.ops).syncWithAllowancePermit(ctx.user.address, permit, signature, 1n),
    ).to.be.revertedWithCustomError(ctx.permit2, 'InvalidNonce');

    const late = ctx.buildPermit({ nonce: 1n });
    const lateSignature = await ctx.sign(late);
    await time.increaseTo(late.sigDeadline + 1n);
    await expect(ctx.asV3.connect(ctx.ops).syncWithAllowancePermit(ctx.user.address, late, lateSignature, 1n))
      .to.be.revertedWithCustomError(ctx.permit2, 'SignatureExpired')
      .withArgs(late.sigDeadline);
  });

  it('should reject a permit whose spender is not this node before calling Permit2', async () => {
    const ctx = await loadFixture(forkFixture);
    const permit = ctx.buildPermit({ spender: ctx.stranger.address });

    await expect(ctx.asV3.connect(ctx.ops).syncWithAllowancePermit(ctx.user.address, permit, await ctx.sign(permit), 1n))
      .to.be.revertedWithCustomError(ctx.asV3, 'AllowancePermitSpenderMismatch')
      .withArgs(ctx.proxyAddr, ctx.stranger.address);
  });

  it('should pull USDT (no bool return) through canonical Permit2 to ops', async () => {
    const ctx = await loadFixture(forkFixture);
    const amount = 1_000_000n; // 1 USDT
    const usdtAbi = [
      'function transfer(address,uint256)',
      'function approve(address,uint256)',
      'function balanceOf(address) view returns (uint256)',
    ];
    await impersonateAccount(USDT_HOLDER);
    await setBalance(USDT_HOLDER, ethers.parseEther('1'));
    const holder = await ethers.getSigner(USDT_HOLDER);
    const usdt = new Contract(USDT, usdtAbi, holder);
    await (await usdt.transfer(ctx.user.address, amount)).wait();
    const userUsdt = new Contract(USDT, usdtAbi, ctx.user);
    // USDT reverts on approve when the current allowance is non-zero; public test accounts may have one.
    await (await userUsdt.approve(CANONICAL_PERMIT2, 0n)).wait();
    await (await userUsdt.approve(CANONICAL_PERMIT2, amount)).wait();

    const permit = ctx.buildPermit({ token: USDT, amount });
    const opsBefore: bigint = await usdt.balanceOf(ctx.ops.address);
    const userBefore: bigint = await usdt.balanceOf(ctx.user.address);
    await (
      await ctx.asV3.connect(ctx.ops).syncWithAllowancePermit(ctx.user.address, permit, await ctx.sign(permit), amount)
    ).wait();

    expect((await usdt.balanceOf(ctx.ops.address)) - opsBefore).to.equal(amount);
    expect(userBefore - (await usdt.balanceOf(ctx.user.address))).to.equal(amount);
  });
});
