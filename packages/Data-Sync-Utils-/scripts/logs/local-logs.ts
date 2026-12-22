import fs from 'fs';
import path from 'path';

export const DEFAULT_LOGS_DIR = path.join(process.cwd(), 'logs');

export type LogClassification =
  | 'deployment'
  | 'upgrade'
  | 'obfuscation'
  | 'app'
  | 'secure-broken'
  | 'other';

export type LogCleanTarget =
  | 'empty'
  | 'broken'
  | 'deployment'
  | 'upgrade'
  | 'app'
  | 'obfuscation'
  | 'all';

export interface LogInventoryItem {
  fileName: string;
  filePath: string;
  classification: LogClassification;
  empty: boolean;
  size: number;
}

export interface CleanLocalLogsOptions {
  logsDir?: string;
  targets: LogCleanTarget[];
  dryRun?: boolean;
}

export interface CleanLocalLogsResult {
  deleted: string[];
  skipped: string[];
  dryRun: boolean;
}

const BROKEN_SECURE_PATTERN = /^secure_\$\{Date\.now\(\)\.toString\(36\)\}$/;

export function getLogsDirectory(logsDir: string = DEFAULT_LOGS_DIR): string {
  return path.resolve(logsDir);
}

export function isBrokenSecureLogName(fileName: string): boolean {
  return BROKEN_SECURE_PATTERN.test(path.basename(fileName));
}

export function classifyLogFileName(fileName: string): {
  classification: LogClassification;
} {
  const base = path.basename(fileName);
  if (isBrokenSecureLogName(base)) {
    return { classification: 'secure-broken' };
  }
  if (base.startsWith('deployment-') && base.endsWith('.log')) {
    return { classification: 'deployment' };
  }
  if (base.startsWith('upgrade') && base.endsWith('.log')) {
    return { classification: 'upgrade' };
  }
  if (base.startsWith('obfuscation-') && base.endsWith('.json')) {
    return { classification: 'obfuscation' };
  }
  if (base === 'app.log' || base.startsWith('app.')) {
    return { classification: 'app' };
  }
  return { classification: 'other' };
}

export function listLocalLogs(
  logsDir: string = DEFAULT_LOGS_DIR
): LogInventoryItem[] {
  const directory = getLogsDirectory(logsDir);
  if (!fs.existsSync(directory)) {
    return [];
  }

  return fs
    .readdirSync(directory)
    .filter(name => {
      const full = path.join(directory, name);
      return fs.statSync(full).isFile();
    })
    .map(fileName => {
      const filePath = path.join(directory, fileName);
      const size = fs.statSync(filePath).size;
      const { classification } = classifyLogFileName(fileName);
      return {
        fileName,
        filePath,
        classification,
        empty: size === 0,
        size,
      };
    })
    .sort((left, right) => left.fileName.localeCompare(right.fileName));
}

export function cleanLocalLogs(
  options: CleanLocalLogsOptions
): CleanLocalLogsResult {
  const dryRun = Boolean(options.dryRun);
  const inventory = listLocalLogs(options.logsDir);
  const targets = new Set(options.targets);
  const deleted: string[] = [];
  const skipped: string[] = [];

  for (const item of inventory) {
    const shouldDelete =
      targets.has('all') ||
      (targets.has('empty') && item.empty) ||
      (targets.has('broken') && item.classification === 'secure-broken') ||
      (targets.has('deployment') && item.classification === 'deployment') ||
      (targets.has('upgrade') && item.classification === 'upgrade') ||
      (targets.has('app') && item.classification === 'app') ||
      (targets.has('obfuscation') && item.classification === 'obfuscation');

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
