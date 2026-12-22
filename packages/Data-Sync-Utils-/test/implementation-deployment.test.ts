import { expect } from 'chai';
import fs from 'fs';
import os from 'os';
import path from 'path';
import hre from 'hardhat';
import { getAddress, keccak256, parseGwei } from 'viem';
import { CANONICAL_PERMIT2_ADDRESS } from '../scripts/address-config';
import {
  assertFeesWithinCaps,
  assertImplementationIdentity,
  deployNodeImplementation,
  implementationEvidencePath,
  parseNodeImplementationName,
  transactionLimitsFromEnv,
} from '../scripts/ops/implementation-deployment';

describe('implementation-deployment', function () {
  describe('parseNodeImplementationName', function () {
    it('should accept the two SyncEngine generations', function () {
      expect(parseNodeImplementationName('SyncEngineV2')).to.equal('SyncEngineV2');
      expect(parseNodeImplementationName(' SyncEngineV3 ')).to.equal('SyncEngineV3');
    });

    it('should reject anything else, including an unset value', function () {
      for (const raw of [undefined, '', 'DataNode', 'EmptyLogic', 'syncenginev3']) {
        expect(() => parseNodeImplementationName(raw)).to.throw(/IMPLEMENTATION must be/);
      }
    });
  });

  describe('transactionLimitsFromEnv', function () {
    const valid = {
      CONFIRMATIONS: '5',
      MAX_FEE_PER_GAS_GWEI: '10',
      MAX_PRIORITY_FEE_PER_GAS_GWEI: '1',
    };

    it('should need no fee caps on local networks', function () {
      expect(transactionLimitsFromEnv('hardhat', {})).to.deep.equal({ confirmations: 1 });
      expect(transactionLimitsFromEnv('localhost', {})).to.deep.equal({ confirmations: 1 });
    });

    it('should parse confirmations and gwei caps on public networks', function () {
      expect(transactionLimitsFromEnv('sepolia', valid)).to.deep.equal({
        confirmations: 5,
        maxFeePerGas: parseGwei('10'),
        maxPriorityFeePerGas: parseGwei('1'),
      });
    });

    it('should refuse missing or malformed public-network limits', function () {
      expect(() => transactionLimitsFromEnv('sepolia', { ...valid, CONFIRMATIONS: undefined }))
        .to.throw(/CONFIRMATIONS/);
      expect(() => transactionLimitsFromEnv('sepolia', { ...valid, CONFIRMATIONS: '0' }))
        .to.throw(/CONFIRMATIONS/);
      expect(() => transactionLimitsFromEnv('sepolia', { ...valid, MAX_FEE_PER_GAS_GWEI: 'ten' }))
        .to.throw(/MAX_FEE_PER_GAS_GWEI/);
      expect(() => transactionLimitsFromEnv('sepolia', { ...valid, MAX_PRIORITY_FEE_PER_GAS_GWEI: '0' }))
        .to.throw(/MAX_PRIORITY_FEE_PER_GAS_GWEI/);
      expect(() => transactionLimitsFromEnv('sepolia', { ...valid, MAX_PRIORITY_FEE_PER_GAS_GWEI: '11' }))
        .to.throw(/must not exceed/);
    });
  });

  describe('assertFeesWithinCaps', function () {
    const limits = { confirmations: 1, maxFeePerGas: 10n, maxPriorityFeePerGas: 2n };

    it('should pass when the network fees are at or below the caps', function () {
      expect(() => assertFeesWithinCaps({ maxFeePerGas: 10n, maxPriorityFeePerGas: 2n }, limits))
        .not.to.throw();
    });

    it('should refuse when either network fee exceeds its cap', function () {
      expect(() => assertFeesWithinCaps({ maxFeePerGas: 11n, maxPriorityFeePerGas: 1n }, limits))
        .to.throw(/maxFeePerGas/);
      expect(() => assertFeesWithinCaps({ maxFeePerGas: 5n, maxPriorityFeePerGas: 3n }, limits))
        .to.throw(/maxPriorityFeePerGas/);
    });
  });

  describe('assertImplementationIdentity', function () {
    it('should return the registry version of the requested generation', function () {
      expect(assertImplementationIdentity('SyncEngineV3', {
        versionString: 'SyncEngine v3.0',
        reinitializerVersion: 3n,
      })).to.equal(3n);
    });

    it('should refuse bytecode that identifies as another generation', function () {
      expect(() => assertImplementationIdentity('SyncEngineV3', {
        versionString: 'SyncEngine v2.3 with Permit2',
        reinitializerVersion: 2n,
      })).to.throw(/expected 3/);
    });
  });

  describe('deployNodeImplementation (hardhat network)', function () {
    let resultsRoot: string;

    beforeEach(function () {
      resultsRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'impl-deploy-'));
    });

    afterEach(function () {
      fs.rmSync(resultsRoot, { recursive: true, force: true });
    });

    for (const [name, registryVersion] of [['SyncEngineV2', '2'], ['SyncEngineV3', '3']] as const) {
      it(`should deploy ${name} and record evidence that matches the chain`, async function () {
        const now = new Date('2026-10-09T06:00:00.000Z');
        const hashes: string[] = [];
        const { evidence, evidencePath } = await deployNodeImplementation(hre, {
          name,
          limits: { confirmations: 1 },
          resultsRoot,
          now: () => now,
          onHash: hash => hashes.push(hash),
        });

        const publicClient = await hre.viem.getPublicClient();
        const [walletClient] = await hre.viem.getWalletClients();
        const code = await publicClient.getCode({ address: evidence.address });
        expect(evidence.codeHash).to.equal(keccak256(code ?? '0x'));
        expect(evidence.registryVersion).to.equal(registryVersion);
        expect(evidence.permit2).to.equal(CANONICAL_PERMIT2_ADDRESS);
        expect(evidence.deployer).to.equal(getAddress(walletClient?.account.address ?? '0x'));
        expect(evidence.constructorArguments).to.deep.equal(['0x0000000000000000000000000000000000000000']);
        expect(evidence.compiler.solcLongVersion).to.match(/^0\.8\.26\+/);
        expect(hashes).to.deep.equal([evidence.transactionHash]);

        expect(evidencePath).to.equal(implementationEvidencePath(resultsRoot, 'hardhat', name, now));
        expect(JSON.parse(fs.readFileSync(evidencePath, 'utf8'))).to.deep.equal(evidence);
      });
    }

    it('should refuse before sending a transaction when the evidence file exists', async function () {
      const now = new Date('2026-10-09T06:00:00.000Z');
      await deployNodeImplementation(hre, {
        name: 'SyncEngineV3', limits: { confirmations: 1 }, resultsRoot, now: () => now,
      });
      const publicClient = await hre.viem.getPublicClient();
      const [walletClient] = await hre.viem.getWalletClients();
      if (!walletClient) throw new Error('hardhat network has no wallet client');
      const nonceBefore = await publicClient.getTransactionCount({ address: walletClient.account.address });

      let message = '';
      try {
        await deployNodeImplementation(hre, {
          name: 'SyncEngineV3', limits: { confirmations: 1 }, resultsRoot, now: () => now,
        });
      } catch (error: unknown) {
        message = error instanceof Error ? error.message : String(error);
      }

      expect(message).to.match(/Refusing to overwrite existing evidence file/);
      expect(await publicClient.getTransactionCount({ address: walletClient.account.address }))
        .to.equal(nonceBefore);
    });
  });
});
