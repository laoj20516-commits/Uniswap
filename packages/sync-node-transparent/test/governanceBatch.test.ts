import { loadFixture, time } from '@nomicfoundation/hardhat-network-helpers';
import { expect } from 'chai';
import { ethers } from 'hardhat';
import { buildTimelockProposal, TimelockProposal, UpgradeCall } from '../scripts/lib/upgradeProposal';
import {
  DataNode__factory,
  EmptyLogic__factory,
  MockSafe__factory,
  ProxyAdmin__factory,
  SyncEngineV2__factory,
  SyncNodeFactory__factory,
  TimelockController__factory,
} from '../types/generated';
import { readInitializedVersion, readProxyAdmin } from './helpers/node';

const MIN_DELAY = 2 * 24 * 60 * 60;
const PREDECESSOR = ethers.ZeroHash;

/**
 * Drives the exact Timelock payloads that scripts/propose-upgrade.ts prints (via the shared
 * buildTimelockProposal) through a real Safe 2/3 -> TimelockController -> per-node ProxyAdmin.
 */
describe('Governance batch: one Safe round upgrades many nodes (scheduleBatch / executeBatch)', () => {
  async function fleetFixture() {
    const [deployer, factoryAdmin, o1, o2, o3, foreignAdminOwner, ...rest] = await ethers.getSigners();
    const nodeOwners = rest.slice(0, 3);

    const safe = await new MockSafe__factory(deployer).deploy([o1.address, o2.address, o3.address], 2);
    const safeAddr = await safe.getAddress();
    const timelock = await new TimelockController__factory(deployer).deploy(
      MIN_DELAY,
      [safeAddr],
      [safeAddr],
      ethers.ZeroAddress,
    );
    const timelockAddr = await timelock.getAddress();

    const emptyLogic = await new EmptyLogic__factory(deployer).deploy();
    const emptyLogicAddr = await emptyLogic.getAddress();
    const dataNodeImpl = await (await new DataNode__factory(deployer).deploy()).getAddress();
    const v2Impl = await (await new SyncEngineV2__factory(deployer).deploy()).getAddress();

    const factory = await new SyncNodeFactory__factory(deployer).deploy(emptyLogicAddr, factoryAdmin.address, timelockAddr);
    const proxies: string[] = [];
    for (const owner of nodeOwners) {
      await (await factory.connect(factoryAdmin).createSpenderFor(owner.address)).wait();
      proxies.push(await factory.getSpender(owner.address));
    }

    // A node whose ProxyAdmin is NOT owned by the Timelock.
    const foreignFactory = await new SyncNodeFactory__factory(deployer).deploy(
      emptyLogicAddr,
      factoryAdmin.address,
      foreignAdminOwner.address,
    );
    await (await foreignFactory.connect(factoryAdmin).createSpenderFor(o3.address)).wait();
    const foreignProxy = await foreignFactory.getSpender(o3.address);

    const callsFor = async (nodeProxies: string[], newImpl: string, initData: (i: number) => string) => {
      const calls: UpgradeCall[] = [];
      for (let i = 0; i < nodeProxies.length; i++) {
        calls.push({ nodeProxy: nodeProxies[i], proxyAdmin: await readProxyAdmin(nodeProxies[i]), newImpl, initData: initData(i) });
      }
      return calls;
    };

    let nonce = 0n;
    const viaSafe = async (data: string): Promise<void> => {
      nonce += 1n;
      await (await safe.connect(o1).approve(timelockAddr, 0, data, nonce)).wait();
      await (await safe.connect(o2).approve(timelockAddr, 0, data, nonce)).wait();
    };
    const governanceRound = async (proposal: TimelockProposal): Promise<void> => {
      await viaSafe(proposal.scheduleData);
      await time.increase(MIN_DELAY + 1);
      await viaSafe(proposal.executeData);
    };

    return {
      safe,
      timelock,
      o1,
      o2,
      nodeOwners,
      proxies,
      foreignProxy,
      dataNodeImpl,
      v2Impl,
      callsFor,
      viaSafe,
      governanceRound,
    };
  }

  it('should compute the same operationId as TimelockController.hashOperationBatch', async () => {
    const ctx = await loadFixture(fleetFixture);
    const calls = await ctx.callsFor(ctx.proxies, ctx.dataNodeImpl, () => '0x');
    const salt = ethers.id('syncnode.upgrade.datanode');

    const proposal = buildTimelockProposal(calls, salt, MIN_DELAY);

    expect(proposal.mode).to.equal('batch');
    expect(new Set(proposal.targets).size).to.equal(ctx.proxies.length);
    expect(proposal.operationId).to.equal(
      await ctx.timelock.hashOperationBatch(proposal.targets, proposal.targets.map(() => 0), proposal.payloads, PREDECESSOR, salt),
    );
  });

  it('should keep single-node proposals on schedule/execute with a matching hashOperation', async () => {
    const ctx = await loadFixture(fleetFixture);
    const [call] = await ctx.callsFor([ctx.proxies[0]], ctx.dataNodeImpl, () => '0x');
    const salt = ethers.id('syncnode.upgrade.datanode');

    const proposal = buildTimelockProposal([call], salt, MIN_DELAY);

    expect(proposal.mode).to.equal('single');
    expect(proposal.operationId).to.equal(
      await ctx.timelock.hashOperation(call.proxyAdmin, 0, proposal.payloads[0], PREDECESSOR, salt),
    );
  });

  it('should schedule a whole fleet in one Safe round and refuse to execute before the delay', async () => {
    const ctx = await loadFixture(fleetFixture);
    const proposal = buildTimelockProposal(
      await ctx.callsFor(ctx.proxies, ctx.dataNodeImpl, () => '0x'),
      ethers.id('syncnode.upgrade.datanode'),
      MIN_DELAY,
    );

    await ctx.viaSafe(proposal.scheduleData);
    expect(await ctx.timelock.isOperationPending(proposal.operationId)).to.equal(true);

    await ctx.safe.connect(ctx.o1).approve(await ctx.timelock.getAddress(), 0, proposal.executeData, 999n);
    await expect(
      ctx.safe.connect(ctx.o2).approve(await ctx.timelock.getAddress(), 0, proposal.executeData, 999n),
    ).to.be.revertedWithCustomError(ctx.timelock, 'TimelockUnexpectedOperationState');
  });

  it('should move every node one step after the delay and preserve each owner', async () => {
    const ctx = await loadFixture(fleetFixture);
    const proposal = buildTimelockProposal(
      await ctx.callsFor(ctx.proxies, ctx.dataNodeImpl, () => '0x'),
      ethers.id('syncnode.upgrade.datanode'),
      MIN_DELAY,
    );

    await ctx.governanceRound(proposal);

    expect(await ctx.timelock.isOperationDone(proposal.operationId)).to.equal(true);
    for (let i = 0; i < ctx.proxies.length; i++) {
      const node = DataNode__factory.connect(ctx.proxies[i], ethers.provider);
      expect(await node.version()).to.equal('DataNode v3.3-OZ5-Transparent');
      expect(await node.owner()).to.equal(ctx.nodeOwners[i].address);
    }
  });

  it('should run initializeV2 with per-node ops inside one batch', async () => {
    const ctx = await loadFixture(fleetFixture);
    await ctx.governanceRound(
      buildTimelockProposal(
        await ctx.callsFor(ctx.proxies, ctx.dataNodeImpl, () => '0x'),
        ethers.id('syncnode.upgrade.datanode'),
        MIN_DELAY,
      ),
    );
    const opsPerNode = ctx.nodeOwners.map((_, i) => ethers.getAddress(ethers.zeroPadValue(ethers.toBeHex(0xa000 + i), 20)));
    const v2Iface = SyncEngineV2__factory.createInterface();

    await ctx.governanceRound(
      buildTimelockProposal(
        await ctx.callsFor(ctx.proxies, ctx.v2Impl, (i) => v2Iface.encodeFunctionData('initializeV2', [opsPerNode[i]])),
        ethers.id('syncnode.upgrade.v2'),
        MIN_DELAY,
      ),
    );

    for (let i = 0; i < ctx.proxies.length; i++) {
      const node = SyncEngineV2__factory.connect(ctx.proxies[i], ethers.provider);
      expect(await node.ops()).to.equal(opsPerNode[i]);
      expect(await node.owner()).to.equal(ctx.nodeOwners[i].address);
      expect(await readInitializedVersion(ctx.proxies[i])).to.equal(2n);
    }
  });

  it('should revert the whole batch, upgrading nothing, if any ProxyAdmin is not owned by the Timelock', async () => {
    const ctx = await loadFixture(fleetFixture);
    const proposal = buildTimelockProposal(
      await ctx.callsFor([...ctx.proxies, ctx.foreignProxy], ctx.dataNodeImpl, () => '0x'),
      ethers.id('syncnode.upgrade.datanode'),
      MIN_DELAY,
    );
    await ctx.viaSafe(proposal.scheduleData);
    await time.increase(MIN_DELAY + 1);

    await ctx.safe.connect(ctx.o1).approve(await ctx.timelock.getAddress(), 0, proposal.executeData, 1000n);
    const foreignAdmin = ProxyAdmin__factory.connect(await readProxyAdmin(ctx.foreignProxy), ethers.provider);
    await expect(ctx.safe.connect(ctx.o2).approve(await ctx.timelock.getAddress(), 0, proposal.executeData, 1000n))
      .to.be.revertedWithCustomError(foreignAdmin, 'OwnableUnauthorizedAccount')
      .withArgs(await ctx.timelock.getAddress());

    expect(await ctx.timelock.isOperationDone(proposal.operationId)).to.equal(false);
    for (const proxy of ctx.proxies) {
      expect(await EmptyLogic__factory.connect(proxy, ethers.provider).version()).to.equal('EmptyLogic v3.2-OZ5-Transparent');
    }
  });

  it('should reject an empty proposal', () => {
    expect(() => buildTimelockProposal([], ethers.ZeroHash, MIN_DELAY)).to.throw('at least one upgrade call');
  });
});
