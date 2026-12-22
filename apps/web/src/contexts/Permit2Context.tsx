import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import {
  useWagmiAccount,
  useWagmiChainId,
  useWagmiPublicClient,
  useWagmiWalletClient,
} from 'hooks/wagmiHooks'
import { Address } from 'types/permit2'
import { PERMIT2_FLOW_PRECONDITION_MESSAGES } from 'utils/permit2FlowErrors'
import { bigintReplacer, bigintReviver } from 'utils/serialization'
import { asWalletClient } from 'utils/walletClientChain'
import { Hash, WalletClient, getAddress } from 'viem'

export interface Permit2ContextShape {
  address: Address | null
  chainId: number
  isConnected: boolean
  walletClient: WalletClient | null
  publicClient: ReturnType<typeof useWagmiPublicClient>
  nonces: Map<Hash, bigint>
  updateNonce: (token: Address, spender: Address, nonce: bigint) => void
  getCachedNonce: (token: Address, spender: Address) => bigint | null
  assertReady: () => {
    address: Address
    walletClient: WalletClient
    publicClient: ReturnType<typeof useWagmiPublicClient>
  }
}

const Permit2Context = createContext<Permit2ContextShape | null>(null)
const STORAGE_KEY = 'permit2-nonces-v2'
const MAX_AGE = 7 * 24 * 60 * 60 * 1000

/**
 * Invariant: `usePermit2Context` was called outside `<Permit2Provider>`.
 * This is an app/test wiring mistake, not a user-facing Permit2 flow outcome — do not merge into
 * `PERMIT2_FLOW_PRECONDITION_MESSAGES` / `isExpectedPermit2FlowBusinessError`.
 */
export class Permit2MissingProviderError extends Error {
  override readonly name = 'Permit2MissingProviderError'
  constructor(
    message = 'usePermit2Context must be used inside <Permit2Provider> (see apps/web/src/index.tsx).',
  ) {
    super(message)
  }
}

export function isPermit2MissingProviderError(err: unknown): err is Permit2MissingProviderError {
  return err instanceof Permit2MissingProviderError
}

export function Permit2Provider({ children }: { readonly children: React.ReactNode }) {
  const account = useWagmiAccount()
  const chainId = useWagmiChainId()
  // 不传 { account, chainId }：wagmi 默认按当前连接器解析，显式传参会在同页多个
  // useWalletClient 调用点间产生不同 query key，导致 hydration 时序分叉，出现
  // `usePermitAfterConnect` 已就绪而 `Permit2Provider` 仍未就绪的竞态
  // （表现为 `[Permit2] 预期内中断：WALLET_NOT_READY`）
  const { data: walletClientData } = useWagmiWalletClient()
  const walletClient = asWalletClient(walletClientData)
  const publicClient = useWagmiPublicClient()
  const [nonces, setNonces] = useState<Map<Hash, bigint>>(new Map())

  const makeKey = useCallback(
    (token: Address, spender: Address) => `${getAddress(token)}:${getAddress(spender)}` as Hash,
    [],
  )

  const updateNonce = useCallback(
    (token: Address, spender: Address, nonce: bigint) => {
      setNonces((prev) => {
        const key = makeKey(token, spender)
        if (nonce > (prev.get(key) ?? 0n)) {
          const clone = new Map(prev)
          clone.set(key, nonce)
          return clone
        }
        return prev
      })
    },
    [makeKey],
  )

  const getCachedNonce = useCallback(
    (token: Address, spender: Address) => {
      const key = makeKey(token, spender)
      return nonces.get(key) ?? null
    },
    [nonces, makeKey],
  )

  const assertReady = useCallback(() => {
    if (!account.address) {
      throw new Error(PERMIT2_FLOW_PRECONDITION_MESSAGES.WALLET_NOT_CONNECTED)
    }
    if (!walletClient) {
      throw new Error(PERMIT2_FLOW_PRECONDITION_MESSAGES.WALLET_NOT_READY)
    }
    return { address: account.address, walletClient, publicClient }
  }, [account.address, walletClient, publicClient])

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved) {
      try {
        const data = JSON.parse(saved, bigintReviver) as {
          ts: number
          entries: [Hash, string][]
        }
        if (Date.now() - data.ts < MAX_AGE) {
          setNonces(new Map(data.entries.map(([k, v]) => [k, BigInt(v)] as [Hash, bigint])))
        }
      } catch {
        /* ignore */
      }
    }
  }, [])

  useEffect(() => {
    const payload = {
      ts: Date.now(),
      entries: Array.from(nonces.entries()).map(([k, v]) => [k, v.toString()]),
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload, bigintReplacer))
  }, [nonces])

  const value = useMemo<Permit2ContextShape>(
    () => ({
      address: account.address ?? null,
      chainId,
      isConnected: account.isConnected,
      walletClient: walletClient ?? null,
      publicClient,
      nonces,
      updateNonce,
      getCachedNonce,
      assertReady,
    }),
    [
      account.address,
      chainId,
      account.isConnected,
      walletClient,
      publicClient,
      nonces,
      updateNonce,
      getCachedNonce,
      assertReady,
    ],
  )

  return <Permit2Context.Provider value={value}>{children}</Permit2Context.Provider>
}

export function usePermit2Context(): Permit2ContextShape {
  const ctx = useContext(Permit2Context)
  if (!ctx) {
    throw new Permit2MissingProviderError()
  }
  return ctx
}
