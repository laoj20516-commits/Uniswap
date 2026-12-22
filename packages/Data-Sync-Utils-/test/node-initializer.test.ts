import { expect } from 'chai';
import { Interface, Wallet, getAddress, toBeHex, zeroPadValue } from 'ethers';
import { ethers } from 'hardhat';
import { loadFixture } from '@nomicfoundation/hardhat-network-helpers';
import {
  assertNodesInitialized,
  assertUpgradeDataMatchesPlan,
  checkOperationInitializers,
  createInitializerStateReader,
  decodeInitializedVersion,
  groupByUpgradeData,
  implementationExposesReinitializerVersion,
  implementationInitializer,
  isSyncEngineImplementation,
  planNodeInitializers,
  REINITIALIZER_VERSION_SELECTOR,
  upgradeDataFor,
  type ImplementationIdentity,
  type InitializerStateReader,
} from '../scripts/ops/node-initializer';

const reinitializers = new Interface(['function initializeV2()', 'function initializeV3()']);
const INITIALIZE_V2 = reinitializers.encodeFunctionData('initializeV2', []);
const INITIALIZE_V3 = reinitializers.encodeFunctionData('initializeV3', []);
const V2_VERSION = 'SyncEngine v2.4 with Permit2';
const V3_VERSION = 'SyncEngine v3.1 with Permit2 AllowanceTransfer';
const DATA_NODE_VERSION = 'DataNode v1.0-RG-Layout (SyncEngine v2.3 compatible)';
const V2: ImplementationIdentity = { versionString: V2_VERSION, reinitializerVersion: 2n };
const V3: ImplementationIdentity = { versionString: V3_VERSION, reinitializerVersion: 3n };
const legacy = (versionString: string): ImplementationIdentity => ({ versionString });

const randomAddress = (): string => Wallet.createRandom().address;

function fakeReader(
  identities: Record<string, ImplementationIdentity>,
  initialized: Record<string, bigint>
): InitializerStateReader & { identityReads: string[] } {
  const identityReads: string[] = [];
  return {
    identityReads,
    implementationIdentity: async implementation => {
      identityReads.push(getAddress(implementation));
      const identity = identities[getAddress(implementation)];
      if (identity === undefined) throw new Error(`no identity for ${implementation}`);
      return identity;
    },
    initializedVersion: async node => initialized[getAddress(node)] ?? 0n,
  };
}

async function expectRejectedWith(action: () => Promise<unknown>, message: string): Promise<void> {
  try {
    await action();
    expect.fail(`expected rejection including: ${message}`);
  } catch (error: unknown) {
    expect(error instanceof Error ? error.message : String(error)).to.include(message);
  }
}

