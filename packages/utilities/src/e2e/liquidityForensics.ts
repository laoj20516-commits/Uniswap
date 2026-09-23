import type { E2eJsonObject } from 'utilities/src/e2e/types'

/** Stable E2E issue codes for LP create / increase / decrease saga flows. */
export const LiquidityE2eIssueCode = {
  TxStep: 'LIQUIDITY_TX_STEP',
  WaitReceiptStarted: 'LIQUIDITY_WAIT_RECEIPT_STARTED',
  WaitReceiptCompleted: 'LIQUIDITY_WAIT_RECEIPT_COMPLETED',
  WaitReceiptFailed: 'LIQUIDITY_WAIT_RECEIPT_FAILED',
  WaitReceiptSkipped: 'LIQUIDITY_WAIT_RECEIPT_SKIPPED',
  WaitReceiptRaceSettled: 'LIQUIDITY_WAIT_RECEIPT_RACE_SETTLED',
  WaitReceiptProbe: 'LIQUIDITY_WAIT_RECEIPT_PROBE',
  WaitReceiptFinalizeDispatched: 'LIQUIDITY_WAIT_RECEIPT_FINALIZE_DISPATCHED',
  SagaFailed: 'LIQUIDITY_SAGA_FAILED',
  ConfirmTimeout: 'LIQUIDITY_CONFIRM_TIMEOUT',
} as const

export type LiquidityE2eIssueCode =
  (typeof LiquidityE2eIssueCode)[keyof typeof LiquidityE2eIssueCode]

export const LIQUIDITY_E2E_ISSUE_CODES: ReadonlySet<string> = new Set(
  Object.values(LiquidityE2eIssueCode),
)

export type LiquidityWaitReceiptSource =
  | 'redux_store'
  | 'proxy_fetch'
  | 'wagmi_receipt'
  | 'finalize_action'
  | 'wallet_response_wait'
  | 'background_spawn'

export type LiquidityWaitRaceWinner = 'wallet_response_wait' | 'store_or_rpc'

export function buildLiquidityTxStepE2eContext(input: {
  stepType: string
  status: string
  hash?: string
  chainId?: number
  extra?: E2eJsonObject
}): E2eJsonObject {
  return {
    stepType: input.stepType,
    status: input.status,
    ...(input.hash ? { hash: input.hash } : {}),
    ...(input.chainId !== undefined ? { chainId: input.chainId } : {}),
    ...(input.extra ?? {}),
  }
}

export function buildLiquidityWaitReceiptE2eContext(input: {
  stepType: string
  hash: string
  chainId: number
  source?: LiquidityWaitReceiptSource
  probeStatus?: string
  probeSource?: string
  raceWinner?: LiquidityWaitRaceWinner
  elapsedMs?: number
  extra?: E2eJsonObject
}): E2eJsonObject {
  return {
    stepType: input.stepType,
    hash: input.hash,
    chainId: input.chainId,
    ...(input.source ? { source: input.source } : {}),
    ...(input.probeStatus ? { probeStatus: input.probeStatus } : {}),
    ...(input.probeSource ? { probeSource: input.probeSource } : {}),
    ...(input.raceWinner ? { raceWinner: input.raceWinner } : {}),
    ...(input.elapsedMs !== undefined ? { elapsedMs: input.elapsedMs } : {}),
    ...(input.extra ?? {}),
  }
}

export function buildLiquiditySagaFailedE2eContext(input: {
  message: string
  stepType?: string
  hash?: string
  extra?: E2eJsonObject
}): E2eJsonObject {
  return {
    message: input.message,
    ...(input.stepType ? { stepType: input.stepType } : {}),
    ...(input.hash ? { hash: input.hash } : {}),
    ...(input.extra ?? {}),
  }
}

type WaitDiagnosticBuckets = {
  waitStarted: string[]
  waitCompleted: Array<{ stepType: string; source?: string }>
  waitSkipped: Array<{ stepType: string; reason?: string }>
  raceSettled: Array<{ stepType: string; winner?: string }>
  lastProbes: Array<{ stepType?: string; probeStatus?: string; probeSource?: string }>
  finalizeDispatched: string[]
  txSteps: Array<{ stepType?: string; status?: string }>
}

