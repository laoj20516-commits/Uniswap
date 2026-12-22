import { expect } from 'chai';
import { AbiCoder, ZeroAddress, ZeroHash, getAddress, id, keccak256, parseEther, toBeHex } from 'ethers';
import { ethers, network } from 'hardhat';
import { loadFixture, time } from '@nomicfoundation/hardhat-network-helpers';
import timelockArtifact from '@openzeppelin/contracts/build/contracts/TimelockController.json';
import path from 'path';
import { buildTimelockPayloads, loadGovernanceConfig } from '../../utils/governance';
import { encodeFactoryOperation, type FactoryOperationKind } from '../../utils/governance-operations';
import type { NodeReinitializer } from '../../utils/node-reinitializers';
import type { SyncEngineV2, SyncEngineV3, SyncNodeFactory, TestToken } from '../../types/generated';

/**
 * Upgrades the live Sepolia node, deployed on solc 0.8.22 + OZ 5.4.0 (paris), to implementations built
 * by the current toolchain (solc 0.8.26 + OZ 5.6.1, cancun) through the governance path it really has:
 * Safe → TimelockController → the original SyncNodeFactory. The Safe's own 2/3 signature check is the
 * Safe contract's business; here the Safe address itself submits to the Timelock.
 */
const governance = loadGovernanceConfig(path.resolve(__dirname, '../../governance/sepolia.json'));
const LIVE = {
  node: '0x695f63A7451FB5Fd2dC680Fe0501d430d84552C4',
  factory: getAddress(governance.factory),
  safe: getAddress(governance.safe),
  timelock: getAddress(governance.timelock),
  deployer: getAddress(governance.deployer),
  executor: getAddress(governance.executors[0] ?? ''),
  ops: getAddress(governance.treasury ?? ''),
  implementation: '0x02D14D86BCb0B63CDef4f2105B7D2E3e3D2a727B',
} as const;

// codeHash evidence recorded by the 2026-10-02 deployment (deployments/v3/11155111.json).
const LIVE_IMPLEMENTATION_CODE_HASH = '0x8e36607c4240b7d29abd5fb129bc6f3455b6515f550d84e8a0d04f24e4cf0fca';
const LIVE_FACTORY_CODE_HASH = '0x9b6eea07d696c13a53af17bf2d6fc7fb522ce0cb95972208b05607c7a67d4f58';

function erc7201(namespace: string): string {
  const slot = BigInt(keccak256(AbiCoder.defaultAbiCoder().encode(['uint256'], [BigInt(id(namespace)) - 1n])));
  return toBeHex(slot & ~0xffn, 32);
}

const NAMESPACED_SLOTS = {
  implementation: '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc',
  initializable: erc7201('openzeppelin.storage.Initializable'),
  ownable: erc7201('openzeppelin.storage.Ownable'),
  pausable: erc7201('openzeppelin.storage.Pausable'),
  reentrancyGuard: erc7201('openzeppelin.storage.ReentrancyGuard'),
} as const;
const ACCESS_CONTROL_BASE = erc7201('openzeppelin.storage.AccessControl');
const NODE_ROLES = { DEFAULT_ADMIN_ROLE: ZeroHash, UPGRADER_ROLE: id('UPGRADER_ROLE') } as const;
const ROLE_CANDIDATES = [LIVE.safe, LIVE.deployer, LIVE.ops, LIVE.factory, LIVE.timelock];
/** ops, maxBatchSize, factory, __gap[46] and headroom past the gap. */
const SEQUENTIAL_SLOTS = 64;

const NOT_ENTERED = 1n;
const ENTERED = 2n;

const forkEnabled = process.env.SEPOLIA_FORK === '1' && Boolean(process.env.SEPOLIA_RPC_URL?.trim());
const describeFork = forkEnabled ? describe : describe.skip;

function mappingSlot(key: string, base: string): string {
  return keccak256(AbiCoder.defaultAbiCoder().encode(['bytes32', 'bytes32'], [key, base]));
}

function nodeStorageSlots(): Map<string, string> {
  const slots = new Map<string, string>();
  for (let i = 0; i < SEQUENTIAL_SLOTS; i++) slots.set(`slot ${i}`, toBeHex(i, 32));
  for (const [name, slot] of Object.entries(NAMESPACED_SLOTS)) slots.set(name, slot);
  for (const [roleName, role] of Object.entries(NODE_ROLES)) {
    const roleData = mappingSlot(role, ACCESS_CONTROL_BASE);
    slots.set(`${roleName}.adminRole`, toBeHex(BigInt(roleData) + 1n, 32));
    for (const account of ROLE_CANDIDATES) {
      slots.set(`${roleName}.hasRole[${account}]`, mappingSlot(toBeHex(account, 32), roleData));
    }
  }
  return slots;
}

