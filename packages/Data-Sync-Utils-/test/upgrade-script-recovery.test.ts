import { expect } from 'chai';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { ethers } from 'hardhat';
import { TransactionJournal } from '../scripts/safety/transaction-journal';
import {
  assertFactoryUpgradeTarget,
  checkNodeUpgradeNeeded,
  setFactoryImplementationTemplate,
  upgradeAllWithFactory,
  upgradeSingleNode,
} from '../scripts/upgrade';
import { createInitializerStateReader } from '../scripts/ops/node-initializer';
import { Logger } from '../scripts/utils/logger';

const OPERATOR_JOURNAL = path.join(process.cwd(), 'results', 'transaction-journal.json');
const OPERATOR_LOGS = path.join(process.cwd(), 'logs');

function readIfExists(filePath: string): string | null {
  return fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : null;
}

function listIfExists(directory: string): string[] {
  return fs.existsSync(directory) ? fs.readdirSync(directory).sort() : [];
}

describe('canonical upgrade script recovery boundaries', function () {
  let workDir: string;
  let operatorJournalBefore: string | null;
  let operatorLogsBefore: string[];

  beforeEach(function () {
    workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'upgrade-recovery-'));
    operatorJournalBefore = readIfExists(OPERATOR_JOURNAL);
    operatorLogsBefore = listIfExists(OPERATOR_LOGS);
  });

  afterEach(function () {
    fs.rmSync(workDir, { recursive: true, force: true });
  });

  it('requires the exact factory target and upgrades only through the factory', async function () {
    const journalPath = path.join(workDir, 'transaction-journal.json');
    const journal = new TransactionJournal(journalPath);
    const logsDir = path.join(workDir, 'logs');
    const [admin] = await ethers.getSigners();
    const emptyFactory = await ethers.getContractFactory('EmptyLogic');
    const empty = await emptyFactory.deploy();
    await empty.waitForDeployment();

    const factoryFactory = await ethers.getContractFactory('SyncNodeFactory');
    const factory = await factoryFactory.deploy(
      await empty.getAddress(),
      admin.address,
      admin.address
    );
    await factory.waitForDeployment();
    await (await factory.createSpender(admin.address)).wait();
    const node = await factory.userToSpender(admin.address);

    const implementationFactory = await ethers.getContractFactory('SyncEngineV2');
    const implementation = await implementationFactory.deploy(ethers.ZeroAddress);
    await implementation.waitForDeployment();
    const implementationAddress = await implementation.getAddress();

    let mismatch: unknown;
    try {
      await assertFactoryUpgradeTarget(
        await factory.getAddress(),
        [node],
        implementationAddress
      );
    } catch (error) {
      mismatch = error;
    }
    expect(String(mismatch)).to.include('Factory target mismatch');

    await setFactoryImplementationTemplate(
      await factory.getAddress(),
      implementationAddress,
      admin,
      journal
    );
    await assertFactoryUpgradeTarget(
      await factory.getAddress(),
      [node],
      implementationAddress
    );

    const result = await upgradeAllWithFactory(
      admin,
      new Logger('upgrade-script-recovery-test', logsDir),
      { factory: await factory.getAddress(), spenders: [node] },
      implementationAddress,
      journal
    );
    expect(result.upgraded).to.deep.equal([node]);
    expect(result.failed).to.deep.equal([]);
    expect(await createInitializerStateReader(ethers.provider).initializedVersion(node)).to.equal(2n);
    expect((await factory.implementations(implementationAddress)).version).to.equal(2n);

    expect(journal.listOpen()).to.deep.equal([]);
    const recorded = JSON.parse(fs.readFileSync(journalPath, 'utf8')) as {
      transactions: Record<string, { action: string; status: string }>;
    };
    expect(Object.values(recorded.transactions).map(record => record.action).sort()).to.deep.equal([
      'Factory fleet upgrade',
      'Factory implementation approval',
      'Factory implementation-template update',
    ]);
    expect(fs.readdirSync(logsDir)).to.have.length(1);

    expect(readIfExists(OPERATOR_JOURNAL)).to.equal(operatorJournalBefore);
    expect(listIfExists(OPERATOR_LOGS)).to.deep.equal(operatorLogsBefore);
  });

  it('refuses a fleet upgrade that would move nodes to an older registry version', async function () {
    const journal = new TransactionJournal(path.join(workDir, 'transaction-journal.json'));
    const [admin] = await ethers.getSigners();
    const empty = await ethers.deployContract('EmptyLogic');
    await empty.waitForDeployment();
    const emptyAddress = await empty.getAddress();
    const factory = await ethers.deployContract('SyncNodeFactory', [
      emptyAddress,
      admin.address,
      admin.address,
    ]);
    await factory.waitForDeployment();
    const factoryAddress = await factory.getAddress();
    await (await factory.createSpender(admin.address)).wait();
    const node = await factory.userToSpender(admin.address);
    const engine = await ethers.deployContract('SyncEngineV2', [ethers.ZeroAddress]);
    await engine.waitForDeployment();
    const engineAddress = await engine.getAddress();

    await setFactoryImplementationTemplate(factoryAddress, engineAddress, admin, journal);
    await (await factory.upgradeSpender(node)).wait();
    await (await factory.setImplementationTemplate(emptyAddress)).wait();

    let refusal: unknown;
    try {
      await assertFactoryUpgradeTarget(factoryAddress, [node], emptyAddress);
    } catch (error) {
      refusal = error;
    }
    expect(String(refusal)).to.include('拒绝降级升级').and.include('ALLOW_DOWNGRADE=hardhat');
  });

  describe('reinitializers on the production upgrade path', function () {
    async function v3Fleet() {
      const journal = new TransactionJournal(path.join(workDir, 'transaction-journal.json'));
      const logger = new Logger('upgrade-initializer-test', path.join(workDir, 'logs'));
      const [admin, ownerA, ownerB] = await ethers.getSigners();
      const empty = await ethers.deployContract('EmptyLogic');
      const factory = await ethers.deployContract('SyncNodeFactory', [
        await empty.getAddress(),
        admin.address,
        admin.address,
      ]);
      const factoryAddress = await factory.getAddress();
      await (await factory.createSpender(ownerA.address)).wait();
      await (await factory.createSpender(ownerB.address)).wait();
      const fresh = (await factory.userToSpender(ownerA.address)) as string;
      const upgradedWithoutData = (await factory.userToSpender(ownerB.address)) as string;
      const v3 = await ethers.deployContract('SyncEngineV3', [ethers.ZeroAddress]);
      const v3Address = await v3.getAddress();
      return {
        journal, logger, admin, factory, factoryAddress, fresh, upgradedWithoutData, v3Address,
        reader: createInitializerStateReader(ethers.provider),
      };
    }

    it('should approve V3 as registry version 3 and run initializeV3 on every node', async function () {
      const ctx = await v3Fleet();
      await setFactoryImplementationTemplate(ctx.factoryAddress, ctx.v3Address, ctx.admin, ctx.journal);
      expect((await ctx.factory.implementations(ctx.v3Address)).version).to.equal(3n);
      // A node already on V3 whose initializer never ran (empty-data upgrade).
      await (await ctx.factory.upgradeSpender(ctx.upgradedWithoutData)).wait();
      expect(await checkNodeUpgradeNeeded(ctx.upgradedWithoutData, ctx.v3Address, ctx.admin, ctx.logger))
        .to.equal(true);

      const result = await upgradeAllWithFactory(
        ctx.admin,
        ctx.logger,
        { factory: ctx.factoryAddress, spenders: [ctx.fresh, ctx.upgradedWithoutData] },
        ctx.v3Address,
        ctx.journal
      );

      expect(result.failed).to.deep.equal([]);
      expect([...result.upgraded].sort()).to.deep.equal([ctx.fresh, ctx.upgradedWithoutData].sort());
      expect(await ctx.reader.initializedVersion(ctx.fresh)).to.equal(3n);
      expect(await ctx.reader.initializedVersion(ctx.upgradedWithoutData)).to.equal(3n);
      expect(await checkNodeUpgradeNeeded(ctx.fresh, ctx.v3Address, ctx.admin, ctx.logger)).to.equal(false);
      expect(ctx.journal.listOpen()).to.deep.equal([]);
    });

    it('should split nodes that need different data into separate batches', async function () {
      const ctx = await v3Fleet();
      await setFactoryImplementationTemplate(ctx.factoryAddress, ctx.v3Address, ctx.admin, ctx.journal);
      // One node finishes V3 first; resending initializeV3 to it would revert with InvalidInitialization.
      await (await ctx.factory.upgradeSpenderWithData(
        ctx.upgradedWithoutData,
        new ethers.Interface(['function initializeV3()']).encodeFunctionData('initializeV3', [])
      )).wait();

      const result = await upgradeAllWithFactory(
        ctx.admin,
        ctx.logger,
        { factory: ctx.factoryAddress, spenders: [ctx.fresh, ctx.upgradedWithoutData] },
        ctx.v3Address,
        ctx.journal
      );

      expect(result.failed).to.deep.equal([]);
      expect(await ctx.reader.initializedVersion(ctx.fresh)).to.equal(3n);
      expect(await ctx.reader.initializedVersion(ctx.upgradedWithoutData)).to.equal(3n);
      const recorded = JSON.parse(
        fs.readFileSync(path.join(workDir, 'transaction-journal.json'), 'utf8')
      ) as { transactions: Record<string, { action: string }> };
      expect(Object.values(recorded.transactions).filter(record => record.action === 'Factory fleet upgrade'))
        .to.have.length(2);
    });

    it('should raise a too-low registry approval and refuse a too-high one before sending', async function () {
      const ctx = await v3Fleet();
      await (await ctx.factory.approveImplementation(ctx.v3Address, 2n)).wait();
      await setFactoryImplementationTemplate(ctx.factoryAddress, ctx.v3Address, ctx.admin, ctx.journal);
      expect((await ctx.factory.implementations(ctx.v3Address)).version).to.equal(3n);

      const v2 = await ethers.deployContract('SyncEngineV2', [ethers.ZeroAddress]);
      const v2Address = await v2.getAddress();
      await (await ctx.factory.approveImplementation(v2Address, 3n)).wait();
      let refusal: unknown;
      try {
        await setFactoryImplementationTemplate(ctx.factoryAddress, v2Address, ctx.admin, ctx.journal);
      } catch (error) {
        refusal = error;
      }
      expect(String(refusal)).to.include('approved as registry v3, above its generation v2');
      expect(await ctx.factory.implementationTemplate()).to.equal(ctx.v3Address);
    });

    it('should complete a pending initializer through the single-node path', async function () {
      const ctx = await v3Fleet();
      await setFactoryImplementationTemplate(ctx.factoryAddress, ctx.v3Address, ctx.admin, ctx.journal);
      await (await ctx.factory.upgradeSpender(ctx.fresh)).wait();
      expect(await ctx.reader.initializedVersion(ctx.fresh)).to.equal(1n);

      const success = await upgradeSingleNode(
        ctx.fresh,
        ctx.admin,
        ctx.logger,
        { factory: ctx.factoryAddress, spenders: [ctx.fresh] },
        ctx.v3Address,
        ctx.journal
      );

      expect(success).to.equal(true);
      expect(await ctx.reader.initializedVersion(ctx.fresh)).to.equal(3n);
    });
  });
});
