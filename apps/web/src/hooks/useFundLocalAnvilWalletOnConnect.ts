import { useEffect, useRef } from 'react'
import { useAccount } from 'hooks/useAccount'
import { isLocalAnvilForkEnabled } from 'uniswap/src/features/providers/localAnvilRpc'
import { getLogger } from 'utilities/src/logger/logger'

/**
 * Local production parity: after wallet connect, fund the EOA on loopback Anvil via backend
 * (`anvil_setBalance`) and bust Portfolio GraphQL cache — same path as Playwright `testWallet`,
 * without synthesizing fake Portfolio rows in the resolver.
 */
export function useFundLocalAnvilWalletOnConnect(): void {
  const account = useAccount()
  const lastFundedRef = useRef<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const walletAddress = account.address
    const connected = account.isConnected

    if (
      isLocalAnvilForkEnabled() &&
      connected &&
      walletAddress &&
      lastFundedRef.current !== walletAddress.toLowerCase()
    ) {
      const normalized = walletAddress.toLowerCase()
      void (async () => {
        try {
          const res = await fetch('/api/local/anvil/fund', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ address: walletAddress }),
          })
          if (!res.ok) {
            const body = (await res.json().catch(() => ({}))) as { error?: string }
            getLogger().debug(
              'useFundLocalAnvilWalletOnConnect',
              'fundWallet',
              'fund skipped or failed',
              { address: walletAddress, status: res.status, error: body.error },
            )
            return
          }
          if (cancelled) {
            return
          }
          lastFundedRef.current = normalized
          const payload = (await res.json()) as { funded?: boolean; skippedAlreadyFunded?: boolean }
          getLogger().debug(
            'useFundLocalAnvilWalletOnConnect',
            'fundWallet',
            'Anvil wallet ready',
            {
              address: walletAddress,
              funded: payload.funded,
              skippedAlreadyFunded: payload.skippedAlreadyFunded,
            },
          )
        } catch (error) {
          getLogger().debug(
            'useFundLocalAnvilWalletOnConnect',
            'fundWallet',
            'fund request failed',
            { address: walletAddress, error: error instanceof Error ? error.message : String(error) },
          )
        }
      })()
    }

    return () => {
      cancelled = true
    }
  }, [account.address, account.isConnected])
}
