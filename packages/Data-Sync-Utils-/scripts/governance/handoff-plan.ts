import {
  Contract,
  Interface,
  JsonRpcProvider,
  ZeroAddress,
} from 'ethers';
import { GOVERNANCE_ROLES, buildRoleHandoffPlan } from '../../utils/governance';
import { fail, parseGovernanceArguments, writeOrPrint } from './common';

const accessControlAbi = ['function hasRole(bytes32 role,address account) view returns (bool)'];
const accessControlInterface = new Interface([
  'function grantRole(bytes32 role,address account)',
  'function renounceRole(bytes32 role,address callerConfirmation)',
]);

async function main(): Promise<void> {
  const { config, outputPath, offline } = parseGovernanceArguments();
  const desired = buildRoleHandoffPlan(config);

  if (offline) {
    writeOrPrint({
      dryRun: true,
      offline: true,
      sendsTransactions: false,
      ordering: [
        'Submit grant-stage transactions using each listed actor',
        'Re-run governance validation against accepted on-chain state',
        'Only then submit renounce-stage transactions',
        'Re-run validation and archive the result',
      ],
      currentAcceptance: {
        factoryAccepted: false,
        timelockAccepted: false,
        note: 'offline mode skipped live hasRole checks',
      },
      renounceStageUnlockedNow: false,
      transactions: desired,
      skipped: [],
    }, outputPath);
    return;
  }

  const rpcUrl = process.env.GOVERNANCE_RPC_URL;
  if (!rpcUrl) {
    throw new Error('GOVERNANCE_RPC_URL is required for read-only planning (or pass --offline)');
  }
  const provider = new JsonRpcProvider(rpcUrl, config.chainId);
  const factory = new Contract(config.factory, accessControlAbi, provider);
  const timelock = new Contract(config.timelock, accessControlAbi, provider);

  const alreadySatisfied = async (data: string, contract: Contract): Promise<boolean> => {
    const parsed = accessControlInterface.parseTransaction({ data });
    if (!parsed) {
      throw new Error('Unexpected handoff calldata');
    }
    const role = String(parsed.args[0]);
    const account = String(parsed.args[1]);
    const present = Boolean(await contract.hasRole(role, account));
    return parsed.name === 'grantRole' ? present : !present;
  };

  const transactions = [];
  const skipped = [];
  for (const transaction of desired) {
    const contract = transaction.to === config.factory ? factory : timelock;
    if (await alreadySatisfied(transaction.data, contract)) {
      skipped.push({ description: transaction.description, reason: 'on-chain state already satisfies this step' });
    } else {
      transactions.push(transaction);
    }
  }

  const factoryAccepted = await Promise.all([
    factory.hasRole(GOVERNANCE_ROLES.defaultAdmin, config.timelock),
    factory.hasRole(GOVERNANCE_ROLES.factoryAdmin, config.timelock),
    factory.hasRole(GOVERNANCE_ROLES.factoryUpgrader, config.timelock),
  ]).then(results => results.every(Boolean));
  const timelockAccepted = await Promise.all([
    timelock.hasRole(GOVERNANCE_ROLES.defaultAdmin, config.timelock),
    timelock.hasRole(GOVERNANCE_ROLES.proposer, config.safe),
    timelock.hasRole(GOVERNANCE_ROLES.canceller, config.safe),
    ...config.executors.map(executor => timelock.hasRole(GOVERNANCE_ROLES.executor, executor)),
    ...(config.allowOpenExecutor
      ? []
      : [timelock.hasRole(GOVERNANCE_ROLES.executor, ZeroAddress).then((open: boolean) => !open)]),
  ]).then(results => results.every(Boolean));

  writeOrPrint({
    dryRun: true,
    sendsTransactions: false,
    ordering: [
      'Submit grant-stage transactions using each listed actor',
      'Re-run governance validation against accepted on-chain state',
      'Only then submit renounce-stage transactions',
      'Re-run validation and archive the result',
    ],
    currentAcceptance: { factoryAccepted, timelockAccepted },
    renounceStageUnlockedNow: factoryAccepted && timelockAccepted,
    transactions,
    skipped,
  }, outputPath);
}

main().catch(fail);
