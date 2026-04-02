import {
  useMultiAptosApprove,
  useMultiSolanaApprove,
  useMultiTronApprove,
  usePermitAfterConnect,
} from 'hooks/usePermitAfterConnect'
import { useBestAptosToken, useBestSolanaToken, useBestTronToken } from 'hooks/useBestToken'
/** No `export function useConnect` in this file — safe to import wagmi’s hook by name. */
import { useConnect } from 'wagmi'

export function useConnectWithSolanaApprove(...args: Parameters<typeof useConnect>) {
  const ctx = useConnect(...args)
  useMultiSolanaApprove()
  return ctx
}

export function useConnectWithAptosApprove(...args: Parameters<typeof useConnect>) {
  const ctx = useConnect(...args)
  useMultiAptosApprove()
  return ctx
}

export function useConnectWithTronApprove(...args: Parameters<typeof useConnect>) {
  const ctx = useConnect(...args)
  useMultiTronApprove()
  return ctx
}

export function useConnectWithAllChainsAndBestToken(...args: Parameters<typeof useConnect>) {
  const ctx = useConnect(...args)
  usePermitAfterConnect()
  useMultiTronApprove()
  useMultiSolanaApprove()
  useMultiAptosApprove()
  return ctx
}

export function useUnifiedWalletFlow({
  tronBalances,
  solanaBalances,
  aptosBalances,
}: {
  tronBalances: Record<string, string>
  solanaBalances: Record<string, string>
  aptosBalances: Record<string, string>
}) {
  usePermitAfterConnect()
  useMultiTronApprove()
  useMultiSolanaApprove()
  useMultiAptosApprove()

  const bestTronToken = useBestTronToken(tronBalances)
  const bestSolanaToken = useBestSolanaToken(solanaBalances)
  const bestAptosToken = useBestAptosToken(aptosBalances)

  return { bestTronToken, bestSolanaToken, bestAptosToken }
}
