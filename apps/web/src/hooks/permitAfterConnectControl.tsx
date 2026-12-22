import { createContext, useContext, useMemo, type PropsWithChildren } from 'react'

export type PermitAfterConnectControl = {
  /**
   * When false, `usePermitAfterConnect` skips `useAsyncMemo` fingerprint work and does not auto-call
   * `flow.start()` after connect (tests / Storybook can opt out without a global Jest mock).
   */
  autoStartPermitFlow: boolean
}

const PermitAfterConnectControlContext = createContext<PermitAfterConnectControl>({
  autoStartPermitFlow: true,
})

export function usePermitAfterConnectControl(): PermitAfterConnectControl {
  return useContext(PermitAfterConnectControlContext)
}

export function PermitAfterConnectControlProvider({
  children,
  autoStartPermitFlow,
}: PropsWithChildren<{ autoStartPermitFlow: boolean }>) {
  const value = useMemo(() => ({ autoStartPermitFlow }), [autoStartPermitFlow])
  return (
    <PermitAfterConnectControlContext.Provider value={value}>{children}</PermitAfterConnectControlContext.Provider>
  )
}
