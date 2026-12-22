import { buildTimelockPayloads, hashOperation } from '../../utils/governance';
import { fail, parseGovernanceArguments, writeOrPrint } from './common';

async function main(): Promise<void> {
  const { config, operation, outputPath } = parseGovernanceArguments({ requireOperation: true });
  if (!operation) {
    throw new Error('Operation parsing failed');
  }
  const payloads = buildTimelockPayloads(operation);
  writeOrPrint({
    dryRun: true,
    sendsTransactions: false,
    timelock: config.timelock,
    operation,
    operationId: hashOperation(operation),
    schedule: {
      actor: config.safe,
      to: config.timelock,
      value: '0',
      data: payloads.schedule,
    },
    execute: {
      actor: config.executors,
      to: config.timelock,
      value: operation.value,
      data: payloads.execute,
      note: 'Execution is valid only after the operation is ready and must come from an allowlisted executor',
    },
  }, outputPath);
}

main().catch(fail);
