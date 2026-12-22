import { spawn, spawnSync, type ChildProcess } from 'child_process';
import fs from 'fs';
import http from 'http';
import net from 'net';
import path from 'path';
import {
  findNewestSession,
  listNodeSessions,
  loadNodeSession,
  SESSION_SCHEMA_VERSION,
} from './sessions/node-session';

const LOCAL_HOST = '127.0.0.1';
const LOCAL_PORT = 8545;
const LOCAL_CHAIN_ID = 31337;
const DEFAULT_OWNER = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266';
const HARDHAT_CLI = path.resolve(
  process.cwd(),
  'node_modules',
  'hardhat',
  'internal',
  'cli',
  'bootstrap.js'
);

interface DrillStep {
  name: string;
  status: 'completed' | 'failed';
  startedAt: string;
  completedAt: string;
  error?: string;
}

interface FixtureData {
  token: string;
  node: string;
  source: string;
  operator: string;
  amount: string;
}

interface ProcessResult {
  entity: string;
  amount: string;
  success: boolean;
}

interface DrillSummary {
  runId: string;
  status: 'completed' | 'failed';
  startedAt: string;
  completedAt: string;
  chainId: number;
  fixture?: FixtureData;
  synchronizedAmount?: string;
  createNodeSessionId?: string;
  steps: DrillStep[];
  error?: string;
}

function delay(milliseconds: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

export function isTcpPortInUse(
  port: number,
  host: string = LOCAL_HOST
): Promise<boolean> {
  return new Promise(resolve => {
    const socket = net.createConnection({ port, host });
    const finish = (inUse: boolean) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(inUse);
    };
    socket.setTimeout(500);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

function rpcChainId(
  port: number = LOCAL_PORT,
  host: string = LOCAL_HOST
): Promise<number> {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'eth_chainId',
      params: [],
    });
    const request = http.request(
      {
        host,
        port,
        method: 'POST',
        path: '/',
        headers: {
          'content-type': 'application/json',
          'content-length': Buffer.byteLength(payload),
        },
        timeout: 1_000,
      },
      response => {
        let raw = '';
        response.on('data', (chunk: string | Buffer) => {
          raw += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
        });
        response.on('end', () => {
          try {
            const body = JSON.parse(raw) as {
              result?: string;
              error?: unknown;
            };
            if (!body.result || body.error) {
              throw new Error(`Invalid JSON-RPC response: ${JSON.stringify(body)}`);
            }
            resolve(Number.parseInt(body.result, 16));
          } catch (error) {
            reject(error);
          }
        });
      }
    );
    request.once('timeout', () => request.destroy(new Error('RPC timeout')));
    request.once('error', reject);
    request.end(payload);
  });
}

export async function waitForLocalRpc(
  child?: ChildProcess,
  timeoutMs: number = 30_000,
  port: number = LOCAL_PORT
): Promise<number> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;
  while (Date.now() < deadline) {
    if (child?.exitCode !== null && child?.exitCode !== undefined) {
      throw new Error(`Hardhat node exited during startup with code ${child.exitCode}`);
    }
    try {
      return await rpcChainId(port);
    } catch (error) {
      lastError = error;
      await delay(250);
    }
  }
  const detail = lastError instanceof Error ? `: ${lastError.message}` : '';
  throw new Error(`Timed out waiting for local JSON-RPC${detail}`);
}

export function runChildCommand(
  executable: string,
  args: string[],
  options: {
    env?: NodeJS.ProcessEnv;
    stdio?: 'inherit' | 'ignore';
    detached?: boolean;
  } = {}
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, {
      cwd: process.cwd(),
      env: { ...process.env, ...options.env },
      stdio: options.stdio ?? 'inherit',
      detached: options.detached ?? false,
      windowsHide: true,
    });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (code === 0) {
        resolve();
      } else {
        reject(
          new Error(
            `${path.basename(executable)} ${args.join(' ')} failed with ${
              signal ? `signal ${signal}` : `exit code ${String(code)}`
            }`
          )
        );
      }
    });
  });
}

