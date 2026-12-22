import { expect } from 'chai';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { BaseError } from 'viem';
import { DeploymentLoggerImpl, describeError, performSecurityCheck } from '../scripts/deploy';
import { logger } from '../scripts/logger';

type StructuredLevel = 'info' | 'warn' | 'error' | 'success' | 'debug';
const LEVELS: StructuredLevel[] = ['info', 'warn', 'error', 'success', 'debug'];

describe('deploy.ts logging', function () {
  let workDir: string;
  let structuredCalls: string[];
  const originals = Object.fromEntries(
    LEVELS.map(level => [level, logger[level]])
  ) as Record<StructuredLevel, typeof logger.info>;

  beforeEach(function () {
    workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy-logging-'));
    structuredCalls = [];
    for (const level of LEVELS) {
      logger[level] = (message: string) => {
        structuredCalls.push(`${level}:${message}`);
      };
    }
  });

  afterEach(function () {
    for (const level of LEVELS) {
      logger[level] = originals[level];
    }
    fs.rmSync(workDir, { recursive: true, force: true });
  });

  it('should write each message to the structured log exactly once', function () {
    const deploymentLogger = new DeploymentLoggerImpl(
      'test',
      path.join(workDir, 'ops.log')
    );

    deploymentLogger.info('started');
    deploymentLogger.success('checked');
    deploymentLogger.warn('careful');
    deploymentLogger.error('failed');

    expect(structuredCalls).to.deep.equal([
      'info:started',
      'success:checked',
      'warn:careful',
      'error:failed',
    ]);
  });

  it('should summarize viem errors without request arguments', function () {
    const error = new BaseError('Missing or invalid parameters.', {
      details: 'contract creation code storage out of gas',
      metaMessages: ['Request Arguments:', '  data: 0x6080604052'],
    });

    expect(describeError(error)).to.equal(
      'Missing or invalid parameters. (contract creation code storage out of gas)'
    );
  });

  it('should return the message for plain errors and stringify other values', function () {
    expect(describeError(new Error('余额不足'))).to.equal('余额不足');
    expect(describeError('boom')).to.equal('boom');
  });

  describe('performSecurityCheck', function () {
    const originalNodeEnv = process.env.NODE_ENV;

    beforeEach(function () {
      process.env.NODE_ENV = 'production';
    });

    afterEach(function () {
      process.env.NODE_ENV = originalNodeEnv;
    });

    it('should reject with every failed check when the security check fails', async function () {
      const deploymentLogger = new DeploymentLoggerImpl('test', path.join(workDir, 'ops.log'));
      const failures = ['公开网络 sepolia 未设置 PUBLIC_NETWORK_CONFIRM=sepolia', '未找到内部安全评估'];

      let rejection: unknown;
      try {
        await performSecurityCheck(deploymentLogger, async () => ({ passed: false, failures }));
      } catch (error) {
        rejection = error;
      }

      expect(describeError(rejection)).to.equal(`安全检查未通过: ${failures.join('; ')}`);
      expect(structuredCalls.filter(call => call.startsWith('success:'))).to.deep.equal([]);
    });

    it('should log success when the security check passes', async function () {
      const deploymentLogger = new DeploymentLoggerImpl('test', path.join(workDir, 'ops.log'));

      await performSecurityCheck(deploymentLogger, async () => ({ passed: true, failures: [] }));

      expect(structuredCalls).to.deep.equal(['success:✅ 安全检查通过']);
    });
  });
});
