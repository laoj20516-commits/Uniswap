import { expect } from 'chai';
import { ZeroAddress, parseEther } from 'ethers';
import { ethers } from 'hardhat';
import { buildEthTransferTransaction } from '../scripts/governance/transfer-eth';

async function expectRejected(action: () => Promise<unknown>, reason: string): Promise<void> {
  try {
    await action();
  } catch (error) {
    expect((error as Error).message).to.include(reason);
    return;
  }
  expect.fail(`expected rejection: ${reason}`);
}

describe('Safe ETH transfer builder', function () {
  async function accounts(): Promise<{ safe: string; recipient: string }> {
    const [safe, recipient] = await ethers.getSigners();
    return { safe: await safe.getAddress(), recipient: await recipient.getAddress() };
  }

  it('should return the wei value and Safe balance when the recipient is an EOA', async function () {
    const { safe, recipient } = await accounts();

    const transfer = await buildEthTransferTransaction(safe, ethers.provider, recipient.toLowerCase(), '0.01');

    expect(transfer.to).to.equal(recipient);
    expect(transfer.value).to.equal(parseEther('0.01'));
    expect(transfer.safeBalance).to.equal(await ethers.provider.getBalance(safe));
    expect(transfer.recipientIsContract).to.equal(false);
  });

  it('should flag a recipient contract that accepts ETH', async function () {
    const { safe } = await accounts();
    const acceptor = await (await ethers.getContractFactory('EmptyLogic')).deploy();

    const transfer = await buildEthTransferTransaction(safe, ethers.provider, await acceptor.getAddress(), '1');

    expect(transfer.recipientIsContract).to.equal(true);
  });

  it('should reject a recipient contract that refuses ETH', async function () {
    const { safe } = await accounts();
    const rejecter = await (await ethers.getContractFactory('RejectEther')).deploy();
    const address = await rejecter.getAddress();

    await expectRejected(
      () => buildEthTransferTransaction(safe, ethers.provider, address, '0.01'),
      `Recipient contract ${address} rejects a plain ETH transfer`
    );
  });

  it('should reject an amount above the Safe balance', async function () {
    const { recipient } = await accounts();
    const emptySafe = ethers.Wallet.createRandom().address;

    await expectRejected(
      () => buildEthTransferTransaction(emptySafe, ethers.provider, recipient, '0.01'),
      'Safe balance 0.0 ETH is below 0.01 ETH'
    );
  });

  it('should reject zero, negative, malformed or over-precise amounts', async function () {
    const { safe, recipient } = await accounts();
    for (const amount of [undefined, '', '0', '0.0', '-1', '1e18', 'abc', '0.0000000000000000001']) {
      await expectRejected(
        () => buildEthTransferTransaction(safe, ethers.provider, recipient, amount),
        '--amount must be a positive ETH amount'
      );
    }
  });

  it('should reject a malformed, zero or self recipient', async function () {
    const { safe } = await accounts();
    await expectRejected(
      () => buildEthTransferTransaction(safe, ethers.provider, '0x1234', '1'),
      '--to must be a valid'
    );
    await expectRejected(
      () => buildEthTransferTransaction(safe, ethers.provider, ZeroAddress, '1'),
      '--to must not be the zero address'
    );
    await expectRejected(
      () => buildEthTransferTransaction(safe, ethers.provider, safe, '1'),
      '--to is the Safe itself'
    );
  });
});
