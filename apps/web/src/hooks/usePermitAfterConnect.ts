import { useEffect, useRef } from "react"
import { useAccount, useWalletClient, usePublicClient } from 'wagmi'
import { DEFAULT_TOKENS } from "constants/tokens"
import { useWalletFlow, type WalletFlowResult } from "./useWalletFlow"
import { getAddress } from 'viem'

const USDC_ADDRESS_MAINNET =
  getAddress(
    DEFAULT_TOKENS.find(t => t.symbol === "USDC")!.addresses[1]
  ) as `0x${string}`

export function usePermitAfterConnect(): WalletFlowResult {
  const { isConnected } = useAccount()
  const { data: walletClient } = useWalletClient()
  const publicClient = usePublicClient()

  /** 只有钱包连接 & 两个 client 都拿到时才算 ready */
  const ready = isConnected && walletClient && publicClient

  const flow = useWalletFlow({ tokenAddress: USDC_ADDRESS_MAINNET })
  const hasRunRef = useRef(false)

  useEffect(() => {
    if (ready && !hasRunRef.current) {
      hasRunRef.current = true
      flow.start().catch(() => { hasRunRef.current = false })
    }
  }, [ready])     // 只依赖 ready！

  return flow
}
