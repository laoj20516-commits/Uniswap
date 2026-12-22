import type { Page } from '@playwright/test'
import { encodeE2eJsonObjectForPlaywright } from 'utilities/src/e2e/jsonObject'
import type { E2eIssueSeverity, E2eJsonObject, PlaywrightE2eIssueWireInput } from 'utilities/src/e2e/types'

export type PlaywrightRecordE2eIssueInput = {
  severity: E2eIssueSeverity
  code: string
  message: string
  context?: E2eJsonObject
}

function toPlaywrightE2eIssueWire(input: PlaywrightRecordE2eIssueInput): PlaywrightE2eIssueWireInput {
  return {
    severity: input.severity,
    code: input.code,
    message: input.message,
    ...(input.context ? { contextJson: encodeE2eJsonObjectForPlaywright(input.context) } : {}),
  }
}

/**
 * Official Playwright entry for `window.__playwrightRecordE2eIssueFromWire__`.
 * Encodes {@link E2eJsonObject} as wire on the test runner; decodes in the app bundle.
 */
export async function recordE2eIssueViaPlaywright(
  page: Page,
  input: PlaywrightRecordE2eIssueInput,
): Promise<void> {
  await page.evaluate((wire) => {
    window.__playwrightRecordE2eIssueFromWire__?.(wire)
  }, toPlaywrightE2eIssueWire(input))
}

/**
 * Universal Search failures: merges wire context with in-page search-history + stub diagnostics.
 */
export async function recordUniversalSearchE2eIssueViaPlaywright(
  page: Page,
  input: PlaywrightRecordE2eIssueInput,
): Promise<void> {
  await page.evaluate((wire) => {
    window.__playwrightRecordUniversalSearchE2eIssueFromWire__?.(wire)
  }, toPlaywrightE2eIssueWire(input))
}
