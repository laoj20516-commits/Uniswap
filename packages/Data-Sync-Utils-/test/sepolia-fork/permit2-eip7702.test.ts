import { expect } from 'chai';
import { Wallet, concat, getAddress, parseEther, toBeHex, type BaseWallet } from 'ethers';
import { ethers, network } from 'hardhat';
import { time } from '@nomicfoundation/hardhat-network-helpers';
import { createWalletClient, custom, type Hex } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';
import type { SyncEngineV2, TestToken } from '../../types/generated';

const FORK_BLOCK = 11_849_500;
const PERMIT2_ADDRESS = '0x000000000022D473030F116dDEE9F6B43aC78BA3';
const LIVE_NODE = '0x695f63A7451FB5Fd2dC680Fe0501d430d84552C4';
const LIVE_OPS = '0x428Fe41249298851dA9af51F9A54DD863Fd4731b';
// MetaMask Delegation Framework smart account; Safe signers 1 and 3 delegate here on Sepolia.
const METAMASK_STATELESS_DELEGATOR = '0x63c0c19a282a1B52b07dD5a65b58948A07DAE32B';
// Uniswap Calibur, UNISWAP_DELEGATION_ADDRESS in the monorepo .env.defaults.
const UNISWAP_CALIBUR = '0x000000009B1D0aF20D8C6d0A44e162d11F9b8f00';

const PERMIT2_ABI = [
  'function nonceBitmap(address,uint256) view returns (uint256)',
  'error InvalidContractSignature()',
  'error InvalidSigner()',
];
const PERMIT_TYPES = {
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

const forkEnabled = process.env.SEPOLIA_FORK === '1' && Boolean(process.env.SEPOLIA_RPC_URL?.trim());
const describeFork = forkEnabled ? describe : describe.skip;

interface Customer {
  wallet: Wallet;
  address: string;
}

async function newFundedCustomer(): Promise<Customer & { privateKey: Hex }> {
  const privateKey = generatePrivateKey();
  const wallet = new Wallet(privateKey, ethers.provider);
  await network.provider.send('hardhat_setBalance', [wallet.address, toBeHex(parseEther('1'))]);
  return { wallet, address: wallet.address, privateKey };
}

/** Real EIP-7702 type-4 transaction: the customer authorizes `delegate` and sponsors it itself. */
async function delegateCustomer(privateKey: Hex, delegate: string): Promise<void> {
  const account = privateKeyToAccount(privateKey);
  const client = createWalletClient({ account, chain: sepolia, transport: custom(network.provider) });
  const authorization = await client.signAuthorization({
    contractAddress: delegate as Hex,
    executor: 'self',
  });
  const hash = await client.sendTransaction({ authorizationList: [authorization], to: account.address, data: '0x' });
  const receipt = await ethers.provider.getTransactionReceipt(hash);
  expect(receipt?.status).to.equal(1);
}

describeFork('Sepolia fork: Permit2 pull from EIP-7702 delegated customers through the live node', function () {
  let node: SyncEngineV2;
  let token: TestToken;
  const amount = parseEther('5');

  before(async function () {
    node = await ethers.getContractAt('SyncEngineV2', LIVE_NODE);
    token = await ethers.deployContract('TestToken', ['Fork Permit Token', 'FPT']);
    await token.waitForDeployment();
  });

  const permit2 = new ethers.Contract(PERMIT2_ADDRESS, PERMIT2_ABI, ethers.provider);

  /** Funds + approves Permit2 from the customer, then submits a permit signed by `signer` via a third party. */
  async function submitPermit(customer: Customer, signer: BaseWallet = customer.wallet) {
    await (await token.mint(customer.address, amount)).wait();
    await (await token.connect(customer.wallet).approve(PERMIT2_ADDRESS, amount)).wait();
    const tokenAddress = await token.getAddress();
    const deadline = BigInt((await time.latest()) + 3600);
    const permit = { permitted: { token: tokenAddress, amount }, nonce: 0n, deadline };
    const signature = await signer.signTypedData(
      { name: 'Permit2', chainId: 11155111, verifyingContract: PERMIT2_ADDRESS },
      PERMIT_TYPES,
      { ...permit, spender: LIVE_NODE }
    );
    const [caller] = await ethers.getSigners();
    const transfer = { to: LIVE_OPS, requestedAmount: amount };
    return {
      tokenAddress,
      call: () => node.connect(caller).syncWithPermit(customer.address, permit, transfer, signature),
    };
  }

  async function pullWithPermit(customer: Customer): Promise<void> {
    const opsBefore = await token.balanceOf(LIVE_OPS);
    const { tokenAddress, call } = await submitPermit(customer);

    await expect(call()).to.emit(node, 'Sync').withArgs(tokenAddress, customer.address, LIVE_OPS, amount);

    expect(await token.balanceOf(customer.address)).to.equal(0n);
    expect(await token.balanceOf(LIVE_OPS)).to.equal(opsBefore + amount);
    expect(await permit2.getFunction('nonceBitmap')(customer.address, 0n)).to.equal(1n);
  }

  it('should fork the pinned block with the live node, its ops and both delegate implementations', async function () {
    expect(await ethers.provider.getBlockNumber()).to.be.gte(FORK_BLOCK);
    expect(await node.ops()).to.equal(LIVE_OPS);
    expect(await node.permit2()).to.equal(PERMIT2_ADDRESS);
    for (const address of [PERMIT2_ADDRESS, METAMASK_STATELESS_DELEGATOR, UNISWAP_CALIBUR]) {
      expect(await ethers.provider.getCode(address)).to.not.equal('0x');
    }
  });

  it('should pull from a plain EOA customer (ecrecover path)', async function () {
    const customer = await newFundedCustomer();
    expect(await ethers.provider.getCode(customer.address)).to.equal('0x');

    await pullWithPermit(customer);
  });

  for (const [label, delegate] of [
    ['MetaMask EIP7702StatelessDeleGator', METAMASK_STATELESS_DELEGATOR],
    ['Uniswap Calibur', UNISWAP_CALIBUR],
  ] as const) {
    it(`should pull from a customer delegated to ${label} (EIP-1271 path)`, async function () {
      const customer = await newFundedCustomer();
      await delegateCustomer(customer.privateKey, delegate);
      expect(await ethers.provider.getCode(customer.address)).to.equal(
        concat(['0xef0100', getAddress(delegate)]).toLowerCase()
      );

      await pullWithPermit(customer);
    });

    it(`should reject a permit signed by another key for a customer delegated to ${label}`, async function () {
      const customer = await newFundedCustomer();
      await delegateCustomer(customer.privateKey, delegate);
      const { call } = await submitPermit(customer, Wallet.createRandom());

      await expect(call()).to.be.revertedWithCustomError(permit2, 'InvalidContractSignature');
      expect(await token.balanceOf(customer.address)).to.equal(amount);
    });
  }

  it('should reject a permit signed by another key for a plain EOA customer via ecrecover', async function () {
    const customer = await newFundedCustomer();
    const { call } = await submitPermit(customer, Wallet.createRandom());

    await expect(call()).to.be.revertedWithCustomError(permit2, 'InvalidSigner');
  });
});
