/**
 * OffRampTransferDetails Service
 *
 * Unified sessionId-based handler for MoonPay and Meld:
 * 1. First tries Cloudflare FOR Gateway with { sessionId } (Meld supports this natively)
 * 2. If Gateway fails, falls back to MoonPay API (Get Sell transaction by External identifier)
 *    to resolve MoonPay sessions by externalTransactionId (= sessionId)
 *
 * Env (optional for MoonPay fallback):
 * - MOONPAY_API_KEY: Publishable key (pk_*) for MoonPay API
 * - MOONPAY_SECRET_KEY: Secret key for RSA-SHA256 signing (required for MoonPay API calls)
 */

import axios, { type AxiosError } from 'axios'
import crypto from 'crypto'
import { getLogger } from '../../../utils/logger.js'
import { getCurrentTimestamp } from '../../../services/time-helpers/index.js'

const FOR_GATEWAY_BASE = 'https://for.interface.gateway.uniswap.org'
const FOR_GATEWAY_PATH = '/v2/FOR.v1.FORService'
const MOONPAY_API_BASE = process.env.MOONPAY_API_URL ?? process.env.REACT_APP_MOONPAY_API ?? 'https://api.moonpay.com'

export type OffRampTransferDetailsResponse = {
  chainId: string
  provider: string
  tokenAddress: string
  baseCurrencyCode: string
  baseCurrencyAmount: number
  depositWalletAddress: string
  logos: {
    darkLogo: string
    lightLogo: string
    darkFullLogo: string
    lightFullLogo: string
  }
  depositWalletAddressTag?: string
  errorCode?: string
}

/** MoonPay sell transaction response (partial, for mapping) */
interface MoonPaySellTransaction {
  id?: string
  externalTransactionId?: string
  status?: string
  baseCurrencyAmount?: number
  quoteCurrencyAmount?: number
  baseCurrencyId?: string
  baseCurrency?: { code?: string; name?: string; metadata?: { contractAddress?: string; chainId?: number } }
  depositAddress?: string
  refundWalletAddress?: string
  walletAddress?: string
  network?: { chainId?: number; name?: string }
  [key: string]: unknown
}

const MOONPAY_LOGOS = {
  darkLogo: 'https://images-serviceprovider.meld.io/MOONPAY/short_logo_dark.png',
  lightLogo: 'https://images-serviceprovider.meld.io/MOONPAY/short_logo_light.png',
  darkFullLogo: 'https://images-serviceprovider.meld.io/MOONPAY/full_logo_dark.png',
  lightFullLogo: 'https://images-serviceprovider.meld.io/MOONPAY/full_logo_light.png',
}

/**
 * Generate MoonPay API signature (RSA-SHA256 of query string).
 * See: https://dev.moonpay.com/docs/authentication
 */
function buildMoonPaySignature(queryString: string, secretKey: string): string {
  const sign = crypto.createSign('RSA-SHA256')
  sign.update(queryString)
  sign.end()
  return sign.sign(secretKey, 'base64')
}

/**
 * Fetch sell transaction from MoonPay by external transaction ID.
 */
async function fetchMoonPaySellTransaction(externalTransactionId: string): Promise<MoonPaySellTransaction | null> {
  const apiKey = process.env.MOONPAY_API_KEY ?? process.env.REACT_APP_MOONPAY_PUBLISHABLE_KEY
  const secretKey = process.env.MOONPAY_SECRET_KEY

  if (!apiKey || !secretKey) {
    getLogger().debug('offRampTransferDetailsService: MoonPay API keys not configured, skipping fallback')
    return null
  }

  const timestamp = getCurrentTimestamp().toString()
  const path = `/v3/sell-transactions/${externalTransactionId}`
  const queryString = `?apiKey=${encodeURIComponent(apiKey)}&timestamp=${timestamp}`

  try {
    const signature = buildMoonPaySignature(queryString, secretKey)
    const url = `${MOONPAY_API_BASE}${path}${queryString}&signature=${encodeURIComponent(signature)}`

    const res = await axios.get<MoonPaySellTransaction>(url, {
      timeout: 10000,
      validateStatus: (s) => s < 500,
    })

    if (res.status !== 200 || !res.data) {
      if (res.status === 404) {
        getLogger().debug('offRampTransferDetailsService: MoonPay sell transaction not found', { externalTransactionId })
      } else {
        getLogger().debug('offRampTransferDetailsService: MoonPay API error', {
          status: res.status,
          externalTransactionId,
        })
      }
      return null
    }

    return res.data
  } catch (err) {
    const axiosErr = err as AxiosError
    getLogger().debug('offRampTransferDetailsService: MoonPay API request failed', {
      externalTransactionId,
      message: axiosErr.message,
    })
    return null
  }
}

