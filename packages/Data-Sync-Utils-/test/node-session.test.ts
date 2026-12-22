import { expect } from 'chai';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  assertResumeContextMatches,
  classifySessionFile,
  cleanNodeSessions,
  findNewestSession,
  listNodeSessions,
  parseNodeSession,
  SESSION_SCHEMA_VERSION,
} from '../scripts/sessions/node-session';

function writeJson(filePath: string, value: unknown): void {
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

describe('node session inventory', function () {
  let tempDir: string;

  beforeEach(function () {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'node-sessions-'));
  });

  afterEach(function () {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('parses schema v1 sessions and classifies open vs completed', function () {
    const openPath = path.join(tempDir, 'session-open.json');
    const completedPath = path.join(tempDir, 'session-done.json');
    const openSession = {
      schemaVersion: SESSION_SCHEMA_VERSION,
      sessionId: 'session-open',
      startTime: '2026-09-10T00:00:00.000Z',
      operator: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
      factoryAddress: '0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512',
      batchSize: 10,
      concurrency: 1,
      environment: 'development',
      chainId: 31337,
      forceMode: false,
      totalAddresses: 2,
      processedHashes: { aaa: true },
      pendingAddresses: ['0x70997970C51812dc3A010C7d01b50e0d17dc79C8'],
      results: {
        success: [{
          address: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
          node: '0xCafac3dD18aC6c6e92c921884f9E4176737C052c',
          hash: 'aaa',
          timestamp: '2026-09-10T00:00:01.000Z',
        }],
        failed: [],
      },
    };
    const completedSession = {
      ...openSession,
      sessionId: 'session-done',
      pendingAddresses: [],
      endTime: '2026-09-10T00:00:02.000Z',
      duration: '0分2秒',
    };
    writeJson(openPath, openSession);
    writeJson(completedPath, completedSession);

    expect(parseNodeSession(openSession).pendingAddresses).to.have.length(1);
    expect(classifySessionFile(openPath).classification).to.equal('open');
    expect(classifySessionFile(completedPath).classification).to.equal('completed');

    const inventory = listNodeSessions(tempDir);
    expect(inventory).to.have.length(2);
    expect(findNewestSession(inventory, 'open')?.sessionId).to.equal('session-open');
  });

  it('marks pre-schema files as legacy and refuses mismatched resume context', function () {
    const legacyPath = path.join(tempDir, 'session-legacy.json');
    writeJson(legacyPath, {
      sessionId: 'session-legacy',
      startTime: '2025-05-07T11:44:53.631Z',
      operator: '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266',
      factoryAddress: '0xe7f1725e7734ce288f8367e1bb143e90bb3f0512',
      batchSize: 10,
      concurrency: 1,
      environment: 'development',
      totalAddresses: 1,
      processedHashes: {},
      pendingAddresses: [],
      results: { success: [], failed: [] },
    });

    expect(classifySessionFile(legacyPath).classification).to.equal('legacy');
    expect(() => parseNodeSession(JSON.parse(fs.readFileSync(legacyPath, 'utf8')))).to.throw(
      /schemaVersion/
    );

    const valid = parseNodeSession({
      schemaVersion: SESSION_SCHEMA_VERSION,
      sessionId: 'session-valid',
      startTime: '2026-09-10T00:00:00.000Z',
      operator: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
      factoryAddress: '0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512',
      batchSize: 10,
      concurrency: 1,
      environment: 'development',
      chainId: 31337,
      forceMode: false,
      totalAddresses: 0,
      processedHashes: {},
      pendingAddresses: [],
      results: { success: [], failed: [] },
    });
    expect(() =>
      assertResumeContextMatches(valid, {
        chainId: 11155111,
        operator: valid.operator,
        factoryAddress: valid.factoryAddress,
        batchSize: 10,
        forceMode: false,
      })
    ).to.throw(/does not match/);
  });

  it('dry-runs and force-deletes selected classifications', function () {
    writeJson(path.join(tempDir, 'legacy.json'), {
      sessionId: 'legacy',
      pendingAddresses: [],
      results: { success: [], failed: [] },
    });
    writeJson(path.join(tempDir, 'done.json'), {
      schemaVersion: SESSION_SCHEMA_VERSION,
      sessionId: 'done',
      startTime: '2026-09-10T00:00:00.000Z',
      operator: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
      factoryAddress: '0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512',
      batchSize: 10,
      concurrency: 1,
      environment: 'development',
      chainId: 31337,
      forceMode: false,
      totalAddresses: 0,
      processedHashes: {},
      pendingAddresses: [],
      results: { success: [], failed: [] },
      endTime: '2026-09-10T00:00:01.000Z',
    });
    writeJson(path.join(tempDir, 'open.json'), {
      schemaVersion: SESSION_SCHEMA_VERSION,
      sessionId: 'open',
      startTime: '2026-09-10T00:01:00.000Z',
      operator: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
      factoryAddress: '0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512',
      batchSize: 10,
      concurrency: 1,
      environment: 'development',
      chainId: 31337,
      forceMode: false,
      totalAddresses: 1,
      processedHashes: {},
      pendingAddresses: ['0x70997970C51812dc3A010C7d01b50e0d17dc79C8'],
      results: { success: [], failed: [] },
    });

    const dry = cleanNodeSessions({
      sessionDir: tempDir,
      targets: ['legacy', 'completed'],
      dryRun: true,
    });
    expect(dry.deleted).to.have.members(['legacy.json', 'done.json']);
    expect(fs.existsSync(path.join(tempDir, 'legacy.json'))).to.equal(true);

    const removed = cleanNodeSessions({
      sessionDir: tempDir,
      targets: ['legacy', 'completed'],
      dryRun: false,
    });
    expect(removed.deleted).to.have.members(['legacy.json', 'done.json']);
    expect(fs.existsSync(path.join(tempDir, 'open.json'))).to.equal(true);
    expect(listNodeSessions(tempDir)).to.have.length(1);
  });
});
