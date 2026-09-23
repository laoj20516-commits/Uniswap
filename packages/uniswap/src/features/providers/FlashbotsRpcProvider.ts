import { Signer } from '@ethersproject/abstract-signer'
import { BigNumber } from '@ethersproject/bignumber'
import { id } from '@ethersproject/hash'
import type { Networkish } from '@ethersproject/networks'
import { resolveProperties } from '@ethersproject/properties'
import { BlockTag, JsonRpcProvider } from '@ethersproject/providers'
import { ConnectionInfo, fetchJson } from '@ethersproject/web'
import { sleep } from 'utilities/src/time/timing'
import { z } from 'zod'

/**
 * A provider that uses a signer to authenticate requests.
 */
/** Minimal signer surface for Flashbots Protect RPC auth (tests + provider). */
export type FlashbotsAuthSigner = Pick<Signer, 'getAddress' | 'signMessage'>

class AuthenticatedJsonRpcProvider extends JsonRpcProvider {
  protected readonly signer?: FlashbotsAuthSigner

  constructor(url: string, signer?: FlashbotsAuthSigner, network?: Networkish) {
    super(url, network)
    this.signer = signer
  }
}

/**
 * Interface representing the structure of the response from Flashbots API.
 * @see {@link https://protect.flashbots.net/tx/docs}
 */
const FlashbotsReceiptSchema = z.object({
  status: z.enum(['UNKNOWN', 'PENDING', 'INCLUDED', 'FAILED', 'CANCELLED']),
  hash: z.string(),
  maxBlockNumber: z.number(),
  transaction: z.object({
    from: z.string(),
    to: z.string(),
    gasLimit: z.string(),
    maxFeePerGas: z.string(),
    maxPriorityFeePerGas: z.string(),
    nonce: z.string(),
    value: z.string(),
  }),
  fastMode: z.boolean(),
  seenInMempool: z.boolean(),
  simError: z.string().optional(),
})

type FlashbotsReceipt = z.infer<typeof FlashbotsReceiptSchema>

export type SignerInfo = {
  signer: FlashbotsAuthSigner
  address: Address
}

/**
 * Hint values for the Protect RPC `hint` query parameter (repeatable).
 * @see {@link https://docs.flashbots.net/flashbots-protect/settings-guide#hints}
 */
export type FlashbotsProtectHint =
  | 'calldata'
  | 'logs'
  | 'default_logs'
  | 'function_selector'
  | 'contract_address'
  | 'hash'
  | 'tx_hash'
  | 'full'

/**
 * One MEV refund recipient for the repeatable Protect `refund=address:percent` query param.
 * @see {@link https://docs.flashbots.net/flashbots-protect/settings-guide#refunds}
 */
export type FlashbotsMevRefundEntry = {
  address: string
  /** Share of MEV refund for this address (0 &lt; percent &lt;= 100). */
  percent: number
}

/**
 * Optional Protect RPC query parameters (Fast endpoint).
 * @see {@link https://docs.flashbots.net/flashbots-protect/settings-guide}
 */
export type FlashbotsProtectRpcOptions = {
  /** Identifies your app in Protect analytics; appended as `originId`. */
  originId?: string
  /** Each entry becomes a `hint=` query pair (repeatable). */
  hints?: FlashbotsProtectHint[]
  /** Builder names; each becomes `builder=` (repeatable). Flashbots builder is always included. */
  builders?: string[]
  /** When true, adds `useMempool=true`. */
  useMempool?: boolean
  /** Custom public mempool RPC when using mempool mode (`mempoolRpc=`). */
  mempoolRpc?: string
  /** When true, adds `canRevert=true` so reverted txs may land on-chain. */
  canRevert?: boolean
  /** Target inclusion window in blocks (`blockRange=`). */
  blockRange?: number
  /**
   * Custom JSON-RPC URL for **read** methods only; writes still use Protect (`url=`).
   * Encoded automatically.
   */
  readRpcUrl?: string
  /** Milliseconds (`auctionTimeout=`); defers txs arriving near slot end to the next slot. */
  auctionTimeoutMs?: number
  /**
   * MEV refund splits: each becomes `refund=address:percent` (repeatable).
   * The **sum of all `percent` values must be strictly less than 100**; the remainder goes to the validator.
   * When non-empty, these replace the constructor’s legacy single `refundPercent` + signer address.
   */
  refunds?: FlashbotsMevRefundEntry[]
}

const FLASHBOTS_PROTECT_FAST_URL = 'https://rpc.flashbots.net/fast'

/**
 * Validates MEV refund recipients per Flashbots Protect: each percent in (0, 100], sum &lt; 100.
 * @throws Error if any entry is invalid or the total share is not strictly below 100.
 */
