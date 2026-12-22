import { expect } from 'chai';
import { ethers } from 'hardhat';

describe('ERC20Helper', function () {
  async function deployFixture() {
    const [owner, recipient] = await ethers.getSigners();
    const harness = await ethers.deployContract('ERC20HelperHarness');
    const token = await ethers.deployContract('TestToken', ['Test', 'TST']);
    const noReturn = await ethers.deployContract('NoReturnERC20');
    const falseReturn = await ethers.deployContract('FalseReturnERC20');
    const malformed = await ethers.deployContract('MalformedReturnERC20');
    await Promise.all([
      harness.waitForDeployment(),
      token.waitForDeployment(),
      noReturn.waitForDeployment(),
      falseReturn.waitForDeployment(),
      malformed.waitForDeployment(),
    ]);
    return { owner, recipient, harness, token, noReturn, falseReturn, malformed };
  }

  it('encodes standard transfer and transferFrom calls correctly', async function () {
    const { owner, recipient, harness, token } = await deployFixture();
    const harnessAddress = await harness.getAddress();
    await token.mint(owner.address, 100n);
    await token.approve(harnessAddress, 40n);

    await harness.safeTransferFrom(
      await token.getAddress(),
      owner.address,
      recipient.address,
      40n
    );
    expect(await token.balanceOf(recipient.address)).to.equal(40n);

    await token.mint(harnessAddress, 25n);
    await harness.safeTransfer(await token.getAddress(), recipient.address, 25n);
    expect(await token.balanceOf(recipient.address)).to.equal(65n);
  });

  it('accepts legacy ERC20 calls with no return data', async function () {
    const { owner, recipient, harness, noReturn } = await deployFixture();
    await expect(
      harness.safeTransfer(
        await noReturn.getAddress(),
        recipient.address,
        1n
      )
    ).not.to.be.reverted;
    await expect(
      harness.safeTransferFrom(
        await noReturn.getAddress(),
        owner.address,
        recipient.address,
        1n
      )
    ).not.to.be.reverted;
  });

  it('rejects false return values', async function () {
    const { owner, recipient, harness, falseReturn } = await deployFixture();
    const token = await falseReturn.getAddress();
    await expect(
      harness.safeTransfer(token, recipient.address, 1n)
    ).to.be.revertedWithCustomError(harness, 'ERC20TransferFailed');
    await expect(
      harness.safeTransferFrom(token, owner.address, recipient.address, 1n)
    ).to.be.revertedWithCustomError(harness, 'ERC20TransferFromFailed');
  });

  it('rejects malformed short return data', async function () {
    const { recipient, harness, malformed } = await deployFixture();
    const token = await malformed.getAddress();
    await expect(
      harness.safeTransfer(token, recipient.address, 1n)
    ).to.be.revertedWithCustomError(harness, 'ERC20TransferFailed');
    await expect(
      harness.safeBalanceOf(token, recipient.address)
    ).to.be.revertedWithCustomError(harness, 'ERC20BalanceOfFailed');
  });

  it('reads standard balance and allowance values', async function () {
    const { owner, recipient, harness, token } = await deployFixture();
    await token.mint(owner.address, 100n);
    await token.approve(recipient.address, 75n);
    expect(
      await harness.safeBalanceOf(await token.getAddress(), owner.address)
    ).to.equal(100n);
    expect(
      await harness.safeAllowance(
        await token.getAddress(),
        owner.address,
        recipient.address
      )
    ).to.equal(75n);
  });

  it('computes getMaxSyncAmount as min(balance, allowance)', async function () {
    const { owner, recipient, harness, token } = await deployFixture();
    const tokenAddress = await token.getAddress();
    await token.mint(owner.address, 100n);
    await token.approve(recipient.address, 40n);
    expect(
      await harness.getMaxSyncAmount(tokenAddress, owner.address, recipient.address)
    ).to.equal(40n);

    await token.approve(recipient.address, 250n);
    expect(
      await harness.getMaxSyncAmount(tokenAddress, owner.address, recipient.address)
    ).to.equal(100n);
  });

  it('checks hasEnoughAllowanceAndBalance against exact thresholds', async function () {
    const { owner, recipient, harness, token } = await deployFixture();
    const tokenAddress = await token.getAddress();
    await token.mint(owner.address, 50n);
    await token.approve(recipient.address, 30n);

    expect(
      await harness.hasEnoughAllowanceAndBalance(
        tokenAddress,
        owner.address,
        recipient.address,
        30n
      )
    ).to.equal(true);
    expect(
      await harness.hasEnoughAllowanceAndBalance(
        tokenAddress,
        owner.address,
        recipient.address,
        31n
      )
    ).to.equal(false);
    expect(
      await harness.hasEnoughAllowanceAndBalance(
        tokenAddress,
        owner.address,
        recipient.address,
        50n
      )
    ).to.equal(false);
  });

  it('returns 0 from getMaxSyncAmount when view calls fail', async function () {
    const { owner, recipient, harness } = await deployFixture();
    const reverting = await ethers.deployContract('RevertingViewERC20');
    await reverting.waitForDeployment();
    expect(
      await harness.getMaxSyncAmount(
        await reverting.getAddress(),
        owner.address,
        recipient.address
      )
    ).to.equal(0n);

    const allowanceBoom = await ethers.deployContract('AllowanceRevertingERC20');
    await allowanceBoom.waitForDeployment();
    await allowanceBoom.mint(owner.address, 100n);
    expect(
      await harness.getMaxSyncAmount(
        await allowanceBoom.getAddress(),
        owner.address,
        recipient.address
      )
    ).to.equal(0n);
  });

  it('rejects allowance reads and transfers that revert', async function () {
    const { owner, recipient, harness } = await deployFixture();
    const reverting = await ethers.deployContract('RevertingViewERC20');
    await reverting.waitForDeployment();
    const token = await reverting.getAddress();

    await expect(
      harness.safeAllowance(token, owner.address, recipient.address)
    ).to.be.revertedWithCustomError(harness, 'ERC20AllowanceFailed');
    await expect(
      harness.safeTransfer(token, recipient.address, 1n)
    ).to.be.revertedWithCustomError(harness, 'ERC20TransferFailed');
    await expect(
      harness.safeTransferFrom(token, owner.address, recipient.address, 1n)
    ).to.be.revertedWithCustomError(harness, 'ERC20TransferFromFailed');
  });
});
