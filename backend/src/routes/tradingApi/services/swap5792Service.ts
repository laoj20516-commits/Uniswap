/**
 * EIP-5792 swap call assembly: approve (+ optional reset) → Permit2 approve → swap.
 * Used by POST /v1/swap_5792 so atomic batches match production ordering (not a single swap call).
 */

import { BigNumber } from '@ethersproject/bignumber'
import { encodePermit2ApproveCalldata } from 'utilities/src/calldata/encodePermit2ApproveCalldata.js'
import { getLogger } from '../../../utils/logger.js'
import { AddressValidator } from '../../../graphql/utils/validation.js'
import { isEvmNativeTokenAddressForFormat } from '../../../constants/addressSentinels.js'
import { NATIVE_ADDRESS_FOR_TRADING_API } from '../../../constants/chainAddresses.js'
import { getChainFromChainId } from '../../../types/chainInfo.types.js'
import { Chain } from '../../../types/chain.js'
import type {
  ClassicQuote,
  CreateSwap5792Request,
  CreateSwapRequest,
  TransactionRequest,
  TransactionRequest5792,
} from '../../../types/tradingApi.js'
import {
  getPermit2Address,
  getPermit2AllowanceSpenderAddress,
  type UniversalRouterVersion,
} from '../../../utils/permit2address.js'
import { parsePositiveChainId } from '../../../utils/permit2SubmitVerify.js'
import { readPermit2Allowance } from './approvalOnChainReads.js'
import { checkApprovalService } from './approvalService.js'
import { loadApprovalConfig } from '../config/approvalConfig.js'
import { createSwapService } from './swapService.js'

const PERMIT2_APPROVE_EXPIRATION_SECONDS = 60 * 60 * 24 * 30 // 30 days
/** Permit2 `approve` uses `uint160 amount`; not ERC20 MaxUint256. */
const PERMIT2_UINT160_MAX = BigNumber.from(2).pow(160).sub(1)

function isNonEmptyCall(tx: TransactionRequest | null | undefined): tx is TransactionRequest {
  return Boolean(tx?.to && tx.data && tx.data !== '0x')
}

export function transactionRequestTo5792Call(tx: TransactionRequest): TransactionRequest5792 {
  return {
    to: tx.to!,
    data: tx.data!,
    value: tx.value ?? '0',
    ...(tx.gasLimit != null && { gasLimit: tx.gasLimit }),
    ...(tx.maxFeePerGas != null && { maxFeePerGas: tx.maxFeePerGas }),
    ...(tx.maxPriorityFeePerGas != null && { maxPriorityFeePerGas: tx.maxPriorityFeePerGas }),
    ...(tx.gasPrice != null && { gasPrice: tx.gasPrice }),
  }
}

function encodePermit2ApproveTransaction(params: {
  walletAddress: string
  tokenAddress: string
  chainId: number
  amount: BigNumber
  expiration: number
  universalRouterVersion?: UniversalRouterVersion
}): TransactionRequest {
  const permit2Address = getPermit2Address(params.chainId)
  const spender = getPermit2AllowanceSpenderAddress(
    params.chainId,
    params.universalRouterVersion ?? '2.0',
  )
  const data = encodePermit2ApproveCalldata(
    params.tokenAddress,
    spender,
    BigInt(params.amount.toString()),
    params.expiration,
  )
  return {
    to: permit2Address,
    from: params.walletAddress,
    data,
    value: '0',
    chainId: params.chainId as TransactionRequest['chainId'],
  }
}

async function maybeBuildPermit2ApproveCall(params: {
  walletAddress: string
  tokenAddress: string
  chainId: number
  amountRaw: string
  includePermitTransaction: boolean
  universalRouterVersion?: UniversalRouterVersion
}): Promise<TransactionRequest | undefined> {
  const { walletAddress, tokenAddress, chainId, amountRaw, includePermitTransaction, universalRouterVersion } =
    params
  if (!includePermitTransaction) {
    return undefined
  }

  const approvalConfig = loadApprovalConfig()
  const requestedAmount = BigNumber.from(amountRaw)
  const permit2Allowance = await readPermit2Allowance(
    walletAddress,
    tokenAddress,
    chainId,
    approvalConfig.allowanceCheckTimeout,
    universalRouterVersion ?? '2.0',
  )

  const nowTimestampS = Math.floor(Date.now() / 1000)
  const permit2ToUrSufficient =
    permit2Allowance !== null &&
    permit2Allowance.amount.gte(requestedAmount) &&
    permit2Allowance.expiration.gt(nowTimestampS)

  if (permit2ToUrSufficient) {
    return undefined
  }

  const expiration = nowTimestampS + PERMIT2_APPROVE_EXPIRATION_SECONDS
  return encodePermit2ApproveTransaction({
    walletAddress,
    tokenAddress,
    chainId,
    amount: PERMIT2_UINT160_MAX,
    expiration,
    universalRouterVersion,
  })
}

