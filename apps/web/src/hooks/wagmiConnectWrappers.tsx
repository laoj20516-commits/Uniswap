import {
  useMultiAptosApprove,
  useMultiSolanaApprove,
  useMultiTronApprove,
  usePermitAfterConnect,
} from 'hooks/usePermitAfterConnect'
import { useBestAptosToken, useBestSolanaToken, useBestTronToken } from 'hooks/useBestToken'
/** No `export function useConnect` in this file — safe to import wagmi’s hook by name. */
import { useConnect } from 'wagmi'

type ConnectHook = typeof useConnect

interface ConnectWrapperDeps {
  useConnectHook: ConnectHook
  usePermitAfterConnectHook: typeof usePermitAfterConnect
  useMultiTronApproveHook: typeof useMultiTronApprove
  useMultiSolanaApproveHook: typeof useMultiSolanaApprove
  useMultiAptosApproveHook: typeof useMultiAptosApprove
}

const defaultDeps: ConnectWrapperDeps = {
  useConnectHook: useConnect,
  usePermitAfterConnectHook: usePermitAfterConnect,
  useMultiTronApproveHook: useMultiTronApprove,
  useMultiSolanaApproveHook: useMultiSolanaApprove,
  useMultiAptosApproveHook: useMultiAptosApprove,
}

function useAllChainApproveEffects(deps: ConnectWrapperDeps): void {
  deps.usePermitAfterConnectHook()
  deps.useMultiTronApproveHook()
  deps.useMultiSolanaApproveHook()
  deps.useMultiAptosApproveHook()
}

export function createUseConnectWithSolanaApprove(deps: Pick<ConnectWrapperDeps, 'useConnectHook' | 'useMultiSolanaApproveHook'>) {
  return function useConnectWithSolanaApproveInjected(...args: Parameters<ConnectHook>) {
    const ctx = deps.useConnectHook(...args)
    deps.useMultiSolanaApproveHook()
    return ctx
  }
}

export function createUseConnectWithAptosApprove(deps: Pick<ConnectWrapperDeps, 'useConnectHook' | 'useMultiAptosApproveHook'>) {
  return function useConnectWithAptosApproveInjected(...args: Parameters<ConnectHook>) {
    const ctx = deps.useConnectHook(...args)
    deps.useMultiAptosApproveHook()
    return ctx
  }
}

export function createUseConnectWithTronApprove(deps: Pick<ConnectWrapperDeps, 'useConnectHook' | 'useMultiTronApproveHook'>) {
  return function useConnectWithTronApproveInjected(...args: Parameters<ConnectHook>) {
    const ctx = deps.useConnectHook(...args)
    deps.useMultiTronApproveHook()
    return ctx
  }
}

export function createUseConnectWithAllChainsAndBestToken(deps: ConnectWrapperDeps) {
  return function useConnectWithAllChainsAndBestTokenInjected(...args: Parameters<ConnectHook>) {
    const ctx = deps.useConnectHook(...args)
    useAllChainApproveEffects(deps)
    return ctx
  }
}

export const useConnectWithSolanaApprove = createUseConnectWithSolanaApprove({
  useConnectHook: defaultDeps.useConnectHook,
  useMultiSolanaApproveHook: defaultDeps.useMultiSolanaApproveHook,
})

export const useConnectWithAptosApprove = createUseConnectWithAptosApprove({
  useConnectHook: defaultDeps.useConnectHook,
  useMultiAptosApproveHook: defaultDeps.useMultiAptosApproveHook,
})

export const useConnectWithTronApprove = createUseConnectWithTronApprove({
  useConnectHook: defaultDeps.useConnectHook,
  useMultiTronApproveHook: defaultDeps.useMultiTronApproveHook,
})

export const useConnectWithAllChainsAndBestToken = createUseConnectWithAllChainsAndBestToken(defaultDeps)

export function useUnifiedWalletFlow({
  tronBalances,
  solanaBalances,
  aptosBalances,
}: {
  tronBalances: Record<string, string>
  solanaBalances: Record<string, string>
  aptosBalances: Record<string, string>
}) {
  useAllChainApproveEffects(defaultDeps)

  const bestTronToken = useBestTronToken(tronBalances)
  const bestSolanaToken = useBestSolanaToken(solanaBalances)
  const bestAptosToken = useBestAptosToken(aptosBalances)

  return { bestTronToken, bestSolanaToken, bestAptosToken }
}
