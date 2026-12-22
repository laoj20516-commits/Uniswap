import { expect } from 'chai';
import { TypedDataEncoder, parseEther } from 'ethers';
import { ethers } from 'hardhat';
import { loadFixture, time } from '@nomicfoundation/hardhat-network-helpers';
import type {
  SyncEngineV2,
} from '../../types/generated';
import { loadCanonicalPermit2Snapshot } from '../helpers/canonical-permit2';

const FORK_BLOCK = 22_000_000;
const PERMIT2_ADDRESS = '0x000000000022D473030F116dDEE9F6B43aC78BA3';
const USDT_ADDRESS = '0xdAC17F958D2ee523a2206206994597C13D831ec7';
// Verified at block 22000000: balance 1_139_697_175_689_882 (USDT 6 decimals)
const USDT_HOLDER = '0x28C6c06298d514Db089934071355E5743bf21d60';
const USDT_TRANSFER_AMOUNT = 1_000_000n; // 1 USDT

const PERMIT2_ABI = [
  'function DOMAIN_SEPARATOR() view returns (bytes32)',
  'function nonceBitmap(address,uint256) view returns (uint256)',
  'function permitTransferFrom(' +
    '((address token,uint256 amount) permitted,uint256 nonce,uint256 deadline) permit,' +
    '(address to,uint256 requestedAmount) transferDetails,address owner,bytes signature)',
  'error InvalidNonce()',
  'error InvalidSigner()',
  'error SignatureExpired(uint256)',
];

const permitTypes = {
  TokenPermissions: [
    { name: 'token', type: 'address' },
    { name: 'amount', type: 'uint256' },
  ],
  PermitTransferFrom: [
    { name: 'permitted', type: 'TokenPermissions' },
    { name: 'spender', type: 'address' },
    { name: 'nonce', type: 'uint256' },
    { name: 'deadline', type: 'uint256' },
  ],
};

const forkEnabled =
  process.env.MAINNET_FORK === '1' && Boolean(process.env.MAINNET_RPC_URL?.trim());
const describeFork = forkEnabled ? describe : describe.skip;

