/**
 * Anvil / local UniswapX V2 filler: reactor.execute → markOrderFilled.
 *
 * Enabled when `UNISWAPX_LOCAL_FILL_ENABLED=1` and an RPC URL is available
 * (`UNISWAPX_LOCAL_FILL_RPC_URL` or `ANVIL_RPC_URL` / default localhost:8545).
 */

import { BigNumber } from '@ethersproject/bignumber'
import { concat, hexlify, hexZeroPad } from '@ethersproject/bytes'
import { Contract } from '@ethersproject/contracts'
import { keccak256 } from '@ethersproject/keccak256'
import { JsonRpcProvider } from '@ethersproject/providers'
import { Wallet } from '@ethersproject/wallet'
import { CosignedV2DutchOrder } from '@laotl5342/uniswapx-sdk'
import { REACTOR_EXECUTE_INTERFACE } from '../routes/tradingApi/contracts/swapContractEncoding.js'
import { getLogger } from '../utils/logger.js'
import {
  getStoredOrder,
  markOrderFilled,
  type OrderSettledAmount,
} from '../routes/tradingApi/services/orderService.js'

/** Foundry default mnemonic account #7 — distinct from Playwright wallet (#8) and cosigner (#9). */
export const DEFAULT_LOCAL_FILLER_PRIVATE_KEY =
  '0x4bbbf85ce3377467afe5d46f804f221813b2bb87f24d81f60f1fcdbf7cbf4356'

const ERC20_ABI = [
  'function approve(address spender, uint256 amount) returns (bool)',
  'function balanceOf(address) view returns (uint256)',
  'function transfer(address to, uint256 amount) returns (bool)',
]

const ZERO = '0x0000000000000000000000000000000000000000'

function readFillerPrivateKey(): string {
  const raw = process.env.UNISWAPX_LOCAL_FILLER_PRIVATE_KEY?.trim()
  if (raw) {
    return raw.startsWith('0x') ? raw : `0x${raw}`
  }
  return DEFAULT_LOCAL_FILLER_PRIVATE_KEY
}

function resolveFillRpcUrl(): string | null {
  const fromEnv =
    process.env.UNISWAPX_LOCAL_FILL_RPC_URL?.trim() ||
    process.env.ANVIL_RPC_URL?.trim() ||
    process.env.ANVIL_MAINNET_RPC_HTTP?.trim() ||
    // Playwright E2E stack (`start-backend-e2e.mjs`) pins Anvil here.
    process.env.RPC_LOCAL_NODE_URL?.trim() ||
    process.env.RPC_URL_1?.trim() ||
    process.env.MAINNET_RPC_URL?.trim()
  if (fromEnv) {
    return fromEnv
  }
  if (process.env.UNISWAPX_LOCAL_FILL_ENABLED === '1' || process.env.UNISWAPX_LOCAL_FILL_ENABLED === 'true') {
    return 'http://127.0.0.1:8545'
  }
  return null
}

export function isLocalUniswapXFillEnabled(): boolean {
  return (
    (process.env.UNISWAPX_LOCAL_FILL_ENABLED === '1' ||
      process.env.UNISWAPX_LOCAL_FILL_ENABLED === 'true') &&
    resolveFillRpcUrl() != null
  )
}

async function anvilRpc(rpcUrl: string, method: string, params: unknown[]): Promise<unknown> {
  const res = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  const json = (await res.json()) as { result?: unknown; error?: { message?: string } }
  if (json.error) {
    throw new Error(json.error.message ?? 'anvil rpc error')
  }
  return json.result
}

/**
 * Best-effort ERC20 balance seed via anvil_setStorageAt (try common `_balances` slots).
 */
async function dealErc20(
  rpcUrl: string,
  provider: JsonRpcProvider,
  token: string,
  holder: string,
  amount: BigNumber,
): Promise<void> {
  const amountHex = hexZeroPad(amount.toHexString(), 32)
  const erc20 = new Contract(token, ERC20_ABI, provider)
  const commonSlots = [0, 1, 2, 3, 9]
  for (const slot of commonSlots) {
    const loc = keccak256(concat([hexZeroPad(holder, 32), hexZeroPad(hexlify(slot), 32)]))
    await anvilRpc(rpcUrl, 'anvil_setStorageAt', [token, loc, amountHex])
    const onChain: BigNumber = await erc20.balanceOf(holder)
    if (onChain.eq(amount)) {
      return
    }
  }
}

