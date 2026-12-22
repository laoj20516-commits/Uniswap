import { expect } from 'chai';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  assertNoExistingPublicDeployment,
  type RedeployGuardInput,
} from '../scripts/safety/redeploy-guard';

const FACTORY = '0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512';
const SEPOLIA = 11_155_111;

describe('assertNoExistingPublicDeployment', function () {
  let root: string;
  let legacyRecordPath: string;
  let manifestPath: string;
  let codeLookups: string[];

  beforeEach(function () {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'redeploy-guard-'));
    fs.mkdirSync(path.join(root, 'deployments', 'v3'), { recursive: true });
    legacyRecordPath = path.join(root, 'deployments', 'sepolia-deployment.json');
    manifestPath = path.join(root, 'deployments', 'v3', `${SEPOLIA}.json`);
    codeLookups = [];
  });

  afterEach(function () {
    fs.rmSync(root, { recursive: true, force: true });
  });

  function guardInput(overrides: Partial<RedeployGuardInput> = {}): RedeployGuardInput {
    return {
      networkName: 'sepolia',
      legacyRecordPath,
      manifestRootDirectory: root,
      getChainId: async () => SEPOLIA,
      getCode: async address => {
        codeLookups.push(address);
        return '0x6080';
      },
      now: () => new Date('2026-10-03T11:00:00.000Z'),
      ...overrides,
    };
  }

  function writeRecords(): void {
    fs.writeFileSync(legacyRecordPath, JSON.stringify({ spenderFactory: FACTORY.toLowerCase() }));
    fs.writeFileSync(manifestPath, JSON.stringify({ contracts: { factory: FACTORY } }));
  }

  it('should skip local networks without touching the RPC', async function () {
    const result = await assertNoExistingPublicDeployment(guardInput({
      networkName: 'localhost',
      getChainId: async () => { throw new Error('RPC must not be called'); },
    }));

    expect(result).to.deep.equal({ status: 'local' });
  });

  it('should allow a fresh public deployment when no record exists', async function () {
    const result = await assertNoExistingPublicDeployment(guardInput());

    expect(result).to.deep.equal({ status: 'fresh' });
    expect(codeLookups).to.deep.equal([]);
  });

  it('should refuse when the recorded Factory has code on chain', async function () {
    writeRecords();

    let message = '';
    try {
      await assertNoExistingPublicDeployment(guardInput());
    } catch (error: unknown) {
      message = error instanceof Error ? error.message : String(error);
    }

    expect(message).to.include('拒绝重新部署');
    expect(message).to.include(`Factory ${FACTORY} 链上有代码`);
    expect(message).to.include('ALLOW_REDEPLOY=sepolia');
    expect(codeLookups).to.deep.equal([FACTORY, FACTORY]);
    expect(fs.existsSync(path.join(root, 'deployments', 'archive'))).to.equal(false);
  });

  it('should refuse when only the v3 manifest exists and the Factory has no code', async function () {
    fs.writeFileSync(manifestPath, JSON.stringify({ contracts: { factory: FACTORY } }));

    let message = '';
    try {
      await assertNoExistingPublicDeployment(guardInput({ getCode: async () => '0x' }));
    } catch (error: unknown) {
      message = error instanceof Error ? error.message : String(error);
    }

    expect(message).to.include(`${manifestPath}: Factory ${FACTORY} 链上没有代码`);
  });

  it('should refuse when ALLOW_REDEPLOY names a different network', async function () {
    writeRecords();

    let message = '';
    try {
      await assertNoExistingPublicDeployment(guardInput({ allowRedeploy: 'true' }));
    } catch (error: unknown) {
      message = error instanceof Error ? error.message : String(error);
    }

    expect(message).to.include('拒绝重新部署');
  });

  it('should archive copies of both records when ALLOW_REDEPLOY matches the network', async function () {
    writeRecords();
    const legacyBefore = fs.readFileSync(legacyRecordPath, 'utf8');
    const manifestBefore = fs.readFileSync(manifestPath, 'utf8');

    const result = await assertNoExistingPublicDeployment(guardInput({ allowRedeploy: 'sepolia' }));

    const archiveDirectory = path.join(root, 'deployments', 'archive');
    expect(result).to.deep.equal({
      status: 'redeploy',
      archived: [
        path.join(archiveDirectory, 'sepolia-deployment.2026-10-03T11-00-00-000Z.json'),
        path.join(archiveDirectory, `v3-${SEPOLIA}.2026-10-03T11-00-00-000Z.json`),
      ],
    });
    if (result.status !== 'redeploy') throw new Error('unreachable');
    expect(fs.readFileSync(result.archived[0], 'utf8')).to.equal(legacyBefore);
    expect(fs.readFileSync(result.archived[1], 'utf8')).to.equal(manifestBefore);
    expect(fs.readFileSync(legacyRecordPath, 'utf8')).to.equal(legacyBefore);
  });

  it('should fail on a chainId that does not match the network name', async function () {
    let message = '';
    try {
      await assertNoExistingPublicDeployment(guardInput({ getChainId: async () => 31_337 }));
    } catch (error: unknown) {
      message = error instanceof Error ? error.message : String(error);
    }

    expect(message).to.include('chainId 31337，应为 11155111');
  });

  it('should fail on unreadable or address-less records instead of treating them as absent', async function () {
    fs.writeFileSync(legacyRecordPath, '{ not json');
    let parseMessage = '';
    try {
      await assertNoExistingPublicDeployment(guardInput());
    } catch (error: unknown) {
      parseMessage = error instanceof Error ? error.message : String(error);
    }

    fs.writeFileSync(legacyRecordPath, JSON.stringify({ spenderFactory: '' }));
    let addressMessage = '';
    try {
      await assertNoExistingPublicDeployment(guardInput());
    } catch (error: unknown) {
      addressMessage = error instanceof Error ? error.message : String(error);
    }

    expect(parseMessage).to.include('无法解析部署记录');
    expect(addressMessage).to.include('没有有效的 Factory 地址');
  });
});
