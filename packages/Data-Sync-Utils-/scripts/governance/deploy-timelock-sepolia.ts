import * as fs from 'fs';
import * as path from 'path';
import minimist from 'minimist';
import {
  Contract,
  ContractFactory,
  getCreateAddress,
  keccak256,
  parseUnits,
} from 'ethers';
import { ethers, network } from 'hardhat';
import timelockArtifact from '@openzeppelin/contracts/build/contracts/TimelockController.json';
import { GOVERNANCE_ROLES, loadGovernanceConfig } from '../../utils/governance';
import { assertCanonicalSafe } from '../../utils/governance-safe';
import { fail } from './common';

function assertSepoliaWrite(): void {
  if (network.name !== 'sepolia') {
    throw new Error('Timelock deployment is restricted to --network sepolia');
  }
  if (process.env.PUBLIC_NETWORK_CONFIRM !== 'sepolia') {
    throw new Error('Sepolia writes require PUBLIC_NETWORK_CONFIRM=sepolia');
  }
}

async function main(): Promise<void> {
  assertSepoliaWrite();
  const args = minimist(process.argv.slice(2), {
    string: ['config', 'out'],
  });
  const configPath =
    typeof args.config === 'string' ? args.config : process.env.GOVERNANCE_CONFIG;
  const evidencePath =
    typeof args.out === 'string' ? args.out : process.env.GOVERNANCE_EVIDENCE_OUT;
  if (!configPath || !evidencePath) {
    throw new Error(
      'GOVERNANCE_CONFIG and GOVERNANCE_EVIDENCE_OUT are required'
    );
  }
  const outputPath = path.resolve(evidencePath);
  if (fs.existsSync(outputPath)) {
    throw new Error(`Refusing to overwrite existing evidence file: ${outputPath}`);
  }
  const config = loadGovernanceConfig(path.resolve(configPath));
  if (config.chainId !== 11155111) {
    throw new Error('Governance config must target Sepolia chainId 11155111');
  }
  const connectedChainId = (await ethers.provider.getNetwork()).chainId;
  if (connectedChainId !== 11155111n) {
    throw new Error('Provider is not connected to Sepolia');
  }

  const safeCode = await ethers.provider.getCode(config.safe);
  if (safeCode === '0x') {
    throw new Error('Pre-deployment validation requires deployed Safe code');
  }
  if (config.safeCodeHash && keccak256(safeCode) !== config.safeCodeHash) {
    throw new Error('Safe runtime code hash does not match config');
  }
  const safeState = await assertCanonicalSafe(ethers.provider, config.safe);
  const owners = safeState.owners.map(owner => owner.toLowerCase()).sort();
  const threshold = Number(safeState.threshold);
  if (owners.length === 0 || threshold < 1 || threshold > owners.length) {
    throw new Error('Safe owners/threshold validation failed');
  }
  if (config.safeOwners &&
      JSON.stringify(owners) !== JSON.stringify(
        config.safeOwners.map(owner => owner.toLowerCase()).sort()
      )) {
    throw new Error('Safe owners do not match config');
  }
  if (config.safeThreshold !== undefined && threshold !== config.safeThreshold) {
    throw new Error('Safe threshold does not match config');
  }

  const [deployer] = await ethers.getSigners();
  if ((await deployer.getAddress()).toLowerCase() !== config.timelockAdmin.toLowerCase()) {
    throw new Error('Connected signer must match configured timelockAdmin');
  }
  const nonce = await ethers.provider.getTransactionCount(
    await deployer.getAddress(),
    'pending'
  );
  const predictedAddress = getCreateAddress({
    from: await deployer.getAddress(),
    nonce,
  });
  if (predictedAddress.toLowerCase() !== config.timelock.toLowerCase()) {
    throw new Error(
      `Next deployment address ${predictedAddress} does not match precommitted Timelock ${config.timelock}`
    );
  }
  const confirmations = Number(process.env.CONFIRMATIONS);
  const maxFeePerGas = parseUnits(
    process.env.MAX_FEE_PER_GAS_GWEI ?? '',
    'gwei'
  );
  const maxPriorityFeePerGas = parseUnits(
    process.env.MAX_PRIORITY_FEE_PER_GAS_GWEI ?? '',
    'gwei'
  );
  if (!Number.isSafeInteger(confirmations) || confirmations < 1) {
    throw new Error('CONFIRMATIONS must be a positive integer');
  }
  const currentFees = await ethers.provider.getFeeData();
  if ((currentFees.maxFeePerGas ?? 0n) > maxFeePerGas ||
      (currentFees.maxPriorityFeePerGas ?? 0n) > maxPriorityFeePerGas) {
    throw new Error('Current network fees exceed configured safety caps');
  }
  const factory = new ContractFactory(
    timelockArtifact.abi,
    timelockArtifact.bytecode,
    deployer
  );
  const timelock = await factory.deploy(
    config.minDelay,
    [config.safe],
    config.executors,
    config.timelockAdmin,
    { maxFeePerGas, maxPriorityFeePerGas }
  ) as Contract;
  const deploymentTransaction = timelock.deploymentTransaction();
  if (!deploymentTransaction) {
    throw new Error('Timelock deployment transaction is unavailable');
  }
  const receipt = await deploymentTransaction.wait(confirmations);
  if (!receipt || receipt.status !== 1 || !receipt.contractAddress) {
    throw new Error('Timelock deployment receipt failed validation');
  }
  const timelockAddress = await timelock.getAddress();
  if (timelockAddress.toLowerCase() !== config.timelock.toLowerCase()) {
    throw new Error(
      `Deployed Timelock ${timelockAddress} does not match precommitted config ${config.timelock}`
    );
  }
  const postCode = await ethers.provider.getCode(timelockAddress);
  const postChecks = {
    selfAdmin: await timelock.hasRole(GOVERNANCE_ROLES.defaultAdmin, timelockAddress),
    safeProposer: await timelock.hasRole(GOVERNANCE_ROLES.proposer, config.safe),
    safeCanceller: await timelock.hasRole(GOVERNANCE_ROLES.canceller, config.safe),
    executors: await Promise.all(config.executors.map(executor =>
      timelock.hasRole(GOVERNANCE_ROLES.executor, executor))),
    minDelay: String(await timelock.getMinDelay()),
  };
  if (!postChecks.selfAdmin || !postChecks.safeProposer ||
      !postChecks.safeCanceller || !postChecks.executors.every(Boolean) ||
      postChecks.minDelay !== String(config.minDelay)) {
    throw new Error('Timelock post-deployment validation failed');
  }
  if (config.timelockCodeHash && keccak256(postCode) !== config.timelockCodeHash) {
    throw new Error('Timelock runtime code hash does not match config');
  }

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, `${JSON.stringify({
    chainId: 11155111,
    address: timelockAddress,
    transactionHash: deploymentTransaction.hash,
    blockNumber: receipt.blockNumber,
    blockHash: receipt.blockHash,
    codeHash: keccak256(postCode),
    constructorArguments: [
      config.minDelay,
      [config.safe],
      config.executors,
      config.timelockAdmin,
    ],
    safeObservation: { owners, threshold, codeHash: keccak256(safeCode) },
    postChecks,
    capturedAt: new Date().toISOString(),
  }, null, 2)}\n`, { flag: 'wx' });
  console.log(`Timelock deployed and validated: ${timelockAddress}`);
}

main().catch(fail);
