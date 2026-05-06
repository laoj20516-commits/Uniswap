import type { Currency } from '@uniswap/sdk-core'
import { InterfaceEventName } from 'uniswap/src/features/telemetry/events'
import { Percent } from '@uniswap/sdk-core'
import { WETH_ADDRESS as getWethAddress } from '@uniswap/universal-router-sdk'
import { BIPS_BASE, ZERO_PERCENT } from 'constants/misc'
import { NATIVE_CHAIN_ID } from 'constants/tokens'
import { useAccount } from 'hooks/useAccount'
import { useContract } from 'hooks/useContract'
import { useEffect, useState } from 'react'
import FOT_DETECTOR_ABI from 'uniswap/src/abis/fee-on-transfer-detector.json'
import { FeeOnTransferDetector } from 'uniswap/src/abis/types'
import { getFeeOnTransferDetectorAddress } from 'uniswap/src/features/chains/chainInfo'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'
import { isAddress } from 'utilities/src/addresses'
import { getLogger } from 'utilities/src/logger/logger'

function useFeeOnTransferDetectorContract(chainId?: UniverseChainId): FeeOnTransferDetector | null {
  const account = useAccount()
  const contract = useContract<FeeOnTransferDetector>(
    getFeeOnTransferDetectorAddress(chainId),
    FOT_DETECTOR_ABI,
    true,
    chainId,
  )

  useEffect(() => {
    if (contract && account.address) {
      sendAnalyticsEvent(InterfaceEventName.WALLET_PROVIDER_USED, {
        source: 'useFeeOnTransferDetectorContract',
        contract: {
          name: 'FeeOnTransferDetector',
          address: getFeeOnTransferDetectorAddress(chainId),
        },
      })
    }
  }, [account.address, chainId, contract])
  return contract
}

const AMOUNT_TO_BORROW = 10000 // smallest amount that has full precision over bps

const FEE_CACHE: { [address in string]?: { sellTax?: Percent; buyTax?: Percent } } = {}

export type UseSwapTaxesFeeMetadata = {
  /** When set, `sellFeeBps` from this currency is used for the input side when its address matches `inputTokenAddress`. */
  inputCurrency?: Currency
  /** When set, `buyFeeBps` from this currency is used for the output side when its address matches `outputTokenAddress`. */
  outputCurrency?: Currency
}

function addressMatchesCurrency(addr: string | undefined, currency: Currency | undefined): boolean {
  if (!addr || !currency || currency.isNative) {
    return false
  }
  return currency.wrapped.address.toLowerCase() === addr.toLowerCase()
}

async function validateOneToken(
  fotDetector: FeeOnTransferDetector,
  tokenAddress: string,
  chainId: UniverseChainId,
): Promise<{ sellTax: Percent; buyTax: Percent } | null> {
  try {
    const row = await fotDetector.callStatic.validate(tokenAddress, getWethAddress(chainId), AMOUNT_TO_BORROW)
    return {
      sellTax: new Percent(row.sellFeeBps.toNumber(), BIPS_BASE),
      buyTax: new Percent(row.buyFeeBps.toNumber(), BIPS_BASE),
    }
  } catch (e) {
    getLogger().warn('useSwapTaxes', 'validateOneToken', 'Fee-on-transfer validate failed for token', {
      tokenAddress,
      chainId,
      error: e,
    })
    return null
  }
}

