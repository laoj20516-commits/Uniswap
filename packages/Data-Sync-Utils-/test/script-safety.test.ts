import { expect } from 'chai';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  assertLocalWriteOnly,
  assertWriteAllowed,
  LOCAL_CHAIN_ID,
  SEPOLIA_CHAIN_ID,
} from '../scripts/safety/write-policy';
import { redactSensitiveValues } from '../scripts/safety/redact';
import {
  SerialTransactionExecutor,
  SubmittedTransactionUnresolvedError,
  submitOnceAndWait,
} from '../scripts/safety/transaction-executor';
import {
  processSync,
  type ProcessConfig,
  type ProcessOperations,
} from '../scripts/processSync';
import { submitViemWrite } from '../scripts/safety/hardhat-write-policy';
import {
  ExistingUnresolvedTransactionError,
  TransactionJournal,
} from '../scripts/safety/transaction-journal';

const SIGNER = '0x0000000000000000000000000000000000001234';

describe('script write safety', function () {
  it('allows local writes and confirmed Sepolia writes', function () {
    expect(assertWriteAllowed({
      action: 'test',
      networkName: 'localhost',
      chainId: LOCAL_CHAIN_ID,
      signerAddress: SIGNER,
    }).networkName).to.equal('localhost');

    expect(assertWriteAllowed({
      action: 'test',
      networkName: 'sepolia',
      chainId: SEPOLIA_CHAIN_ID,
      signerAddress: SIGNER,
      confirmation: 'sepolia',
    }).networkName).to.equal('sepolia');
  });

  it('blocks mainnet, mismatched chains, and unconfirmed Sepolia', function () {
    expect(() => assertWriteAllowed({
      action: 'test',
      networkName: 'mainnet',
      chainId: 1,
      signerAddress: SIGNER,
      confirmation: 'mainnet',
    })).to.throw('public writes are restricted to Sepolia');

    expect(() => assertWriteAllowed({
      action: 'test',
      networkName: 'sepolia',
      chainId: SEPOLIA_CHAIN_ID,
      signerAddress: SIGNER,
    })).to.throw('PUBLIC_NETWORK_CONFIRM=sepolia');

    expect(() => assertWriteAllowed({
      action: 'test',
      networkName: 'localhost',
      chainId: SEPOLIA_CHAIN_ID,
      signerAddress: SIGNER,
    })).to.throw('public writes are restricted to Sepolia');
  });

  it('keeps test-only scripts local', function () {
    expect(() => assertLocalWriteOnly({
      action: 'simulation',
      networkName: 'sepolia',
      chainId: SEPOLIA_CHAIN_ID,
      signerAddress: SIGNER,
      confirmation: 'sepolia',
    })).to.throw(`restricted to local chain ${LOCAL_CHAIN_ID}`);
  });

  it('redacts nested signer material', function () {
    expect(redactSensitiveValues({
      mode: 'upgrade',
      privateKey: '0xsecret',
      nested: { NODE_KEY: 'another-secret', count: 2 },
    })).to.deep.equal({
      mode: 'upgrade',
      privateKey: '[REDACTED]',
      nested: { NODE_KEY: '[REDACTED]', count: 2 },
    });
  });

  it('serializes transaction operations', async function () {
    const executor = new SerialTransactionExecutor();
    const order: string[] = [];
    let active = 0;
    let maxActive = 0;

    const operation = (name: string) => executor.run(async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      order.push(`start:${name}`);
      await new Promise(resolve => setTimeout(resolve, 5));
      order.push(`end:${name}`);
      active -= 1;
    });

    await Promise.all([operation('a'), operation('b'), operation('c')]);
    expect(maxActive).to.equal(1);
    expect(order).to.deep.equal([
      'start:a', 'end:a',
      'start:b', 'end:b',
      'start:c', 'end:c',
    ]);
  });

  it('submits once while retrying receipt observation', async function () {
    let submissions = 0;
    let receiptChecks = 0;
    const result = await submitOnceAndWait({
      submit: async () => {
        submissions += 1;
        return '0xabc';
      },
      waitForReceipt: async hash => {
        receiptChecks += 1;
        if (receiptChecks < 3) throw new Error('temporary receipt timeout');
        return { hash, status: 'success' };
      },
      receiptAttempts: 3,
      retryDelayMs: 1,
    });

    expect(submissions).to.equal(1);
    expect(receiptChecks).to.equal(3);
    expect(result.receipt.status).to.equal('success');
  });

  it('persists the submitted hash before receipt observation begins', async function () {
    const order: string[] = [];
    await submitOnceAndWait({
      submit: async () => {
        order.push('submitted');
        return '0xabc';
      },
      onHash: async () => {
        await new Promise(resolve => setTimeout(resolve, 5));
        order.push('persisted');
      },
      waitForReceipt: async () => {
        order.push('waited');
        return { status: 'success' };
      },
    });
    expect(order).to.deep.equal(['submitted', 'persisted', 'waited']);
  });

  it('preserves the submitted hash when receipt state remains unresolved', async function () {
    let thrown: unknown;
    try {
      await submitOnceAndWait({
        submit: async () => '0xdeadbeef',
        waitForReceipt: async () => {
          throw new Error('receipt unavailable');
        },
        receiptAttempts: 1,
      });
    } catch (error) {
      thrown = error;
    }

    expect(thrown).to.be.instanceOf(SubmittedTransactionUnresolvedError);
    if (!(thrown instanceof SubmittedTransactionUnresolvedError)) {
      throw new Error('expected unresolved transaction error');
    }
    expect(thrown.transactionHash).to.equal('0xdeadbeef');
  });

  it('binds authorization and receipt sender to the actual Viem account', async function () {
    const account = {
      address: '0x0000000000000000000000000000000000001000' as const,
    };
    let submittedAccount: typeof account | undefined;
    let chainReads = 0;
    const result = await submitViemWrite({
      action: 'Bound writer test',
      publicClient: {
        getChainId: async () => {
          chainReads += 1;
          return 31_337;
        },
        waitForTransactionReceipt: async () => ({
          from: account.address,
          status: 'success' as const,
        }),
      },
      walletClient: { account },
      submit: async actualAccount => {
        submittedAccount = actualAccount;
        return '0x1234';
      },
    });

    expect(submittedAccount).to.equal(account);
    expect(result.context.signerAddress).to.equal(account.address);
    expect(chainReads).to.equal(2);
  });

  it('rejects a missing or mismatched Viem writer', async function () {
    let submissions = 0;
    const publicClient = {
      getChainId: async () => 31_337,
      waitForTransactionReceipt: async () => ({
        from: '0x0000000000000000000000000000000000002000' as const,
      }),
    };

    let missingError: unknown;
    try {
      await submitViemWrite({
        action: 'Missing writer test',
        publicClient,
        walletClient: {},
        submit: async () => {
          submissions += 1;
          return '0x1234';
        },
      });
    } catch (error) {
      missingError = error;
    }
    expect(String(missingError)).to.include('requires a Viem wallet account');
    expect(submissions).to.equal(0);

    let mismatchError: unknown;
    try {
      await submitViemWrite({
        action: 'Mismatched writer test',
        publicClient,
        walletClient: {
          account: {
            address: '0x0000000000000000000000000000000000001000',
          },
        },
        submit: async () => {
          submissions += 1;
          return '0x1234';
        },
      });
    } catch (error) {
      mismatchError = error;
    }
    expect(String(mismatchError)).to.include('does not match validated signer');
    expect(submissions).to.equal(1);
  });

  it('persists unresolved operations and blocks duplicate submission', function () {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'tx-journal-test-'));
    const journalPath = path.join(directory, 'journal.json');
    try {
      const journal = new TransactionJournal(journalPath);
      journal.recordSubmitted({
        operationId: 'upgrade:node-1',
        action: 'Upgrade',
        networkName: 'sepolia',
        chainId: 11_155_111,
        signerAddress: '0x0000000000000000000000000000000000001000',
        hash: '0x1234',
        nonce: 7,
      });
      const restored = new TransactionJournal(journalPath);
      expect(restored.get('upgrade:node-1')?.hash).to.equal('0x1234');
      expect(() => restored.recordSubmitted({
        operationId: 'upgrade:node-1',
        action: 'Upgrade',
        networkName: 'sepolia',
        chainId: 11_155_111,
        signerAddress: '0x0000000000000000000000000000000000001000',
        hash: '0x5678',
      })).to.throw(ExistingUnresolvedTransactionError);

      restored.update('upgrade:node-1', 'replaced', {
        replacementHash: '0x9999',
      });
      expect(restored.listOpen()).to.have.length(1);
      restored.update('upgrade:node-1', 'cancelled');
      expect(restored.listOpen()).to.have.length(0);
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });

  for (const method of ['single', 'maintain', 'batch'] as const) {
    it(`dispatches PROCESS_METHOD=${method}`, async function () {
      const calls = { sync: 0, maintain: 0, batch: 0 };
      const operations: ProcessOperations = {
        calculate: async () => 10n,
        sync: async () => { calls.sync += 1; },
        syncWithPermit: async () => { throw new Error('unexpected permit call'); },
        maintain: async () => { calls.maintain += 1; },
        batch: async () => { calls.batch += 1; },
      };
      const config: ProcessConfig = {
        dataSource: '0x0000000000000000000000000000000000001000',
        targetEntities: [
          '0x0000000000000000000000000000000000002000',
          '0x0000000000000000000000000000000000003000',
        ],
        processMethod: method,
      };

      const results = await processSync(
        config,
        { log: () => undefined, error: () => undefined },
        operations
      );

      expect(results.every(result => result.success)).to.equal(true);
      expect(calls.sync).to.equal(method === 'single' ? 2 : 0);
      expect(calls.maintain).to.equal(method === 'maintain' ? 1 : 0);
      expect(calls.batch).to.equal(method === 'batch' ? 1 : 0);
    });
  }
});
