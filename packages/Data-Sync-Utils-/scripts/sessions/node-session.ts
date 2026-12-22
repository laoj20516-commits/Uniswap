import fs from 'fs';
import path from 'path';

export const SESSION_SCHEMA_VERSION = 1 as const;
export const DEFAULT_SESSION_DIR = path.join(process.cwd(), 'results', 'sessions');

export interface SessionSuccess {
  address: string;
  node: string;
  hash: string;
  timestamp: string;
}

export interface SessionFailure {
  address: string;
  reason?: string;
  error?: string;
  hash?: string;
  timestamp?: string;
  phase?: string;
  txHash?: string;
  transactionHash?: string;
  transactionPhase?: string;
  node?: string;
  replacementReason?: string;
}

export interface NodeSessionState {
  schemaVersion: typeof SESSION_SCHEMA_VERSION;
  sessionId: string;
  startTime: string;
  operator: string;
  factoryAddress: string;
  batchSize: number;
  concurrency: number;
  environment: string;
  chainId: number;
  forceMode: boolean;
  totalAddresses: number;
  processedHashes: Record<string, boolean>;
  pendingAddresses: string[];
  results: {
    success: SessionSuccess[];
    failed: SessionFailure[];
  };
  endTime?: string;
  duration?: string;
}

export type SessionClassification =
  | 'open'
  | 'completed'
  | 'legacy'
  | 'corrupt';

export interface SessionInventoryItem {
  fileName: string;
  filePath: string;
  classification: SessionClassification;
  sessionId?: string;
  chainId?: number;
  factoryAddress?: string;
  operator?: string;
  pendingCount: number;
  successCount: number;
  failedCount: number;
  startTime?: string;
  endTime?: string;
  reason?: string;
}

export interface ResumeContext {
  chainId: number;
  operator: string;
  factoryAddress: string;
  batchSize: number;
  forceMode: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(item => typeof item === 'string');
}

export function getSessionDirectory(sessionDir: string = DEFAULT_SESSION_DIR): string {
  return path.resolve(sessionDir);
}

export function sessionFilePath(
  sessionIdOrFile: string,
  sessionDir: string = DEFAULT_SESSION_DIR
): string {
  const base = sessionIdOrFile.endsWith('.json')
    ? sessionIdOrFile
    : `${sessionIdOrFile}.json`;
  return path.join(getSessionDirectory(sessionDir), path.basename(base));
}

export function parseNodeSession(raw: unknown): NodeSessionState {
  if (!isRecord(raw)) {
    throw new Error('Session root must be an object');
  }
  if (raw.schemaVersion !== SESSION_SCHEMA_VERSION) {
    throw new Error(
      `Unsupported session schemaVersion: ${String(raw.schemaVersion)}`
    );
  }
  if (typeof raw.sessionId !== 'string' || raw.sessionId.length === 0) {
    throw new Error('sessionId is required');
  }
  if (typeof raw.startTime !== 'string') {
    throw new Error('startTime is required');
  }
  if (typeof raw.operator !== 'string') {
    throw new Error('operator is required');
  }
  if (typeof raw.factoryAddress !== 'string') {
    throw new Error('factoryAddress is required');
  }
  if (typeof raw.batchSize !== 'number') {
    throw new Error('batchSize is required');
  }
  if (typeof raw.concurrency !== 'number') {
    throw new Error('concurrency is required');
  }
  if (typeof raw.environment !== 'string') {
    throw new Error('environment is required');
  }
  if (typeof raw.chainId !== 'number') {
    throw new Error('chainId is required');
  }
  if (typeof raw.forceMode !== 'boolean') {
    throw new Error('forceMode is required');
  }
  if (typeof raw.totalAddresses !== 'number') {
    throw new Error('totalAddresses is required');
  }
  if (!isRecord(raw.processedHashes)) {
    throw new Error('processedHashes is required');
  }
  if (!isStringArray(raw.pendingAddresses)) {
    throw new Error('pendingAddresses must be a string array');
  }
  if (!isRecord(raw.results) || !Array.isArray(raw.results.success) || !Array.isArray(raw.results.failed)) {
    throw new Error('results.success and results.failed are required arrays');
  }

  return {
    schemaVersion: SESSION_SCHEMA_VERSION,
    sessionId: raw.sessionId,
    startTime: raw.startTime,
    operator: raw.operator,
    factoryAddress: raw.factoryAddress,
    batchSize: raw.batchSize,
    concurrency: raw.concurrency,
    environment: raw.environment,
    chainId: raw.chainId,
    forceMode: raw.forceMode,
    totalAddresses: raw.totalAddresses,
    processedHashes: raw.processedHashes as Record<string, boolean>,
    pendingAddresses: raw.pendingAddresses,
    results: {
      success: raw.results.success as SessionSuccess[],
      failed: raw.results.failed as SessionFailure[],
    },
    ...(typeof raw.endTime === 'string' ? { endTime: raw.endTime } : {}),
    ...(typeof raw.duration === 'string' ? { duration: raw.duration } : {}),
  };
}

