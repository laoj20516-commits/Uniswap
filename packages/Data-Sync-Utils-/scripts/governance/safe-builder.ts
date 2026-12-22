import minimist from 'minimist';
import { Contract, JsonRpcProvider, ZeroAddress } from 'ethers';
import {
  GOVERNANCE_ROLES,
  buildRoleHandoffPlan,
  buildSafeTransactionBuilder,
  buildTimelockPayloads,
} from '../../utils/governance';
import { connectGovernanceRpc, fail, parseGovernanceArguments, writeOrPrint } from './common';
import { buildNodeSetOpsTransaction } from './node-set-ops';

async function main(): Promise<void> {
  const rawArgs = minimist(process.argv.slice(2), {
    string: ['kind', 'node', 'ops'],
    default: { kind: 'schedule' },
  });
  const kind = String(rawArgs.kind);
  const needsOperation =
    kind === 'schedule' || kind === 'execute' || kind === 'cancel';
  const { config, operation, outputPath } = parseGovernanceArguments({ requireOperation: needsOperation });

  let name: string;
  let transactions;
  if (kind === 'schedule' || kind === 'execute' || kind === 'cancel') {
    if (!operation) {
      throw new Error(`${kind} Safe bundle requires an operation`);
    }
    const payloads = buildTimelockPayloads(operation);
    if (kind === 'execute' && !config.executors.includes(config.safe) && !config.executors.includes(ZeroAddress)) {
      throw new Error('Safe is not an allowlisted executor; build execution for the configured executor instead');
    }
    name = `Governance ${kind}`;
    const data =
      kind === 'schedule'
        ? payloads.schedule
        : kind === 'execute'
          ? payloads.execute
          : payloads.cancel;
    transactions = [{
      actor: config.safe,
      to: config.timelock,
      value: kind === 'execute' ? operation.value : '0',
      data,
    }];
  } else if (kind === 'handoff-grants' || kind === 'handoff-renounces') {
    const stage = kind === 'handoff-grants' ? 'grant' : 'renounce';
    if (stage === 'renounce') {
      const rpcUrl = process.env.GOVERNANCE_RPC_URL;
      if (!rpcUrl) {
        throw new Error(
          'GOVERNANCE_RPC_URL is required to unlock a renounce bundle'
        );
      }
      const provider = new JsonRpcProvider(rpcUrl, config.chainId);
      const abi = ['function hasRole(bytes32 role,address account) view returns (bool)'];
      const timelock = new Contract(config.timelock, abi, provider);
      const factory = new Contract(config.factory, abi, provider);
      const accepted = await Promise.all([
        timelock.hasRole(GOVERNANCE_ROLES.defaultAdmin, config.timelock),
        timelock.hasRole(GOVERNANCE_ROLES.proposer, config.safe),
        timelock.hasRole(GOVERNANCE_ROLES.canceller, config.safe),
        ...config.executors.map(executor => timelock.hasRole(GOVERNANCE_ROLES.executor, executor)),
        factory.hasRole(GOVERNANCE_ROLES.defaultAdmin, config.timelock),
        factory.hasRole(GOVERNANCE_ROLES.factoryAdmin, config.timelock),
        factory.hasRole(GOVERNANCE_ROLES.factoryUpgrader, config.timelock),
      ]);
      const unexpectedlyOpen = !config.allowOpenExecutor
        && Boolean(await timelock.hasRole(GOVERNANCE_ROLES.executor, ZeroAddress));
      if (!accepted.every(Boolean) || unexpectedlyOpen) {
        throw new Error('renounce bundle is locked until every role grant and acceptance check passes on-chain');
      }
    }
    name = `Governance ${kind}`;
    transactions = buildRoleHandoffPlan(config)
      .filter(transaction => transaction.stage === stage && transaction.actor === config.safe);
    if (transactions.length === 0) {
      throw new Error(`No ${stage} transactions in this plan are callable by the Safe`);
    }
  } else if (kind === 'node-set-ops') {
    const { to, data, method, currentOps, newOps, implementation } = await buildNodeSetOpsTransaction(
      config,
      await connectGovernanceRpc(config),
      rawArgs.node,
      rawArgs.ops
    );
    console.error(
      `node-set-ops: ${to} ${method}(${newOps}); current ops ${currentOps}; ` +
        `implementation ${implementation}; simulated from Safe ${config.safe}`
    );
    name = 'Node set ops';
    transactions = [{ actor: config.safe, to, value: '0', data }];
  } else {
    throw new Error(
      'kind must be schedule, execute, cancel, handoff-grants, handoff-renounces, or node-set-ops'
    );
  }

  writeOrPrint(buildSafeTransactionBuilder(config, name, transactions), outputPath);
}

main().catch(fail);