function extractClassicSwapContext(quote: ClassicQuote): {
  walletAddress: string
  tokenAddress: string
  amount: string
  chainId: number
} | null {
  const walletAddress = quote.swapper
  const tokenAddress = quote.input?.token
  const amount = quote.input?.amount
  const chainId = parsePositiveChainId(quote.chainId as number | undefined)
  if (!walletAddress || !tokenAddress || !amount || chainId === null) {
    return null
  }
  return { walletAddress, tokenAddress, amount, chainId }
}

async function isNativeInputToken(tokenAddress: string, chainId: number): Promise<boolean> {
  const chain = getChainFromChainId(chainId) ?? Chain.Ethereum
  if (isEvmNativeTokenAddressForFormat(tokenAddress, chain)) {
    return true
  }
  const normalized =
    AddressValidator.normalizeToken(chain, tokenAddress) ??
    AddressValidator.normalizeNative(chain, tokenAddress) ??
    tokenAddress
  const { currencyFromChainAndAddress, isNativeCurrency } = await import(
    '../../../graphql/utils/currencyResolver.js'
  )
  const currency = currencyFromChainAndAddress(chain, normalized)
  return currency !== null && isNativeCurrency(currency)
}

export type BuildSwap5792CallsResult = {
  requestId: string
  from: string
  chainId: number
  calls: TransactionRequest5792[]
  gasFee?: string
}

/**
 * Builds ordered EIP-5792 calls for a classic swap: ERC20 approve(s) → Permit2 approve → swap.
 */
export async function buildSwap5792Calls(
  request: CreateSwap5792Request,
  options?: { universalRouterVersion?: UniversalRouterVersion },
): Promise<BuildSwap5792CallsResult> {
  const quote = request.quote as ClassicQuote
  const context = extractClassicSwapContext(quote)
  if (!context) {
    throw new Error('swap_5792 requires ClassicQuote with swapper, input token, amount, and chainId')
  }

  const { walletAddress, tokenAddress, amount, chainId } = context
  const calls: TransactionRequest5792[] = []

  const isNative = await isNativeInputToken(tokenAddress, chainId)
  if (!isNative) {
    const approvalResponse = await checkApprovalService({
      walletAddress,
      token: tokenAddress,
      amount,
      chainId,
    })

    if (isNonEmptyCall(approvalResponse.cancel)) {
      calls.push(transactionRequestTo5792Call(approvalResponse.cancel))
    }
    if (isNonEmptyCall(approvalResponse.approval)) {
      calls.push(transactionRequestTo5792Call(approvalResponse.approval))
    }

    const chain = getChainFromChainId(chainId) ?? Chain.Ethereum
    const normalizedToken =
      AddressValidator.normalizeToken(chain, tokenAddress) ??
      AddressValidator.normalizeNative(chain, tokenAddress) ??
      tokenAddress

    const permit2Approve = await maybeBuildPermit2ApproveCall({
      walletAddress,
      tokenAddress: normalizedToken,
      chainId,
      amountRaw: amount,
      includePermitTransaction: request.permitData != null,
      universalRouterVersion: options?.universalRouterVersion,
    })
    if (permit2Approve) {
      calls.push(transactionRequestTo5792Call(permit2Approve))
    }
  }

  const swapRequest: CreateSwapRequest = {
    quote: request.quote,
    ...(request.permitData != null && { permitData: request.permitData }),
    ...(request.deadline != null && { deadline: request.deadline }),
    ...(request.urgency != null && { urgency: request.urgency }),
  }

  const swapResponse = await createSwapService(swapRequest, {
    universalRouterVersion: options?.universalRouterVersion,
  })
  const swap = swapResponse.swap
  if (!swap?.to || !swap?.data || swap?.chainId == null) {
    throw new Error('Swap transaction missing required fields (to, data, chainId)')
  }

  calls.push(transactionRequestTo5792Call(swap))

  getLogger().info('swap5792Service: assembled calls', {
    callCount: calls.length,
    chainId,
    walletAddress,
    hasPermitData: request.permitData != null,
  })

  return {
    requestId: swapResponse.requestId,
    from: swap.from ?? walletAddress ?? NATIVE_ADDRESS_FOR_TRADING_API,
    chainId: swap.chainId as number,
    calls,
    ...(swapResponse.gasFee != null && { gasFee: swapResponse.gasFee }),
  }
}
