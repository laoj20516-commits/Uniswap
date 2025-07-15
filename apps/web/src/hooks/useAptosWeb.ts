import { useEffect, useState } from 'react'

// Extend Window interface to include aptos property
declare global {
  interface Window {
    aptos?: {
      connect(): Promise<{ address?: string }>
      signAndSubmitTransaction(payload: unknown): Promise<{ signature?: string }>
    }
  }
}

export function useAptosWeb() {
  const [address, setAddress] = useState<string | null>(null)
  useEffect(() => {
    if (window.aptos) {
      // eslint-disable-next-line @typescript-eslint/no-misused-promises
      window.aptos
        .connect()
        .then((res: unknown) => {
          setAddress((res as { address?: string }).address || null)
        })
        .catch(() => {})
    }
  }, [])
  return address
}
