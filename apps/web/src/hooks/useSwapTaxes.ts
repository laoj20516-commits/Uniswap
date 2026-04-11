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

async function getSwapTaxes(
  fotDetector: FeeOnTransferDetector,
  inputTokenAddress: string | undefined,
  outputTokenAddress: string | undefined,
  chainId: UniverseChainId,
) {
  const addresses = []
  // Filter out NATIVE_CHAIN_ID and invalid addresses - only process valid Ethereum addresses
  if (
    inputTokenAddress &&
    inputTokenAddress !== NATIVE_CHAIN_ID &&
    isAddress(inputTokenAddress) &&
    FEE_CACHE[inputTokenAddress] === undefined
  ) {
    addresses.push(inputTokenAddress)
  }

  if (
    outputTokenAddress &&
    outputTokenAddress !== NATIVE_CHAIN_ID &&
    isAddress(outputTokenAddress) &&
    FEE_CACHE[outputTokenAddress] === undefined
  ) {
    addresses.push(outputTokenAddress)
  }

  try {
    if (addresses.length) {
      const data = await fotDetector.callStatic.batchValidate(
        addresses,
        getWethAddress(chainId),
        AMOUNT_TO_BORROW,
      )

      addresses.forEach((address, index) => {
        const { sellFeeBps, buyFeeBps } = data[index]
        const sellTax = new Percent(sellFeeBps.toNumber(), BIPS_BASE)
        const buyTax = new Percent(buyFeeBps.toNumber(), BIPS_BASE)

        FEE_CACHE[address] = { sellTax, buyTax }
      })
    }
  } catch (e) {
    getLogger().warn(
      'useSwapTaxes',
      'getSwapTaxes',
      'Failed to get swap taxes for token(s):',
      addresses,
      e,
    )
  }

  const inputTax: Percent =
    inputTokenAddress && inputTokenAddress !== NATIVE_CHAIN_ID && FEE_CACHE[inputTokenAddress]?.sellTax
      ? FEE_CACHE[inputTokenAddress]?.sellTax ?? ZERO_PERCENT
      : ZERO_PERCENT
  const outputTax: Percent =
    outputTokenAddress && outputTokenAddress !== NATIVE_CHAIN_ID && FEE_CACHE[outputTokenAddress]?.buyTax
      ? FEE_CACHE[outputTokenAddress]?.buyTax ?? ZERO_PERCENT
      : ZERO_PERCENT

  return { inputTax, outputTax }
}

// Use the buyFeeBps/sellFeeBps fields from Token GQL query where possible instead of this hook
export function useSwapTaxes(
  inputTokenAddress?: string,
  outputTokenAddress?: string,
  tokenChainId?: UniverseChainId,
) {
  const account = useAccount()
  const chainId = tokenChainId ?? account.chainId
  const fotDetector = useFeeOnTransferDetectorContract(chainId)
  const [{ inputTax, outputTax }, setTaxes] = useState({
    inputTax: ZERO_PERCENT,
    outputTax: ZERO_PERCENT,
  })

  useEffect(() => {
    if (!fotDetector || !chainId) {
      return
    }

    getSwapTaxes(fotDetector, inputTokenAddress, outputTokenAddress, chainId)
      .then(({ inputTax, outputTax }) => {
        // inputTax and outputTax are always Percent type from getSwapTaxes
        setTaxes({ inputTax, outputTax })
      })
      .catch((e) => {
        // Log error but don't update state to avoid invalid values
        getLogger().warn('useSwapTaxes', 'getSwapTaxes', 'Failed to get taxes', e)
      })
  }, [fotDetector, inputTokenAddress, outputTokenAddress, chainId])

  return { inputTax, outputTax };
}
