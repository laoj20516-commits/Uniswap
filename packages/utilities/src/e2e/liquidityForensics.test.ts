import {
  LiquidityE2eIssueCode,
  summarizeLiquidityWaitDiagnostics,
} from 'utilities/src/e2e/liquidityForensics'

describe('liquidityForensics', () => {
  it('exposes stable LP E2E issue codes for Slack / failure diagnostics', () => {
    expect(LiquidityE2eIssueCode.WaitReceiptCompleted).toBe('LIQUIDITY_WAIT_RECEIPT_COMPLETED')
    expect(LiquidityE2eIssueCode.WaitReceiptSkipped).toBe('LIQUIDITY_WAIT_RECEIPT_SKIPPED')
    expect(LiquidityE2eIssueCode.WaitReceiptRaceSettled).toBe('LIQUIDITY_WAIT_RECEIPT_RACE_SETTLED')
    expect(LiquidityE2eIssueCode.WaitReceiptProbe).toBe('LIQUIDITY_WAIT_RECEIPT_PROBE')
    expect(LiquidityE2eIssueCode.WaitReceiptFinalizeDispatched).toBe(
      'LIQUIDITY_WAIT_RECEIPT_FINALIZE_DISPATCHED',
    )
    expect(LiquidityE2eIssueCode.ConfirmTimeout).toBe('LIQUIDITY_CONFIRM_TIMEOUT')
    expect(LiquidityE2eIssueCode.SagaFailed).toBe('LIQUIDITY_SAGA_FAILED')
  })

  it('should summarize incomplete Increase wait without inventing completion', () => {
    const summary = summarizeLiquidityWaitDiagnostics([
      {
        source: 'tx.step.Permit2Transaction.initiated',
        detail: { stepType: 'Permit2Transaction', status: 'initiated' },
      },
      {
        source: 'wait.receipt.started',
        detail: { stepType: 'Permit2Transaction', hash: '0xa' },
      },
      {
        source: 'wait.receipt.completed',
        detail: { stepType: 'Permit2Transaction', hash: '0xa', source: 'proxy_fetch' },
      },
      {
        source: 'tx.step.IncreasePositionTransaction.initiated',
        detail: { stepType: 'IncreasePositionTransaction', status: 'initiated' },
      },
      {
        source: 'wait.receipt.started',
        detail: { stepType: 'IncreasePositionTransaction', hash: '0xb' },
      },
      {
        source: 'wait.receipt.probe',
        detail: {
          stepType: 'IncreasePositionTransaction',
          probeStatus: 'pending',
          probeSource: 'proxy_empty',
        },
      },
    ])

    expect(summary.startedIncomplete).toEqual(['IncreasePositionTransaction'])
    expect(summary.waitCompletedCount).toBe(1)
    expect(summary.initiatedIncomplete).toEqual([
      'Permit2Transaction',
      'IncreasePositionTransaction',
    ])
    expect(summary.lastProbes).toEqual([
      {
        stepType: 'IncreasePositionTransaction',
        probeStatus: 'pending',
        probeSource: 'proxy_empty',
      },
    ])
  })

  it('should surface wait.skipped so ConfirmTimeout does not look like a stuck probe', () => {
    const summary = summarizeLiquidityWaitDiagnostics([
      {
        source: 'tx.step.IncreasePositionTransaction.initiated',
        detail: { stepType: 'IncreasePositionTransaction', status: 'initiated' },
      },
      {
        source: 'wait.receipt.skipped',
        detail: {
          stepType: 'IncreasePositionTransaction',
          hash: '0xb',
          reason: 'shouldWaitForConfirmation=false',
        },
      },
      {
        source: 'tx.step.IncreasePositionTransaction.complete',
        detail: { stepType: 'IncreasePositionTransaction', status: 'complete', hash: '0xb' },
      },
    ])

    expect(summary.waitSkippedCount).toBe(1)
    expect(summary.waitSkipped).toEqual([
      {
        stepType: 'IncreasePositionTransaction',
        reason: 'shouldWaitForConfirmation=false',
      },
    ])
    expect(summary.startedIncomplete).toEqual([])
    expect(summary.initiatedIncomplete).toEqual([])
  })
})
