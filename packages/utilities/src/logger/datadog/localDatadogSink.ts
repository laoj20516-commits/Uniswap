import type { LoggerErrorContext } from 'utilities/src/logger/types'
import { isLocalDatadogObservabilityMode } from 'utilities/src/logger/datadog/isLocalDatadog'

const MAX_ENTRIES = 500

export type LocalDatadogLogEntry = {
  type: 'log'
  ts: number
  level: string
  message: string
  fileName?: string
  functionName?: string
  args?: unknown[]
}

export type LocalDatadogErrorEntry = {
  type: 'error'
  ts: number
  name: string
  message: string
  stack?: string
  context?: LoggerErrorContext
}

export type LocalDatadogRumActionEntry = {
  type: 'rum_action'
  ts: number
  name: string
  payload?: unknown
}

export type LocalDatadogInitEntry = {
  type: 'local_init'
  ts: number
  appName: string
  userId?: string
  /** Mobile session sampling hint when skipping real SDK init */
  sessionSampleRate?: number
}

export type LocalDatadogAttributesEntry = {
  type: 'attributes'
  ts: number
  attributes: Record<string, unknown>
}

export type LocalDatadogEntry =
  | LocalDatadogLogEntry
  | LocalDatadogErrorEntry
  | LocalDatadogRumActionEntry
  | LocalDatadogInitEntry
  | LocalDatadogAttributesEntry

const buffer: LocalDatadogEntry[] = []

export function pushLocalDatadog(entry: LocalDatadogEntry): void {
  buffer.push(entry)
  if (buffer.length > MAX_ENTRIES) {
    buffer.splice(0, buffer.length - MAX_ENTRIES)
  }
}

export function getLocalDatadogSnapshot(): readonly LocalDatadogEntry[] {
  return buffer
}

export function clearLocalDatadog(): void {
  buffer.length = 0
}

export type LocalDatadogWindowApi = {
  appName?: string
  getSnapshot: () => readonly LocalDatadogEntry[]
  clear: () => void
  exportJson: () => string
}

declare global {
  // eslint-disable-next-line no-var
  var __LOCAL_DATADOG__: LocalDatadogWindowApi | undefined
}

/** Call from app `initializeDatadog` when local observability mode is on (after `setDatadogEnabled(true)`). */
export function ensureLocalDatadogBridge(appName?: string): void {
  if (!isLocalDatadogObservabilityMode()) {
    return
  }
  attachLocalDatadogWindowBridge(appName)
}

/** Expose DevTools helpers on `globalThis` (browser `window`, RN `global`). */
export function attachLocalDatadogWindowBridge(appName?: string): void {
  if (typeof globalThis === 'undefined') {
    return
  }
  globalThis.__LOCAL_DATADOG__ = {
    appName,
    getSnapshot: (): readonly LocalDatadogEntry[] => getLocalDatadogSnapshot(),
    clear: (): void => clearLocalDatadog(),
    exportJson: (): string => JSON.stringify(getLocalDatadogSnapshot(), null, 2),
  }
}
