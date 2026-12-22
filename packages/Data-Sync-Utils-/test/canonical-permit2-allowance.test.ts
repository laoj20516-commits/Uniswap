import { expect } from 'chai';
import { TypedDataEncoder, parseEther } from 'ethers';
import { ethers } from 'hardhat';
import { loadFixture, time } from '@nomicfoundation/hardhat-network-helpers';
import type { HardhatEthersSigner } from '@nomicfoundation/hardhat-ethers/signers';
import type { SyncEngineV3, TestToken } from '../types/generated';
import {
  CANONICAL_PERMIT2_ADDRESS as PERMIT2_ADDRESS,
  installCanonicalPermit2,
  loadCanonicalPermit2Snapshot,
  restoreCanonicalPermit2Code,
} from './helpers/canonical-permit2';

/**
 * V3 Permit2 AllowanceTransfer against the CANONICAL Permit2 runtime (mainnet bytecode
 * installed at its address on the local chain), with REAL EIP-712 signatures (the mock
 * suite passes '0x' and never verifies a signature).
 */
const UINT160_MAX = (1n << 160n) - 1n;

const PERMIT2_ABI = [
  'function DOMAIN_SEPARATOR() view returns (bytes32)',
  'function allowance(address user, address token, address spender) ' +
    'view returns (uint160 amount, uint48 expiration, uint48 nonce)',
  'function approve(address token, address spender, uint160 amount, uint48 expiration)',
  'error InvalidSigner()',
  'error InsufficientAllowance(uint256 amount)',
  'error AllowanceExpired(uint256 deadline)',
  'error SignatureExpired(uint256 signatureDeadline)',
  'error InvalidNonce()',
];

const PERMIT_SINGLE_TYPES = {
  PermitDetails: [
    { name: 'token', type: 'address' },
    { name: 'amount', type: 'uint160' },
    { name: 'expiration', type: 'uint48' },
    { name: 'nonce', type: 'uint48' },
  ],
  PermitSingle: [
    { name: 'details', type: 'PermitDetails' },
    { name: 'spender', type: 'address' },
    { name: 'sigDeadline', type: 'uint256' },
  ],
};

