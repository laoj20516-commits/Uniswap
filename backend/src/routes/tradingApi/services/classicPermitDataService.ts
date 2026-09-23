/**
 * CLASSIC ERC-20 swap permitData for Trading API /quote (interface "Sign and swap").
 * Parity: apps/web usePermitAllowance.ts — expiration 30d, sigDeadline 30m, Date.now()-based.
 * Production: omit permitData when Permit2 → Universal Router allowance already covers the swap.
 *
 * Layering (production closed loop):
 * - Layer A = ERC-20 → Permit2 (`POST /v1/check_approval` → Approve and swap). Never inferred here.
 * - Layer B = Permit2 → UR EIP-712. This service only builds / reuses Layer B.
 * Local fork: when a connect-flow signature is stored for the live nonce, reuse those values
 * and return `permitSignature` so the interface can skip a second wallet sign for Layer B only.
 */

import { AllowanceTransfer, MaxAllowanceTransferAmount, type PermitSingle } from '@laotl5342/permit2-sdk'
import { BigNumber } from '@ethersproject/bignumber'
import { UNCONNECTED_ADDRESS, isUnconnectedSwapAddress } from '../../../constants/chainAddresses.js'
import { AddressValidator } from '../../../graphql/utils/validation.js'
import {
  getPermit2Address,
  getPermit2AllowanceSpenderAddress,
  type UniversalRouterVersion,
} from '../../../utils/permit2address.js'
import { getChainFromChainId } from '../../../types/chainInfo.types.js'
import { Chain } from '../../../types/chain.js'
import { readPermit2Allowance } from './approvalOnChainReads.js'
import { coercePermitNumericToString } from './lpPermit2MulticallEncoding.js'
import { loadApprovalConfig } from '../config/approvalConfig.js'
import { isLocalAnvilForkExclusiveQuoteMode } from '../../../services/config/quoteDataSourceConfig.js'
import type { QuoteRequest, QuoteResponse, ClassicQuote } from '../../../types/tradingApi.js'
import { findReusablePermit2Signature } from './reusablePermit2Signature.js'

const PERMIT_EXPIRATION_SECONDS = 60 * 60 * 24 * 30
const PERMIT_SIG_EXPIRATION_SECONDS = 60 * 30
/** Hard cap for quote-path Permit2 allowance on Anvil fork — quote UX must not wait on a busy node. */
const ANVIL_E2E_PERMIT_NONCE_TIMEOUT_MS = 2_000

export type ClassicPermitDataBuildResult = {
  permitData: NonNullable<QuoteResponse['permitData']>
  /** Present when a previously submitted connect-flow signature can be embedded in /v1/swap. */
  permitSignature?: string
}

function toDeadlineSeconds(offsetSeconds: number): number {
  return Math.floor(Date.now() / 1000) + offsetSeconds
}

function isNativeInputToken(tokenIn: string): boolean {
  return AddressValidator.isNativePlaceholder(tokenIn) || AddressValidator.isNativeAssetSymbol(tokenIn)
}

/**
 * Input-side raw amount the Universal Router will pull via Permit2.
 * Prefer classic quote `input.amount` (covers EXACT_OUTPUT); else request amount for EXACT_INPUT.
 */
function resolveRequiredInputAmount(
  requestBody: QuoteRequest & { amount?: string; type?: string },
  classicQuote?: ClassicQuote,
): BigNumber {
  const fromQuote = classicQuote?.input?.amount
  if (fromQuote != null && String(fromQuote).trim() !== '' && String(fromQuote) !== '0') {
    try {
      return BigNumber.from(fromQuote)
    } catch {
      // fall through
    }
  }
  const raw = requestBody.amount
  if (raw != null && String(raw).trim() !== '') {
    try {
      return BigNumber.from(raw)
    } catch {
      return BigNumber.from(0)
    }
  }
  return BigNumber.from(0)
}

