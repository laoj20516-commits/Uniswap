import { loadFixture, time } from '@nomicfoundation/hardhat-network-helpers';
import { expect } from 'chai';
import { ethers } from 'hardhat';
import { SyncEngineV2__factory } from '../types/generated';

// ERC-1967 admin slot: bytes32(uint256(keccak256('eip1967.proxy.admin')) - 1)
const ADMIN_SLOT = '0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103';

const MIN_DELAY = 2 * 24 * 60 * 60; // 2 days
const PREDECESSOR = ethers.ZeroHash;
const SALT = ethers.id('syncnode.upgrade.v2');
const SCHEDULE_NONCE = 1n;
const EXECUTE_NONCE = 2n;

async function readProxyAdmin(proxyAddr: string): Promise<string> {
  const raw = await ethers.provider.getStorage(proxyAddr, ADMIN_SLOT);
  return ethers.getAddress('0x' + raw.slice(26));
}

describe('Governance: Safe 2/3 -> TimelockController -> ProxyAdmin.upgradeAndCall', () => {
  async function fixture() {
    const [deployer, factoryAdmin, o1, o2, o3, nodeOwner, ops, user, stranger] = await ethers.getSigners();

    // Safe 2/3
    const MockSafe = await ethers.getContractFactory('MockSafe');
    const safe = await MockSafe.deploy([o1.address, o2.address, o3.address], 2);
    await safe.waitForDeployment();
    const safeAddr = await safe.getAddress();

    // Timelock: Safe is the sole proposer + executor; no admin backdoor.
    const Timelock = await ethers.getContractFactory('TimelockController');
    const timelock = await Timelock.deploy(MIN_DELAY, [safeAddr], [safeAddr], ethers.ZeroAddress);
    await timelock.waitForDeployment();
    const timelockAddr = await timelock.getAddress();

    // Factory: each node's ProxyAdmin is owned by the Timelock.
    const EmptyLogic = await ethers.getContractFactory('EmptyLogic');
    const emptyLogic = await EmptyLogic.deploy();
    await emptyLogic.waitForDeployment();

    const Factory = await ethers.getContractFactory('SyncNodeFactory');
    const factory = await Factory.deploy(await emptyLogic.getAddress(), factoryAdmin.address, timelockAddr);
    await factory.waitForDeployment();

    await (await factory.connect(factoryAdmin).createSpenderFor(nodeOwner.address)).wait();
    const proxyAddr = await factory.getSpender(nodeOwner.address);

    const proxyAdminAddr = await readProxyAdmin(proxyAddr);
    const proxyAdmin = await ethers.getContractAt('ProxyAdmin', proxyAdminAddr);

    // New implementation + upgrade payloads.
    const SyncEngineV2 = await ethers.getContractFactory('SyncEngineV2');
    const syncImpl = await SyncEngineV2.deploy();
    await syncImpl.waitForDeployment();
    const syncImplAddr = await syncImpl.getAddress();

    const initData = SyncEngineV2.interface.encodeFunctionData('initializeV2', [ops.address]);
    const upgradeCalldata = proxyAdmin.interface.encodeFunctionData('upgradeAndCall', [
      proxyAddr,
      syncImplAddr,
      initData,
    ]);
    const scheduleData = timelock.interface.encodeFunctionData('schedule', [
      proxyAdminAddr,
      0,
      upgradeCalldata,
      PREDECESSOR,
      SALT,
      MIN_DELAY,
    ]);
    const executeData = timelock.interface.encodeFunctionData('execute', [
      proxyAdminAddr,
      0,
      upgradeCalldata,
      PREDECESSOR,
      SALT,
    ]);
    const opId = await timelock.hashOperation(proxyAdminAddr, 0, upgradeCalldata, PREDECESSOR, SALT);

    return {
      safe, timelock, proxyAdmin, factory, EmptyLogic, SyncEngineV2,
      safeAddr, timelockAddr, proxyAddr, proxyAdminAddr, syncImplAddr,
      upgradeCalldata, scheduleData, executeData, opId,
      o1, o2, o3, nodeOwner, ops, user, stranger, factoryAdmin,
    };
  }

  async function scheduleViaSafe(ctx: Awaited<ReturnType<typeof fixture>>): Promise<void> {
    await ctx.safe.connect(ctx.o1).approve(ctx.timelockAddr, 0, ctx.scheduleData, SCHEDULE_NONCE);
    await ctx.safe.connect(ctx.o2).approve(ctx.timelockAddr, 0, ctx.scheduleData, SCHEDULE_NONCE);
  }

  it('wires ProxyAdmin ownership to the Timelock, and Timelock roles to the Safe', async () => {
    const ctx = await loadFixture(fixture);
    expect(await ctx.proxyAdmin.owner()).to.equal(ctx.timelockAddr);

    const proposerRole = await ctx.timelock.PROPOSER_ROLE();
    const executorRole = await ctx.timelock.EXECUTOR_ROLE();
    expect(await ctx.timelock.hasRole(proposerRole, ctx.safeAddr)).to.equal(true);
    expect(await ctx.timelock.hasRole(executorRole, ctx.safeAddr)).to.equal(true);
    expect(await ctx.timelock.getMinDelay()).to.equal(BigInt(MIN_DELAY));
  });

  it('a single Safe confirmation does NOT schedule (2/3 threshold enforced)', async () => {
    const ctx = await loadFixture(fixture);
    await ctx.safe.connect(ctx.o1).approve(ctx.timelockAddr, 0, ctx.scheduleData, SCHEDULE_NONCE);
    expect(await ctx.timelock.isOperation(ctx.opId)).to.equal(false);
    expect(await ctx.timelock.isOperationPending(ctx.opId)).to.equal(false);
  });

  it('two Safe confirmations schedule the upgrade (pending, not yet ready)', async () => {
    const ctx = await loadFixture(fixture);
    await scheduleViaSafe(ctx);
    expect(await ctx.timelock.isOperationPending(ctx.opId)).to.equal(true);
    expect(await ctx.timelock.isOperationReady(ctx.opId)).to.equal(false);
  });

  it('cannot execute before the timelock delay elapses', async () => {
    const ctx = await loadFixture(fixture);
    await scheduleViaSafe(ctx);
    // Second confirmation triggers the inner timelock.execute, which reverts (not ready) and bubbles up.
    await ctx.safe.connect(ctx.o1).approve(ctx.timelockAddr, 0, ctx.executeData, EXECUTE_NONCE);
    await expect(
      ctx.safe.connect(ctx.o2).approve(ctx.timelockAddr, 0, ctx.executeData, EXECUTE_NONCE),
    ).to.be.revertedWithCustomError(ctx.timelock, 'TimelockUnexpectedOperationState');
    expect(await ctx.timelock.isOperationDone(ctx.opId)).to.equal(false);
  });

  it('executes the upgrade after the delay: initializeV2 runs, owner preserved', async () => {
    const ctx = await loadFixture(fixture);
    await scheduleViaSafe(ctx);
    await time.increase(MIN_DELAY + 1);
    expect(await ctx.timelock.isOperationReady(ctx.opId)).to.equal(true);

    await ctx.safe.connect(ctx.o1).approve(ctx.timelockAddr, 0, ctx.executeData, EXECUTE_NONCE);
    await ctx.safe.connect(ctx.o2).approve(ctx.timelockAddr, 0, ctx.executeData, EXECUTE_NONCE);

    expect(await ctx.timelock.isOperationDone(ctx.opId)).to.equal(true);
    const proxied = SyncEngineV2__factory.connect(ctx.proxyAddr, ethers.provider);
    expect(await proxied.version()).to.equal('SyncEngineV2 v2.3-OZ5-Transparent');
    expect(await proxied.ops()).to.equal(ctx.ops.address);
    expect(await proxied.owner()).to.equal(ctx.nodeOwner.address);
  });

  it('after governance upgrade, sync() moves user ERC20 to ops', async () => {
    const ctx = await loadFixture(fixture);
    await scheduleViaSafe(ctx);
    await time.increase(MIN_DELAY + 1);
    await ctx.safe.connect(ctx.o1).approve(ctx.timelockAddr, 0, ctx.executeData, EXECUTE_NONCE);
    await ctx.safe.connect(ctx.o2).approve(ctx.timelockAddr, 0, ctx.executeData, EXECUTE_NONCE);

    const Token = await ethers.getContractFactory('TestERC20');
    const token = await Token.deploy('Test', 'TST');
    await token.waitForDeployment();
    const amount = ethers.parseEther('100');
    await (await token.mint(ctx.user.address, amount)).wait();
    await (await token.connect(ctx.user).approve(ctx.proxyAddr, amount)).wait();

    const proxied = SyncEngineV2__factory.connect(ctx.proxyAddr, ethers.provider);
    await proxied.connect(ctx.user).sync(await token.getAddress(), amount);
    expect(await token.balanceOf(ctx.ops.address)).to.equal(amount);
  });

  describe('permission assertions', () => {
    it('non-owner cannot drive the Safe', async () => {
      const ctx = await loadFixture(fixture);
      await expect(
        ctx.safe.connect(ctx.stranger).approve(ctx.timelockAddr, 0, ctx.scheduleData, SCHEDULE_NONCE),
      ).to.be.revertedWithCustomError(ctx.safe, 'NotOwner');
    });

    it('ProxyAdmin.upgradeAndCall is rejected for callers other than the Timelock', async () => {
      const ctx = await loadFixture(fixture);
      await expect(
        ctx.proxyAdmin.connect(ctx.stranger).upgradeAndCall(ctx.proxyAddr, ctx.syncImplAddr, '0x'),
      ).to.be.revertedWithCustomError(ctx.proxyAdmin, 'OwnableUnauthorizedAccount');
    });

    it('timelock.schedule is rejected for non-proposers', async () => {
      const ctx = await loadFixture(fixture);
      await expect(
        ctx.timelock
          .connect(ctx.stranger)
          .schedule(ctx.proxyAdminAddr, 0, ctx.upgradeCalldata, PREDECESSOR, SALT, MIN_DELAY),
      ).to.be.revertedWithCustomError(ctx.timelock, 'AccessControlUnauthorizedAccount');
    });

    it('timelock.execute is rejected for non-executors', async () => {
      const ctx = await loadFixture(fixture);
      await scheduleViaSafe(ctx);
      await time.increase(MIN_DELAY + 1);
      await expect(
        ctx.timelock.connect(ctx.stranger).execute(ctx.proxyAdminAddr, 0, ctx.upgradeCalldata, PREDECESSOR, SALT),
      ).to.be.revertedWithCustomError(ctx.timelock, 'AccessControlUnauthorizedAccount');
    });
  });
});