export function loadNodeSession(filePath: string): NodeSessionState {
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as unknown;
  return parseNodeSession(raw);
}

export function assertResumeContextMatches(
  session: Pick<
    NodeSessionState,
    | 'schemaVersion'
    | 'chainId'
    | 'operator'
    | 'factoryAddress'
    | 'batchSize'
    | 'forceMode'
  >,
  context: ResumeContext
): void {
  if (
    session.schemaVersion !== SESSION_SCHEMA_VERSION ||
    session.chainId !== context.chainId ||
    session.operator.toLowerCase() !== context.operator.toLowerCase() ||
    session.factoryAddress.toLowerCase() !== context.factoryAddress.toLowerCase() ||
    session.batchSize !== context.batchSize ||
    session.forceMode !== context.forceMode
  ) {
    throw new Error(
      'Resume session context does not match chain, operator, factory, batch size, or force mode'
    );
  }
}

export function classifySessionFile(filePath: string): SessionInventoryItem {
  const fileName = path.basename(filePath);
  const base: SessionInventoryItem = {
    fileName,
    filePath,
    classification: 'corrupt',
    pendingCount: 0,
    successCount: 0,
    failedCount: 0,
  };

  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as unknown;
  } catch (error: unknown) {
    return {
      ...base,
      reason: error instanceof Error ? error.message : String(error),
    };
  }

  try {
    const session = parseNodeSession(raw);
    const pendingCount = session.pendingAddresses.length;
    const classification: SessionClassification =
      pendingCount > 0 ? 'open' : 'completed';
    return {
      fileName,
      filePath,
      classification,
      sessionId: session.sessionId,
      chainId: session.chainId,
      factoryAddress: session.factoryAddress,
      operator: session.operator,
      pendingCount,
      successCount: session.results.success.length,
      failedCount: session.results.failed.length,
      startTime: session.startTime,
      endTime: session.endTime,
    };
  } catch (error: unknown) {
    if (isRecord(raw) && raw.schemaVersion === undefined) {
      const pending = Array.isArray(raw.pendingAddresses)
        ? raw.pendingAddresses.length
        : 0;
      const success = isRecord(raw.results) && Array.isArray(raw.results.success)
        ? raw.results.success.length
        : 0;
      const failed = isRecord(raw.results) && Array.isArray(raw.results.failed)
        ? raw.results.failed.length
        : 0;
      return {
        fileName,
        filePath,
        classification: 'legacy',
        sessionId: typeof raw.sessionId === 'string' ? raw.sessionId : undefined,
        pendingCount: pending,
        successCount: success,
        failedCount: failed,
        startTime: typeof raw.startTime === 'string' ? raw.startTime : undefined,
        endTime: typeof raw.endTime === 'string' ? raw.endTime : undefined,
        reason: 'Missing schemaVersion; not resumable by current createNode',
      };
    }
    return {
      ...base,
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}

export function listNodeSessions(
  sessionDir: string = DEFAULT_SESSION_DIR
): SessionInventoryItem[] {
  const directory = getSessionDirectory(sessionDir);
  if (!fs.existsSync(directory)) {
    return [];
  }
  return fs
    .readdirSync(directory)
    .filter(name => name.endsWith('.json') && !name.includes('.tmp'))
    .map(name => classifySessionFile(path.join(directory, name)))
    .sort((left, right) => left.fileName.localeCompare(right.fileName));
}

export type SessionCleanTarget = 'legacy' | 'completed' | 'corrupt' | 'all';

export interface CleanSessionsOptions {
  sessionDir?: string;
  targets: SessionCleanTarget[];
  dryRun?: boolean;
}

export interface CleanSessionsResult {
  deleted: string[];
  skipped: string[];
  dryRun: boolean;
}

export function cleanNodeSessions(
  options: CleanSessionsOptions
): CleanSessionsResult {
  const dryRun = Boolean(options.dryRun);
  const inventory = listNodeSessions(options.sessionDir);
  const targets = new Set(options.targets);
  const deleted: string[] = [];
  const skipped: string[] = [];

  for (const item of inventory) {
    const shouldDelete =
      targets.has('all') ||
      (targets.has('legacy') && item.classification === 'legacy') ||
      (targets.has('completed') && item.classification === 'completed') ||
      (targets.has('corrupt') && item.classification === 'corrupt');

    if (!shouldDelete) {
      skipped.push(item.fileName);
      continue;
    }
    if (!dryRun) {
      fs.unlinkSync(item.filePath);
    }
    deleted.push(item.fileName);
  }

  return { deleted, skipped, dryRun };
}

export function findNewestSession(
  inventory: SessionInventoryItem[],
  classification?: SessionClassification
): SessionInventoryItem | undefined {
  const filtered = classification
    ? inventory.filter(item => item.classification === classification)
    : inventory;
  if (filtered.length === 0) {
    return undefined;
  }
  return [...filtered].sort((left, right) => {
    const leftTime = left.startTime ?? left.fileName;
    const rightTime = right.startTime ?? right.fileName;
    return rightTime.localeCompare(leftTime);
  })[0];
}
