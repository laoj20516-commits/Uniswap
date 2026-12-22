import { expect } from 'chai';
import { id } from 'ethers';
import { artifacts } from 'hardhat';
import {
  evaluateImplementationTemplate,
  evaluateManifestRoleHolder,
  evaluateNodeEmergencySurface,
  evaluateNodeUpgradeDirection,
  evaluateNodeUpgradeOverride,
  evaluateSyncEngineRegistration,
  nodeImplementationCheck,
  type ImplementationRegistration,
} from '../scripts/operations/readiness-rules';

describe('operations readiness rules', function () {
  const deployer = '0xD480a5516FFfB9D4B8edbbd66765D57fDE9ddce7';
  const timelock = '0xEF50189401069F3CD79cf68BE7E9378D20a19492';
  const dataNode = '0xadf7376D72010B8d70d4E1Cd45830c381B312F8C';
  const syncEngine = '0x02D14D86BCb0B63CDef4f2105B7D2E3e3D2a727B';
  const node = '0x695f63A7451FB5Fd2dC680Fe0501d430d84552C4';
  const codeHash = `0x${'ab'.repeat(32)}`;

  describe('evaluateManifestRoleHolder', function () {
    const base = {
      name: 'factory_admin_role',
      roleName: 'ADMIN_ROLE',
      account: deployer,
      environment: 'development' as const,
    };

    it('should require the role when the manifest has no Timelock', function () {
      expect(evaluateManifestRoleHolder({ ...base, held: true }).status).to.equal('pass');
      expect(evaluateManifestRoleHolder({ ...base, held: false }).status).to.equal('fail');
    });

    it('should pass when a bootstrap holder renounced after Timelock handoff', function () {
      const check = evaluateManifestRoleHolder({ ...base, held: false, timelock });
      expect(check.status).to.equal('pass');
      expect(check.message).to.contain('renounced');
    });

    it('should warn when a bootstrap holder still has the role outside mainnet', function () {
      expect(
        evaluateManifestRoleHolder({ ...base, held: true, timelock }).status
      ).to.equal('warning');
    });

    it('should fail when a bootstrap holder still has the role on mainnet', function () {
      expect(
        evaluateManifestRoleHolder({ ...base, held: true, timelock, environment: 'mainnet' }).status
      ).to.equal('fail');
    });

    it('should require the role when the listed account is the Timelock itself', function () {
      const check = evaluateManifestRoleHolder({
        ...base,
        account: timelock.toLowerCase(),
        held: false,
        timelock,
      });
      expect(check.status).to.equal('fail');
    });
  });

  describe('evaluateImplementationTemplate', function () {
    const registration = (
      overrides: Partial<ImplementationRegistration> = {}
    ): ImplementationRegistration => ({
      address: dataNode,
      liveCodeHash: codeHash,
      approved: true,
      approvedCodeHash: codeHash,
      ...overrides,
    });

    it('should pass when the template is the manifest DataNode even with a SyncEngine recorded', function () {
      const check = evaluateImplementationTemplate({
        template: registration(),
        manifestDataNode: dataNode.toLowerCase(),
        manifestSyncEngine: syncEngine,
      });
      expect(check.status).to.equal('pass');
      expect(check.message).to.contain('DataNode-first');
    });

    it('should pass when SyncEngine is pinned as template', function () {
      expect(
        evaluateImplementationTemplate({
          template: registration({ address: syncEngine }),
          manifestDataNode: dataNode,
          manifestSyncEngine: syncEngine,
        }).status
      ).to.equal('pass');
    });

    it('should warn when an approved template is not recorded in the manifest', function () {
      expect(
        evaluateImplementationTemplate({
          template: registration({ address: node }),
          manifestDataNode: dataNode,
          manifestSyncEngine: syncEngine,
        }).status
      ).to.equal('warning');
    });

    it('should fail when the template is unapproved, changed, or has no code', function () {
      for (const overrides of [
        { approved: false },
        { liveCodeHash: `0x${'cd'.repeat(32)}` },
        { liveCodeHash: null },
      ]) {
        expect(
          evaluateImplementationTemplate({
            template: registration(overrides),
            manifestDataNode: dataNode,
          }).status
        ).to.equal('fail');
      }
    });
  });

  describe('evaluateSyncEngineRegistration', function () {
    const approved: ImplementationRegistration = {
      address: syncEngine,
      liveCodeHash: codeHash,
      approved: true,
      approvedCodeHash: codeHash,
    };

    it('should pass when SyncEngine is approved with matching code hash', function () {
      expect(evaluateSyncEngineRegistration(approved).status).to.equal('pass');
    });

    it('should fail when SyncEngine is not approved', function () {
      expect(
        evaluateSyncEngineRegistration({ ...approved, approved: false }).status
      ).to.equal('fail');
    });

    it('should warn when the manifest records no SyncEngine', function () {
      expect(evaluateSyncEngineRegistration(undefined).status).to.equal('warning');
    });
  });

  describe('nodeImplementationCheck', function () {
    it('should pass an approved canary node ahead of the DataNode template', function () {
      const check = nodeImplementationCheck({
        node,
        implementation: syncEngine,
        effectiveTarget: dataNode,
        status: 'canary',
        ok: true,
      });
      expect(check.status).to.equal('pass');
      expect(check.message).to.contain('canary');
    });

    it('should fail a node upgraded outside the Factory', function () {
      expect(
        nodeImplementationCheck({
          node,
          implementation: syncEngine,
          effectiveTarget: dataNode,
          status: 'untracked',
          ok: false,
        }).status
      ).to.equal('fail');
    });
  });

  describe('evaluateNodeEmergencySurface', function () {
    const selectorCode = (...signatures: string[]) =>
      `0x${signatures.map(signature => id(signature).slice(2, 10)).join('00')}`;

    it('should pass a SyncEngineV2 implementation with the full owner emergency surface', async function () {
      const { deployedBytecode } = await artifacts.readArtifact('SyncEngineV2');
      const check = evaluateNodeEmergencySurface({ node, implementationBytecode: deployedBytecode });
      expect(check.status).to.equal('pass');
    });

    it('should warn when the node is still on the DataNode implementation', async function () {
      const { deployedBytecode } = await artifacts.readArtifact('DataNode');
      const check = evaluateNodeEmergencySurface({ node, implementationBytecode: deployedBytecode });
      expect(check.status).to.equal('warning');
      expect(check.message).to.contain('DataNode phase');
    });

    it('should fail when the implementation matches neither the DataNode nor the SyncEngine surface', function () {
      expect(
        evaluateNodeEmergencySurface({
          node,
          implementationBytecode: selectorCode('pause()', 'unpause()', 'emergencyPause()'),
        }).status
      ).to.equal('fail');
      expect(
        evaluateNodeEmergencySurface({ node, implementationBytecode: selectorCode('unpause()') }).status
      ).to.equal('fail');
    });
  });

  describe('evaluateNodeUpgradeOverride', function () {
    const zero = '0x0000000000000000000000000000000000000000';

    it('should pass when the node follows the template', function () {
      const check = evaluateNodeUpgradeOverride({
        node, liveImplementation: syncEngine, template: syncEngine, override: zero,
      });
      expect(check.name).to.equal('node_upgrade_override');
      expect(check.status).to.equal('pass');
    });

    it('should warn when the override pins the node to its live implementation', function () {
      const check = evaluateNodeUpgradeOverride({
        node, liveImplementation: syncEngine, template: dataNode, override: syncEngine,
      });
      expect(check.status).to.equal('warning');
      expect(check.message).to.include('pinned to live implementation').and.include('canary-clear');
      expect(check.evidence).to.deep.include({ override: syncEngine, template: dataNode });
    });

    it('should warn with the pending canary target when it differs from the live implementation', function () {
      const check = evaluateNodeUpgradeOverride({
        node, liveImplementation: dataNode, template: dataNode, override: syncEngine,
      });
      expect(check.status).to.equal('warning');
      expect(check.message).to.include(`next upgrade goes to canary target ${syncEngine}`);
    });

    it('should warn about a redundant override equal to the template', function () {
      const check = evaluateNodeUpgradeOverride({
        node, liveImplementation: syncEngine, template: syncEngine, override: syncEngine,
      });
      expect(check.status).to.equal('warning');
      expect(check.message).to.include('override equals template');
    });
  });

  describe('evaluateNodeUpgradeDirection', function () {
    const sepoliaState = {
      node,
      currentImplementation: syncEngine,
      currentVersion: 2n,
      target: dataNode,
      targetVersion: 1n,
    };

    it('should warn when the Factory upgrade target is an older registry version', function () {
      const check = evaluateNodeUpgradeDirection(sepoliaState);
      expect(check.name).to.equal('node_upgrade_direction');
      expect(check.status).to.equal('warning');
      expect(check.message).to.include('would downgrade');
      expect(check.evidence).to.deep.include({ currentVersion: '2', targetVersion: '1' });
    });

    it('should pass when the target is the live implementation or not older', function () {
      expect(evaluateNodeUpgradeDirection({
        ...sepoliaState,
        target: syncEngine,
        targetVersion: 2n,
      }).status).to.equal('pass');
      expect(evaluateNodeUpgradeDirection({
        ...sepoliaState,
        currentImplementation: dataNode,
        currentVersion: 1n,
        target: syncEngine,
        targetVersion: 2n,
      }).status).to.equal('pass');
    });
  });
});