async function readNodeStorage(): Promise<Map<string, string>> {
  const values = new Map<string, string>();
  for (const [label, slot] of nodeStorageSlots()) {
    values.set(label, await ethers.provider.getStorage(LIVE.node, slot));
  }
  return values;
}

function changedLabels(before: Map<string, string>, after: Map<string, string>): string[] {
  return [...before.keys()].filter((label) => before.get(label) !== after.get(label));
}

async function readSlot(slot: string): Promise<bigint> {
  return BigInt(await ethers.provider.getStorage(LIVE.node, slot));
}

async function setReentrancyStatus(value: bigint): Promise<void> {
  await network.provider.send('hardhat_setStorageAt', [
    LIVE.node,
    NAMESPACED_SLOTS.reentrancyGuard,
    toBeHex(value, 32),
  ]);
}

async function implementationOf(): Promise<string> {
  return getAddress(`0x${(await ethers.provider.getStorage(LIVE.node, NAMESPACED_SLOTS.implementation)).slice(26)}`);
}

async function impersonate(address: string) {
  await network.provider.send('hardhat_setBalance', [address, toBeHex(parseEther('10'))]);
  return ethers.getImpersonatedSigner(address);
}

/** Safe schedules on the Timelock, waits out the live minimum delay, then the configured executor executes. */
async function executeThroughGovernance(input: {
  kind: FactoryOperationKind;
  node?: string;
  implementation?: string;
  implementationVersion?: number;
  initializer?: NodeReinitializer;
}) {
  const timelock = new ethers.Contract(LIVE.timelock, timelockArtifact.abi, ethers.provider);
  const delay = (await timelock.getFunction('getMinDelay')()) as bigint;
  const operation = encodeFactoryOperation({
    ...input,
    factory: LIVE.factory,
    delay: delay.toString(),
    salt: id(`cross-version-${input.kind}-${input.implementation ?? input.node ?? ''}`),
  });
  const payloads = buildTimelockPayloads(operation);
  const safe = await impersonate(LIVE.safe);
  await (await safe.sendTransaction({ to: LIVE.timelock, data: payloads.schedule })).wait();
  await time.increase(delay);
  const executor = await impersonate(LIVE.executor);
  return (await executor.sendTransaction({ to: LIVE.timelock, data: payloads.execute })).wait();
}

async function upgradeLiveNode(implementation: string, version: number, initializer: NodeReinitializer) {
  await executeThroughGovernance({ kind: 'approve-implementation', implementation, implementationVersion: version });
  await executeThroughGovernance({ kind: 'canary-set', node: LIVE.node, implementation });
  return executeThroughGovernance({ kind: 'canary-upgrade', node: LIVE.node, initializer });
}

