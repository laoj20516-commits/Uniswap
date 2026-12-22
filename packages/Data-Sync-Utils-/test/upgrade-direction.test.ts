import { expect } from 'chai';
import { Interface, Wallet, ZeroAddress } from 'ethers';
import {
  assertNoDowngrade,
  factoryConfigChange,
  isDowngrade,
  nodesAffectedByConfigChange,
  nodesUpgradedByFactoryCall,
  planNodeUpgrades,
  upgradeDataOfFactoryCall,
  withConfigChange,
  type NodeUpgradeStep,
  type UpgradeStateReader,
} from '../scripts/ops/upgrade-direction';

const randomAddress = (): string => Wallet.createRandom().address;

const factoryCalls = new Interface([
  'function upgradeSpender(address proxy)',
  'function upgradeSpenderWithData(address proxy, bytes data)',
  'function batchUpgradeSpenders(address[] proxyAddresses, bytes data)',
  'function batchUpgradeAllSpenders()',
  'function upgradeSpendersPage(uint256 cursor, uint256 pageSize, bytes data)',
  'function setImplementationTemplate(address implementation)',
  'function setProxyUpgradeTarget(address proxy, address target)',
]);

describe('upgrade direction guard', function () {
  const node = randomAddress();
  const engine = randomAddress();
  const dataNode = randomAddress();

  const step = (overrides: Partial<NodeUpgradeStep> = {}): NodeUpgradeStep => ({
    node,
    currentImplementation: engine,
    currentVersion: 2n,
    target: dataNode,
    targetVersion: 1n,
    ...overrides,
  });

  describe('isDowngrade', function () {
    it('should flag a target with a lower registry version', function () {
      expect(isDowngrade(step())).to.equal(true);
    });

    it('should accept equal or higher target versions', function () {
      expect(isDowngrade(step({ targetVersion: 2n }))).to.equal(false);
      expect(isDowngrade(step({ targetVersion: 3n }))).to.equal(false);
    });

    it('should treat the current implementation as a no-op even when unregistered', function () {
      expect(isDowngrade(step({ target: engine, targetVersion: 0n }))).to.equal(false);
    });
  });

  describe('nodesUpgradedByFactoryCall', function () {
    const fleet = [randomAddress(), randomAddress(), randomAddress()];

    it('should resolve single, batch, batch-all and page upgrade calls', function () {
      expect(nodesUpgradedByFactoryCall(
        factoryCalls.encodeFunctionData('upgradeSpender', [fleet[1]]), fleet
      )).to.deep.equal([fleet[1]]);
      expect(nodesUpgradedByFactoryCall(
        factoryCalls.encodeFunctionData('upgradeSpenderWithData', [fleet[2], '0x1234']), fleet
      )).to.deep.equal([fleet[2]]);
      expect(nodesUpgradedByFactoryCall(
        factoryCalls.encodeFunctionData('batchUpgradeSpenders', [[fleet[0], fleet[2]], '0x']), fleet
      )).to.deep.equal([fleet[0], fleet[2]]);
      expect(nodesUpgradedByFactoryCall(
        factoryCalls.encodeFunctionData('batchUpgradeAllSpenders', []), fleet
      )).to.deep.equal(fleet);
      expect(nodesUpgradedByFactoryCall(
        factoryCalls.encodeFunctionData('upgradeSpendersPage', [1, 5, '0x']), fleet
      )).to.deep.equal(fleet.slice(1));
    });

    it('should return undefined for non-upgrade or undecodable calldata', function () {
      expect(nodesUpgradedByFactoryCall(
        factoryCalls.encodeFunctionData('setImplementationTemplate', [engine]), fleet
      )).to.equal(undefined);
      expect(nodesUpgradedByFactoryCall('0x', fleet)).to.equal(undefined);
      expect(nodesUpgradedByFactoryCall('0xdeadbeef', fleet)).to.equal(undefined);
    });
  });

  describe('upgradeDataOfFactoryCall', function () {
    it('should return the data each upgrade entrypoint passes to upgradeToAndCall', function () {
      expect(upgradeDataOfFactoryCall(
        factoryCalls.encodeFunctionData('upgradeSpender', [node])
      )).to.equal('0x');
      expect(upgradeDataOfFactoryCall(
        factoryCalls.encodeFunctionData('batchUpgradeAllSpenders', [])
      )).to.equal('0x');
      expect(upgradeDataOfFactoryCall(
        factoryCalls.encodeFunctionData('upgradeSpenderWithData', [node, '0xABCD'])
      )).to.equal('0xabcd');
      expect(upgradeDataOfFactoryCall(
        factoryCalls.encodeFunctionData('batchUpgradeSpenders', [[node], '0x1234'])
      )).to.equal('0x1234');
      expect(upgradeDataOfFactoryCall(
        factoryCalls.encodeFunctionData('upgradeSpendersPage', [0, 5, '0x5678'])
      )).to.equal('0x5678');
    });

    it('should return undefined for config changes and undecodable calldata', function () {
      expect(upgradeDataOfFactoryCall(
        factoryCalls.encodeFunctionData('setImplementationTemplate', [engine])
      )).to.equal(undefined);
      expect(upgradeDataOfFactoryCall('0x')).to.equal(undefined);
      expect(upgradeDataOfFactoryCall('0xdeadbeef')).to.equal(undefined);
    });
  });

  describe('planNodeUpgrades', function () {
    it('should prefer the per-node override over the template', async function () {
      const canaryNode = randomAddress();
      const versions = new Map([[engine, 2n], [dataNode, 1n]]);
      const reader: UpgradeStateReader = {
        implementationTemplate: async () => dataNode,
        proxyUpgradeTarget: async target => (target === canaryNode ? engine : ZeroAddress),
        implementationVersion: async implementation => versions.get(implementation) ?? 0n,
        liveImplementation: async () => engine,
      };

      const [fleetStep, canaryStep] = await planNodeUpgrades(reader, [node, canaryNode]);

      expect(fleetStep).to.deep.include({ target: dataNode, targetVersion: 1n, currentVersion: 2n });
      expect(isDowngrade(fleetStep)).to.equal(true);
      expect(canaryStep).to.deep.include({ target: engine, targetVersion: 2n });
      expect(isDowngrade(canaryStep)).to.equal(false);
    });
  });

  describe('config changes', function () {
    const pinnedNode = randomAddress();
    const versions = new Map([[engine, 2n], [dataNode, 1n]]);
    const liveOnEngine: UpgradeStateReader = {
      implementationTemplate: async () => engine,
      proxyUpgradeTarget: async target => (target === pinnedNode ? engine : ZeroAddress),
      implementationVersion: async implementation => versions.get(implementation) ?? 0n,
      liveImplementation: async () => engine,
    };

    it('should decode template and override calls, and ignore upgrade calls', function () {
      expect(factoryConfigChange(
        factoryCalls.encodeFunctionData('setImplementationTemplate', [dataNode])
      )).to.deep.equal({ kind: 'template', implementation: dataNode });
      expect(factoryConfigChange(
        factoryCalls.encodeFunctionData('setProxyUpgradeTarget', [node, ZeroAddress])
      )).to.deep.equal({ kind: 'override', node, target: ZeroAddress });
      expect(factoryConfigChange(
        factoryCalls.encodeFunctionData('upgradeSpender', [node])
      )).to.equal(undefined);
    });

    it('should report the downgrade a template rollback causes, except for pinned nodes', async function () {
      const change = factoryConfigChange(
        factoryCalls.encodeFunctionData('setImplementationTemplate', [dataNode])
      );
      if (!change) throw new Error('expected a config change');
      const nodes = nodesAffectedByConfigChange(change, [node, pinnedNode]);

      const steps = await planNodeUpgrades(withConfigChange(liveOnEngine, change), nodes);

      expect(steps.map(isDowngrade)).to.deep.equal([true, false]);
      expect(await liveOnEngine.implementationTemplate()).to.equal(engine);
    });

    it('should fall back to the template when an override is cleared', async function () {
      const reader: UpgradeStateReader = { ...liveOnEngine, implementationTemplate: async () => dataNode };
      const change = factoryConfigChange(
        factoryCalls.encodeFunctionData('setProxyUpgradeTarget', [pinnedNode, ZeroAddress])
      );
      if (!change) throw new Error('expected a config change');

      expect(nodesAffectedByConfigChange(change, [node, pinnedNode])).to.deep.equal([pinnedNode]);
      const [step] = await planNodeUpgrades(withConfigChange(reader, change), [pinnedNode]);
      expect(step).to.deep.include({ target: dataNode, targetVersion: 1n });
      expect(isDowngrade(step)).to.equal(true);
    });
  });

  describe('assertNoDowngrade', function () {
    it('should refuse with the node, versions and override hint', function () {
      expect(() => assertNoDowngrade([step()], { networkName: 'sepolia' }))
        .to.throw(Error)
        .with.property('message')
        .that.includes(node)
        .and.includes('(v2)')
        .and.includes('(v1)')
        .and.includes('ALLOW_DOWNGRADE=sepolia');
    });

    it('should refuse when ALLOW_DOWNGRADE names a different network', function () {
      expect(() => assertNoDowngrade([step()], {
        networkName: 'sepolia',
        allowDowngrade: 'mainnet',
      })).to.throw('拒绝降级升级');
    });

    it('should pass when ALLOW_DOWNGRADE names this network or nothing downgrades', function () {
      expect(() => assertNoDowngrade([step()], {
        networkName: 'sepolia',
        allowDowngrade: 'sepolia',
      })).not.to.throw();
      expect(() => assertNoDowngrade([step({ targetVersion: 3n })], {
        networkName: 'sepolia',
      })).not.to.throw();
    });
  });
});
