import { Contract, ZeroAddress } from 'ethers';
import { ethers, network } from 'hardhat';
import {
  GOVERNANCE_ROLES,
  buildRoleHandoffPlan,
  buildTimelockPayloads,
} from '../../utils/governance';
import { fail, parseGovernanceArguments } from './common';

const accessControlAbi = [
  'function hasRole(bytes32 role,address account) view returns (bool)',
];

async function impersonated(address: string) {
  await network.provider.send('hardhat_impersonateAccount', [address]);
  await network.provider.send('hardhat_setBalance', [address, '0x56BC75E2D63100000']);
  return ethers.getSigner(address);
}

async function main(): Promise<void> {
  const hasOperation = process.argv.some(argument =>
    argument === '--operation' || argument.startsWith('--operation='));
  const { config, operation, simulate } = parseGovernanceArguments({
    requireOperation: hasOperation,
  });
  if (!simulate) {
    throw new Error('simulation is dry by default; pass --simulate to mutate only the ephemeral Hardhat network');
  }
  if (network.name !== 'hardhat') {
    throw new Error('simulation refuses to send on non-Hardhat networks (use a Hardhat in-memory fork)');
  }

  const factory = new Contract(config.factory, accessControlAbi, ethers.provider);
  const timelock = new Contract(config.timelock, accessControlAbi, ethers.provider);
  const plan = buildRoleHandoffPlan(config);
  const grants = plan.filter(transaction => transaction.stage === 'grant');
  const renounces = plan.filter(transaction => transaction.stage === 'renounce');

  for (const transaction of grants) {
    const signer = await impersonated(transaction.actor);
    const tx = await signer.sendTransaction({ to: transaction.to, value: transaction.value, data: transaction.data });
    await tx.wait();
  }

  const acceptance = await Promise.all([
    timelock.hasRole(GOVERNANCE_ROLES.defaultAdmin, config.timelock),
    timelock.hasRole(GOVERNANCE_ROLES.proposer, config.safe),
    timelock.hasRole(GOVERNANCE_ROLES.canceller, config.safe),
    ...config.executors.map(executor => timelock.hasRole(GOVERNANCE_ROLES.executor, executor)),
    factory.hasRole(GOVERNANCE_ROLES.defaultAdmin, config.timelock),
    factory.hasRole(GOVERNANCE_ROLES.factoryAdmin, config.timelock),
    factory.hasRole(GOVERNANCE_ROLES.factoryUpgrader, config.timelock),
  ]);
  const openExecutor = Boolean(await timelock.hasRole(GOVERNANCE_ROLES.executor, ZeroAddress));
  if (!acceptance.every(Boolean) || (!config.allowOpenExecutor && openExecutor)) {
    throw new Error('acceptance validation failed; deployer renunciations were not simulated');
  }

  for (const transaction of renounces) {
    const signer = await impersonated(transaction.actor);
    const tx = await signer.sendTransaction({ to: transaction.to, value: transaction.value, data: transaction.data });
    await tx.wait();
  }

  let operationId: string | undefined;
  if (operation) {
    const payloads = buildTimelockPayloads(operation);
    const safe = await impersonated(config.safe);
    await (await safe.sendTransaction({ to: config.timelock, data: payloads.schedule })).wait();
    await network.provider.send('evm_increaseTime', [Number(operation.delay)]);
    await network.provider.send('evm_mine');
    const explicitExecutor = config.executors.find(executor => executor !== ZeroAddress);
    const executor = explicitExecutor ? await impersonated(explicitExecutor) : (await ethers.getSigners())[0];
    await (await executor.sendTransaction({
      to: config.timelock,
      value: operation.value,
      data: payloads.execute,
    })).wait();
    operationId = payloads.operationId;
  }

  console.log(JSON.stringify({
    simulated: true,
    network: network.name,
    roleHandoff: 'accepted before renunciations',
    operationId,
  }, null, 2));
}

main().catch(fail);
