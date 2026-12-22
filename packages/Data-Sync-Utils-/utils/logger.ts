import * as fs from 'fs';
import * as path from 'path';

export interface Logger {
  info(message: string): void;
  success(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

export interface GetLoggerOptions {
  logDir?: string;
  /** Exposed for tests: inspect path without writing. */
  onPathResolved?: (logFile: string) => void;
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function getLogger(name: string, options: GetLoggerOptions = {}): Logger {
  const timestamp = new Date().toISOString().replace(/:/g, '-');
  const logDir = options.logDir ?? path.join(process.cwd(), 'logs');
  const logFile = path.join(logDir, `deployment-${timestamp}.log`);
  options.onPathResolved?.(logFile);

  let directoryReady = false;
  let fileLoggingDisabled = false;

  const ensureDirectory = (): boolean => {
    if (directoryReady || fileLoggingDisabled) {
      return directoryReady;
    }
    try {
      if (!fs.existsSync(logDir)) {
        fs.mkdirSync(logDir, { recursive: true });
      }
      directoryReady = true;
      return true;
    } catch (error) {
      fileLoggingDisabled = true;
      console.warn(`无法创建日志目录: ${getErrorMessage(error)}`);
      return false;
    }
  };

  const writeLog = (level: string, message: string) => {
    const entryTimestamp = new Date().toISOString();
    const logMessage = `[${entryTimestamp}] [${name}] [${level}] ${message}\n`;

    console.log(logMessage.trim());

    if (!ensureDirectory()) {
      return;
    }
    try {
      fs.appendFileSync(logFile, logMessage);
    } catch (error) {
      fileLoggingDisabled = true;
      console.warn(`写入日志失败: ${getErrorMessage(error)}`);
    }
  };

  return {
    info: (message: string) => writeLog('INFO', message),
    success: (message: string) => writeLog('SUCCESS', message),
    warn: (message: string) => writeLog('WARN', message),
    error: (message: string) => writeLog('ERROR', message),
  };
}
