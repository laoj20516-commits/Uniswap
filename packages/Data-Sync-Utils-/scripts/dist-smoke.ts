import { assertWriteAllowed } from './safety/write-policy';
import { redactSensitiveValues } from './safety/redact';
import { SerialTransactionExecutor } from './safety/transaction-executor';

async function main(): Promise<void> {
  const context = assertWriteAllowed({
    action: 'Distribution smoke test',
    networkName: 'hardhat',
    chainId: 31_337,
    signerAddress: '0x0000000000000000000000000000000000000001',
  });
  const redacted = redactSensitiveValues({
    privateKey: 'not-a-real-key',
    chainId: context.chainId,
  }) as { privateKey: string; chainId: number };
  if (redacted.privateKey !== '[REDACTED]' || redacted.chainId !== 31_337) {
    throw new Error('Distribution redaction smoke test failed');
  }
  const executor = new SerialTransactionExecutor();
  const result = await executor.run(async () => 'ready');
  if (result !== 'ready') {
    throw new Error('Distribution transaction executor smoke test failed');
  }
  console.log('Standalone distribution smoke test passed');
}

if (require.main === module) {
  main().catch(error => {
    console.error(error);
    process.exit(1);
  });
}
