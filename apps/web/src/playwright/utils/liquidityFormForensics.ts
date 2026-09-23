import type { Page } from '@playwright/test'
import type { LiquidityE2eDiagnosticEvent } from 'uniswap/src/features/transactions/liquidity/liquidityE2eDiagnostics'
import { summarizeLiquidityWaitDiagnostics } from 'utilities/src/e2e/liquidityForensics'
import { summarizeGraphqlDiagnostics } from 'utilities/src/e2e/graphqlForensics'
import { summarizePagesFunctionsDiagnostics } from 'utilities/src/e2e/pagesFunctionsForensics'
import { summarizeRestDiagnostics } from 'utilities/src/e2e/restForensics'
import type { E2eJsonObject } from 'utilities/src/e2e/types'

export type LiquidityE2eFormForensics = {
  capturedAt: number
  path: string
  href: string
  visiblePendingLabels: string[]
  visibleConfirmLabels: string[]
  visibleSuccessTitles: string[]
  diagnosticsCount: number
  recentDiagnostics: LiquidityE2eDiagnosticEvent[]
  waitSummary: E2eJsonObject
  restSummary: E2eJsonObject
  graphqlSummary: E2eJsonObject
  pagesFunctionsSummary: E2eJsonObject
  lastDiagnosticSource: string | null
  lastDiagnosticDetail: E2eJsonObject | null
}

/** In-browser LP flow snapshot for E2E failures (positions create / mutate). */
export async function readLiquidityFormForensicsFromPage(page: Page): Promise<LiquidityE2eFormForensics> {
  const snapshot = await page.evaluate((): Omit<
    LiquidityE2eFormForensics,
    'waitSummary' | 'restSummary' | 'graphqlSummary' | 'pagesFunctionsSummary'
  > => {
    const PENDING_UI_PATTERNS = [
      'Confirm in wallet',
      'Approval pending',
      'Create position failed',
      'Increase failed',
      'Transaction pending',
    ]
    const CONFIRM_LABELS = ['Create', 'Confirm', 'Add', 'Remove', 'Review']
    const SUCCESS_TITLE_PATTERNS = [
      'Created position',
      'Added liquidity',
      'Liquidity removed',
      '创建的仓位',
      '已添加流动性',
      '已移除流动性',
    ]

    function isElementVisible(el: Element | null): boolean {
      if (!el) {
        return false
      }
      const style = window.getComputedStyle(el)
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
        return false
      }
      const rect = el.getBoundingClientRect()
      return rect.width > 0 && rect.height > 0
    }

    const visiblePendingLabels: string[] = []
    for (const pattern of PENDING_UI_PATTERNS) {
      for (const el of Array.from(document.querySelectorAll('body *'))) {
        const text = (el.textContent ?? '').trim()
        if (text.toLowerCase().includes(pattern.toLowerCase()) && isElementVisible(el)) {
          visiblePendingLabels.push(text.slice(0, 120))
          break
        }
      }
    }

    const visibleConfirmLabels: string[] = []
    for (const button of Array.from(document.querySelectorAll('button'))) {
      const label = (button.textContent ?? '').trim()
      if (CONFIRM_LABELS.some((entry) => label === entry) && isElementVisible(button)) {
        visibleConfirmLabels.push(label)
      }
    }

    const visibleSuccessTitles: string[] = []
    for (const pattern of SUCCESS_TITLE_PATTERNS) {
      for (const el of Array.from(document.querySelectorAll('body *'))) {
        if (el.children.length > 0) {
          continue
        }
        const text = (el.textContent ?? '').trim()
        if (text.includes(pattern) && isElementVisible(el)) {
          visibleSuccessTitles.push(text.slice(0, 120))
          break
        }
      }
    }

    // Keep enough of the ring for Permit2 → mint + ListPools / ListPositions / GetPosition + GraphQL SearchTokens forensics.
    const diagnostics = window.__liquidityE2eDiagnostics ?? []
    const recent = diagnostics.slice(-48)
    const last = recent[recent.length - 1]

    return {
      capturedAt: Date.now(),
      path: window.location.pathname,
      href: window.location.href,
      visiblePendingLabels: visiblePendingLabels.slice(0, 8),
      visibleConfirmLabels: [...new Set(visibleConfirmLabels)].slice(0, 8),
      visibleSuccessTitles: [...new Set(visibleSuccessTitles)].slice(0, 8),
      diagnosticsCount: diagnostics.length,
      recentDiagnostics: recent,
      lastDiagnosticSource: last?.source ?? null,
      lastDiagnosticDetail: (last?.detail as E2eJsonObject | null | undefined) ?? null,
    }
  })

  return {
    ...snapshot,
    waitSummary: summarizeLiquidityWaitDiagnostics(snapshot.recentDiagnostics),
    restSummary: summarizeRestDiagnostics(snapshot.recentDiagnostics),
    graphqlSummary: summarizeGraphqlDiagnostics(snapshot.recentDiagnostics),
    pagesFunctionsSummary: summarizePagesFunctionsDiagnostics(snapshot.recentDiagnostics),
  }
}