export async function stopManagedProcess(child: ChildProcess): Promise<void> {
  if (!child.pid || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    spawnSync(
      'taskkill',
      ['/pid', String(child.pid), '/T', '/F'],
      { stdio: 'ignore', windowsHide: true }
    );
  } else {
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {
      child.kill('SIGTERM');
    }
  }

  const deadline = Date.now() + 5_000;
  while (child.exitCode === null && Date.now() < deadline) {
    await delay(50);
  }
  if (child.exitCode === null && process.platform !== 'win32') {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      child.kill('SIGKILL');
    }
  }
}

function hardhatArgs(script: string): string[] {
  return [HARDHAT_CLI, 'run', script, '--network', 'localhost'];
}

async function runStep(
  steps: DrillStep[],
  name: string,
  operation: () => Promise<void>
): Promise<void> {
  const startedAt = new Date().toISOString();
  console.log(`\n[local:drill] ${name}`);
  try {
    await operation();
    steps.push({
      name,
      status: 'completed',
      startedAt,
      completedAt: new Date().toISOString(),
    });
  } catch (error) {
    steps.push({
      name,
      status: 'failed',
      startedAt,
      completedAt: new Date().toISOString(),
      error: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
}

function newestProcessResult(directory: string): ProcessResult[] {
  const candidates = fs.readdirSync(directory)
    .filter(file => /^process_.*\.json$/.test(file))
    .map(file => path.join(directory, file))
    .sort((left, right) => (
      fs.statSync(right).mtimeMs - fs.statSync(left).mtimeMs
    ));
  if (!candidates[0]) {
    throw new Error('processSync did not produce a result file');
  }
  return JSON.parse(fs.readFileSync(candidates[0], 'utf8')) as ProcessResult[];
}

function writeSummary(filePath: string, summary: DrillSummary): void {
  const temporaryPath = `${filePath}.tmp-${process.pid}`;
  fs.writeFileSync(temporaryPath, `${JSON.stringify(summary, null, 2)}\n`);
  fs.renameSync(temporaryPath, filePath);
}

export async function runLocalDrill(): Promise<void> {
  if (await isTcpPortInUse(LOCAL_PORT)) {
    throw new Error(
      `Port ${LOCAL_PORT} is already in use. Stop the existing service before running yarn local:drill.`
    );
  }
  if (!fs.existsSync(HARDHAT_CLI)) {
    throw new Error(`Hardhat CLI not found: ${HARDHAT_CLI}`);
  }

  const startedAt = new Date().toISOString();
  const runId = startedAt.replace(/[:.]/g, '-');
  const outputDirectory = path.join(
    process.cwd(),
    'results',
    'local-drill',
    runId
  );
  fs.mkdirSync(outputDirectory, { recursive: true });
  const fixtureFile = path.join(outputDirectory, 'fixture.json');
  const summaryFile = path.join(outputDirectory, 'summary.json');
  const nodeLogFile = path.join(outputDirectory, 'hardhat-node.log');
  const nodeLog = fs.openSync(nodeLogFile, 'a');
  const steps: DrillStep[] = [];
  let nodeProcess: ChildProcess | undefined;
  let fixture: FixtureData | undefined;
  let synchronizedAmount: string | undefined;
  let createNodeSessionId: string | undefined;
  let failure: unknown;

  try {
    nodeProcess = spawn(process.execPath, [HARDHAT_CLI, 'node'], {
      cwd: process.cwd(),
      env: process.env,
      detached: process.platform !== 'win32',
      stdio: ['ignore', nodeLog, nodeLog],
      windowsHide: true,
    });
    await runStep(steps, 'Start fresh Hardhat node', async () => {
      const chainId = await waitForLocalRpc(nodeProcess);
      if (chainId !== LOCAL_CHAIN_ID) {
        throw new Error(`Expected chain ${LOCAL_CHAIN_ID}, received ${chainId}`);
      }
    });
    await runStep(steps, 'Deploy local contracts', () =>
      runChildCommand(process.execPath, hardhatArgs('scripts/deploy.ts'))
    );
    const sessionsBeforeCreate = new Set(
      listNodeSessions().map(item => item.fileName)
    );
    await runStep(steps, 'Create local sync node', () =>
      runChildCommand(
        process.execPath,
        hardhatArgs('scripts/createNode.ts'),
        { env: { NODE_OWNER: DEFAULT_OWNER } }
      )
    );
    await runStep(steps, 'Validate createNode session artifact', async () => {
      const created = listNodeSessions().filter(
        item => !sessionsBeforeCreate.has(item.fileName)
      );
      const newest =
        findNewestSession(created) ??
        findNewestSession(listNodeSessions(), 'completed');
      if (!newest || !created.some(item => item.fileName === newest.fileName)) {
        throw new Error('createNode did not write a new session file under results/sessions');
      }
      if (newest.classification === 'legacy' || newest.classification === 'corrupt') {
        throw new Error(
          `Newest session is ${newest.classification}: ${newest.fileName}` +
            (newest.reason ? ` (${newest.reason})` : '')
        );
      }
      const session = loadNodeSession(newest.filePath);
      if (session.schemaVersion !== SESSION_SCHEMA_VERSION) {
        throw new Error(`Unexpected session schemaVersion: ${session.schemaVersion}`);
      }
      if (session.chainId !== LOCAL_CHAIN_ID) {
        throw new Error(
          `Session chainId ${session.chainId} does not match local drill chain ${LOCAL_CHAIN_ID}`
        );
      }
      if (session.operator.toLowerCase() !== DEFAULT_OWNER.toLowerCase()) {
        throw new Error(`Session operator mismatch: ${session.operator}`);
      }
      if (session.pendingAddresses.length !== 0) {
        throw new Error(
          `Expected completed session with no pending addresses, found ${session.pendingAddresses.length}`
        );
      }
      if (session.results.success.length < 1) {
        throw new Error('Session has no successful node deployments');
      }
      createNodeSessionId = session.sessionId;
    });
    await runStep(steps, 'Deploy implementation and batch upgrade', () =>
      runChildCommand(
        process.execPath,
        hardhatArgs('scripts/upgrade.ts'),
        { env: { MULTI: 'true', DEPLOY: 'true' } }
      )
    );
    await runStep(steps, 'Deploy local MockToken', () =>
      runChildCommand(
        process.execPath,
        hardhatArgs('scripts/deployMockToken.ts')
      )
    );
    await runStep(steps, 'Prepare local token balance and approval', async () => {
      await runChildCommand(
        process.execPath,
        hardhatArgs('scripts/setup-local-transfer.ts'),
        { env: { LOCAL_TRANSFER_FIXTURE_FILE: fixtureFile } }
      );
      fixture = JSON.parse(fs.readFileSync(fixtureFile, 'utf8')) as FixtureData;
    });
    await runStep(steps, 'Synchronize local asset', async () => {
      if (!fixture) throw new Error('Local transfer fixture is unavailable');
      await runChildCommand(
        process.execPath,
        hardhatArgs('scripts/processSync.ts'),
        {
          env: {
            PROCESS_METHOD: 'single',
            DATA_SOURCE: fixture.token,
            TARGET_ENTITIES: fixture.source,
            SAVE_RESULTS_DIR: outputDirectory,
          },
        }
      );
      const results = newestProcessResult(outputDirectory);
      if (
        results.length !== 1 ||
        !results[0].success ||
        results[0].amount !== fixture.amount
      ) {
        throw new Error(
          `Unexpected process result: ${JSON.stringify(results)}`
        );
      }
      synchronizedAmount = results[0].amount;
    });
    await runStep(steps, 'Verify upgraded local node', () =>
      runChildCommand(
        process.execPath,
        hardhatArgs('scripts/verify-nodes.ts')
      )
    );
  } catch (error) {
    failure = error;
  } finally {
    if (nodeProcess) {
      await stopManagedProcess(nodeProcess);
    }
    fs.closeSync(nodeLog);
    const summary: DrillSummary = {
      runId,
      status: failure ? 'failed' : 'completed',
      startedAt,
      completedAt: new Date().toISOString(),
      chainId: LOCAL_CHAIN_ID,
      fixture,
      synchronizedAmount,
      createNodeSessionId,
      steps,
      ...(failure
        ? { error: failure instanceof Error ? failure.message : String(failure) }
        : {}),
    };
    writeSummary(summaryFile, summary);
    console.log(`\n[local:drill] Summary: ${summaryFile}`);
  }

  if (failure) throw failure;
  console.log('[local:drill] Completed successfully');
}

if (require.main === module) {
  runLocalDrill().catch((error: unknown) => {
    console.error(
      `[local:drill] Failed: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
    process.exitCode = 1;
  });
}
