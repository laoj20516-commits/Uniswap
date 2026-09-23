import {
  SWAP_E2E_PIPELINE_ISSUE_CODES,
  buildSwapAmplitudeE2eContext,
  buildSwapConfirmedToastMissingE2eContext,
  formatSwapFormForensicsForError,
  type SwapE2eFormForensics,
} from 'utilities/src/e2e/swapForensics.js'

describe('formatSwapFormForensicsForError', () => {
  it('should include review CTA and trace issue summary', () => {
    const forensics: SwapE2eFormForensics = {
      capturedAt: 1,
      path: '/swap',
      href: 'http://localhost:3000/swap',
      reviewButtonText: 'Finalizing quote',
      actionableReviewButtonText: 'Finalizing quote',
      reviewSwapTestIdVisible: true,
      reviewRoleMatchVisible: false,
      reviewButtonEnabled: true,
      swapReviewModalShellOpen: false,
      visibleWarningModalButtons: [],
      amountInputIn: '0.01',
      amountInputOut: '0.009',
      amountInputInActionability: null,
      walletConnectedVisible: true,
      reviewSubmitButtonText: 'Swap',
      reviewSubmitButtonEnabled: true,
      swapApprovalDiagnostic: null,
      walletCapabilitiesDiagnostic: null,
      visiblePendingLabels: ['Finalizing quote'],
      swapDiagnosticsCount: 2,
      recentSwapDiagnostics: [],
      traceIssueCount: 1,
      recentTraceIssues: [
        { code: 'SWAP_ONCHAIN_FAILED', message: 'Onchain swap transaction failed' },
      ],
      traceSpanCount: 2,
      recentTraceSpans: [
        {
          op: 'check_approval',
          name: 'Check approval',
          durationMs: 1200,
          data: { needsApproval: true },
        },
      ],
    }

    const formatted = formatSwapFormForensicsForError(forensics)
    expect(formatted).toContain('reviewTestId=true')
    expect(formatted).toContain('Finalizing quote')
    expect(formatted).toContain('SWAP_ONCHAIN_FAILED')
  })
})

describe('swap Amplitude / toast E2E context builders', () => {
  it('should build amplitude context with hash and TTS props', () => {
    expect(
      buildSwapAmplitudeE2eContext({
        eventType: 'Swap Transaction Completed',
        hash: '0xabc',
        timeToSwap: 1200,
        timeToSwapSinceFirstInput: 3400,
      }),
    ).toEqual({
      eventType: 'Swap Transaction Completed',
      hash: '0xabc',
      time_to_swap: 1200,
      time_to_swap_since_first_input: 3400,
    })
  })

  it('should expose toast/TTS pipeline issue codes', () => {
    expect(SWAP_E2E_PIPELINE_ISSUE_CODES.CONFIRMED_TOAST_MISSING).toBe(
      'SWAP_CONFIRMED_TOAST_MISSING',
    )
    expect(SWAP_E2E_PIPELINE_ISSUE_CODES.TTS_AMPLITUDE_MISSING).toBe('SWAP_TTS_AMPLITUDE_MISSING')
    expect(SWAP_E2E_PIPELINE_ISSUE_CODES.TTS_AMPLITUDE_EMITTED).toBe('SWAP_TTS_AMPLITUDE_EMITTED')
  })

  it('should build confirmed toast missing context', () => {
    expect(
      buildSwapConfirmedToastMissingE2eContext({
        hash: '0xdef',
        formReady: true,
        dismissMs: 10_000,
        walletRpcMethods: ['eth_sendTransaction'],
      }),
    ).toEqual({
      hash: '0xdef',
      formReady: true,
      dismissMs: 10_000,
      walletRpcMethods: ['eth_sendTransaction'],
    })
  })
})
