/**
 * Local DUTCH_V2 RFQ hard-quote cosigner (dev / Anvil closed loop).
 *
 * When `UNISWAPX_LOCAL_COSIGNER_PRIVATE_KEY` is set, quotes use the derived address as
 * `cosigner` and `POST /api/rfq` cosigns the unsigned inner order before storage.
 */

import { BigNumber } from '@ethersproject/bignumber'
import { Wallet } from '@ethersproject/wallet'
import {
  CosignedV2DutchOrder,
  UnsignedV2DutchOrder,
  type CosignerData,
} from '@laotl5342/uniswapx-sdk'
import { getLogger } from '../utils/logger.js'
import { joinSignature } from '@ethersproject/bytes'

/** Foundry default mnemonic account #9 — safe default for local Anvil stacks only. */
export const DEFAULT_LOCAL_COSIGNER_PRIVATE_KEY =
  '0x2a871d0798f97d79848a013d4936a73bf4cc922c825d33c1cf7073dff6d409c6'

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000'

function readCosignerPrivateKey(): string | undefined {
  const raw = process.env.UNISWAPX_LOCAL_COSIGNER_PRIVATE_KEY?.trim()
  if (raw) {
    return raw.startsWith('0x') ? raw : `0x${raw}`
  }
  // Opt-in default for local stacks (explicit flag avoids accidental prod use).
  if (process.env.UNISWAPX_LOCAL_COSIGNER === '1' || process.env.UNISWAPX_LOCAL_COSIGNER === 'true') {
    return DEFAULT_LOCAL_COSIGNER_PRIVATE_KEY
  }
  return undefined
}

export function isLocalUniswapXCosignerEnabled(): boolean {
  return readCosignerPrivateKey() != null
}

export function getLocalUniswapXCosignerWallet(): Wallet | null {
  const key = readCosignerPrivateKey()
  if (!key) {
    return null
  }
  try {
    return new Wallet(key)
  } catch (error) {
    getLogger().error('uniswapxLocalCosigner', 'getLocalUniswapXCosignerWallet', 'Invalid private key', {
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

export function getLocalUniswapXCosignerAddress(): string | null {
  return getLocalUniswapXCosignerWallet()?.address ?? null
}

function buildDefaultCosignerData(unsigned: UnsignedV2DutchOrder): CosignerData {
  const now = Math.floor(Date.now() / 1000)
  const deadline = unsigned.info.deadline
  const decayStartTime = Math.min(now, deadline)
  const decayEndTime = Math.max(decayStartTime + 1, Math.min(deadline, decayStartTime + 60))
  return {
    decayStartTime,
    decayEndTime,
    exclusiveFiller: ZERO_ADDRESS,
    exclusivityOverrideBps: BigNumber.from(0),
    inputOverride: BigNumber.from(0),
    outputOverrides: unsigned.info.outputs.map(() => BigNumber.from(0)),
  }
}

export type CosignUnsignedV2Result = {
  encodedCosignedOrder: string
  orderHash: string
  cosignature: string
  cosignerData: CosignerData
  cosignerAddress: string
}

/**
 * Cosign an unsigned V2 Dutch inner order (HardQuote / RFQ body).
 */
export async function cosignUnsignedV2DutchOrder(
  encodedInnerOrder: string,
  chainId: number,
): Promise<CosignUnsignedV2Result> {
  const wallet = getLocalUniswapXCosignerWallet()
  if (!wallet) {
    throw new Error('Local UniswapX cosigner is not configured')
  }

  const unsigned = UnsignedV2DutchOrder.parse(encodedInnerOrder, chainId)
  if (unsigned.info.cosigner.toLowerCase() !== wallet.address.toLowerCase()) {
    throw new Error(
      `Inner order cosigner ${unsigned.info.cosigner} does not match local cosigner ${wallet.address}`,
    )
  }

  const cosignerData = buildDefaultCosignerData(unsigned)
  const digest = unsigned.cosignatureHash(cosignerData)
  // On-chain CosignerLib uses ecrecover(digest) — not EIP-191 personal_sign (`signMessage`).
  const cosignature = joinSignature(wallet._signingKey().signDigest(digest))
  const cosigned = CosignedV2DutchOrder.fromUnsignedOrder(unsigned, cosignerData, cosignature)

  return {
    encodedCosignedOrder: cosigned.serialize(),
    orderHash: cosigned.hash(),
    cosignature,
    cosignerData,
    cosignerAddress: wallet.address,
  }
}