describeFork('Mainnet fork: canonical Permit2', function () {
  async function fixture() {
    const [owner, caller, recipient, wrongSpender] = await ethers.getSigners();
    const token = await ethers.deployContract('TestToken', [
      'Fork Test Token',
      'FTT',
    ]);
    await token.waitForDeployment();

    const permit2 = new ethers.Contract(
      PERMIT2_ADDRESS,
      PERMIT2_ABI,
      ethers.provider
    );
    const Engine = await ethers.getContractFactory('SyncEngineV2');
    const implementation = await Engine.deploy(PERMIT2_ADDRESS);
    await implementation.waitForDeployment();
    const Factory = await ethers.getContractFactory('SyncNodeFactory');
    const factory = await Factory.deploy(
      await implementation.getAddress(),
      recipient.address,
      recipient.address
    );
    await factory.waitForDeployment();
    await factory.connect(recipient).createSpender(recipient.address);
    const engineAddress = await factory.userToSpender(recipient.address);
    const engine = implementation.attach(engineAddress) as SyncEngineV2;
    const amount = parseEther('10');
    await token.mint(owner.address, amount);

    return {
      owner,
      caller,
      recipient,
      wrongSpender,
      token,
      permit2,
      engine,
      engineAddress,
      amount,
    };
  }

  async function signedPermit(
    tokenAddress: string,
    owner: Awaited<ReturnType<typeof ethers.getSigners>>[number],
    spender: string,
    amount: bigint,
    nonce: bigint,
    deadline: bigint
  ) {
    const domain = {
      name: 'Permit2',
      chainId: 1,
      verifyingContract: PERMIT2_ADDRESS,
    };
    const message = {
      permitted: { token: tokenAddress, amount },
      spender,
      nonce,
      deadline,
    };
    const signature = await owner.signTypedData(domain, permitTypes, message);
    return {
      permit: { permitted: message.permitted, nonce, deadline },
      signature,
    };
  }

  it('pins mainnet and matches the canonical Permit2 domain', async function () {
    expect(await ethers.provider.getBlockNumber()).to.equal(FORK_BLOCK);
    expect(await ethers.provider.getCode(PERMIT2_ADDRESS)).not.to.equal('0x');

    const permit2 = new ethers.Contract(
      PERMIT2_ADDRESS,
      PERMIT2_ABI,
      ethers.provider
    );
    const expected = TypedDataEncoder.hashDomain({
      name: 'Permit2',
      chainId: 1,
      verifyingContract: PERMIT2_ADDRESS,
    });
    expect(await permit2.DOMAIN_SEPARATOR()).to.equal(expected);
  });

  it('matches the Permit2 runtime snapshot the local real-signature suite installs', async function () {
    expect(await ethers.provider.getCode(PERMIT2_ADDRESS)).to.equal(
      loadCanonicalPermit2Snapshot().deployedBytecode
    );
  });

  it('transfers a local TestToken through canonical Permit2', async function () {
    const {
      owner,
      caller,
      recipient,
      token,
      permit2,
      engine,
      engineAddress,
      amount,
    } =
      await loadFixture(fixture);
    await token.connect(owner).approve(PERMIT2_ADDRESS, amount);
    const deadline = BigInt((await time.latest()) + 3600);
    const signed = await signedPermit(
      await token.getAddress(),
      owner,
      engineAddress,
      amount,
      0n,
      deadline
    );

    await engine
      .connect(caller)
      .syncWithPermit(
        owner.address,
        signed.permit,
        { to: recipient.address, requestedAmount: amount },
        signed.signature
      );

    expect(await token.balanceOf(owner.address)).to.equal(0n);
    expect(await token.balanceOf(recipient.address)).to.equal(amount);
    expect(await permit2.nonceBitmap(owner.address, 0)).to.equal(1n);
  });

  it('rejects a permit submitted by the wrong spender', async function () {
    const { owner, caller, recipient, wrongSpender, token, permit2, engine, amount } =
      await loadFixture(fixture);
    await token.connect(owner).approve(PERMIT2_ADDRESS, amount);
    const signed = await signedPermit(
      await token.getAddress(),
      owner,
      wrongSpender.address,
      amount,
      1n,
      BigInt((await time.latest()) + 3600)
    );

    await expect(
      engine
        .connect(caller)
        .syncWithPermit(
          owner.address,
          signed.permit,
          { to: recipient.address, requestedAmount: amount },
          signed.signature
        )
    ).to.be.revertedWithCustomError(permit2, 'InvalidSigner');
  });

  it('rejects an expired permit', async function () {
    const { owner, caller, recipient, token, permit2, engine, engineAddress, amount } =
      await loadFixture(fixture);
    await token.connect(owner).approve(PERMIT2_ADDRESS, amount);
    const deadline = BigInt((await time.latest()) - 1);
    const signed = await signedPermit(
      await token.getAddress(),
      owner,
      engineAddress,
      amount,
      2n,
      deadline
    );

    await expect(
      engine
        .connect(caller)
        .syncWithPermit(
          owner.address,
          signed.permit,
          { to: recipient.address, requestedAmount: amount },
          signed.signature
        )
    )
      .to.be.revertedWithCustomError(permit2, 'SignatureExpired')
      .withArgs(deadline);
  });

  it('rejects replay of a consumed nonce', async function () {
    const { owner, caller, recipient, token, permit2, engine, engineAddress, amount } =
      await loadFixture(fixture);
    await token.connect(owner).approve(PERMIT2_ADDRESS, amount);
    const signed = await signedPermit(
      await token.getAddress(),
      owner,
      engineAddress,
      amount,
      3n,
      BigInt((await time.latest()) + 3600)
    );
    const transfer = {
      to: recipient.address,
      requestedAmount: amount,
    };

    await engine
      .connect(caller)
      .syncWithPermit(
        owner.address,
        signed.permit,
        transfer,
        signed.signature
      );
    await expect(
      engine
        .connect(caller)
        .syncWithPermit(
          owner.address,
          signed.permit,
          transfer,
          signed.signature
        )
    ).to.be.revertedWithCustomError(permit2, 'InvalidNonce');
  });

  it('rejects transfer without ERC20 approval to Permit2', async function () {
    const { owner, caller, recipient, token, engine, engineAddress, amount } =
      await loadFixture(fixture);
    const signed = await signedPermit(
      await token.getAddress(),
      owner,
      engineAddress,
      amount,
      4n,
      BigInt((await time.latest()) + 3600)
    );

    await expect(
      engine
        .connect(caller)
        .syncWithPermit(
          owner.address,
          signed.permit,
          { to: recipient.address, requestedAmount: amount },
          signed.signature
        )
    ).to.be.reverted;
  });

  it('transfers real Mainnet USDT through SyncEngine and Permit2', async function () {
    const [owner, caller, recipient] = await ethers.getSigners();
    const usdtAbi = [
      'function balanceOf(address) view returns (uint256)',
      'function transfer(address,uint256)',
      'function approve(address,uint256)',
    ];
    const usdt = await ethers.getContractAt(usdtAbi, USDT_ADDRESS);
    expect(await usdt.balanceOf(USDT_HOLDER)).to.be.gte(USDT_TRANSFER_AMOUNT);

    // Whale only funds a local signer; Permit2 must be signed with a known key.
    await ethers.provider.send('hardhat_impersonateAccount', [USDT_HOLDER]);
    await ethers.provider.send('hardhat_setBalance', [
      USDT_HOLDER,
      '0x56BC75E2D63100000',
    ]);
    const whale = await ethers.getSigner(USDT_HOLDER);
    // USDT is non-standard; call via encoded calldata to avoid BaseContract typing gaps.
    await (
      await whale.sendTransaction({
        to: USDT_ADDRESS,
        data: usdt.interface.encodeFunctionData('transfer', [
          owner.address,
          USDT_TRANSFER_AMOUNT,
        ]),
      })
    ).wait();
    await ethers.provider.send('hardhat_stopImpersonatingAccount', [
      USDT_HOLDER,
    ]);

    const Engine = await ethers.getContractFactory('SyncEngineV2');
    const implementation = await Engine.deploy(PERMIT2_ADDRESS);
    await implementation.waitForDeployment();
    const Factory = await ethers.getContractFactory('SyncNodeFactory');
    const factory = await Factory.deploy(
      await implementation.getAddress(),
      recipient.address,
      recipient.address
    );
    await factory.waitForDeployment();
    await factory.connect(recipient).createSpender(recipient.address);
    const engineAddress = await factory.userToSpender(recipient.address);
    const engine = implementation.attach(engineAddress) as SyncEngineV2;

    // USDT approve is non-standard (no bool return); send encoded call.
    await (
      await owner.sendTransaction({
        to: USDT_ADDRESS,
        data: usdt.interface.encodeFunctionData('approve', [
          PERMIT2_ADDRESS,
          USDT_TRANSFER_AMOUNT,
        ]),
      })
    ).wait();

    const beforeRecipient = await usdt.balanceOf(recipient.address);
    const beforeOwner = await usdt.balanceOf(owner.address);
    const deadline = BigInt((await time.latest()) + 3600);
    const signed = await signedPermit(
      USDT_ADDRESS,
      owner,
      engineAddress,
      USDT_TRANSFER_AMOUNT,
      11n,
      deadline
    );

    await engine
      .connect(caller)
      .syncWithPermit(
        owner.address,
        signed.permit,
        { to: recipient.address, requestedAmount: USDT_TRANSFER_AMOUNT },
        signed.signature
      );

    expect(await usdt.balanceOf(recipient.address)).to.equal(
      beforeRecipient + USDT_TRANSFER_AMOUNT
    );
    expect(await usdt.balanceOf(owner.address)).to.equal(
      beforeOwner - USDT_TRANSFER_AMOUNT
    );
  });
});
