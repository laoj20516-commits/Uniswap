import { expect } from 'chai';
import {
  batchSizeSignerMismatchMessage,
  selectOwnerSigner,
  selectOwnerWallet,
} from '../scripts/utils/owner-wallet';

describe('owner wallet selection for setMaxBatchSize', function () {
  const owner = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8';
  const admin = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266';

  it('selects the owner wallet and never falls back to admin', function () {
    const wallets = [
      { account: { address: admin as `0x${string}` } },
      { account: { address: owner as `0x${string}` } },
    ];
    expect(selectOwnerWallet(owner as `0x${string}`, wallets)?.account.address)
      .to.equal(owner);
    expect(selectOwnerWallet(
      '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC' as `0x${string}`,
      wallets
    )).to.equal(undefined);
  });

  it('selects the matching ethers signer by owner address', async function () {
    const signers = [
      { getAddress: async () => admin },
      { getAddress: async () => owner },
    ];
    const matched = await selectOwnerSigner(owner, signers as never);
    expect(matched).to.equal(signers[1]);
    expect(
      await selectOwnerSigner(
        '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC',
        signers as never
      )
    ).to.equal(undefined);
  });

  it('describes owner/signer mismatches clearly', function () {
    expect(
      batchSizeSignerMismatchMessage(
        '0xCafac3dD18aC6c6e92c921884f9E4176737C052c' as `0x${string}`,
        owner as `0x${string}`,
        admin as `0x${string}`
      )
    ).to.include('Refusing setMaxBatchSize').and.to.include(admin);
  });
});