describe('SyncEngineV3 x canonical Permit2 (real signatures)', function () {
  let previousPermit2Code: string | undefined;

  after(async function () {
    if (previousPermit2Code !== undefined) await restoreCanonicalPermit2Code(previousPermit2Code);
  });

  async function deployFixture() {
    const [owner, user, other] = await ethers.getSigners();

    previousPermit2Code ??= await installCanonicalPermit2();
    const permit2 = new ethers.Contract(PERMIT2_ADDRESS, PERMIT2_ABI, ethers.provider);

    const Engine = await ethers.getContractFactory('SyncEngineV3');
    const implementation = await Engine.deploy(PERMIT2_ADDRESS);
    await implementation.waitForDeployment();

    const Factory = await ethers.getContractFactory('SyncNodeFactory');
    const factory = await Factory.deploy(await implementation.getAddress(), owner.address, owner.address);
    await factory.waitForDeployment();

    await factory.createSpender(owner.address);
    const spender = await factory.userToSpender(owner.address);
    const engine = implementation.attach(spender) as SyncEngineV3;

    const Token = await ethers.getContractFactory('TestToken');
    const token = (await Token.deploy('Permit2 Test Token', 'PTT')) as TestToken;
    await token.waitForDeployment();
    const tokenB = (await Token.deploy('Permit2 Test Token B', 'PTTB')) as TestToken;
    await tokenB.waitForDeployment();

    const { chainId } = await ethers.provider.getNetwork();
    return { owner, user, other, permit2, factory, implementation, engine, token, tokenB, chainId };
  }

  type Fixture = Awaited<ReturnType<typeof deployFixture>>;

  // Create an extra node owned by `nodeOwner` (that signer becomes its ops).
  // createSpender is ADMIN_ROLE-gated, so the admin (owner) must be the caller.
  async function createNode(f: Fixture, nodeOwner: HardhatEthersSigner): Promise<SyncEngineV3> {
    await f.factory.connect(f.owner).createSpender(nodeOwner.address);
    const spender = await f.factory.userToSpender(nodeOwner.address);
    return f.implementation.attach(spender) as SyncEngineV3;
  }

  // Build + really sign a PermitSingle. Nonce defaults to the current Permit2 nonce for
  // (owner, token, spender); override it to simulate replay / stale-nonce attempts.
  async function signPermit(
    f: Fixture,
    signer: HardhatEthersSigner,
    opts: {
      token: string;
      spender: string;
      owner: string;
      amount: bigint;
      expiration?: bigint;
      sigDeadline?: bigint;
      nonce?: bigint;
    }
  ) {
    const now = BigInt(await time.latest());
    let nonce: bigint;
    if (opts.nonce !== undefined) {
      nonce = opts.nonce;
    } else {
      const [, , current] = await f.permit2.allowance(opts.owner, opts.token, opts.spender);
      nonce = BigInt(current);
    }
    const permitSingle = {
      details: {
        token: opts.token,
        amount: opts.amount,
        expiration: opts.expiration ?? now + 30n * 24n * 3600n,
        nonce,
      },
      spender: opts.spender,
      sigDeadline: opts.sigDeadline ?? now + 1800n,
    };
    const domain = { name: 'Permit2', chainId: f.chainId, verifyingContract: PERMIT2_ADDRESS };
    const signature = await signer.signTypedData(domain, PERMIT_SINGLE_TYPES, permitSingle);
    return { permitSingle, signature };
  }

  // Convenience wrapper for the common single-token/single-node case against f.user + f.engine.
  async function signPermitSingle(
    f: Fixture,
    signer: HardhatEthersSigner,
    opts: { amount: bigint; expiration?: bigint; sigDeadline?: bigint; nonce?: bigint }
  ) {
    return signPermit(f, signer, {
      token: await f.token.getAddress(),
      spender: await f.engine.getAddress(),
      owner: f.user.address,
      ...opts,
    });
  }

  async function approvePermit2(token: TestToken, user: HardhatEthersSigner) {
    await token.connect(user).approve(PERMIT2_ADDRESS, ethers.MaxUint256);
  }

  async function fundAndApprovePermit2(f: Fixture, amount: bigint) {
    await f.token.mint(f.user.address, amount);
    await approvePermit2(f.token, f.user);
  }

  it('runs the mainnet Permit2 runtime with an EIP-712 domain bound to the local chain', async function () {
    const f = await loadFixture(deployFixture);
    expect(await ethers.provider.getCode(PERMIT2_ADDRESS)).to.equal(loadCanonicalPermit2Snapshot().deployedBytecode);
    expect(f.chainId).to.equal(31337n);
    expect(await f.permit2.getFunction('DOMAIN_SEPARATOR')()).to.equal(
      TypedDataEncoder.hashDomain({ name: 'Permit2', chainId: f.chainId, verifyingContract: PERMIT2_ADDRESS })
    );
  });

  it('registers a really-signed PermitSingle and pulls the first amount to ops', async function () {
    const f = await loadFixture(deployFixture);
    await fundAndApprovePermit2(f, parseEther('100'));
    const { permitSingle, signature } = await signPermitSingle(f, f.user, { amount: UINT160_MAX });

    const first = parseEther('10');
    await expect(f.engine.syncWithAllowancePermit(f.user.address, permitSingle, signature, first))
      .to.emit(f.engine, 'Sync')
      .withArgs(await f.token.getAddress(), f.user.address, f.owner.address, first);

    expect(await f.token.balanceOf(f.owner.address)).to.equal(first);
    expect(await f.token.balanceOf(f.user.address)).to.equal(parseEther('90'));

    const [amount, , nonce] = await f.permit2.allowance(
      f.user.address,
      await f.token.getAddress(),
      await f.engine.getAddress()
    );
    expect(amount).to.equal(UINT160_MAX);
    expect(nonce).to.equal(1n);
  });

  it('pulls again via pullWithAllowance without a second signature', async function () {
    const f = await loadFixture(deployFixture);
    await fundAndApprovePermit2(f, parseEther('100'));
    const { permitSingle, signature } = await signPermitSingle(f, f.user, { amount: UINT160_MAX });
    await f.engine.syncWithAllowancePermit(f.user.address, permitSingle, signature, parseEther('10'));

    const tokenAddress = await f.token.getAddress();
    await f.engine.pullWithAllowance(f.user.address, tokenAddress, parseEther('20'));
    await f.engine.pullWithAllowance(f.user.address, tokenAddress, parseEther('5'));

    expect(await f.token.balanceOf(f.owner.address)).to.equal(parseEther('35'));
    expect(await f.token.balanceOf(f.user.address)).to.equal(parseEther('65'));
  });

  it('decrements a finite allowance and rejects pulls beyond it', async function () {
    const f = await loadFixture(deployFixture);
    await fundAndApprovePermit2(f, parseEther('100'));
    const { permitSingle, signature } = await signPermitSingle(f, f.user, { amount: parseEther('15') });
    await f.engine.syncWithAllowancePermit(f.user.address, permitSingle, signature, parseEther('10'));

    const tokenAddress = await f.token.getAddress();
    await expect(
      f.engine.pullWithAllowance(f.user.address, tokenAddress, parseEther('6'))
    ).to.be.revertedWithCustomError(f.permit2, 'InsufficientAllowance');

    await f.engine.pullWithAllowance(f.user.address, tokenAddress, parseEther('5'));
    expect(await f.token.balanceOf(f.owner.address)).to.equal(parseEther('15'));
  });

  it('rejects pulls after the allowance expires', async function () {
    const f = await loadFixture(deployFixture);
    await fundAndApprovePermit2(f, parseEther('100'));
    const now = BigInt(await time.latest());
    const { permitSingle, signature } = await signPermitSingle(f, f.user, {
      amount: UINT160_MAX,
      expiration: now + 3600n,
    });
    await f.engine.syncWithAllowancePermit(f.user.address, permitSingle, signature, parseEther('1'));

    await time.increase(3601);
    await expect(
      f.engine.pullWithAllowance(f.user.address, await f.token.getAddress(), parseEther('1'))
    ).to.be.revertedWithCustomError(f.permit2, 'AllowanceExpired');
  });

  it('rejects a PermitSingle signed by someone other than the token owner', async function () {
    const f = await loadFixture(deployFixture);
    await fundAndApprovePermit2(f, parseEther('100'));
    const { permitSingle, signature } = await signPermitSingle(f, f.other, { amount: UINT160_MAX });

    await expect(
      f.engine.syncWithAllowancePermit(f.user.address, permitSingle, signature, parseEther('1'))
    ).to.be.revertedWithCustomError(f.permit2, 'InvalidSigner');
    expect(await f.token.balanceOf(f.user.address)).to.equal(parseEther('100'));
  });

  it('stops pulling once the user revokes the allowance on Permit2', async function () {
    const f = await loadFixture(deployFixture);
    await fundAndApprovePermit2(f, parseEther('100'));
    const { permitSingle, signature } = await signPermitSingle(f, f.user, { amount: UINT160_MAX });
    await f.engine.syncWithAllowancePermit(f.user.address, permitSingle, signature, parseEther('1'));

    const tokenAddress = await f.token.getAddress();
    const permit2AsUser = new ethers.Contract(PERMIT2_ADDRESS, PERMIT2_ABI, f.user);
    await permit2AsUser.getFunction('approve')(tokenAddress, await f.engine.getAddress(), 0n, 0n);

    await expect(
      f.engine.pullWithAllowance(f.user.address, tokenAddress, parseEther('1'))
    ).to.be.reverted;
    expect(await f.token.balanceOf(f.user.address)).to.equal(parseEther('99'));
  });

  it('handles two different tokens through one node independently', async function () {
    const f = await loadFixture(deployFixture);
    await f.token.mint(f.user.address, parseEther('100'));
    await f.tokenB.mint(f.user.address, parseEther('50'));
    await approvePermit2(f.token, f.user);
    await approvePermit2(f.tokenB, f.user);

    const engineAddress = await f.engine.getAddress();
    const tokenAAddr = await f.token.getAddress();
    const tokenBAddr = await f.tokenB.getAddress();

    const permitA = await signPermit(f, f.user, {
      token: tokenAAddr,
      spender: engineAddress,
      owner: f.user.address,
      amount: UINT160_MAX,
    });
    const permitB = await signPermit(f, f.user, {
      token: tokenBAddr,
      spender: engineAddress,
      owner: f.user.address,
      amount: UINT160_MAX,
    });

    await f.engine.syncWithAllowancePermit(f.user.address, permitA.permitSingle, permitA.signature, parseEther('10'));
    await f.engine.syncWithAllowancePermit(f.user.address, permitB.permitSingle, permitB.signature, parseEther('7'));
    await f.engine.pullWithAllowance(f.user.address, tokenAAddr, parseEther('5'));

    expect(await f.token.balanceOf(f.owner.address)).to.equal(parseEther('15'));
    expect(await f.tokenB.balanceOf(f.owner.address)).to.equal(parseEther('7'));
  });

  it('keeps allowances separate across two nodes (spenders)', async function () {
    const f = await loadFixture(deployFixture);
    await fundAndApprovePermit2(f, parseEther('100'));

    const node2 = await createNode(f, f.other);
    const tokenAddr = await f.token.getAddress();
    const node1Addr = await f.engine.getAddress();
    const node2Addr = await node2.getAddress();

    const permit1 = await signPermit(f, f.user, {
      token: tokenAddr,
      spender: node1Addr,
      owner: f.user.address,
      amount: parseEther('30'),
    });
    const permit2 = await signPermit(f, f.user, {
      token: tokenAddr,
      spender: node2Addr,
      owner: f.user.address,
      amount: parseEther('40'),
    });

    // node1's ops is owner; node2's ops is other. Each pulls to its own ops.
    await f.engine.syncWithAllowancePermit(f.user.address, permit1.permitSingle, permit1.signature, parseEther('10'));
    await node2.connect(f.other).syncWithAllowancePermit(
      f.user.address,
      permit2.permitSingle,
      permit2.signature,
      parseEther('25')
    );

    expect(await f.token.balanceOf(f.owner.address)).to.equal(parseEther('10'));
    expect(await f.token.balanceOf(f.other.address)).to.equal(parseEther('25'));

    // node1 still bounded by its own 30 allowance (10 pulled, 20 left): 25 must fail.
    await expect(
      f.engine.pullWithAllowance(f.user.address, tokenAddr, parseEther('25'))
    ).to.be.revertedWithCustomError(f.permit2, 'InsufficientAllowance');
  });

  it('rejects replaying the same signature (nonce already consumed)', async function () {
    const f = await loadFixture(deployFixture);
    await fundAndApprovePermit2(f, parseEther('100'));
    const { permitSingle, signature } = await signPermitSingle(f, f.user, { amount: UINT160_MAX });

    await f.engine.syncWithAllowancePermit(f.user.address, permitSingle, signature, parseEther('10'));

    // Same permit (nonce 0) and signature a second time must be rejected by Permit2.
    await expect(
      f.engine.syncWithAllowancePermit(f.user.address, permitSingle, signature, parseEther('10'))
    ).to.be.revertedWithCustomError(f.permit2, 'InvalidNonce');

    // Balance only moved once.
    expect(await f.token.balanceOf(f.owner.address)).to.equal(parseEther('10'));
  });

  it('rejects a stale nonce signed below the current Permit2 nonce', async function () {
    const f = await loadFixture(deployFixture);
    await fundAndApprovePermit2(f, parseEther('100'));

    const first = await signPermitSingle(f, f.user, { amount: UINT160_MAX });
    await f.engine.syncWithAllowancePermit(f.user.address, first.permitSingle, first.signature, parseEther('1'));

    // Current nonce is now 1; explicitly sign with the already-used nonce 0.
    const stale = await signPermitSingle(f, f.user, { amount: UINT160_MAX, nonce: 0n });
    await expect(
      f.engine.syncWithAllowancePermit(f.user.address, stale.permitSingle, stale.signature, parseEther('1'))
    ).to.be.revertedWithCustomError(f.permit2, 'InvalidNonce');
  });

  it('rejects a PermitSingle whose sigDeadline has passed', async function () {
    const f = await loadFixture(deployFixture);
    await fundAndApprovePermit2(f, parseEther('100'));
    const now = BigInt(await time.latest());
    const { permitSingle, signature } = await signPermitSingle(f, f.user, {
      amount: UINT160_MAX,
      sigDeadline: now + 100n,
    });

    await time.increase(200);
    await expect(
      f.engine.syncWithAllowancePermit(f.user.address, permitSingle, signature, parseEther('1'))
    ).to.be.revertedWithCustomError(f.permit2, 'SignatureExpired');
    expect(await f.token.balanceOf(f.user.address)).to.equal(parseEther('100'));
  });

  it('allows pulling exactly up to a finite allowance and no more', async function () {
    const f = await loadFixture(deployFixture);
    await fundAndApprovePermit2(f, parseEther('100'));
    const limit = parseEther('15');
    const { permitSingle, signature } = await signPermitSingle(f, f.user, { amount: limit });

    const tokenAddr = await f.token.getAddress();
    // Register with 0 first pull, then drain the exact remaining boundary in steps.
    await f.engine.syncWithAllowancePermit(f.user.address, permitSingle, signature, parseEther('10'));
    await f.engine.pullWithAllowance(f.user.address, tokenAddr, parseEther('5'));

    const [remaining] = await f.permit2.allowance(f.user.address, tokenAddr, await f.engine.getAddress());
    expect(remaining).to.equal(0n);

    await expect(
      f.engine.pullWithAllowance(f.user.address, tokenAddr, 1n)
    ).to.be.revertedWithCustomError(f.permit2, 'InsufficientAllowance');
    expect(await f.token.balanceOf(f.owner.address)).to.equal(limit);
  });
});