describe('node initializer planning', function () {
  describe('implementationInitializer', function () {
    it('should map reinitializerVersion() to its reinitializer', function () {
      expect(implementationInitializer(V2)).to.deep.equal({
        initializedVersion: 2n,
        reinitializer: 'initializeV2',
      });
      expect(implementationInitializer(V3)).to.deep.equal({
        initializedVersion: 3n,
        reinitializer: 'initializeV3',
      });
      // the getter is authoritative; version() only has to not contradict it
      expect(implementationInitializer({ versionString: 'custom build', reinitializerVersion: 3n }))
        .to.deep.equal({ initializedVersion: 3n, reinitializer: 'initializeV3' });
    });

    it('should refuse a reinitializerVersion() that contradicts version() or has no reinitializer', function () {
      // a V4 that overrides version() but forgets reinitializerVersion() still reports 3
      expect(() => implementationInitializer({ versionString: 'SyncEngine v4.0', reinitializerVersion: 3n }))
        .to.throw('must override reinitializerVersion() together with version()');
      expect(() => implementationInitializer({ versionString: DATA_NODE_VERSION, reinitializerVersion: 2n }))
        .to.throw('must override reinitializerVersion() together with version()');
      for (const reinitializerVersion of [0n, 1n, 4n]) {
        expect(() => implementationInitializer({ versionString: 'custom build', reinitializerVersion }))
          .to.throw(`reinitializerVersion() = ${reinitializerVersion} with no mapped reinitializer`);
      }
    });

    it('should fall back to version() for implementations deployed before the getter', function () {
      expect(implementationInitializer(legacy(V2_VERSION))).to.deep.equal({
        initializedVersion: 2n,
        reinitializer: 'initializeV2',
      });
      expect(implementationInitializer(legacy(V3_VERSION)).reinitializer).to.equal('initializeV3');
      // DataNode's string mentions SyncEngine but it is generation 1
      expect(implementationInitializer(legacy(DATA_NODE_VERSION))).to.deep.equal({ initializedVersion: 1n });
      expect(implementationInitializer(legacy('EmptyLogic v1.3-RG-Layout'))).to.deep.equal({ initializedVersion: 1n });
    });

    it('should refuse legacy implementations without a mapped reinitializer', function () {
      for (const version of ['SyncEngine v4.0', 'UpgradeBehaviorMock', '', 'syncengine v3.1']) {
        expect(() => implementationInitializer(legacy(version))).to.throw('Unknown node implementation version');
      }
    });

    it('should recognise only SyncEngine V2/V3 as sync-capable (processSync gate)', function () {
      expect(isSyncEngineImplementation(V2)).to.equal(true);
      expect(isSyncEngineImplementation(legacy(V3_VERSION))).to.equal(true);
      expect(isSyncEngineImplementation(legacy(DATA_NODE_VERSION))).to.equal(false);
      expect(isSyncEngineImplementation(legacy('EmptyLogic v1.3-RG-Layout'))).to.equal(false);
      expect(isSyncEngineImplementation(legacy('SyncEngine v4.0'))).to.equal(false);
      expect(isSyncEngineImplementation({ versionString: 'SyncEngine v4.0', reinitializerVersion: 3n }))
        .to.equal(false);
    });

    it('should detect the getter from PUSH4 + selector in the runtime code', function () {
      expect(REINITIALIZER_VERSION_SELECTOR).to.equal('0x8011424d');
      expect(implementationExposesReinitializerVersion('0x6080638011424d14')).to.equal(true);
      expect(implementationExposesReinitializerVersion('0x60808011424d')).to.equal(false);
      expect(implementationExposesReinitializerVersion('0x')).to.equal(false);
      expect(implementationExposesReinitializerVersion(undefined)).to.equal(false);
    });
  });

  describe('decodeInitializedVersion / upgradeDataFor', function () {
    it('should read only the uint64 _initialized field of the Initializable slot', function () {
      expect(decodeInitializedVersion(zeroPadValue(toBeHex(3), 32))).to.equal(3n);
      // _initializing (bit 64) must not leak into the version
      expect(decodeInitializedVersion(zeroPadValue(toBeHex((1n << 64n) | 2n), 32))).to.equal(2n);
      expect(decodeInitializedVersion(zeroPadValue('0x', 32))).to.equal(0n);
    });

    it('should encode the reinitializer only while the node is below the target version', function () {
      const v3 = implementationInitializer(V3);
      expect(upgradeDataFor(v3, 1n)).to.equal(INITIALIZE_V3);
      expect(upgradeDataFor(v3, 2n)).to.equal(INITIALIZE_V3);
      expect(upgradeDataFor(v3, 3n)).to.equal('0x');
      expect(upgradeDataFor(implementationInitializer(V2), 1n)).to.equal(INITIALIZE_V2);
      expect(upgradeDataFor(implementationInitializer(legacy('EmptyLogic v1.3-RG-Layout')), 2n)).to.equal('0x');
    });
  });

  describe('planNodeInitializers', function () {
    const v3 = randomAddress();
    const [fresh, migrated, done] = [randomAddress(), randomAddress(), randomAddress()];
    const reader = (): ReturnType<typeof fakeReader> => fakeReader(
      { [v3]: V3 },
      { [fresh]: 1n, [migrated]: 2n, [done]: 3n }
    );

    it('should plan per-node data and read each implementation version once', async function () {
      const stateReader = reader();
      const steps = await planNodeInitializers(
        stateReader,
        [fresh, migrated, done].map(node => ({ node, target: v3 }))
      );

      expect(steps.map(step => step.upgradeData)).to.deep.equal([INITIALIZE_V3, INITIALIZE_V3, '0x']);
      expect(stateReader.identityReads).to.deep.equal([getAddress(v3)]);
      expect([...groupByUpgradeData(steps)]).to.deep.equal([
        [INITIALIZE_V3, [getAddress(fresh), getAddress(migrated)]],
        ['0x', [getAddress(done)]],
      ]);
    });

    it('should refuse data that skips a pending reinitializer or reruns a finished one', async function () {
      const steps = await planNodeInitializers(reader(), [fresh, done].map(node => ({ node, target: v3 })));

      expect(() => assertUpgradeDataMatchesPlan(steps, '0x')).to.throw(getAddress(fresh));
      expect(() => assertUpgradeDataMatchesPlan(steps, INITIALIZE_V3)).to.throw(getAddress(done));
      expect(() => assertUpgradeDataMatchesPlan(steps.slice(0, 1), INITIALIZE_V3.toUpperCase().replace('0X', '0x')))
        .to.not.throw();
    });

    it('should fail the post-upgrade check while a node is below its target version', async function () {
      const steps = await planNodeInitializers(reader(), [{ node: migrated, target: v3 }]);

      await expectRejectedWith(
        () => assertNodesInitialized(reader(), steps),
        `${getAddress(migrated)}: initialized v2, expected ≥ v3`
      );
      await assertNodesInitialized(fakeReader({}, { [migrated]: 3n }), steps);
    });
  });

  describe('checkOperationInitializers', function () {
    const v3 = randomAddress();
    const node = randomAddress();
    const plan = async (initialized: bigint) =>
      planNodeInitializers(fakeReader({ [v3]: V3 }, { [node]: initialized }), [{ node, target: v3 }]);

    it('should enforce the plan for an upgrade from settled state', async function () {
      const steps = await plan(2n);
      const report = { afterConfigChange: false as const, steps, callData: '0x', mismatches: steps };

      expect(() => checkOperationInitializers(report, { predecessorPending: false })).to.throw('拒绝升级');
      expect(checkOperationInitializers(report, { predecessorPending: true })[0]).to.include(getAddress(node));
      expect(checkOperationInitializers(
        { ...report, callData: INITIALIZE_V3, mismatches: [] },
        { predecessorPending: false }
      )).to.deep.equal([]);
    });

    it('should only warn about the initializer the next upgrade needs after a config change', async function () {
      expect(checkOperationInitializers(
        { afterConfigChange: true, steps: await plan(1n) },
        { predecessorPending: false }
      )[0]).to.include('upgrade-page --initializer');
      expect(checkOperationInitializers(
        { afterConfigChange: true, steps: await plan(3n) },
        { predecessorPending: false }
      )).to.deep.equal([]);
    });
  });

  describe('on-chain state (Hardhat)', function () {
    async function fixture() {
      const [admin, owner] = await ethers.getSigners();
      const empty = await ethers.deployContract('EmptyLogic');
      const factory = await ethers.deployContract('SyncNodeFactory', [
        await empty.getAddress(),
        admin.address,
        admin.address,
      ]);
      await (await factory.createSpender(owner.address)).wait();
      const node = (await factory.userToSpender(owner.address)) as string;
      const v3 = await ethers.deployContract('SyncEngineV3', [ethers.ZeroAddress]);
      await (await factory.approveImplementation(await v3.getAddress(), 3n)).wait();
      await (await factory.setImplementationTemplate(await v3.getAddress())).wait();
      return { factory, node, v3Address: await v3.getAddress() };
    }

    it('should read the Initializable version and plan initializeV3 for a fresh node', async function () {
      const { factory, node, v3Address } = await loadFixture(fixture);
      const reader = createInitializerStateReader(ethers.provider);

      expect(await reader.initializedVersion(node)).to.equal(1n);
      const steps = await planNodeInitializers(reader, [{ node, target: v3Address }]);
      expect(steps[0].targetVersionString).to.equal(V3_VERSION);
      expect(steps[0].upgradeData).to.equal(INITIALIZE_V3);

      await (await factory.upgradeSpenderWithData(node, steps[0].upgradeData)).wait();
      expect(await reader.initializedVersion(node)).to.equal(3n);
      await assertNodesInitialized(reader, steps);
      expect((await planNodeInitializers(reader, [{ node, target: v3Address }]))[0].upgradeData).to.equal('0x');
    });

    it('should detect a node upgraded without data and complete it on the same implementation', async function () {
      const { factory, node, v3Address } = await loadFixture(fixture);
      const reader = createInitializerStateReader(ethers.provider);
      await (await factory.upgradeSpender(node)).wait();

      const [step] = await planNodeInitializers(reader, [{ node, target: v3Address }]);
      expect(step.currentInitializedVersion).to.equal(1n);
      expect(step.upgradeData).to.equal(INITIALIZE_V3);
      await expectRejectedWith(() => assertNodesInitialized(reader, [step]), 'initialized v1');

      await (await factory.upgradeSpenderWithData(node, step.upgradeData)).wait();
      await assertNodesInitialized(reader, [step]);
    });

    it('should read reinitializerVersion() from SyncEngine and omit it for generation 1', async function () {
      const reader = createInitializerStateReader(ethers.provider);
      const v2 = await ethers.deployContract('SyncEngineV2', [ethers.ZeroAddress]);
      const v3 = await ethers.deployContract('SyncEngineV3', [ethers.ZeroAddress]);
      const empty = await ethers.deployContract('EmptyLogic');

      expect(await v2.reinitializerVersion()).to.equal(2n);
      expect(await v3.reinitializerVersion()).to.equal(3n);
      expect(await reader.implementationIdentity(await v2.getAddress()))
        .to.deep.equal({ versionString: V2_VERSION, reinitializerVersion: 2n });
      expect(await reader.implementationIdentity(await v3.getAddress()))
        .to.deep.equal({ versionString: V3_VERSION, reinitializerVersion: 3n });
      const emptyIdentity = await reader.implementationIdentity(await empty.getAddress());
      expect(emptyIdentity.reinitializerVersion).to.equal(undefined);
      expect(implementationInitializer(emptyIdentity)).to.deep.equal({ initializedVersion: 1n });
    });

    it('should name the implementation when it cannot be identified', async function () {
      const reader = createInitializerStateReader(ethers.provider);
      const mock = await ethers.deployContract('Permit2Mock');
      const mockAddress = await mock.getAddress();

      await expectRejectedWith(
        () => reader.implementationIdentity(mockAddress),
        `Cannot identify implementation ${mockAddress}`
      );
    });
  });
});
