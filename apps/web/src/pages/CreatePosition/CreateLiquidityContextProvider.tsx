/**
 * Shim: adapt local CreatePosition + PriceRange contexts into the upstream
 * `useCreateLiquidityContext` shape expected by D3 range inputs and Hook Registry UI.
 */
import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import type { HookEntry } from '@uniswap/client-liquidity/dist/uniswap/liquidity/v2/types_pb'
import type { Currency } from '@uniswap/sdk-core'
import {
  useCreatePositionContext,
  usePriceRangeContext,
} from 'pages/Pool/Positions/create/CreatePositionContext'
import type { PositionState as LocalPositionState, PriceRangeState } from 'pages/Pool/Positions/create/types'
import { useCallback, useMemo } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { PositionField } from 'types/position'
import type { MigratingPosition } from '~/features/Liquidity/Create/types'
import { getCurrencyForProtocol } from '~/features/Liquidity/utils/currency'

type CurrencyPair = { [field in PositionField]: Currency | undefined }

type CreateLiquidityPositionState = LocalPositionState & {
  migratingPosition?: MigratingPosition
}

type CreateLiquidityContextValue = {
  currencies: {
    display: CurrencyPair
    sdk: CurrencyPair
  }
  priceRangeState: PriceRangeState
  setPriceRangeState: Dispatch<SetStateAction<PriceRangeState>>
  positionState: CreateLiquidityPositionState
  setPositionState: Dispatch<SetStateAction<LocalPositionState>>
  protocolVersion: ProtocolVersion
  hookSearchModalOpen: boolean
  setHookSearchModalOpen: Dispatch<SetStateAction<boolean>>
  selectedHookEntry?: HookEntry
  setSelectedHookEntry: Dispatch<SetStateAction<HookEntry | undefined>>
}

function toMigratingPosition(initial?: LocalPositionState['initialPosition']): MigratingPosition | undefined {
  if (!initial) {
    return undefined
  }
  return {
    tickLower: initial.tickLower,
    tickUpper: initial.tickUpper,
    isOutOfRange: initial.isOutOfRange,
    fee: { feeAmount: 0, tickSpacing: 0 },
  }
}

export function useCreateLiquidityContext(): CreateLiquidityContextValue {
  const {
    positionState,
    setPositionState,
    derivedPositionInfo,
    hookSearchModalOpen,
    setHookSearchModalOpen,
    selectedHookEntry,
    setSelectedHookEntry,
  } = useCreatePositionContext()
  const { priceRangeState, setPriceRangeState: setLocalPriceRangeState } = usePriceRangeContext()

  const displayCurrencies: CurrencyPair = useMemo(() => {
    const [c0, c1] = derivedPositionInfo.currencies
    return {
      [PositionField.TOKEN0]: positionState.currencyInputs[PositionField.TOKEN0] ?? c0 ?? undefined,
      [PositionField.TOKEN1]: positionState.currencyInputs[PositionField.TOKEN1] ?? c1 ?? undefined,
    }
  }, [derivedPositionInfo.currencies, positionState.currencyInputs])

  const sdkCurrencies: CurrencyPair = useMemo(() => {
    const protocolVersion = positionState.protocolVersion
    return {
      [PositionField.TOKEN0]: displayCurrencies[PositionField.TOKEN0]
        ? (getCurrencyForProtocol(displayCurrencies[PositionField.TOKEN0], protocolVersion) ?? undefined)
        : undefined,
      [PositionField.TOKEN1]: displayCurrencies[PositionField.TOKEN1]
        ? (getCurrencyForProtocol(displayCurrencies[PositionField.TOKEN1], protocolVersion) ?? undefined)
        : undefined,
    }
  }, [displayCurrencies, positionState.protocolVersion])

  const setPriceRangeState = useCallback<Dispatch<SetStateAction<PriceRangeState>>>(
    (action) => {
      setLocalPriceRangeState((prev) => {
        const next = typeof action === 'function' ? action(prev) : action
        return {
          ...prev,
          ...next,
          inputMode: next.inputMode ?? prev.inputMode,
        }
      })
    },
    [setLocalPriceRangeState],
  )

  const adaptedPositionState: CreateLiquidityPositionState = useMemo(
    () => ({
      ...positionState,
      migratingPosition: toMigratingPosition(positionState.initialPosition),
    }),
    [positionState],
  )

  return {
    currencies: {
      display: displayCurrencies,
      sdk: sdkCurrencies,
    },
    priceRangeState,
    setPriceRangeState,
    positionState: adaptedPositionState,
    setPositionState,
    protocolVersion: positionState.protocolVersion,
    hookSearchModalOpen,
    setHookSearchModalOpen,
    selectedHookEntry,
    setSelectedHookEntry,
  }
}