/**
 * Map MoonPay sell transaction to OffRampTransferDetailsResponse.
 */
function mapMoonPayToResponse(tx: MoonPaySellTransaction): OffRampTransferDetailsResponse | null {
  const baseCurrencyCode = tx.baseCurrency?.code ?? tx.baseCurrencyId ?? ''
  const baseCurrencyAmount = tx.baseCurrencyAmount ?? 0
  // MoonPay: depositAddress = where user sends crypto; refundWalletAddress = user's wallet for refunds
  const depositWalletAddress =
    tx.depositAddress ?? tx.walletAddress ?? tx.refundWalletAddress ?? ''
  const chainId = String(
    tx.network?.chainId ?? tx.baseCurrency?.metadata?.chainId ?? 1
  )
  const tokenAddress =
    tx.baseCurrency?.metadata?.contractAddress ?? '0x0000000000000000000000000000000000000000'

  if (!baseCurrencyCode || !depositWalletAddress) {
    getLogger().debug('offRampTransferDetailsService: MoonPay tx missing required fields', {
      baseCurrencyCode,
      depositWalletAddress: !!depositWalletAddress,
    })
    return null
  }

  return {
    chainId,
    provider: 'MOONPAY',
    tokenAddress,
    baseCurrencyCode: baseCurrencyCode.toUpperCase(),
    baseCurrencyAmount,
    depositWalletAddress,
    logos: MOONPAY_LOGOS,
  }
}

/**
 * Call FOR Gateway OffRampTransferDetails with { sessionId }.
 */
async function callGatewayOffRampTransferDetails(sessionId: string): Promise<OffRampTransferDetailsResponse | null> {
  const url = `${FOR_GATEWAY_BASE}${FOR_GATEWAY_PATH}/OffRampTransferDetails`
  const body = { sessionId }

  try {
    const res = await axios.post<OffRampTransferDetailsResponse>(url, body, {
      timeout: 15000,
      headers: {
        'Content-Type': 'application/json',
      },
      validateStatus: (s) => s < 500,
    })

    if (res.status !== 200) {
      getLogger().debug('offRampTransferDetailsService: Gateway returned non-200', {
        status: res.status,
        sessionId: sessionId.slice(0, 8) + '...',
      })
      return null
    }

    const data = res.data
    if (!data || typeof data !== 'object') {
      return null
    }
    if (data.errorCode) {
      getLogger().debug('offRampTransferDetailsService: Gateway returned errorCode', { errorCode: data.errorCode })
      return null
    }
    if (!data.chainId || !data.depositWalletAddress || !data.baseCurrencyCode) {
      getLogger().debug('offRampTransferDetailsService: Gateway response missing required fields')
      return null
    }

    return data as OffRampTransferDetailsResponse
  } catch (err) {
    const axiosErr = err as AxiosError
    getLogger().debug('offRampTransferDetailsService: Gateway request failed', {
      sessionId: sessionId.slice(0, 8) + '...',
      message: axiosErr.message,
    })
    return null
  }
}

/**
 * Resolve OffRampTransferDetails by sessionId.
 * 1. Try Gateway (Meld supports sessionId)
 * 2. Fallback to MoonPay API (externalTransactionId = sessionId)
 */
export async function getOffRampTransferDetails(sessionId: string): Promise<OffRampTransferDetailsResponse | null> {
  if (!sessionId || typeof sessionId !== 'string') {
    return null
  }

  const gatewayResult = await callGatewayOffRampTransferDetails(sessionId)
  if (gatewayResult) {
    return gatewayResult
  }

  const moonPayTx = await fetchMoonPaySellTransaction(sessionId)
  if (moonPayTx) {
    return mapMoonPayToResponse(moonPayTx)
  }

  return null
}
