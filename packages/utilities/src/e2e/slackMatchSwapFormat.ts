import {
  AMPLITUDE_PROXY_E2E_ISSUE_CODE,
  SWAP_E2E_PIPELINE_ISSUE_CODES,
  WALLET_CAPABILITIES_E2E_ISSUE_CODES,
} from 'utilities/src/e2e/swapForensics.js'
import type { E2eIssueRecord } from 'utilities/src/e2e/types.js'

const SWAP_PIPELINE_ISSUE_CODES: ReadonlySet<string> = new Set([
  ...Object.values(SWAP_E2E_PIPELINE_ISSUE_CODES),
  ...Object.values(WALLET_CAPABILITIES_E2E_ISSUE_CODES),
  AMPLITUDE_PROXY_E2E_ISSUE_CODE,
])

function pushIfString(
  parts: string[],
  value: unknown,
  format: (s: string) => string,
): void {
  if (typeof value === 'string' && value.length > 0) {
    parts.push(format(value))
  }
}

function pushBoolFlag(parts: string[], value: unknown, trueLabel: string, falseLabel: string): void {
  if (value === true) {
    parts.push(trueLabel)
  } else if (value === false) {
    parts.push(falseLabel)
  }
}

function pushStringList(parts: string[], value: unknown, label: string): void {
  if (!Array.isArray(value) || value.length === 0) {
    return
  }
  parts.push(`${label}=[${value.slice(0, 6).join(',')}]`)
}

/** Build Slack detail tokens for a swap / Amplitude diary issue context. */
export function formatSwapAmplitudeIssueParts(ctx: Record<string, unknown>): string[] {
  const parts: string[] = []
  pushIfString(parts, ctx.eventType, (s) => `event=\`${s}\``)
  pushIfString(parts, ctx.hash, (s) => `hash=\`${s.slice(0, 10)}…\``)
  pushIfString(parts, ctx.routing, (s) => `routing=${s}`)
  pushIfString(parts, ctx.getCapabilitiesStatus, (s) => `caps=${s}`)
  pushIfString(parts, ctx.lastOutcome, (s) => `outcome=${s}`)
  pushBoolFlag(parts, ctx.toastSeen, 'toast=1', 'toast=0')
  pushBoolFlag(parts, ctx.formReady, 'formReady=1', 'formReady=0')
  if (typeof ctx.dismissMs === 'number') {
    parts.push(`dismissMs=${ctx.dismissMs}`)
  }
  if (typeof ctx.time_to_swap === 'number') {
    parts.push(`tts=${ctx.time_to_swap}ms`)
  }
  if (typeof ctx.durationMs === 'number') {
    parts.push(`durationMs=${ctx.durationMs}`)
  }
  pushStringList(parts, ctx.seenEventTypes, 'seen')
  pushStringList(parts, ctx.eventTypes, 'proxyEvents')
  pushStringList(parts, ctx.atomicSupportedChainIds, 'atomicChains')
  if (typeof ctx.eventsIngested === 'number') {
    parts.push(`ingested=${ctx.eventsIngested}`)
  }
  return parts
}

/** Slack lines for swap pipeline / toast / Amplitude diary issues. */
export function formatSwapAmplitudeIssueContextLines(snapshot: Record<string, unknown>): string[] {
  const fullIssues = Array.isArray(snapshot.issues) ? snapshot.issues : []
  return fullIssues.slice(-8).flatMap((issue) => {
    if (!issue || typeof issue !== 'object') {
      return []
    }
    const row = issue as Pick<E2eIssueRecord, 'code' | 'context' | 'message'>
    if (!row.code || !SWAP_PIPELINE_ISSUE_CODES.has(row.code)) {
      return []
    }
    const ctx = row.context && typeof row.context === 'object' ? row.context : {}
    const parts = formatSwapAmplitudeIssueParts(ctx)
    const prefix = String(row.code).startsWith('WALLET_CAPABILITIES_') ? 'CAPS' : 'SWAP'
    return [`  ↳ ${prefix} ${row.code}${parts.length ? ` ${parts.join(' ')}` : ''}`]
  })
}