async function getSwapTaxes(
  fotDetector: FeeOnTransferDetector | null,
  inputTokenAddress: string | undefined,
  outputTokenAddress: string | undefined,
  chainId: UniverseChainId,
  feeMetadata?: UseSwapTaxesFeeMetadata,
): Promise<{ inputTax: Percent; outputTax: Percent }> {
  let inputTax = ZERO_PERCENT
  let outputTax = ZERO_PERCENT

  const inputMeta = feeMetadata?.inputCurrency
  const outputMeta = feeMetadata?.outputCurrency

  const inputSellFromMeta =
    inputTokenAddress &&
    inputTokenAddress !== NATIVE_CHAIN_ID &&
    addressMatchesCurrency(inputTokenAddress, inputMeta) &&
    inputMeta &&
    !inputMeta.isNative &&
    inputMeta.wrapped.sellFeeBps !== undefined

  const outputBuyFromMeta =
    outputTokenAddress &&
    outputTokenAddress !== NATIVE_CHAIN_ID &&
    addressMatchesCurrency(outputTokenAddress, outputMeta) &&
    outputMeta &&
    !outputMeta.isNative &&
    outputMeta.wrapped.buyFeeBps !== undefined

  if (inputSellFromMeta && inputMeta && !inputMeta.isNative) {
    inputTax = new Percent(inputMeta.wrapped.sellFeeBps!.toNumber(), BIPS_BASE)
  }
  if (outputBuyFromMeta && outputMeta && !outputMeta.isNative) {
    outputTax = new Percent(outputMeta.wrapped.buyFeeBps!.toNumber(), BIPS_BASE)
  }

  const inputAddrOk = Boolean(
    inputTokenAddress && inputTokenAddress !== NATIVE_CHAIN_ID && isAddress(inputTokenAddress),
  )
  const outputAddrOk = Boolean(
    outputTokenAddress && outputTokenAddress !== NATIVE_CHAIN_ID && isAddress(outputTokenAddress),
  )

  const needInputChain = inputAddrOk && !inputSellFromMeta
  const needOutputChain = outputAddrOk && !outputBuyFromMeta

  const addressesToValidate = new Set<string>()
  if (needInputChain && inputTokenAddress) {
    addressesToValidate.add(inputTokenAddress)
  }
  if (needOutputChain && outputTokenAddress) {
    addressesToValidate.add(outputTokenAddress)
  }

  if (addressesToValidate.size === 0 || !fotDetector) {
    return { inputTax, outputTax }
  }

  const resultsByLower = new Map<string, { sellTax: Percent; buyTax: Percent }>()
  await Promise.all(
    [...addressesToValidate].map(async (addr) => {
      const row = await validateOneToken(fotDetector, addr, chainId)
      if (row) {
        resultsByLower.set(addr.toLowerCase(), row)
        FEE_CACHE[addr.toLowerCase()] = row
      }
    }),
  )

  if (needInputChain && inputTokenAddress) {
    const row = resultsByLower.get(inputTokenAddress.toLowerCase())
    if (row) {
      inputTax = row.sellTax
    }
  }
  if (needOutputChain && outputTokenAddress) {
    const row = resultsByLower.get(outputTokenAddress.toLowerCase())
    if (row) {
      outputTax = row.buyTax
    }
  }

  return { inputTax, outputTax }
}

// Prefer `buyFeeBps` / `sellFeeBps` on `Currency` via `feeMetadata` when the token list / subgraph already
// supplied fees; use on-chain `validate` only for gaps. Per-token calls avoid one revert voiding a whole batch.
export function useSwapTaxes(
  inputTokenAddress?: string,
  outputTokenAddress?: string,
  tokenChainId?: UniverseChainId,
  feeMetadata?: UseSwapTaxesFeeMetadata,
) {
  const account = useAccount()
  const chainId = tokenChainId ?? account.chainId
  const fotDetector = useFeeOnTransferDetectorContract(chainId)
  const [{ inputTax, outputTax }, setTaxes] = useState({
    inputTax: ZERO_PERCENT,
    outputTax: ZERO_PERCENT,
  })

  const feeInputWrappedAddress = feeMetadata?.inputCurrency?.wrapped?.address
  const feeInputSellFeeBpsStr = feeMetadata?.inputCurrency?.wrapped?.sellFeeBps?.toString()
  const feeOutputWrappedAddress = feeMetadata?.outputCurrency?.wrapped?.address
  const feeOutputBuyFeeBpsStr = feeMetadata?.outputCurrency?.wrapped?.buyFeeBps?.toString()

  useEffect(() => {
    if (!chainId) {
      return
    }

    getSwapTaxes(fotDetector, inputTokenAddress, outputTokenAddress, chainId, feeMetadata)
      .then(({ inputTax, outputTax }) => {
        setTaxes({ inputTax, outputTax })
      })
      .catch((e) => {
        getLogger().warn('useSwapTaxes', 'getSwapTaxes', 'Failed to get taxes', e)
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- omit `feeMetadata` object identity; primitives below cover fee changes.
  }, [
    fotDetector,
    inputTokenAddress,
    outputTokenAddress,
    chainId,
    feeInputWrappedAddress,
    feeInputSellFeeBpsStr,
    feeOutputWrappedAddress,
    feeOutputBuyFeeBpsStr,
  ])

  return { inputTax, outputTax }
}
