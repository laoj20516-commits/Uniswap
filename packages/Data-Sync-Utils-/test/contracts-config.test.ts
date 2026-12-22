import { expect } from 'chai';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { ethers } from 'hardhat';
import type { Address } from 'viem';
import { ContractsConfig } from '../scripts/contracts-config';
import { GOVERNANCE_ROLES } from '../utils/governance';

describe('ContractsConfig.hasUpgradePermission', function () {
  let deploymentDir: string;

  beforeEach(function () {
    deploymentDir = fs.mkdtempSync(path.join(os.tmpdir(), 'contracts-config-'));
  });

  afterEach(function () {
    fs.rmSync(deploymentDir, { recursive: true, force: true });
  });

  function configWith(data: Record<string, unknown>): ContractsConfig {
    fs.writeFileSync(
      path.join(deploymentDir, 'test-deployment.json'),
      JSON.stringify({ network: 'test', environment: 'development', ...data })
    );
    return new ContractsConfig('test', () => undefined, {
      deploymentDir,
      environment: 'development',
    });
  }

  async function deployFactory(upgrader: string): Promise<Address> {
    const empty = await (await ethers.getContractFactory('EmptyLogic')).deploy();
    await empty.waitForDeployment();
    const factory = await (await ethers.getContractFactory('SyncNodeFactory')).deploy(
      await empty.getAddress(),
      upgrader,
      upgrader
    );
    await factory.waitForDeployment();
    return (await factory.getAddress()) as Address;
  }

  it('should return true when the account holds UPGRADER_ROLE on-chain', async function () {
    const [deployer] = await ethers.getSigners();
    const factory = await deployFactory(deployer.address);
    const config = configWith({ spenderFactory: factory });

    expect(await config.hasUpgradePermission(deployer.address as Address)).to.equal(true);
  });

  it('should return false after renounce even though the file still lists the account', async function () {
    const [deployer] = await ethers.getSigners();
    const factoryAddress = await deployFactory(deployer.address);
    const factory = await ethers.getContractAt('SyncNodeFactory', factoryAddress);
    await (await factory.renounceRole(GOVERNANCE_ROLES.factoryUpgrader, deployer.address)).wait();
    const config = configWith({
      spenderFactory: factoryAddress.toLowerCase(),
      deployer: deployer.address,
      upgraders: [deployer.address],
    });

    expect(await config.hasUpgradePermission(deployer.address as Address)).to.equal(false);
  });

  it('should return true for an on-chain upgrader missing from the file', async function () {
    const [deployer, timelock] = await ethers.getSigners();
    const factoryAddress = await deployFactory(deployer.address);
    const factory = await ethers.getContractAt('SyncNodeFactory', factoryAddress);
    await (await factory.grantRole(GOVERNANCE_ROLES.factoryUpgrader, timelock.address)).wait();
    const config = configWith({ spenderFactory: factoryAddress, upgraders: [deployer.address] });

    expect(await config.hasUpgradePermission(timelock.address as Address)).to.equal(true);
  });

  it('should return false without querying defaults when the file has no factory address', async function () {
    const [deployer] = await ethers.getSigners();
    const config = configWith({ deployer: deployer.address, upgraders: [deployer.address] });

    expect(await config.hasUpgradePermission(deployer.address as Address)).to.equal(false);
  });
});
