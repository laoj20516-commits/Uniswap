import { createContext, useContext, useMemo, type ReactNode } from 'react'

export type SwapFormSettingsSlippageParams = {
  autoSlippageToleranceOverride?: number
  isBridgeTrade?: boolean
}

const SwapFormSettingsSlippageParamsContext = createContext<SwapFormSettingsSlippageParams>({})

export function SwapFormSettingsSlippageParamsProvider({
  value,
  children,
}: {
  value: SwapFormSettingsSlippageParams
  children: ReactNode
}): JSX.Element {
  return (
    <SwapFormSettingsSlippageParamsContext.Provider value={value}>
      {children}
    </SwapFormSettingsSlippageParamsContext.Provider>
  )
}

/** Params passed from {@link SwapFormSettings} for {@link useSlippageSettings} call sites. */
export function useSwapFormSettingsSlippageParams(
  localParams?: SwapFormSettingsSlippageParams,
): SwapFormSettingsSlippageParams {
  const contextParams = useContext(SwapFormSettingsSlippageParamsContext)

  return useMemo(
    () => ({
      autoSlippageToleranceOverride:
        localParams?.autoSlippageToleranceOverride ?? contextParams.autoSlippageToleranceOverride,
      isBridgeTrade: localParams?.isBridgeTrade ?? contextParams.isBridgeTrade,
    }),
    [
      contextParams.autoSlippageToleranceOverride,
      contextParams.isBridgeTrade,
      localParams?.autoSlippageToleranceOverride,
      localParams?.isBridgeTrade,
    ],
  )
}