function emptyWaitDiagnosticBuckets(): WaitDiagnosticBuckets {
  return {
    waitStarted: [],
    waitCompleted: [],
    waitSkipped: [],
    raceSettled: [],
    lastProbes: [],
    finalizeDispatched: [],
    txSteps: [],
  }
}

function matchesWaitSource(source: string, codeSuffix: string, diagnosticSource: string): boolean {
  return source.includes(codeSuffix) || source === diagnosticSource
}

type WaitDiagnosticKind =
  | 'started'
  | 'completed'
  | 'skipped'
  | 'race'
  | 'probe'
  | 'finalize'
  | 'txStep'
  | 'other'

function classifyWaitDiagnosticSource(source: string): WaitDiagnosticKind {
  if (matchesWaitSource(source, 'WAIT_RECEIPT_STARTED', 'wait.receipt.started')) {
    return 'started'
  }
  if (matchesWaitSource(source, 'WAIT_RECEIPT_COMPLETED', 'wait.receipt.completed')) {
    return 'completed'
  }
  if (matchesWaitSource(source, 'WAIT_RECEIPT_SKIPPED', 'wait.receipt.skipped')) {
    return 'skipped'
  }
  if (matchesWaitSource(source, 'WAIT_RECEIPT_RACE_SETTLED', 'wait.receipt.race_settled')) {
    return 'race'
  }
  if (matchesWaitSource(source, 'WAIT_RECEIPT_PROBE', 'wait.receipt.probe')) {
    return 'probe'
  }
  if (
    matchesWaitSource(
      source,
      'WAIT_RECEIPT_FINALIZE_DISPATCHED',
      'wait.receipt.finalize_dispatched',
    )
  ) {
    return 'finalize'
  }
  if (source.startsWith('tx.step.') || source.includes('LIQUIDITY_TX_STEP')) {
    return 'txStep'
  }
  return 'other'
}

type WaitAppendFn = (
  buckets: WaitDiagnosticBuckets,
  detail: E2eJsonObject,
  stepType: string | undefined,
) => void

const WAIT_DIAGNOSTIC_APPENDERS: Record<Exclude<WaitDiagnosticKind, 'other'>, WaitAppendFn> = {
  started: (buckets, _detail, stepType) => {
    if (stepType) {
      buckets.waitStarted.push(stepType)
    }
  },
  completed: (buckets, detail, stepType) => {
    buckets.waitCompleted.push({
      stepType: stepType ?? 'unknown',
      source: typeof detail.source === 'string' ? detail.source : undefined,
    })
  },
  skipped: (buckets, detail, stepType) => {
    buckets.waitSkipped.push({
      stepType: stepType ?? 'unknown',
      reason: typeof detail.reason === 'string' ? detail.reason : undefined,
    })
  },
  race: (buckets, detail, stepType) => {
    buckets.raceSettled.push({
      stepType: stepType ?? 'unknown',
      winner: typeof detail.raceWinner === 'string' ? detail.raceWinner : undefined,
    })
  },
  probe: (buckets, detail, stepType) => {
    buckets.lastProbes.push({
      stepType,
      probeStatus: typeof detail.probeStatus === 'string' ? detail.probeStatus : undefined,
      probeSource: typeof detail.probeSource === 'string' ? detail.probeSource : undefined,
    })
  },
  finalize: (buckets, _detail, stepType) => {
    if (stepType) {
      buckets.finalizeDispatched.push(stepType)
    }
  },
  txStep: (buckets, detail, stepType) => {
    buckets.txSteps.push({
      stepType,
      status: typeof detail.status === 'string' ? detail.status : undefined,
    })
  },
}

