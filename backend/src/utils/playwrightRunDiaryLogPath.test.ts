import { afterEach, describe, expect, it, jest } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

describe('playwrightRunDiaryLogPath', () => {
  const savedEnv = {
    PLAYWRIGHT_E2E: process.env.PLAYWRIGHT_E2E,
    IS_E2E_TEST: process.env.IS_E2E_TEST,
    PLAYWRIGHT_RUN_DIR: process.env.PLAYWRIGHT_RUN_DIR,
  };

  afterEach(() => {
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
    jest.resetModules();
  });

  it('should return null outside Playwright E2E runtime', async () => {
    delete process.env.PLAYWRIGHT_E2E;
    delete process.env.IS_E2E_TEST;
    const { resolvePlaywrightRunDiaryBackendLogPath } = await import('./playwrightRunDiaryLogPath.js');
    expect(resolvePlaywrightRunDiaryBackendLogPath()).toBeNull();
  });

  it('should resolve backend.log under PLAYWRIGHT_RUN_DIR when Playwright E2E is active', async () => {
    const tmpRunDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-diary-'));
    process.env.PLAYWRIGHT_E2E = '1';
    process.env.PLAYWRIGHT_RUN_DIR = tmpRunDir;
    const { resolvePlaywrightRunDiaryBackendLogPath } = await import('./playwrightRunDiaryLogPath.js');
    const logPath = resolvePlaywrightRunDiaryBackendLogPath();
    expect(logPath).toBe(path.join(tmpRunDir, 'logs', 'backend.log'));
    expect(fs.existsSync(path.dirname(logPath!))).toBe(true);
    fs.rmSync(tmpRunDir, { recursive: true, force: true });
  });
});