/**
 * Build permit typed data for CLASSIC quotes when internal URA quote has no permitData.
 * Returns null for native input, unconnected swapper, USD spot quotes, or when Permit2→UR
 * allowance already covers the required input amount and is unexpired.
 */
export async function buildClassicPermitDataForQuote(params: {
  requestBody: QuoteRequest & { swapper?: string; isUSDQuote?: boolean }
  classicQuote?: ClassicQuote
  universalRouterVersion: UniversalRouterVersion
}): Promise<ClassicPermitDataBuildResult | null> {
  const { requestBody, classicQuote, universalRouterVersion } = params

  if (requestBody.isUSDQuote === true) {
    return null
  }

  const chainId = Number(requestBody.tokenInChainId)
  const tokenIn = String(requestBody.tokenIn ?? '')
  const swapper =
    (classicQuote?.swapper as string | undefined) ??
    (requestBody.swapper as string | undefined) ??
    ''

  if (!swapper || isUnconnectedSwapAddress(swapper) || swapper.toLowerCase() === UNCONNECTED_ADDRESS.toLowerCase()) {
    return null
  }

  if (!tokenIn || isNativeInputToken(tokenIn)) {
    return null
  }

  const chain = getChainFromChainId(chainId) ?? Chain.Ethereum
  if (!AddressValidator.isValid(tokenIn, chain)) {
    return null
  }

  const approvalConfig = loadApprovalConfig()
  const timeoutMs = isLocalAnvilForkExclusiveQuoteMode()
    ? Math.min(approvalConfig.allowanceCheckTimeout, ANVIL_E2E_PERMIT_NONCE_TIMEOUT_MS)
    : approvalConfig.allowanceCheckTimeout

  const snapshot = await readPermit2Allowance(
    swapper,
    tokenIn,
    chainId,
    timeoutMs,
    universalRouterVersion,
  )

  if (snapshot == null) {
    throw new Error('Permit2 nonce read unavailable')
  }

  const requiredAmount = resolveRequiredInputAmount(requestBody, classicQuote)
  const nowSec = Math.floor(Date.now() / 1000)
  if (
    requiredAmount.gt(0) &&
    snapshot.amount.gte(requiredAmount) &&
    snapshot.expiration.gt(nowSec)
  ) {
    return null
  }

  const permit2Address = getPermit2Address(chainId)
  const spender = getPermit2AllowanceSpenderAddress(chainId, universalRouterVersion)
  const nonce = Number(snapshot.nonce.toString())
  if (!Number.isFinite(nonce)) {
    throw new Error('Permit2 nonce read unavailable')
  }

  try {
    const reusable = await findReusablePermit2Signature({
      owner: swapper,
      chainId,
      token: tokenIn,
      spender,
      onChainNonce: nonce,
      requiredAmount,
    })
    if (reusable) {
      return {
        permitData: reusable.permitData,
        permitSignature: reusable.signature,
      }
    }
  } catch {
    // Fall through to a fresh permitData build — quote must not fail on DB issues.
  }

  const permit: PermitSingle = {
    details: {
      token: tokenIn,
      // Decimal string — avoid ethers BigNumber JSON `{ type, hex }` on the wire.
      amount: MaxAllowanceTransferAmount.toString(),
      expiration: toDeadlineSeconds(PERMIT_EXPIRATION_SECONDS),
      nonce,
    },
    spender,
    sigDeadline: toDeadlineSeconds(PERMIT_SIG_EXPIRATION_SECONDS),
  }

  const { domain, types, values } = AllowanceTransfer.getPermitData(permit, permit2Address, chainId)
  const details = values.details as {
    token: string
    amount: unknown
    expiration: unknown
    nonce: unknown
  }
  return {
    permitData: {
      domain,
      types,
      values: {
        details: {
          token: details.token,
          amount: coercePermitNumericToString(details.amount),
          expiration: coercePermitNumericToString(details.expiration),
          nonce: coercePermitNumericToString(details.nonce),
        },
        spender: values.spender as string,
        sigDeadline: coercePermitNumericToString(values.sigDeadline),
      },
    },
  }
}
