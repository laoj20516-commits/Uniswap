import { getAccount, getConnectorClient } from '@wagmi/core'
import { popupRegistry } from 'components/Popups/registry'
import { PopupType } from 'components/Popups/types'
import { wagmiConfig } from 'components/Web3Provider/wagmiConfig'
import {
  HandleOnChainStepParams,
  watchForInterruption,
} from 'state/sagas/transactions/utils'
import { addTransaction } from 'state/transactions/reducer'
import { handleGetCapabilities } from 'state/walletCapabilities/lib/handleGetCapabilities'
import { setCapabilitiesByChain } from 'state/walletCapabilities/reducer'
import { getDefaultStore } from 'jotai'
import { call, put } from 'typed-redux-saga'
import { oneClickSwapOverrideDisabledAtom } from 'uniswap/src/features/transactions/components/settings/oneClickSwapOverrideAtom'
import { OnChainTransactionStepBatched } from 'uniswap/src/features/transactions/steps/types'
import { ValidatedTransactionRequest } from 'uniswap/src/features/transactions/swap/utils/trade'
import { didUserReject } from 'utils/swapErrorToUserReadableMessage'
import type { Hex } from 'viem'

const CURRENT_SEND_CALLS_VERSION = '2.0.0'

function toRpcHexValue(value: ValidatedTransactionRequest['value']): string {
  if (value === undefined || value === null) {
    return '0x0'
  }
  if (typeof value === 'string') {
    return value.startsWith('0x') ? value : `0x${BigInt(value).toString(16)}`
  }
  // ethers BigNumber / bigint / number
  try {
    return `0x${BigInt(value.toString()).toString(16)}`
  } catch {
    return '0x0'
  }
}

async function sendCalls(params: {
  batchedTxRequests: ValidatedTransactionRequest[]
  from: string
  chainId: number
}): Promise<string> {
  const { batchedTxRequests, from } = params
  const chainId = `0x${params.chainId.toString(16)}` as Hex

  // Prefer the wagmi connector client (same EIP-1193 path as getCapabilities / Playwright mock wrap).
  // ethers `JsonRpcSigner.provider.send` can hang or miss wallet_* shims when the transport is HTTP-backed.
  const client = await getConnectorClient(wagmiConfig, { chainId: params.chainId })
  const calls = batchedTxRequests.map(({ to, data, value }) => ({
    to: to as Hex | undefined,
    data: (data ?? '0x') as Hex,
    value: toRpcHexValue(value) as Hex,
  }))

  const result = await client.request({
    method: 'wallet_sendCalls',
    params: [
      {
        version: CURRENT_SEND_CALLS_VERSION,
        calls,
        from: from as Hex,
        chainId,
        atomicRequired: true,
      },
    ],
  })

  // EIP-5792 wallets may return `{ id }` or a bare batch id string.
  const batchId = typeof result === 'string' ? result : (result as { id?: string } | null)?.id
  if (typeof batchId !== 'string' || batchId.length === 0) {
    throw new Error('wallet_sendCalls did not return a batch id')
  }
  return batchId
}

export function* handleAtomicSendCalls(
  params: Omit<HandleOnChainStepParams, 'step'> & {
    step: OnChainTransactionStepBatched
  },
) {
  const { step, info, account, ignoreInterrupt } = params
  const from = account.address
  const { batchedTxRequests } = step
  const chainId = batchedTxRequests[0].chainId

  try {
    // Add a watcher to check if the transaction flow during user input
    const { throwIfInterrupted } = yield* watchForInterruption(ignoreInterrupt)

    const batchId = yield* call(() => sendCalls({ batchedTxRequests, from, chainId }))

    const connectorId = getAccount(wagmiConfig).connector?.id
    const batchInfo = { connectorId, batchId, chainId }

    // Add transaction to local state to start polling for status
    yield* put(addTransaction({ from: account.address, info, hash: batchId, chainId, batchInfo }))

    // Pending until activity finalize replaces (Infinity — same as classic skip-wait pending toast).
    popupRegistry.addPopup({ type: PopupType.Transaction, hash: batchId, chainId }, batchId, Infinity)

    // If the transaction flow was interrupted, throw an error after the step has completed
    yield* call(throwIfInterrupted)

    return batchId
  } catch (error) {
    // Specific handling for when the user rejects
    if ((error as { code?: number })?.code === 5750 || isMetaMaskNonTypicalRejection(error)) {
      const updatedCapabilities = yield* call(handleGetCapabilities)
      if (updatedCapabilities) {
        // A wallet may update its capabilities after a transaction is sent, so we refresh state here so that subsequent transactions use the updated capabilities
        yield* put(setCapabilitiesByChain(updatedCapabilities))
      }
      // Disable one-click swap for next time when user rejects batch (WEB-7763). Jotai v2: saga writes atom directly.
      getDefaultStore().set(oneClickSwapOverrideDisabledAtom, true)
    }
    throw error
  }
}

/**
 * MetaMask used to return -32603 (Internal Error) instead of 5750 when user rejected wallet_sendCalls
 * (e.g. rejecting the upgrade to Smart Contract Account). Fixed in MetaMask 12.19.0 (issue #32956, PR #32957).
 * We still treat -32603 + user-rejection semantics as rejection for backward compatibility with MetaMask < 12.19.0.
 * See: https://github.com/MetaMask/metamask-extension/issues/32956
 */
function isMetaMaskNonTypicalRejection(error: unknown): boolean {
  return didUserReject(error) && (error as { code?: number }).code === -32603
}
