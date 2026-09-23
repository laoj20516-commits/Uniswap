import type { LogLevel } from 'utilities/src/logger/types'

/** Pad numeric time segments for console prefixes (milliseconds default width 3). */
export function padTimeUnit(value: number, digits: number): string {
  return value.toString().padStart(digits, '0')
}

/**
 * Web / Interface single-line prefix — keeps DevTools from inserting a standalone collapsible `Object`.
 *
 * @param now injection point for tests / deterministic snapshots (production callers pass `new Date()`).
 */
export function formatWebLogPrefix(
  level: LogLevel,
  fileName: string,
  functionName: string,
  message: string,
  now: Date,
): string {
  const timeString = `${padTimeUnit(now.getHours(), 2)}:${padTimeUnit(
    now.getMinutes(),
    2,
  )}:${padTimeUnit(now.getSeconds(), 2)}.${padTimeUnit(now.getMilliseconds(), 3)}`
  return `[${timeString}] [${level.toUpperCase()}] ${fileName}#${functionName}: ${message}`
}

/** Native mobile two-argument console layout (`timestamp::file#function`, message). */
export function formatMobileLogParts(
  fileName: string,
  functionName: string,
  message: string,
  now: Date,
): [string, string] {
  const timeString = `${padTimeUnit(now.getHours(), 2)}:${padTimeUnit(
    now.getMinutes(),
    2,
  )}:${padTimeUnit(now.getSeconds(), 2)}.${padTimeUnit(now.getMilliseconds(), 3)}`
  return [`${timeString}::${fileName}#${functionName}`, message]
}