export function validateFlashbotsMevRefunds(refunds: FlashbotsMevRefundEntry[]): void {
  if (refunds.length === 0) {
    return
  }
  let sum = 0
  for (const entry of refunds) {
    const addr = entry.address?.trim()
    if (!addr) {
      throw new Error('Flashbots MEV refunds: empty address')
    }
    const { percent } = entry
    if (!Number.isFinite(percent) || percent <= 0 || percent > 100) {
      throw new Error(
        `Flashbots MEV refunds: percent must be in (0, 100], got ${String(percent)} for ${addr}`,
      )
    }
    sum += percent
  }
  if (sum >= 100) {
    throw new Error(
      `Flashbots MEV refunds: sum of percents (${sum}) must be strictly less than 100`,
    )
  }
}

/**
 * Builds the Flashbots Protect **Fast** RPC URL with query parameters per the settings guide.
 * When `options.refunds` is non-empty, validated `refund=` pairs are included; otherwise legacy
 * single `refund=` is appended by {@link FlashbotsRpcProvider}.
 */
function encodeQueryPair(key: string, value: string): string {
  return `${encodeURIComponent(key)}=${encodeURIComponent(value)}`
}

/**
 * Build query string without `URL` / `URLSearchParams`: React Native's Jest polyfill omits
 * `URLSearchParams#set`, and module-scope URL building must not depend on it.
 */
export function buildFlashbotsProtectRpcUrl(options: FlashbotsProtectRpcOptions = {}): string {
  const pairs: string[] = []
  pairs.push(encodeQueryPair('originId', options.originId ?? 'uniswapwallet'))
  for (const hint of options.hints ?? []) {
    pairs.push(encodeQueryPair('hint', hint))
  }
  for (const builder of options.builders ?? []) {
    pairs.push(encodeQueryPair('builder', builder))
  }
  if (options.useMempool) {
    pairs.push(encodeQueryPair('useMempool', 'true'))
  }
  if (options.mempoolRpc) {
    pairs.push(encodeQueryPair('mempoolRpc', options.mempoolRpc))
  }
  if (options.canRevert) {
    pairs.push(encodeQueryPair('canRevert', 'true'))
  }
  if (options.blockRange !== undefined) {
    pairs.push(encodeQueryPair('blockRange', String(options.blockRange)))
  }
  if (options.readRpcUrl) {
    pairs.push(encodeQueryPair('url', options.readRpcUrl))
  }
  if (options.auctionTimeoutMs !== undefined) {
    pairs.push(encodeQueryPair('auctionTimeout', String(options.auctionTimeoutMs)))
  }
  if (options.refunds?.length) {
    validateFlashbotsMevRefunds(options.refunds)
    for (const { address, percent } of options.refunds) {
      pairs.push(encodeQueryPair('refund', `${address.trim()}:${percent}`))
    }
  }
  const q = pairs.join('&')
  return q ? `${FLASHBOTS_PROTECT_FAST_URL}?${q}` : FLASHBOTS_PROTECT_FAST_URL
}

/** Default Fast Protect URL (originId only). Kept for callers that need a string constant. */
export const FLASHBOTS_RPC_URL = buildFlashbotsProtectRpcUrl()

export const FLASHBOTS_DEFAULT_REFUND_PERCENT = 50 // Default for fast mode

/**
 * A provider to Flashbots RPC that uses a signer to authenticate requests.
 */
export class FlashbotsRpcProvider extends AuthenticatedJsonRpcProvider {
  private signatureHeaderName = 'X-Flashbots-Signature'

  /**
   * Create a Flashbots RPC provider.
   * @param signerInfo - Optional signer for authenticated `pending` nonce requests.
   * @param refundPercent - Percentage of refunds to the user address (`refund=`). 0 &lt; refundPercent &lt;= 100
   *    @default 50 when passed explicitly from caller; omitted from URL when undefined.
   *    @see {@link https://docs.flashbots.net/flashbots-protect/settings-guide#refunds}
   * @param protectOptions - Optional Protect settings (`hint`, `builder`, `readRpcUrl`, `refunds`, etc.).
   * @param network - Optional ethers {@link Networkish}. Prefer passing the known `UniverseChainId`
   *    so {@link JsonRpcProvider} does not schedule an initial remote `eth_chainId` probe
   *    (production and tests). {@link createEthersProvider} always supplies this for Flashbots.
   */
  constructor(
    signerInfo?: SignerInfo,
    refundPercent?: number,
    protectOptions?: FlashbotsProtectRpcOptions,
    network?: Networkish,
  ) {
    const baseUrl = buildFlashbotsProtectRpcUrl(protectOptions)
    const useMultiRefunds = Boolean(protectOptions?.refunds?.length)
    const refundString = useMultiRefunds
      ? ''
      : getLegacySingleRefundString(signerInfo?.address, refundPercent)
    super(`${baseUrl}${refundString}`, signerInfo?.signer, network)
  }

