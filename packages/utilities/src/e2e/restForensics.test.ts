import { RestE2eIssueCode, summarizeRestDiagnostics } from 'utilities/src/e2e/restForensics'

describe('restForensics', () => {
  it('exposes stable REST E2E issue codes for Slack / failure diagnostics', () => {
    expect(RestE2eIssueCode.ListPoolsCompleted).toBe('REST_LIST_POOLS_COMPLETED')
    expect(RestE2eIssueCode.ListPoolsEmpty).toBe('REST_LIST_POOLS_EMPTY')
    expect(RestE2eIssueCode.PoolFromRestFailed).toBe('REST_POOL_FROM_REST_FAILED')
    expect(RestE2eIssueCode.CreateRangeUiGateTimeout).toBe('REST_CREATE_RANGE_UI_GATE_TIMEOUT')
    expect(RestE2eIssueCode.ListPositionsEmpty).toBe('REST_LIST_POSITIONS_EMPTY')
    expect(RestE2eIssueCode.GetPositionEmpty).toBe('REST_GET_POSITION_EMPTY')
    expect(RestE2eIssueCode.GetPositionCompleted).toBe('REST_GET_POSITION_COMPLETED')
  })

  it('should flag poolIdWithoutSdkPool when REST completed but rebuild failed', () => {
    const summary = summarizeRestDiagnostics([
      {
        source: 'rest.listPools.completed',
        detail: {
          poolCount: 1,
          poolId: '0xpool',
          hasSqrtPriceX96: true,
          hasLiquidity: true,
          hasTick: true,
        },
      },
      {
        source: 'rest.poolFromRest.failed',
        detail: {
          hasRestPool: true,
          hasPoolId: true,
          poolId: '0xpool',
          hasSdkPool: false,
          reason: 'missing_fields:tick',
        },
      },
    ])

    expect(summary.listCompleted).toBe(1)
    expect(summary.poolFailed).toBe(1)
    expect(summary.hasPoolId).toBe(true)
    expect(summary.hasSdkPool).toBe(false)
    expect(summary.poolIdWithoutSdkPool).toBe(true)
  })

  it('should summarize ListPositions empty vs completed for Remove/Increase forensics', () => {
    const emptySummary = summarizeRestDiagnostics([
      {
        source: 'rest.listPositions.empty',
        detail: { positionCount: 0, address: '0xabc' },
      },
    ])
    expect(emptySummary.listPositionsEmpty).toBe(1)
    expect(emptySummary.listPositionsCompleted).toBe(0)
    expect(emptySummary.lastListPositions).toEqual({ positionCount: 0, address: '0xabc' })

    const completedSummary = summarizeRestDiagnostics([
      {
        source: 'rest.listPositions.completed',
        detail: { positionCount: 2, firstTokenId: '42' },
      },
    ])
    expect(completedSummary.listPositionsCompleted).toBe(1)
    expect(completedSummary.lastListPositions).toMatchObject({
      positionCount: 2,
      firstTokenId: '42',
    })
  })

  it('should flag getPositionWithoutPayload when GetPosition returns empty', () => {
    const summary = summarizeRestDiagnostics([
      {
        source: 'rest.getPosition.empty',
        detail: { hasPosition: false, tokenId: '7', chainId: 1 },
      },
    ])
    expect(summary.getPositionEmpty).toBe(1)
    expect(summary.hasPosition).toBe(false)
    expect(summary.getPositionWithoutPayload).toBe(true)
    expect(summary.lastGetPosition).toMatchObject({ hasPosition: false, tokenId: '7' })
  })

  it('should not invent ListPools completion from unrelated diagnostics', () => {
    const summary = summarizeRestDiagnostics([
      {
        source: 'tx.step.Permit2Transaction.initiated',
        detail: { stepType: 'Permit2Transaction', status: 'initiated' },
      },
    ])
    expect(summary.listStarted).toBe(0)
    expect(summary.listCompleted).toBe(0)
    expect(summary.listPositionsStarted).toBe(0)
    expect(summary.getPositionStarted).toBe(0)
    expect(summary.poolIdWithoutSdkPool).toBe(false)
  })
})
