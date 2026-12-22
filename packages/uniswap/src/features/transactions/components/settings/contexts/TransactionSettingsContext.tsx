import { useAtomValue } from 'jotai'
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { oneClickSwapOverrideDisabledAtom } from 'uniswap/src/features/transactions/components/settings/oneClickSwapOverrideAtom'
import { selectTransactionSettings } from 'uniswap/src/features/transactions/components/settings/selectors'
import {
  setTransactionSettings,
  TransactionSettingKey,
  TransactionSettingsState,
} from 'uniswap/src/features/transactions/components/settings/slice'
import { logContextUpdate } from 'utilities/src/logger/contextEnhancer'

export type TransactionSettingsContextState = {
  updateTransactionSettings: (newState: Partial<TransactionSettingsState>) => void
} & TransactionSettingsState

export const TransactionSettingsContext = createContext<
  TransactionSettingsContextState | undefined
>(undefined)

export function TransactionSettingsContextProvider({
  settingKey,
  children,
  autoSlippageTolerance,
}: {
  children: ReactNode
  settingKey: TransactionSettingKey
  autoSlippageTolerance?: TransactionSettingsState['autoSlippageTolerance']
}): JSX.Element {
  const appDispatch = useDispatch()
  const transactionSettings = useSelector(selectTransactionSettings(settingKey))
  const oneClickSwapOverrideDisabled = useAtomValue(oneClickSwapOverrideDisabledAtom)
  const datadogEnabled = useFeatureFlag(FeatureFlags.Datadog)
  const v4HooksToggleFFEnabled = useFeatureFlag(FeatureFlags.SwapSettingsV4HooksToggle)

  const updateTransactionSettings = useCallback(
    (newState: Partial<TransactionSettingsState>): void => {
      appDispatch(setTransactionSettings({ settingKey, ...newState }))
    },
    [settingKey, appDispatch],
  )

  // Sync external inputs -> Redux in one batched dispatch; skip when values already match to avoid
  // redundant immutable checks and re-renders (notably when providers remount under modals).
  useEffect(() => {
    const patch: Partial<TransactionSettingsState> = {}

    if (
      autoSlippageTolerance !== undefined &&
      transactionSettings.autoSlippageTolerance !== autoSlippageTolerance
    ) {
      patch.autoSlippageTolerance = autoSlippageTolerance
    }

    if (
      settingKey === TransactionSettingKey.Swap &&
      transactionSettings.oneClickSwapOverrideDisabled !== oneClickSwapOverrideDisabled
    ) {
      patch.oneClickSwapOverrideDisabled = oneClickSwapOverrideDisabled
    }

    if (Object.keys(patch).length > 0) {
      updateTransactionSettings(patch)
    }
  }, [
    autoSlippageTolerance,
    oneClickSwapOverrideDisabled,
    settingKey,
    transactionSettings.autoSlippageTolerance,
    transactionSettings.oneClickSwapOverrideDisabled,
    updateTransactionSettings,
  ])

  useEffect(() => {
    logContextUpdate('TransactionSettingsContext', transactionSettings, datadogEnabled)
  }, [transactionSettings, datadogEnabled])

  const state = useMemo<TransactionSettingsContextState>(
    (): TransactionSettingsContextState => ({
      ...transactionSettings,
      oneClickSwapOverrideDisabled:
        settingKey === TransactionSettingKey.Swap
          ? oneClickSwapOverrideDisabled
          : transactionSettings.oneClickSwapOverrideDisabled,
      updateTransactionSettings,
      selectedProtocols: transactionSettings.selectedProtocols,
      isV4HookPoolsEnabled: v4HooksToggleFFEnabled
        ? transactionSettings.isV4HookPoolsEnabled
        : false,
    }),
    [
      transactionSettings,
      oneClickSwapOverrideDisabled,
      settingKey,
      updateTransactionSettings,
      v4HooksToggleFFEnabled,
    ],
  )

  return (
    <TransactionSettingsContext.Provider value={state}>
      {children}
    </TransactionSettingsContext.Provider>
  )
}

export const useTransactionSettingsContext = (): TransactionSettingsContextState => {
  const swapContext = useContext(TransactionSettingsContext)

  if (swapContext === undefined) {
    throw new Error(
      '`useTransactionSettingsContext` must be used inside of `TransactionSettingsContextProvider`',
    )
  }

  return swapContext
}
