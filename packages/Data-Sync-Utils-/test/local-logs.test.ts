import { expect } from 'chai';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  classifyLogFileName,
  cleanLocalLogs,
  isBrokenSecureLogName,
  listLocalLogs,
} from '../scripts/logs/local-logs';
import { getLogger } from '../utils/logger';

describe('local ops logs inventory', function () {
  let tempDir: string;

  beforeEach(function () {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'local-logs-'));
  });

  afterEach(function () {
    fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  it('classifies broken secure template names and empty deployment logs', function () {
    expect(isBrokenSecureLogName('secure_${Date.now().toString(36)}')).to.equal(true);
    expect(classifyLogFileName('secure_${Date.now().toString(36)}').classification)
      .to.equal('secure-broken');
    expect(classifyLogFileName('deployment-2026-09-10T08-03-39.214Z.log').classification)
      .to.equal('deployment');
    expect(classifyLogFileName('upgrade-all-nodes-2026-09-10T07-54-27.737Z.log').classification)
      .to.equal('upgrade');
    expect(classifyLogFileName('obfuscation-1788951310472.json').classification)
      .to.equal('obfuscation');
    expect(classifyLogFileName('app.log').classification).to.equal('app');

    const emptyPath = path.join(tempDir, 'deployment-empty.log');
    fs.writeFileSync(emptyPath, '');
    fs.writeFileSync(
      path.join(tempDir, 'secure_${Date.now().toString(36)}'),
      'noise\n'
    );
    fs.writeFileSync(path.join(tempDir, 'obfuscation-1.json'), '{}\n');
    fs.writeFileSync(path.join(tempDir, 'upgrade-keep.log'), 'x\n');

    const inventory = listLocalLogs(tempDir);
    expect(inventory.some(item => item.empty)).to.equal(true);
    expect(inventory.some(item => item.classification === 'secure-broken')).to.equal(true);

    const dry = cleanLocalLogs({
      logsDir: tempDir,
      targets: ['empty', 'broken', 'obfuscation'],
      dryRun: true,
    });
    expect(dry.deleted).to.include('deployment-empty.log');
    expect(dry.deleted.some(name => name.includes('Date.now'))).to.equal(true);
    expect(fs.existsSync(emptyPath)).to.equal(true);

    const removed = cleanLocalLogs({
      logsDir: tempDir,
      targets: ['empty', 'broken', 'obfuscation'],
      dryRun: false,
    });
    expect(removed.deleted.length).to.be.greaterThanOrEqual(3);
    expect(fs.existsSync(path.join(tempDir, 'upgrade-keep.log'))).to.equal(true);
    expect(listLocalLogs(tempDir)).to.have.length(1);
  });

  it('does not create a deployment log file until the first write', function () {
    let resolvedPath = '';
    const logger = getLogger('lazy-test', {
      logDir: tempDir,
      onPathResolved: filePath => {
        resolvedPath = filePath;
      },
    });
    expect(resolvedPath).to.match(/deployment-.*\.log$/);
    expect(fs.existsSync(resolvedPath)).to.equal(false);
    logger.info('first line');
    expect(fs.existsSync(resolvedPath)).to.equal(true);
    expect(fs.readFileSync(resolvedPath, 'utf8')).to.include('first line');
  });
});
