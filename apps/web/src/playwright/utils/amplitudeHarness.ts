import { expect, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import {
  buildSwapAmplitudeE2eContext,
  SWAP_E2E_PIPELINE_ISSUE_CODES,
} from 'utilities/src/e2e/swapForensics'
import { resolvePlaywrightRunDiaryTracesDir } from 'utilities/src/e2e/runDiaryPath'

export interface AmplitudeCachedEvent {
  event_type: string
  event_properties?: Record<string, unknown>
}

let amplitudeEvents: AmplitudeCachedEvent[] = []

/** Stable diary filename under `{PLAYWRIGHT_RUN_DIR}/traces/`. */
export const AMPLITUDE_EVENTS_JSONL_NAME = 'amplitude-events.jsonl'

/** Reset in-memory Amplitude capture before each test (same contract as Cypress `e2eHarnessResetAmplitude`). */
export function resetAmplitudeHarness(): void {
  amplitudeEvents = []
}

/** Event types still in memory (for failure forensics; does not consume). */
export function listAmplitudeHarnessEventTypes(): string[] {
  return amplitudeEvents.map((e) => e.event_type)
}

function resolveAmplitudeEventsJsonlPath(): string | null {
  const tracesDir = resolvePlaywrightRunDiaryTracesDir()
  if (!tracesDir) {
    return null
  }
  try {
    fs.mkdirSync(tracesDir, { recursive: true })
  } catch {
    return null
  }
  return path.join(tracesDir, AMPLITUDE_EVENTS_JSONL_NAME)
}

/** Append events to in-memory harness and durable diary jsonl (consume does not erase diary). */
export function appendAmplitudeEvents(events: AmplitudeCachedEvent[]): void {
  if (!Array.isArray(events) || events.length === 0) {
    return
  }
  amplitudeEvents.push(...events)
  const jsonlPath = resolveAmplitudeEventsJsonlPath()
  if (!jsonlPath) {
    return
  }
  const recordedAt = Date.now()
  const lines = events.map((event) =>
    JSON.stringify({
      recordedAt,
      event_type: event.event_type,
      event_properties: event.event_properties ?? {},
    }),
  )
  try {
    fs.appendFileSync(jsonlPath, `${lines.join('\n')}\n`, 'utf8')
  } catch {
    // Diary is best-effort; in-memory harness remains authoritative for assertions.
  }
}

/** Consume the first matching event and discard all events up to and including it (Cypress parity). */
export function tryConsumeAmplitudeEvent(
  eventName: string,
  requiredProperties?: string[],
): AmplitudeCachedEvent | null {
  const idx = amplitudeEvents.findIndex((event) => {
    if (event.event_type !== eventName) {
      return false
    }
    if (requiredProperties?.length) {
      return requiredProperties.every((prop) => event.event_properties?.[prop] !== undefined)
    }
    return true
  })
  if (idx === -1) {
    return null
  }
  const event = amplitudeEvents[idx]!
  amplitudeEvents.splice(0, idx + 1)
  return event
}

function isAmplitudeProxyUrl(url: string | URL): boolean {
  try {
    const u = typeof url === 'string' ? new URL(url) : url
    if (!u.pathname.includes('/v1/amplitude-proxy')) {
      return false
    }
    const h = u.hostname.toLowerCase()
    return h === 'localhost' || h === '127.0.0.1' || h.includes('uniswap.org')
  } catch {
    return false
  }
}

/** Intercept Amplitude proxy POSTs and append events to the in-memory harness. */
export async function installAmplitudeIntercept(page: Page): Promise<void> {
  await page.route(isAmplitudeProxyUrl, async (route) => {
    let payload: { events?: AmplitudeCachedEvent[] } = {}
    try {
      payload = (await route.request().postDataJSON()) as { events?: AmplitudeCachedEvent[] }
    } catch {
      payload = {}
    }
    appendAmplitudeEvents(payload.events ?? [])
    const requestBody = JSON.stringify(payload)
    const byteSize = new Blob([requestBody]).size
    const eventsLength = Array.isArray(payload.events) ? payload.events.length : 0
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'origin-country': 'US' },
      body: JSON.stringify({
        code: 200,
        server_upload_time: Date.now(),
        payload_size_bytes: byteSize,
        events_ingested: eventsLength,
      }),
    })
  })
}

export async function waitForAmplitudeEvent(
  eventName: string,
  options?: {
    requiredProperties?: string[]
    timeout?: number
    /** When set with `page`, records SWAP_TTS_AMPLITUDE_MISSING on timeout for diary/Slack. */
    page?: Page
    toastSeen?: boolean
  },
): Promise<AmplitudeCachedEvent> {
  const timeout = options?.timeout ?? 60_000
  let event: AmplitudeCachedEvent | null = null
  try {
    await expect
      .poll(
        () => {
          event = tryConsumeAmplitudeEvent(eventName, options?.requiredProperties)
          return event
        },
        { timeout },
      )
      .not.toBeNull()
  } catch (error) {
    if (options?.page) {
      // Lazy import keeps diary helpers testable without Playwright module resolution in Jest.
      const { recordE2eIssueViaPlaywright } = await import('playwright/utils/playwrightE2eIssue')
      await recordE2eIssueViaPlaywright(options.page, {
        severity: 'error',
        code: SWAP_E2E_PIPELINE_ISSUE_CODES.TTS_AMPLITUDE_MISSING,
        message: `Amplitude event ${eventName} not observed within ${timeout}ms`,
        context: buildSwapAmplitudeE2eContext({
          eventType: eventName,
          toastSeen: options?.toastSeen,
          seenEventTypes: listAmplitudeHarnessEventTypes(),
        }),
      })
    }
    throw error
  }
  return event!
}
