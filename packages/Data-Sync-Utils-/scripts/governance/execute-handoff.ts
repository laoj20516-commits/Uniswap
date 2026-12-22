import minimist from 'minimist';
import { ethers } from 'hardhat';
import { Contract, ZeroAddress } from 'ethers';
import {
  GOVERNANCE_ROLES,
  buildRoleHandoffPlan,
  loadGovernanceConfig,
} from '../../utils/governance';
import { fail } from './common';
import { assertHardhatSignerWriteAllowed } from '../safety/hardhat-write-policy';

const accessControlAbi = [
  'function hasRole(bytes32 role,address account) view returns (bool)',
];

async function acceptanceReady(
  factory: Contract,
  timelock: Contract,
  config: ReturnType<typeof loadGovernanceConfig>
): Promise<boolean> {
  const results = await Promise.all([
    factory.hasRole(GOVERNANCE_ROLES.defaultAdmin, config.timelock),
    factory.hasRole(GOVERNANCE_ROLES.factoryAdmin, config.timelock),
    factory.hasRole(GOVERNANCE_ROLES.factoryUpgrader, config.timelock),
    timelock.hasRole(GOVERNANCE_ROLES.defaultAdmin, config.timelock),
    timelock.hasRole(GOVERNANCE_ROLES.proposer, config.safe),
    timelock.hasRole(GOVERNANCE_ROLES.canceller, config.safe),
    ...config.executors.map(executor =>
      timelock.hasRole(GOVERNANCE_ROLES.executor, executor)),
  ]);
  if (!config.allowOpenExecutor &&
      await timelock.hasRole(GOVERNANCE_ROLES.executor, ZeroAddress)) {
    return false;
  }
  return results.every(Boolean);
}

async function main(): Promise<void> {
  const args = minimist(process.argv.slice(2), {
    string: ['config', 'stage'],
  });
  const configPath =
    typeof args.config === 'string' ? args.config : process.env.GOVERNANCE_CONFIG;
  const stage =
    args.stage === 'grant' || args.stage === 'renounce'
      ? args.stage
      : process.env.HANDOFF_STAGE;
  if (!configPath || (stage !== 'grant' && stage !== 'renounce')) {
    throw new Error(
      'GOVERNANCE_CONFIG and HANDOFF_STAGE=grant|renounce are required'
    );
  }
  if (stage === 'renounce' && process.env.ALLOW_DEPLOYER_RENOUNCE?.trim() !== 'true') {
    throw new Error(
      'HANDOFF_STAGE=renounce is irreversible; set ALLOW_DEPLOYER_RENOUNCE=true for this session after acceptance'
    );
  }
  const config = loadGovernanceConfig(configPath);
  if (config.chainId !== 11155111) {
    throw new Error('Governance config must target Sepolia chainId 11155111');
  }
  const provider = ethers.provider;
  if ((await provider.getNetwork()).chainId !== 11155111n) {
    throw new Error('RPC is not connected to Sepolia');
  }
  const [signer] = await ethers.getSigners();
  if (!signer) {
    throw new Error('Hardhat network has no configured signer');
  }
  const signerAddress = (await signer.getAddress()).toLowerCase();
  const factory = new Contract(config.factory, accessControlAbi, provider);
  const timelock = new Contract(config.timelock, accessControlAbi, provider);

  if (stage === 'renounce' &&
      !(await acceptanceReady(factory, timelock, config))) {
    throw new Error('Renunciation is locked until all grants pass on-chain acceptance validation');
  }

  const transactions = buildRoleHandoffPlan(config)
    .filter(transaction => transaction.stage === stage);
  const wrongActor = transactions.find(transaction =>
    transaction.actor.toLowerCase() !== signerAddress);
  if (wrongActor) {
    throw new Error(
      `Step "${wrongActor.description}" requires actor ${wrongActor.actor}; no transaction was sent`
    );
  }
  for (const transaction of transactions) {
    await assertHardhatSignerWriteAllowed(
      `Governance handoff: ${transaction.description}`,
      signer
    );
    const response = await signer.sendTransaction({
      to: transaction.to,
      value: transaction.value,
      data: transaction.data,
    });
    const receipt = await response.wait();
    if (!receipt || receipt.status !== 1) {
      throw new Error(`Transaction failed: ${response.hash}`);
    }
    console.log(`${transaction.description}: ${response.hash}`);
  }

  if (stage === 'grant' &&
      !(await acceptanceReady(factory, timelock, config))) {
    throw new Error('Grant transactions mined but acceptance validation failed; renunciation remains locked');
  }
}

main().catch(fail);
