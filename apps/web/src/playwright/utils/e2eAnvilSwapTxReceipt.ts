import { createAnvilRpcClientForUrl } from 'playwright/anvil/utils'
import type { AnvilTestClient } from 'playwright/anvil/types'
import { E2E_PERMIT2_ALLOWANCE_EXPIRED_SELECTOR, E2E_V3_TOO_LITTLE_RECEIVED_SELECTOR } from 'utilities/src/e2e/swapForkSlippage'
import type { Hash } from 'viem'

export type AnvilSwapTxInspection = {
  hash: Hash
  status: 'success' | 'reverted' | 'pending'
  revertSelector?: string
  revertLabel?: string
}

function extractRevertSelector(revertData: string | undefined): string | undefined {
  if (!revertData || !revertData.startsWith('0x') || revertData.length < 10) {
    return undefined
  }
  return revertData.slice(0, 10).toLowerCase()
}

function revertLabelForSelector(selector: string | undefined): string | undefined {
  if (!selector) {
    return undefined
  }
  if (selector === E2E_V3_TOO_LITTLE_RECEIVED_SELECTOR) {
    return 'V3TooLittleReceived(slippage)'
  }
  if (selector === E2E_PERMIT2_ALLOWANCE_EXPIRED_SELECTOR) {
    return 'Permit2AllowanceExpired'
  }
  return selector
}

function findTraceRevertData(trace: unknown): string | undefined {
  if (!trace || typeof trace !== 'object') {
    return undefined
  }
  const node = trace as { error?: string; output?: string; revertReason?: string; calls?: unknown[] }
  if (typeof node.output === 'string' && node.output.startsWith('0x') && node.output.length > 10) {
    return node.output
  }
  if (typeof node.revertReason === 'string' && node.revertReason.startsWith('0x')) {
    return node.revertReason
  }
  if (Array.isArray(node.calls)) {
    for (const call of node.calls) {
      const nested = findTraceRevertData(call)
      if (nested) {
        return nested
      }
    }
  }
  return undefined
}

async function inspectWithClient(
  client: AnvilTestClient,
  txHash: Hash,
): Promise<AnvilSwapTxInspection> {
  const receipt = await client.getTransactionReceipt({ hash: txHash }).catch(() => null)
  if (!receipt) {
    return { hash: txHash, status: 'pending' }
  }
  if (receipt.status === 'success') {
    return { hash: txHash, status: 'success' }
  }

  let revertSelector: string | undefined
  try {
    const trace = await client.request({
      method: 'debug_traceTransaction',
      params: [txHash, { tracer: 'callTracer' }],
    })
    if (trace && typeof trace === 'object' && 'output' in trace) {
      revertSelector = extractRevertSelector((trace as { output?: string }).output)
    }
    if (!revertSelector || revertSelector === '0x00000000') {
      revertSelector = extractRevertSelector(findTraceRevertData(trace))
    }
  } catch {
    // Best-effort; receipt.status=reverted is enough for fail-fast.
  }

  return {
    hash: txHash,
    status: 'reverted',
    revertSelector,
    revertLabel: revertLabelForSelector(revertSelector),
  }
}

export async function inspectAnvilSwapTxReceipt(
  rpcHttpUrl: string,
  txHash: Hash,
): Promise<AnvilSwapTxInspection> {
  const client = createAnvilRpcClientForUrl(rpcHttpUrl)
  return inspectWithClient(client, txHash)
}

export async function inspectLatestAnvilSwapTxReceipts(
  rpcHttpUrl: string,
  txHashes: readonly Hash[],
): Promise<AnvilSwapTxInspection[]> {
  const unique = [...new Set(txHashes)]
  const client = createAnvilRpcClientForUrl(rpcHttpUrl)
  const results: AnvilSwapTxInspection[] = []
  for (const hash of unique) {
    results.push(await inspectWithClient(client, hash))
  }
  return results
}

export function formatAnvilSwapTxInspection(inspection: AnvilSwapTxInspection): string {
  if (inspection.status === 'pending') {
    return `tx=${inspection.hash} status=pending`
  }
  if (inspection.status === 'success') {
    return `tx=${inspection.hash} status=success`
  }
  return [
    `tx=${inspection.hash} status=reverted`,
    inspection.revertLabel ? `revert=${inspection.revertLabel}` : undefined,
    inspection.revertSelector ? `selector=${inspection.revertSelector}` : undefined,
  ]
    .filter(Boolean)
    .join(' ')
}
