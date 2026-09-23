/**
 * Read Playwright run-diary traces for closed-loop assertions (Swap / Connect / Amplitude 2A).
 * Prefer this over ad-hoc fs scans so warm-stack and production paths share one contract.
 */
import fs from 'node:fs'
import path from 'node:path'
import { resolvePlaywrightRunDiaryRunDir, resolvePlaywrightRunDiaryTracesDir } from 'utilities/src/e2e/runDiaryPath'
import type { E2eTraceSnapshot, E2eTraceSnapshotFileEntry } from 'utilities/src/e2e/types'
import { AMPLITUDE_EVENTS_JSONL_NAME } from 'playwright/utils/amplitudeHarness'
import { loadE2eTraceSnapshotsFromRunDir } from 'playwright/utils/e2eTraceRunDiaryContext'

export type BackendDiaryMatch = E2eTraceSnapshotFileEntry & {
  codes: string[]
  processRoles: string[]
}

export function resolveActivePlaywrightRunDir(runDirOverride?: string): string | null {
  if (runDirOverride?.trim() && fs.existsSync(runDirOverride.trim())) {
    return runDirOverride.trim()
  }
  return resolvePlaywrightRunDiaryRunDir()
}

export function listBackendDiaryTraces(runDirOverride?: string): BackendDiaryMatch[] {
  const runDir = resolveActivePlaywrightRunDir(runDirOverride)
  if (!runDir) {
    return []
  }
  return loadE2eTraceSnapshotsFromRunDir(runDir)
    .filter((entry) => entry.fileName.startsWith('backend-request-') || entry.snapshot.source === 'backend')
    .map((entry) => {
      const codes = (entry.snapshot.issues ?? []).map((i) => i.code).filter(Boolean)
      const processRoles = (entry.snapshot.issues ?? [])
        .map((i) => i.context?.processRole)
        .filter((r): r is string => typeof r === 'string')
      return { ...entry, codes, processRoles }
    })
}

export function findBackendDiaryByIssueCode(
  codePrefixOrExact: string | RegExp,
  runDirOverride?: string,
): BackendDiaryMatch[] {
  const matcher =
    typeof codePrefixOrExact === 'string'
      ? (code: string) => code === codePrefixOrExact || code.startsWith(codePrefixOrExact)
      : (code: string) => codePrefixOrExact.test(code)
  return listBackendDiaryTraces(runDirOverride).filter((entry) => entry.codes.some(matcher))
}

export type AmplitudeDiarySummary = {
  jsonlPath: string | null
  jsonlEventTypes: string[]
  proxyIngestCount: number
  proxyEventTypes: string[]
}

export function readAmplitudeDiarySummary(runDirOverride?: string): AmplitudeDiarySummary {
  const runDir = resolveActivePlaywrightRunDir(runDirOverride)
  const tracesDir = runDir ? path.join(runDir, 'traces') : resolvePlaywrightRunDiaryTracesDir()
  const jsonlPath = tracesDir ? path.join(tracesDir, AMPLITUDE_EVENTS_JSONL_NAME) : null
  const jsonlEventTypes: string[] = []
  if (jsonlPath && fs.existsSync(jsonlPath)) {
    for (const line of fs.readFileSync(jsonlPath, 'utf8').split(/\r?\n/)) {
      if (!line.trim()) {
        continue
      }
      try {
        const row = JSON.parse(line) as { event_type?: string }
        if (typeof row.event_type === 'string') {
          jsonlEventTypes.push(row.event_type)
        }
      } catch {
        // skip
      }
    }
  }

  const proxyMatches = findBackendDiaryByIssueCode('AMPLITUDE_PROXY_INGEST', runDir ?? undefined)
  const proxyEventTypes: string[] = []
  for (const entry of proxyMatches) {
    for (const issue of entry.snapshot.issues ?? []) {
      const types = issue.context?.eventTypes
      if (Array.isArray(types)) {
        for (const t of types) {
          if (typeof t === 'string') {
            proxyEventTypes.push(t)
          }
        }
      }
    }
  }

  return {
    jsonlPath: jsonlPath && fs.existsSync(jsonlPath) ? jsonlPath : null,
    jsonlEventTypes,
    proxyIngestCount: proxyMatches.length,
    proxyEventTypes,
  }
}

/** True when diary has at least one backend snapshot (production closed-loop smoke). */
export function hasBackendDiaryArtifacts(runDirOverride?: string): boolean {
  return listBackendDiaryTraces(runDirOverride).length > 0
}

export type { E2eTraceSnapshot }
