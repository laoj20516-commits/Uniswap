/**
 * Load E2E trace/issue snapshots from Playwright run diary (`PLAYWRIGHT_RUN_DIR/traces/`).
 * Used by Slack layout + local failure triage.
 */
import fs from 'node:fs'
import path from 'node:path'
import { resolvePlaywrightRunDiaryRunDir } from 'utilities/src/e2e/runDiaryPath'
import {
  findE2eTraceSnapshotForFailure,
  findE2eTraceSnapshotsForFailure,
  formatE2eTraceSummaryForSlack,
} from 'utilities/src/e2e/slackMatch'
import type { E2eTraceSnapshot, E2eTraceSnapshotFileEntry } from 'utilities/src/e2e/types'

export function resolvePlaywrightRunDiaryDir(runDirOverride?: string): string | null {
  const runDir = resolvePlaywrightRunDiaryRunDir(
    process.env,
    path.resolve(__dirname, '..', '..', '..'),
  )
  if (runDirOverride?.trim()) {
    return fs.existsSync(runDirOverride) ? runDirOverride.trim() : null
  }
  return runDir
}

export function loadE2eTraceSnapshotsFromRunDir(runDir: string): E2eTraceSnapshotFileEntry[] {
  const tracesDir = path.join(runDir, 'traces')
  if (!fs.existsSync(tracesDir)) {
    return []
  }
  const loaded: E2eTraceSnapshotFileEntry[] = []
  for (const fileName of fs.readdirSync(tracesDir)) {
    if (!fileName.endsWith('.json')) {
      continue
    }
    const filePath = path.join(tracesDir, fileName)
    try {
      const snapshot: E2eTraceSnapshot = JSON.parse(fs.readFileSync(filePath, 'utf8'))
      loaded.push({ fileName, filePath, snapshot })
    } catch {
      // skip corrupt snapshot
    }
  }
  return loaded
}

export function buildE2eTraceSlackMeta(runDirOverride?: string): { key: string; value: string }[] {
  const runDir = resolvePlaywrightRunDiaryDir(runDirOverride)
  if (!runDir) {
    return []
  }
  const tracesDir = path.join(runDir, 'traces')
  const snapshots = loadE2eTraceSnapshotsFromRunDir(runDir)
  const meta = [{ key: 'Run diary', value: `\`${runDir.replace(/\\/g, '/')}\`` }]
  if (fs.existsSync(tracesDir)) {
    meta.push({ key: 'Trace dir', value: `\`${tracesDir.replace(/\\/g, '/')}/*.json\`` })
  }
  if (snapshots.length > 0) {
    meta.push({ key: 'E2E trace snapshots', value: `${snapshots.length} file(s) in \`traces/\`` })
    const roleCounts = new Map<string, number>()
    for (const entry of snapshots) {
      for (const issue of entry.snapshot.issues ?? []) {
        const role = issue.context?.processRole
        if (typeof role === 'string' && role) {
          roleCounts.set(role, (roleCounts.get(role) ?? 0) + 1)
        }
      }
    }
    if (roleCounts.size > 0) {
      meta.push({
        key: 'Backend processRoles',
        value: [...roleCounts.entries()]
          .sort((a, b) => b[1] - a[1])
          .map(([role, n]) => `${role}×${n}`)
          .join(', '),
      })
    }
  }

  const amplitudeSummary = summarizeAmplitudeDiaryArtifacts(runDir)
  if (amplitudeSummary) {
    meta.push(...amplitudeSummary)
  }
  return meta
}

/** Recent Amplitude harness jsonl + backend AMPLITUDE_PROXY_INGEST markers for Slack / summary. */
export function summarizeAmplitudeDiaryArtifacts(runDir: string): { key: string; value: string }[] {
  const meta: { key: string; value: string }[] = []
  const jsonlPath = path.join(runDir, 'traces', 'amplitude-events.jsonl')
  if (fs.existsSync(jsonlPath)) {
    try {
      const lines = fs
        .readFileSync(jsonlPath, 'utf8')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
      const recentTypes: string[] = []
      const counts = new Map<string, number>()
      for (const line of lines.slice(-40)) {
        try {
          const row = JSON.parse(line) as { event_type?: string }
          if (typeof row.event_type === 'string' && row.event_type) {
            counts.set(row.event_type, (counts.get(row.event_type) ?? 0) + 1)
            recentTypes.push(row.event_type)
          }
        } catch {
          // skip corrupt line
        }
      }
      const top = [...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([t, n]) => `${t}×${n}`)
        .join(', ')
      meta.push({
        key: 'Amplitude jsonl',
        value: `${lines.length} event(s)${top ? ` — ${top}` : ''} (\`traces/amplitude-events.jsonl\`)`,
      })
      if (recentTypes.length > 0) {
        meta.push({
          key: 'Amplitude recent types',
          value: recentTypes.slice(-12).join(', '),
        })
      }
    } catch {
      meta.push({ key: 'Amplitude jsonl', value: '`traces/amplitude-events.jsonl` (unreadable)' })
    }
  }

  const snapshots = loadE2eTraceSnapshotsFromRunDir(runDir)
  const ingest = snapshots.filter((s) =>
    (s.snapshot.issues ?? []).some((issue) => issue.code === 'AMPLITUDE_PROXY_INGEST'),
  )
  if (ingest.length > 0) {
    const eventTypes = new Set<string>()
    for (const entry of ingest) {
      for (const issue of entry.snapshot.issues ?? []) {
        if (issue.code !== 'AMPLITUDE_PROXY_INGEST') {
          continue
        }
        const types = issue.context?.eventTypes
        if (Array.isArray(types)) {
          for (const t of types) {
            if (typeof t === 'string') {
              eventTypes.add(t)
            }
          }
        }
      }
    }
    meta.push({
      key: 'Amplitude proxy ingest',
      value: `${ingest.length} backend marker(s)${
        eventTypes.size ? ` — ${[...eventTypes].slice(0, 12).join(', ')}` : ''
      }`,
    })
  }
  return meta
}

export {
  findE2eTraceSnapshotForFailure,
  findE2eTraceSnapshotsForFailure,
  formatE2eTraceSummaryForSlack,
}
