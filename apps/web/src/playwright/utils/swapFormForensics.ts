import type { Page } from '@playwright/test'
import {
  buildSwapApprovalDiagnosticE2eContext,
  type SwapApprovalDiagnosticSnapshot,
} from 'uniswap/src/features/transactions/swap/services/swapApprovalDiagnostics'
import {
  buildWalletCapabilitiesDiagnosticE2eContext,
  type WalletCapabilitiesDiagnosticSnapshot,
} from 'state/walletCapabilities/lib/walletCapabilitiesDiagnostics'
import type {
  SwapE2eAmountInputActionability,
  SwapE2eFormForensics,
} from 'utilities/src/e2e/swapForensics'

type SwapFormForensicsPageSnapshot = Omit<
  SwapE2eFormForensics,
  'swapApprovalDiagnostic' | 'walletCapabilitiesDiagnostic'
> & {
  swapApprovalDiagnosticSnapshot: SwapApprovalDiagnosticSnapshot | null
  walletCapabilitiesDiagnosticSnapshot: WalletCapabilitiesDiagnosticSnapshot | null
}

/** In-browser swap form snapshot for E2E failures (aligned with `TestID` / production UI). */
export async function readSwapFormForensicsFromPage(page: Page): Promise<SwapE2eFormForensics> {
  const snapshot = await page.evaluate((): SwapFormForensicsPageSnapshot => {
    const REVIEW_LABELS = ['Review', 'Approve and swap', 'Sign and swap', 'Wrap', 'Unwrap']
    const PENDING_UI_PATTERNS = [
      'Approval pending',
      'Swap pending',
      'Swap submitted',
      'Confirm in wallet',
      'Submitting swap',
      'Finalizing quote',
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

    function readInputValue(testId: string): string | null {
      const el = document.querySelector(`[data-testid="${testId}"]`)
      if (!(el instanceof HTMLInputElement) && !(el instanceof HTMLTextAreaElement)) {
        return null
      }
      return el.value
    }

    function readAmountInputActionability(testId: string): SwapE2eAmountInputActionability | null {
      const el = document.querySelector(`[data-testid="${testId}"]`)
      if (!(el instanceof HTMLInputElement) && !(el instanceof HTMLTextAreaElement)) {
        return null
      }
      let inertAncestor = false
      let disabledAncestor = false
      let ariaDisabledAncestor = false
      let node: Element | null = el.parentElement
      while (node) {
        if (node.hasAttribute('inert')) {
          inertAncestor = true
        }
        if (node instanceof HTMLFieldSetElement && node.disabled) {
          disabledAncestor = true
        }
        if (node.getAttribute('aria-disabled') === 'true') {
          ariaDisabledAncestor = true
        }
        if (node instanceof HTMLElement && node.hasAttribute('disabled')) {
          disabledAncestor = true
        }
        node = node.parentElement
      }
      return {
        tagName: el.tagName.toLowerCase(),
        disabledAttr: el.hasAttribute('disabled'),
        disabledProp: el.disabled,
        readOnlyAttr: el.hasAttribute('readonly'),
        readOnlyProp: el.readOnly,
        ariaDisabled: el.getAttribute('aria-disabled'),
        ariaReadOnly: el.getAttribute('aria-readonly'),
        dataDisabled: el.getAttribute('data-disabled'),
        tabIndex: el.getAttribute('tabindex'),
        pointerEvents: window.getComputedStyle(el).pointerEvents,
        inertAncestor,
        disabledAncestor,
        ariaDisabledAncestor,
      }
    }

    function matchesReviewLabel(label: string): boolean {
      const normalized = label.trim().toLowerCase()
      return REVIEW_LABELS.some((entry) => entry.toLowerCase() === normalized)
    }

    function matchesPendingLabel(text: string, pattern: string): boolean {
      return text.toLowerCase().includes(pattern.toLowerCase())
    }

    const reviewEl = document.querySelector('[data-testid="review-swap"]')
    const reviewButtonText = reviewEl?.textContent?.trim() ?? null
    const reviewSwapTestIdVisible = isElementVisible(reviewEl)

    let reviewRoleMatchVisible = false
    let actionableReviewButtonText: string | null =
      reviewSwapTestIdVisible ? reviewButtonText : null
    let reviewButtonEnabled: boolean | null = reviewSwapTestIdVisible && reviewEl instanceof HTMLButtonElement ?
        !reviewEl.disabled
      : reviewEl?.getAttribute('aria-disabled') !== 'true' ?
        reviewSwapTestIdVisible
      : null
    for (const button of Array.from(document.querySelectorAll('button'))) {
      const label = (button.textContent ?? '').trim()
      if (matchesReviewLabel(label) && isElementVisible(button)) {
        reviewRoleMatchVisible = true
        if (!actionableReviewButtonText) {
          actionableReviewButtonText = label
        }
        if (reviewButtonEnabled === null) {
          reviewButtonEnabled = !button.disabled && button.getAttribute('aria-disabled') !== 'true'
        }
        break
      }
    }

    const swapReviewModalShellOpen = isElementVisible(
      document.querySelector('[data-testid="swap-review-modal"][data-state="open"]'),
    )

    const WARNING_BUTTON_LABELS = ['Continue', 'Accept', 'Confirm', 'Back', 'I understand']
    const visibleWarningModalButtons: string[] = []
    for (const button of Array.from(document.querySelectorAll('button'))) {
      const label = (button.textContent ?? '').trim()
      if (
        label &&
        WARNING_BUTTON_LABELS.some((entry) => entry.toLowerCase() === label.toLowerCase()) &&
        isElementVisible(button)
      ) {
        visibleWarningModalButtons.push(label)
      }
    }
    const confirmEl = document.querySelector('[data-testid="confirm"]')
    if (confirmEl && isElementVisible(confirmEl)) {
      const confirmLabel = confirmEl.textContent?.trim()
      if (confirmLabel) {
        visibleWarningModalButtons.push(`confirm:${confirmLabel}`)
      }
    }

    const visiblePendingLabels: string[] = []
    for (const pattern of PENDING_UI_PATTERNS) {
      for (const node of Array.from(document.querySelectorAll('body *'))) {
        if (node.children.length > 0) {
          continue
        }
        const text = node.textContent?.trim() ?? ''
        if (text && matchesPendingLabel(text, pattern) && isElementVisible(node)) {
          visiblePendingLabels.push(pattern)
          break
        }
      }
    }

    const submitEl = document.querySelector('[data-testid="swap"]')
    const reviewSubmitButtonText = submitEl?.textContent?.trim() ?? null
    const reviewSubmitButtonEnabled =
      submitEl instanceof HTMLButtonElement ? !submitEl.disabled
      : submitEl?.getAttribute('aria-disabled') !== 'true' ?
        isElementVisible(submitEl)
      : null

    const swapApprovalDiagnosticSnapshot =
      typeof window.__playwrightReadSwapApprovalDiagnostic__ === 'function' ?
        window.__playwrightReadSwapApprovalDiagnostic__()
      : null

    const walletCapabilitiesDiagnosticSnapshot =
      typeof window.__playwrightReadWalletCapabilitiesDiagnostic__ === 'function' ?
        window.__playwrightReadWalletCapabilitiesDiagnostic__()
      : null

    const traceSnapshot =
      typeof window.__playwrightReadE2eTraces__ === 'function' ?
        window.__playwrightReadE2eTraces__()
      : null
    const issues = traceSnapshot?.issues ?? []
    const recentTraceIssues = issues.slice(-5).map((issue) => ({
      code: issue.code,
      message: issue.message,
      severity: issue.severity,
    }))
    const spans = traceSnapshot?.spans ?? []
    const recentTraceSpans = spans.slice(-8).map((span) => ({
      op: span.op,
      name: span.name,
      durationMs: span.durationMs,
      data: span.data,
    }))

    const swapDiagnostics = window.__swapE2eDiagnostics ?? []
    const recentSwapDiagnostics = swapDiagnostics.slice(-24).map((entry) => ({
      ts: entry.ts,
      source: entry.source,
      ...(entry.detail ? { detail: entry.detail } : {}),
    }))

    return {
      capturedAt: Date.now(),
      path: window.location.pathname,
      href: window.location.href,
      reviewButtonText,
      actionableReviewButtonText,
      reviewSwapTestIdVisible,
      reviewRoleMatchVisible,
      reviewButtonEnabled,
      swapReviewModalShellOpen,
      visibleWarningModalButtons,
      amountInputIn: readInputValue('amount-input-in'),
      amountInputOut: readInputValue('amount-input-out'),
      amountInputInActionability: readAmountInputActionability('amount-input-in'),
      walletConnectedVisible: isElementVisible(
        document.querySelector('[data-testid="web3-status-connected"]'),
      ),
      reviewSubmitButtonText,
      reviewSubmitButtonEnabled,
      swapApprovalDiagnosticSnapshot,
      walletCapabilitiesDiagnosticSnapshot,
      visiblePendingLabels,
      swapDiagnosticsCount: swapDiagnostics.length,
      recentSwapDiagnostics,
      traceIssueCount: issues.length,
      recentTraceIssues,
      traceSpanCount: spans.length,
      recentTraceSpans,
    }
  })

  const {
    swapApprovalDiagnosticSnapshot,
    walletCapabilitiesDiagnosticSnapshot,
    ...rest
  } = snapshot
  return {
    ...rest,
    swapApprovalDiagnostic:
      swapApprovalDiagnosticSnapshot ?
        buildSwapApprovalDiagnosticE2eContext(swapApprovalDiagnosticSnapshot)
      : null,
    walletCapabilitiesDiagnostic:
      walletCapabilitiesDiagnosticSnapshot ?
        buildWalletCapabilitiesDiagnosticE2eContext(walletCapabilitiesDiagnosticSnapshot)
      : null,
  }
}