async function ensureFillerOutputBalance(params: {
  rpcUrl: string
  provider: JsonRpcProvider
  filler: Wallet
  token: string
  amount: BigNumber
}): Promise<void> {
  const { rpcUrl, provider, filler, token, amount } = params
  // Gas for approve + execute
  await anvilRpc(rpcUrl, 'anvil_setBalance', [
    filler.address,
    '0x' + BigNumber.from('10000000000000000000').toHexString().replace(/^0x/, '').padStart(64, '0'),
  ])

  if (token.toLowerCase() === ZERO.toLowerCase()) {
    return
  }

  const erc20 = new Contract(token, ERC20_ABI, provider)
  let bal: BigNumber = await erc20.balanceOf(filler.address)
  if (bal.gte(amount)) {
    return
  }
  const dealAmount = amount.mul(2)
  await dealErc20(rpcUrl, provider, token, filler.address, dealAmount)
  bal = await erc20.balanceOf(filler.address)
  if (bal.lt(amount)) {
    throw new Error(
      `Failed to deal ${amount.toString()} of ${token} to filler ${filler.address} (balance=${bal.toString()})`,
    )
  }
}

export type FillStoredV2OrderResult = {
  txHash: string
  filler: string
  settledAmounts: OrderSettledAmount[]
}

/** Aggregate resolved Dutch outputs by token (user + fee rows share a token). */
export function aggregateResolvedOutputAmounts(
  outputs: ReadonlyArray<{ token: string; amount: BigNumber }>,
): Map<string, BigNumber> {
  const totals = new Map<string, BigNumber>()
  for (const output of outputs) {
    const key = output.token.toLowerCase()
    const prev = totals.get(key) ?? BigNumber.from(0)
    totals.set(key, prev.add(output.amount))
  }
  return totals
}

/**
 * Execute a stored DUTCH_V2 order on Anvil and mark it filled.
 */
export async function fillStoredUniswapXV2Order(orderId: string): Promise<FillStoredV2OrderResult> {
  const rpcUrl = resolveFillRpcUrl()
  if (!rpcUrl) {
    throw new Error('Local UniswapX fill RPC URL is not configured')
  }
  const stored = getStoredOrder(orderId)
  if (!stored) {
    throw new Error(`Order not found: ${orderId}`)
  }
  const quote = stored.orderRequest.quote
  const encodedOrder =
    quote && typeof quote === 'object' && 'encodedOrder' in quote && typeof quote.encodedOrder === 'string'
      ? quote.encodedOrder
      : ''
  if (!encodedOrder) {
    throw new Error(`Order ${orderId} has no encodedOrder`)
  }
  const chainId =
    quote && typeof quote === 'object' && 'orderInfo' in quote
      ? Number((quote.orderInfo as { chainId?: number }).chainId ?? 1)
      : 1

  const cosigned = CosignedV2DutchOrder.parse(encodedOrder, chainId)
  const provider = new JsonRpcProvider(rpcUrl, chainId)
  const filler = new Wallet(readFillerPrivateKey(), provider)
  const reactorAddress = cosigned.info.reactor
  const reactor = new Contract(reactorAddress, REACTOR_EXECUTE_INTERFACE, filler)

  const resolved = cosigned.resolve({ timestamp: Math.floor(Date.now() / 1000) })
  // Production DUTCH_V2 quotes often emit multiple outputs (user + fee recipient). Sum per
  // token before deal/approve — a per-output approve would overwrite and leave the reactor
  // under-allowed (TRANSFER_FROM_FAILED on execute).
  const outputTotals = aggregateResolvedOutputAmounts(resolved.outputs)
  for (const [token, totalAmount] of outputTotals) {
    const fundAmount = totalAmount.mul(2)
    await ensureFillerOutputBalance({
      rpcUrl,
      provider,
      filler,
      token,
      amount: fundAmount,
    })
    if (token !== ZERO.toLowerCase()) {
      const erc20 = new Contract(token, ERC20_ABI, filler)
      await (await erc20.approve(reactorAddress, fundAmount)).wait()
    }
  }

  const signature = stored.orderRequest.signature
  const tx = await reactor.execute({ order: cosigned.serialize(), sig: signature })
  const receipt = await tx.wait()
  const txHash: string = receipt.transactionHash

  const settledAmounts: OrderSettledAmount[] = [
    {
      tokenIn: resolved.input.token,
      amountIn: resolved.input.amount.toString(),
      tokenOut: resolved.outputs[0]?.token,
      amountOut: resolved.outputs[0]?.amount.toString(),
    },
  ]

  markOrderFilled(orderId, {
    txHash,
    filler: filler.address,
    settledAmounts,
  })

  getLogger().info('uniswapxLocalFiller', 'fillStoredUniswapXV2Order', 'Filled on Anvil', {
    orderId,
    txHash,
    filler: filler.address,
  })

  return { txHash, filler: filler.address, settledAmounts }
}

/**
 * Fire-and-forget fill after RFQ store (does not block HTTP response).
 */
export function scheduleLocalUniswapXV2Fill(orderId: string): void {
  if (!isLocalUniswapXFillEnabled()) {
    return
  }
  setTimeout(() => {
    void fillStoredUniswapXV2Order(orderId).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error)
      const stack = error instanceof Error ? error.stack : undefined
      getLogger().error(
        `uniswapxLocalFiller.scheduleLocalUniswapXV2Fill: Fill failed orderId=${orderId} error=${message}`,
        {
          orderId,
          error: message,
          stack,
        },
      )
    })
  }, 0)
}