  /**
   * Get the transaction count for an address.
   *
   * When requests are made for the pending block, the provider will include an authentication header,
   * so that the Flashbots RPC includes the private pending transactions for the address.
   *
   * Implemented based off [BaseProvider.getTransactionCount](https://github.com/ethers-io/ethers.js/blob/ea2d2453a535a319ad55e7ca739ab1bcdb1432b7/packages/providers/src.ts/base-provider.ts#L1460)
   * and [JsonRpcProvider.send](https://github.com/ethers-io/ethers.js/blob/9f990c57f0486728902d4b8e049536f2bb3487ee/packages/providers/src.ts/json-rpc-provider.ts#L502).
   *
   * @param address - The address to get the transaction count for.
   * @param blockTag - The block tag to get the transaction count for.
   * @returns The transaction count for the address.
   */
  async getTransactionCount(
    addressOrName: string | Promise<string>,
    blockTag?: BlockTag | Promise<BlockTag>,
  ): Promise<number> {
    const params = await resolveProperties({
      address: this._getAddress(addressOrName),
      blockTag: this._getBlockTag(blockTag || 'latest'),
    })
    const signerAddress = await this.signer?.getAddress()

    if (!this.signer || signerAddress !== params.address || params.blockTag !== 'pending') {
      return super.getTransactionCount(params.address, params.blockTag)
    }

    await this.getNetwork()

    const request = JSON.stringify({
      jsonrpc: '2.0',
      method: 'eth_getTransactionCount',
      params: [params.address, params.blockTag],
      id: this._nextId++,
    })

    this.emit('debug', {
      action: 'request',
      request,
      provider: this,
    })

    const signature = await this.signer.signMessage(id(request))

    const connection: ConnectionInfo = {
      ...this.connection,
      headers: {
        ...this.connection.headers,
        [this.signatureHeaderName]: `${params.address}:${signature}`,
      },
    }

    const result = await fetchJson(connection, request, getResult).then(
      (callResult: unknown) => {
        this.emit('debug', {
          action: 'response',
          request,
          response: callResult,
          provider: this,
        })

        return callResult
      },
      (error) => {
        this.emit('debug', {
          action: 'response',
          error,
          request,
          provider: this,
        })

        throw error
      },
    )

    return BigNumber.from(result).toNumber()
  }
}

/** Legacy single `refund=` from signer address + percent (gas-style single recipient). */
function getLegacySingleRefundString(address?: Address, refundPercent?: number): string {
  if (!address || !refundPercent || refundPercent < 0 || refundPercent > 100) {
    return ''
  }
  return `&refund=${address}:${refundPercent}`
}

// Copied from JsonRpcProvider.getResult
function getResult(payload: {
  error?: { code?: number; data?: unknown; message?: string }
  result?: unknown
}): unknown {
  if (payload.error) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const error: any = new Error(payload.error.message)
    error.code = payload.error.code
    error.data = payload.error.data
    throw error
  }

  return payload.result
}

const POLL_INTERVAL_MS = 4000
const MAX_ATTEMPTS = (25 * 12000) / POLL_INTERVAL_MS // 25 blocks of 12 seconds, queried every 4 seconds

/**
 * Waits for a Flashbots Protect transaction receipt by polling the Flashbots Protect API until a final status is reached or we reach the max attempts.
 * @param hash - The transaction hash to wait for.
 * @returns A promise that resolves to the final status of the transaction.
 * @throws Will throw an error if the polling exceeds the max attempts or if there is an issue fetching the transaction status.
 */
export async function waitForFlashbotsProtectReceipt(hash: string): Promise<FlashbotsReceipt> {
  const url = `https://protect.flashbots.net/tx/${hash}`
  let attempt = 0

  while (true) {
    if (attempt >= MAX_ATTEMPTS) {
      throw new Error(
        `Polling Flashbots Protect API for transaction ${hash} reached maximum ${MAX_ATTEMPTS} attempts`,
      )
    }

    const connection: ConnectionInfo = {
      url,
      headers: {
        'Content-Type': 'application/json',
      },
    }

    const data: FlashbotsReceipt = await fetchJson(connection, undefined, (payload) => {
      // Validate and return the payload as FlashbotsReceipt
      try {
        return FlashbotsReceiptSchema.parse(payload)
      } catch (error) {
        throw new Error(`Invalid response structure from Flashbots API: ${error}`)
      }
    })

    if (data.status !== 'PENDING') {
      return data
    }

    // Wait for POLL_INTERVAL_MS milliseconds before the next check
    await sleep(POLL_INTERVAL_MS)
    attempt++
  }
}
