import { expect } from 'chai';
import { Contract, ContractFactory, ZeroAddress, ZeroHash, getAddress } from 'ethers';
import { ethers, network } from 'hardhat';
import timelockArtifact from '@openzeppelin/contracts/build/contracts/TimelockController.json';
import {
  GOVERNANCE_ROLES,
  buildRoleHandoffPlan,
  buildSafeTransactionBuilder,
  buildTimelockPayloads,
  parseGovernanceConfig,
} from '../utils/governance';

describe('governance timelock planning', function () {
  it('validates configured Safe owners and threshold', function () {
    const base = {
      chainId: 11155111,
      safe: '0x0000000000000000000000000000000000000001',
      timelock: '0x0000000000000000000000000000000000000002',
      factory: '0x0000000000000000000000000000000000000003',
      deployer: '0x0000000000000000000000000000000000000004',
      timelockAdmin: '0x0000000000000000000000000000000000000004',
      minDelay: 60,
      executors: ['0x0000000000000000000000000000000000000005'],
      allowOpenExecutor: false,
      safeOwners: ['0x0000000000000000000000000000000000000006'],
      safeThreshold: 2,
    };
    expect(() => parseGovernanceConfig(base)).to.throw(
      'safeThreshold must not exceed safeOwners length'
    );
  });

  it('places every renunciation after all grants with acceptance requirements', function () {
    const config = parseGovernanceConfig({
      chainId: 11155111,
      safe: '0x0000000000000000000000000000000000000001',
      timelock: '0x0000000000000000000000000000000000000002',
      factory: '0x0000000000000000000000000000000000000003',
      deployer: '0x0000000000000000000000000000000000000004',
      timelockAdmin: '0x0000000000000000000000000000000000000004',
      minDelay: 60,
      executors: ['0x0000000000000000000000000000000000000005'],
      allowOpenExecutor: false,
    });
    const plan = buildRoleHandoffPlan(config);
    const firstRenounce = plan.findIndex(step => step.stage === 'renounce');
    expect(firstRenounce).to.be.greaterThan(0);
    expect(plan.slice(0, firstRenounce).every(step => step.stage === 'grant')).to.equal(true);
    expect(plan.slice(firstRenounce).every(step =>
      step.stage === 'renounce' && step.requires.length > 0)).to.equal(true);
  });

  it('rejects an open executor unless explicitly opted in', function () {
    expect(() => parseGovernanceConfig({
      chainId: 31337,
      safe: '0x0000000000000000000000000000000000000001',
      timelock: '0x0000000000000000000000000000000000000002',
      factory: '0x0000000000000000000000000000000000000003',
      deployer: '0x0000000000000000000000000000000000000004',
      timelockAdmin: '0x0000000000000000000000000000000000000004',
      minDelay: 60,
      executors: [ZeroAddress],
      allowOpenExecutor: false,
    })).to.throw('zero address');
  });

  describe('node treasury (ops) config', function () {
    const baseConfig = {
      chainId: 11155111,
      safe: '0x0000000000000000000000000000000000000001',
      timelock: '0x0000000000000000000000000000000000000002',
      factory: '0x0000000000000000000000000000000000000003',
      deployer: '0x0000000000000000000000000000000000000004',
      timelockAdmin: '0x0000000000000000000000000000000000000004',
      minDelay: 60,
      executors: ['0x0000000000000000000000000000000000000005'],
      allowOpenExecutor: false,
    };

    it('should leave treasury undefined when it is not configured', function () {
      expect(parseGovernanceConfig(baseConfig).treasury).to.equal(undefined);
    });

    it('should checksum a treasury that differs from the Safe', function () {
      const treasury = '0x00000000000000000000000000000000000000aa';
      expect(parseGovernanceConfig({ ...baseConfig, treasury }).treasury).to.equal(getAddress(treasury));
    });

    it('should reject a treasury equal to the Safe regardless of address casing', function () {
      const safe = '0x00000000000000000000000000000000000000ab';
      expect(() => parseGovernanceConfig({ ...baseConfig, safe, treasury: `0x${safe.slice(2).toUpperCase()}` }))
        .to.throw('treasury (node ops) must differ from safe (node owner)');
    });

    it('should reject a zero or malformed treasury', function () {
      expect(() => parseGovernanceConfig({ ...baseConfig, treasury: ZeroAddress }))
        .to.throw('treasury must not be the zero address');
      expect(() => parseGovernanceConfig({ ...baseConfig, treasury: 'not-an-address' }))
        .to.throw('treasury must be a valid address');
      expect(() => parseGovernanceConfig({ ...baseConfig, treasury: '' }))
        .to.throw('treasury must be a valid address');
    });
  });

  it('only emits Safe Transaction Builder entries callable by the Safe', function () {
    const config = parseGovernanceConfig({
      chainId: 31337,
      safe: '0x0000000000000000000000000000000000000001',
      timelock: '0x0000000000000000000000000000000000000002',
      factory: '0x0000000000000000000000000000000000000003',
      deployer: '0x0000000000000000000000000000000000000004',
      timelockAdmin: '0x0000000000000000000000000000000000000001',
      minDelay: 60,
      executors: ['0x0000000000000000000000000000000000000005'],
      allowOpenExecutor: false,
    });
    const safeTransactions = buildRoleHandoffPlan(config).filter(transaction => transaction.actor === config.safe);
    const bundle = buildSafeTransactionBuilder(config, 'handoff', safeTransactions);
    expect(bundle.transactions).to.have.length(4);
    expect(bundle.meta.createdFromSafeAddress).to.equal(config.safe);
  });

  it('hands Factory roles to Timelock and enforces delayed allowlisted execution', async function () {
    const [deployer, safe, executor, outsider] = await ethers.getSigners();
    const implementationFactory = await ethers.getContractFactory('DataNode');
    const implementation = await implementationFactory.deploy(ZeroAddress);
    await implementation.waitForDeployment();

    const factoryFactory = await ethers.getContractFactory('SyncNodeFactory');
    const factory = await factoryFactory.deploy(
      await implementation.getAddress(),
      await deployer.getAddress(),
      await deployer.getAddress(),
    );
    await factory.waitForDeployment();

    const timelockFactory = new ContractFactory(
      timelockArtifact.abi,
      timelockArtifact.bytecode,
      deployer,
    );
    const timelock = await timelockFactory.deploy(
      60,
      [await safe.getAddress()],
      [await executor.getAddress()],
      await deployer.getAddress(),
    ) as Contract;
    await timelock.waitForDeployment();
    const timelockAddress = await timelock.getAddress();

    await factory.grantRole(GOVERNANCE_ROLES.defaultAdmin, timelockAddress);
    await factory.grantRole(GOVERNANCE_ROLES.factoryAdmin, timelockAddress);
    await factory.grantRole(GOVERNANCE_ROLES.factoryUpgrader, timelockAddress);

    expect(await timelock.hasRole(GOVERNANCE_ROLES.defaultAdmin, timelockAddress)).to.equal(true);
    expect(await timelock.hasRole(GOVERNANCE_ROLES.proposer, await safe.getAddress())).to.equal(true);
    expect(await timelock.hasRole(GOVERNANCE_ROLES.canceller, await safe.getAddress())).to.equal(true);
    expect(await timelock.hasRole(GOVERNANCE_ROLES.executor, ZeroAddress)).to.equal(false);

    await factory.renounceRole(GOVERNANCE_ROLES.factoryAdmin, await deployer.getAddress());
    await factory.renounceRole(GOVERNANCE_ROLES.factoryUpgrader, await deployer.getAddress());
    await factory.renounceRole(GOVERNANCE_ROLES.defaultAdmin, await deployer.getAddress());
    await timelock.renounceRole(GOVERNANCE_ROLES.defaultAdmin, await deployer.getAddress());

    const operation = {
      target: await factory.getAddress(),
      value: '0',
      data: factory.interface.encodeFunctionData('updateBatchLimit', [25]),
      predecessor: ZeroHash,
      salt: ethers.id('governance-test'),
      delay: '60',
    };
    const payloads = buildTimelockPayloads(operation);
    await (await safe.sendTransaction({ to: timelockAddress, data: payloads.schedule })).wait();
    await expect(outsider.sendTransaction({ to: timelockAddress, data: payloads.execute })).to.be.reverted;
    await network.provider.send('evm_increaseTime', [60]);
    await network.provider.send('evm_mine');
    await (await executor.sendTransaction({ to: timelockAddress, data: payloads.execute })).wait();

    expect(await factory.batchUpgradeLimit()).to.equal(25n);
    expect(await factory.hasRole(GOVERNANCE_ROLES.defaultAdmin, await deployer.getAddress())).to.equal(false);
    expect(await factory.hasRole(GOVERNANCE_ROLES.defaultAdmin, timelockAddress)).to.equal(true);
  });
});
