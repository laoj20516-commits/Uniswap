import { expect } from 'chai';
import { ethers } from 'hardhat';
import { loadFixture } from '@nomicfoundation/hardhat-network-helpers';
import {
  clearCanaryTarget,
  readImplementation,
  setCanaryTarget,
  upgradeCanaryNode,
} from '../scripts/canary-upgrade';
import {
  createFactoryUpgradeStateReader,
  isDowngrade,
  planNodeUpgrades,
} from '../scripts/ops/upgrade-direction';
import { createInitializerStateReader } from '../scripts/ops/node-initializer';

const IMPLEMENTATION_SLOT =
  '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';

async function expectRejectedWith(
  action: () => Promise<unknown>,
  message: string
): Promise<void> {
  try {
    await action();
    expect.fail(`expected rejection including: ${message}`);
  } catch (error: unknown) {
    const text = error instanceof Error ? error.message : String(error);
    expect(text).to.include(message);
  }
}

describe('canary upgrade script helpers', function () {
  async function fixture() {
    const [admin, upgrader, owner] = await ethers.getSigners();
    const empty = await ethers.deployContract('EmptyLogic');
    await empty.waitForDeployment();
    const factory = await ethers.deployContract('SyncNodeFactory', [
      await empty.getAddress(),
      admin.address,
      upgrader.address,
    ]);
    await factory.waitForDeployment();
    await factory.connect(admin).createSpender(owner.address);
    const node = await factory.userToSpender(owner.address);

    const permit2 = await ethers.deployContract('Permit2Mock');
    await permit2.waitForDeployment();
    const engine = await ethers.deployContract('SyncEngineV2', [
      await permit2.getAddress(),
    ]);
    await engine.waitForDeployment();

    return {
      admin,
      upgrader,
      owner,
      factory,
      factoryAddress: await factory.getAddress(),
      node,
      emptyAddress: await empty.getAddress(),
      engineAddress: await engine.getAddress(),
    };
  }

  it('sets canary override, upgrades only that node, then clears without changing template', async function () {
    const {
      admin,
      upgrader,
      factory,
      factoryAddress,
      node,
      emptyAddress,
      engineAddress,
    } = await loadFixture(fixture);

    expect(await factory.implementationTemplate()).to.equal(emptyAddress);
    expect(await readImplementation(node)).to.equal(emptyAddress);

    await setCanaryTarget(factoryAddress, node, engineAddress, admin);
    expect(await factory.proxyUpgradeTarget(node)).to.equal(engineAddress);
    expect(await factory.implementationTemplate()).to.equal(emptyAddress);

    await upgradeCanaryNode(factoryAddress, node, engineAddress, upgrader);
    expect(await readImplementation(node)).to.equal(engineAddress);
    expect(await factory.implementationTemplate()).to.equal(emptyAddress);
    expect(await createInitializerStateReader(ethers.provider).initializedVersion(node)).to.equal(2n);
    expect((await factory.implementations(engineAddress)).version).to.equal(2n);

    await clearCanaryTarget(factoryAddress, node, admin);
    expect(await factory.proxyUpgradeTarget(node)).to.equal(ethers.ZeroAddress);
    expect(await factory.implementationTemplate()).to.equal(emptyAddress);
  });

  it('runs initializeV3 when the canary target is V3, including on a node already on V2', async function () {
    const { admin, upgrader, factory, factoryAddress, node, engineAddress } =
      await loadFixture(fixture);
    const reader = createInitializerStateReader(ethers.provider);
    const v3 = await ethers.deployContract('SyncEngineV3', [ethers.ZeroAddress]);
    const v3Address = await v3.getAddress();

    await setCanaryTarget(factoryAddress, node, engineAddress, admin);
    await upgradeCanaryNode(factoryAddress, node, engineAddress, upgrader);
    expect(await reader.initializedVersion(node)).to.equal(2n);

    await setCanaryTarget(factoryAddress, node, v3Address, admin);
    expect((await factory.implementations(v3Address)).version).to.equal(3n);
    await upgradeCanaryNode(factoryAddress, node, v3Address, upgrader);
    expect(await readImplementation(node)).to.equal(v3Address);
    expect(await reader.initializedVersion(node)).to.equal(3n);

    // Re-running the canary on a finished node must send no data (initializeV3 would revert).
    await upgradeCanaryNode(factoryAddress, node, v3Address, upgrader);
    expect(await reader.initializedVersion(node)).to.equal(3n);
  });

  it('refuses upgrade when proxyUpgradeTarget is zero', async function () {
    const { upgrader, factoryAddress, node, engineAddress } =
      await loadFixture(fixture);

    await expectRejectedWith(
      () => upgradeCanaryNode(factoryAddress, node, engineAddress, upgrader),
      'Refusing canary upgrade without proxyUpgradeTarget override'
    );
  });

  it('refuses upgrade when effective target differs from expected canary', async function () {
    const { admin, upgrader, factoryAddress, node, engineAddress } =
      await loadFixture(fixture);
    const other = await ethers.deployContract('UpgradeBehaviorMock');
    await other.waitForDeployment();
    const otherAddress = await other.getAddress();

    await setCanaryTarget(factoryAddress, node, engineAddress, admin);
    await expectRejectedWith(
      () => upgradeCanaryNode(factoryAddress, node, otherAddress, upgrader),
      'does not match expected canary'
    );
  });

  describe('downgrade guard', function () {
    const originalAllowDowngrade = process.env.ALLOW_DOWNGRADE;
    afterEach(function () {
      if (originalAllowDowngrade === undefined) delete process.env.ALLOW_DOWNGRADE;
      else process.env.ALLOW_DOWNGRADE = originalAllowDowngrade;
    });

    async function upgradedToEngine() {
      const ctx = await loadFixture(fixture);
      await setCanaryTarget(ctx.factoryAddress, ctx.node, ctx.engineAddress, ctx.admin);
      await upgradeCanaryNode(ctx.factoryAddress, ctx.node, ctx.engineAddress, ctx.upgrader);
      return ctx;
    }

    it('reports a fleet downgrade once the canary override is cleared', async function () {
      const { admin, factoryAddress, node, emptyAddress, engineAddress } =
        await upgradedToEngine();
      await clearCanaryTarget(factoryAddress, node, admin);

      const [step] = await planNodeUpgrades(
        createFactoryUpgradeStateReader(factoryAddress, ethers.provider),
        [node]
      );

      expect(step).to.deep.include({
        currentImplementation: engineAddress,
        currentVersion: 2n,
        target: emptyAddress,
        targetVersion: 1n,
      });
      expect(isDowngrade(step)).to.equal(true);
    });

    it('refuses a canary upgrade back to a lower registry version', async function () {
      const { admin, upgrader, factoryAddress, node, emptyAddress, engineAddress } =
        await upgradedToEngine();
      await setCanaryTarget(factoryAddress, node, emptyAddress, admin);
      delete process.env.ALLOW_DOWNGRADE;

      await expectRejectedWith(
        () => upgradeCanaryNode(factoryAddress, node, emptyAddress, upgrader),
        'ALLOW_DOWNGRADE=hardhat'
      );
      expect(await readImplementation(node)).to.equal(engineAddress);
    });

    it('allows the rollback when ALLOW_DOWNGRADE names the network', async function () {
      const { admin, upgrader, factoryAddress, node, emptyAddress } =
        await upgradedToEngine();
      await setCanaryTarget(factoryAddress, node, emptyAddress, admin);
      process.env.ALLOW_DOWNGRADE = 'hardhat';

      await upgradeCanaryNode(factoryAddress, node, emptyAddress, upgrader);
      expect(await readImplementation(node)).to.equal(emptyAddress);
    });
  });

  it('rejects set on an unregistered node', async function () {
    const { admin, factoryAddress, engineAddress } = await loadFixture(fixture);
    const stranger = ethers.Wallet.createRandom().address;
    await expectRejectedWith(
      () => setCanaryTarget(factoryAddress, stranger, engineAddress, admin),
      'Node is not registered on factory'
    );
  });

  it('keeps storage slot readable for canary status checks', async function () {
    const { node, emptyAddress } = await loadFixture(fixture);
    const raw = await ethers.provider.getStorage(node, IMPLEMENTATION_SLOT);
    expect(ethers.getAddress(`0x${raw.slice(-40)}`)).to.equal(emptyAddress);
  });
});
