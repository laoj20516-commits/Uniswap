import { Connection } from '@solana/web3.js'
import { useEffect, useState } from 'react'

const DEFAULT_RPC = process.env.REACT_APP_SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com'

export function useSolanaWeb() {
  const [provider, setProvider] = useState<any>(null)
  const [address, setAddress] = useState<string | null>(null)
  const [connection, setConnection] = useState<Connection | null>(null)

  useEffect(() => {
    // 检测 Phantom 或 Solflare
    const solana = (window as any).solana
    if (solana && (solana.isPhantom || solana.isSolflare)) {
      setProvider(solana)
      solana
        .connect({ onlyIfTrusted: true })
        .then((res: any) => {
          setAddress(res.publicKey?.toString() || null)
        })
        .catch(() => {})
    }
    setConnection(new Connection(DEFAULT_RPC))
  }, [])

  return { provider, address, connection }
}