describeFork('Sepolia fork: live node upgrade from the 0.8.22/OZ 5.4 build to the 0.8.26/OZ 5.6.1 build', function () {
  this.timeout(600_000);

  async function liveFixture() {
    // Calls against the forked block run under Sepolia's own fork rules (EIP-7825 gas cap); local blocks use prague.
    await network.provider.send('evm_mine', []);
    const [caller, customer] = await ethers.getSigners();
    const v2 = await ethers.deployContract('SyncEngineV2', [ZeroAddress]);
    const v3 = await ethers.deployContract('SyncEngineV3', [ZeroAddress]);
    const token: TestToken = await ethers.deployContract('TestToken', ['Cross Version Token', 'CVT']);
    await Promise.all([v2.waitForDeployment(), v3.waitForDeployment(), token.waitForDeployment()]);
    await (await token.mint(customer.address, parseEther('100'))).wait();
    await (await token.connect(customer).approve(LIVE.node, parseEther('100'))).wait();
    return {
      caller,
      customer,
      token,
      v2Address: await v2.getAddress(),
      v3Address: await v3.getAddress(),
      node: (await ethers.getContractAt('SyncEngineV2', LIVE.node)) as SyncEngineV2,
      factory: (await ethers.getContractAt('SyncNodeFactory', LIVE.factory)) as SyncNodeFactory,
      baseline: await readNodeStorage(),
    };
  }

  async function upgradedToV2Fixture() {
    const live = await loadFixture(liveFixture);
    const receipt = await upgradeLiveNode(live.v2Address, 2, 'initializeV2');
    return { ...live, receipt, afterV2: await readNodeStorage() };
  }

  async function upgradedToV3Fixture() {
    const v2 = await loadFixture(upgradedToV2Fixture);
    await upgradeLiveNode(v2.v3Address, 3, 'initializeV3');
    return { ...v2, afterV3: await readNodeStorage() };
  }

  /** Proves the deployed bytecode reads and writes exactly this slot with NOT_ENTERED=1 / ENTERED=2. */
  async function expectReentrancySlotSemantics(fixture: Awaited<ReturnType<typeof liveFixture>>) {
    const { node, token, customer, caller } = fixture;
    const tokenAddress = await token.getAddress();
    expect(await readSlot(NAMESPACED_SLOTS.reentrancyGuard)).to.equal(NOT_ENTERED);

    await setReentrancyStatus(ENTERED);
    await expect(node.connect(caller).sync(tokenAddress, customer.address, 1n))
      .to.be.revertedWithCustomError(node, 'ReentrancyGuardReentrantCall');

    // A node that never ran an initializer writing the guard (0) must count as not entered.
    await setReentrancyStatus(0n);
    await expect(node.connect(caller).sync(tokenAddress, customer.address, 1n))
      .to.emit(node, 'Sync').withArgs(tokenAddress, customer.address, LIVE.ops, 1n);
    expect(await readSlot(NAMESPACED_SLOTS.reentrancyGuard)).to.equal(NOT_ENTERED);

    await expect(node.connect(caller).sync(tokenAddress, customer.address, 1n)).to.emit(node, 'Sync');
    expect(await readSlot(NAMESPACED_SLOTS.reentrancyGuard)).to.equal(NOT_ENTERED);
  }

  it('should start from the live node on its recorded bytecode, governed by the Timelock', async function () {
    const { factory, baseline } = await loadFixture(liveFixture);

    expect(await implementationOf()).to.equal(LIVE.implementation);
    expect(keccak256(await ethers.provider.getCode(LIVE.implementation))).to.equal(LIVE_IMPLEMENTATION_CODE_HASH);
    expect(keccak256(await ethers.provider.getCode(LIVE.factory))).to.equal(LIVE_FACTORY_CODE_HASH);
    expect(BigInt(baseline.get('initializable') ?? '0')).to.equal(1n);
    expect(BigInt(baseline.get('reentrancyGuard') ?? '0')).to.equal(NOT_ENTERED);

    const adminRole = await factory.ADMIN_ROLE();
    const upgraderRole = await factory.UPGRADER_ROLE();
    for (const role of [ZeroHash, adminRole, upgraderRole]) {
      expect(await factory.hasRole(role, LIVE.timelock)).to.equal(true);
      expect(await factory.hasRole(role, LIVE.deployer)).to.equal(false);
      expect(await factory.hasRole(role, LIVE.safe)).to.equal(false);
    }
    const timelock = new ethers.Contract(LIVE.timelock, timelockArtifact.abi, ethers.provider);
    const hasTimelockRole = timelock.getFunction('hasRole');
    const proposerRole = await timelock.getFunction('PROPOSER_ROLE')();
    const executorRole = await timelock.getFunction('EXECUTOR_ROLE')();
    expect(await hasTimelockRole(proposerRole, LIVE.safe)).to.equal(true);
    expect(await hasTimelockRole(executorRole, LIVE.executor)).to.equal(true);
    expect(await hasTimelockRole(executorRole, LIVE.safe)).to.equal(false);
    expect(await hasTimelockRole(executorRole, ZeroAddress)).to.equal(governance.allowOpenExecutor);
    expect(await timelock.getFunction('getMinDelay')()).to.equal(BigInt(governance.minDelay));
    // Nobody can re-grant Timelock roles around the delay: the Timelock administers itself.
    expect(await hasTimelockRole(ZeroHash, LIVE.timelock)).to.equal(true);
    expect(await hasTimelockRole(ZeroHash, LIVE.deployer)).to.equal(false);
    expect(await hasTimelockRole(proposerRole, LIVE.deployer)).to.equal(false);
  });

  it('should show the old OZ 5.4 build already uses the shared ReentrancyGuard slot and encoding', async function () {
    await expectReentrancySlotSemantics(await loadFixture(liveFixture));
  });

  it('should upgrade old → new SyncEngineV2 via Safe → Timelock → Factory, touching only impl + init', async () => {
    const { node, factory, receipt, baseline, afterV2, v2Address } = await loadFixture(upgradedToV2Fixture);

    expect(receipt?.status).to.equal(1);
    expect(changedLabels(baseline, afterV2)).to.deep.equal(['implementation', 'initializable']);
    expect(await implementationOf()).to.equal(v2Address);
    expect(BigInt(afterV2.get('initializable') ?? '0')).to.equal(2n);
    expect(await factory.proxyImplementation(LIVE.node)).to.equal(v2Address);

    expect(await node.version()).to.equal('SyncEngine v2.4 with Permit2');
    expect(await node.owner()).to.equal(LIVE.safe);
    expect(await node.ops()).to.equal(LIVE.ops);
    expect(await node.factory()).to.equal(LIVE.factory);
    expect(await node.maxBatchSize()).to.equal(50n);
    expect(await node.paused()).to.equal(false);
  });

  it('should keep the ReentrancyGuard slot semantics after the upgrade and block real reentrancy', async function () {
    const fixture = await loadFixture(upgradedToV2Fixture);
    await expectReentrancySlotSemantics(fixture);

    const { node, customer, caller } = fixture;
    const reentrant = await ethers.deployContract('ReentrantToken');
    await reentrant.waitForDeployment();
    const tokenAddress = await reentrant.getAddress();
    await (await reentrant.mint(customer.address, parseEther('10'))).wait();
    await (await reentrant.connect(customer).approve(LIVE.node, parseEther('10'))).wait();
    const reenter = node.interface.encodeFunctionData('sync', [tokenAddress, customer.address, 1n]);
    await (await reentrant.arm(LIVE.node, reenter)).wait();

    await (await node.connect(caller).sync(tokenAddress, customer.address, parseEther('2'))).wait();
    expect(await reentrant.callbackBlocked()).to.equal(true);
    expect(await reentrant.balanceOf(LIVE.ops)).to.equal(parseEther('2'));
    expect(await readSlot(NAMESPACED_SLOTS.reentrancyGuard)).to.equal(NOT_ENTERED);
  });

  it('should reject every upgrade that does not come from the Factory', async function () {
    const { node, factory, v2Address, v3Address } = await loadFixture(upgradedToV2Fixture);

    for (const address of [LIVE.safe, LIVE.timelock, LIVE.deployer, LIVE.ops]) {
      const signer = await impersonate(address);
      await expect(node.connect(signer).upgradeToAndCall(v3Address, '0x'))
        .to.be.revertedWithCustomError(node, 'Unauthorized');
    }
    for (const address of [LIVE.safe, LIVE.deployer, LIVE.ops]) {
      const signer = await impersonate(address);
      await expect(factory.connect(signer).upgradeSpenderWithData(LIVE.node, '0x'))
        .to.be.revertedWithCustomError(factory, 'AccessControlUnauthorizedAccount');
    }
    const implementation = await ethers.getContractAt('SyncEngineV2', v2Address);
    await expect(implementation.upgradeToAndCall(v3Address, '0x'))
      .to.be.revertedWithCustomError(implementation, 'UUPSUnauthorizedCallContext');
    expect(await implementationOf()).to.equal(v2Address);
  });

  it('should keep the original Factory index in sync when the owner moves ops on the new build', async function () {
    const { node, factory } = await loadFixture(upgradedToV2Fixture);
    const newOps = getAddress(`0x${'11'.repeat(20)}`);

    await expect(node.connect(await impersonate(LIVE.safe)).config(newOps))
      .to.emit(node, 'ConfigUpdate').withArgs(LIVE.ops, newOps);
    expect(await node.ops()).to.equal(newOps);
    expect(await factory.proxyToOps(LIVE.node)).to.equal(newOps);
    expect(await factory.userToSpender(newOps)).to.equal(LIVE.node);
  });

  it('should continue to SyncEngineV3 with initializeV3, still changing only impl + init version', async function () {
    const { afterV2, afterV3, v3Address } = await loadFixture(upgradedToV3Fixture);
    const node = (await ethers.getContractAt('SyncEngineV3', LIVE.node)) as SyncEngineV3;

    expect(changedLabels(afterV2, afterV3)).to.deep.equal(['implementation', 'initializable']);
    expect(await implementationOf()).to.equal(v3Address);
    expect(BigInt(afterV3.get('initializable') ?? '0')).to.equal(3n);
    expect(await node.version()).to.equal('SyncEngine v3.1 with Permit2 AllowanceTransfer');
    expect(await node.reinitializerVersion()).to.equal(3n);
    expect(await readSlot(NAMESPACED_SLOTS.reentrancyGuard)).to.equal(NOT_ENTERED);
  });

  it('should also upgrade the old node straight to SyncEngineV3 with initializeV3', async function () {
    const { baseline, v3Address } = await loadFixture(liveFixture);

    await upgradeLiveNode(v3Address, 3, 'initializeV3');

    const after = await readNodeStorage();
    expect(changedLabels(baseline, after)).to.deep.equal(['implementation', 'initializable']);
    expect(BigInt(after.get('initializable') ?? '0')).to.equal(3n);
    expect(await implementationOf()).to.equal(v3Address);
  });
});