function appendWaitDiagnostic(
  buckets: WaitDiagnosticBuckets,
  kind: WaitDiagnosticKind,
  detail: E2eJsonObject,
  stepType: string | undefined,
): void {
  if (kind === 'other') {
    return
  }
  WAIT_DIAGNOSTIC_APPENDERS[kind](buckets, detail, stepType)
}

function ingestWaitDiagnosticEvent(
  buckets: WaitDiagnosticBuckets,
  event: { source: string; detail?: E2eJsonObject },
): void {
  const detail = event.detail ?? {}
  const stepType = typeof detail.stepType === 'string' ? detail.stepType : undefined
  appendWaitDiagnostic(buckets, classifyWaitDiagnosticSource(event.source), detail, stepType)
}

/**
 * Summarize LP wait-receipt diagnostics so ConfirmTimeout points at the stuck step
 * (e.g. Increase initiated without wait / wait skipped) instead of guessing.
 */
export function summarizeLiquidityWaitDiagnostics(
  diagnostics: ReadonlyArray<{ source: string; detail?: E2eJsonObject }>,
): E2eJsonObject {
  const buckets = emptyWaitDiagnosticBuckets()
  for (const event of diagnostics) {
    ingestWaitDiagnosticEvent(buckets, event)
  }

  const startedIncomplete = buckets.waitStarted.filter(
    (step) => !buckets.waitCompleted.some((done) => done.stepType === step),
  )
  const initiatedSteps = buckets.txSteps
    .filter((step) => step.status === 'initiated' && step.stepType)
    .map((step) => step.stepType as string)
  const completedSteps = new Set(
    buckets.txSteps
      .filter((step) => step.status === 'complete' && step.stepType)
      .map((step) => step.stepType),
  )
  const initiatedIncomplete = initiatedSteps.filter((step) => !completedSteps.has(step))

  return {
    waitStartedCount: buckets.waitStarted.length,
    waitCompletedCount: buckets.waitCompleted.length,
    waitSkippedCount: buckets.waitSkipped.length,
    waitStarted: buckets.waitStarted,
    waitCompleted: buckets.waitCompleted.slice(-8),
    waitSkipped: buckets.waitSkipped.slice(-8),
    raceSettled: buckets.raceSettled.slice(-8),
    finalizeDispatched: buckets.finalizeDispatched.slice(-8),
    startedIncomplete,
    initiatedIncomplete,
    lastProbes: buckets.lastProbes.slice(-6),
    recentTxSteps: buckets.txSteps.slice(-10),
  }
}

export function buildLiquidityConfirmTimeoutE2eContext(input: {
  successTitle: string
  /** V4 position NFT balance (`balanceOf`) — viem `bigint`, serialized for E2E JSON. */
  nftBefore: bigint
  nftNow: bigint
  sentHashes: string[]
  walletMethods: string[]
  lastDiagnosticsSource?: string
  lastDiagnosticsDetail?: E2eJsonObject
  waitSummary?: E2eJsonObject
  restSummary?: E2eJsonObject
  successTitleVisible?: boolean
  pagePath?: string
}): E2eJsonObject {
  const nftMintedOnChain = input.nftNow > input.nftBefore
  return {
    successTitle: input.successTitle,
    nftBefore: input.nftBefore.toString(),
    nftNow: input.nftNow.toString(),
    nftMintedOnChain,
    sentHashCount: input.sentHashes.length,
    sentHashes: input.sentHashes.slice(0, 8),
    walletMethods: input.walletMethods.slice(0, 12),
    ...(input.successTitleVisible !== undefined
      ? { successTitleVisible: input.successTitleVisible }
      : {}),
    ...(input.pagePath ? { pagePath: input.pagePath } : {}),
    ...(input.lastDiagnosticsSource ? { lastDiagnosticsSource: input.lastDiagnosticsSource } : {}),
    ...(input.lastDiagnosticsDetail ? { lastDiagnosticsDetail: input.lastDiagnosticsDetail } : {}),
    ...(input.waitSummary ? { waitSummary: input.waitSummary } : {}),
    ...(input.restSummary ? { restSummary: input.restSummary } : {}),
  }
}
