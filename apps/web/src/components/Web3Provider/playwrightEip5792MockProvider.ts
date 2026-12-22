import type { EIP1193Provider } from 'viem'
import { UserRejectedRequestError } from 'viem'
import { PLAYWRIGHT_MOCK_WALLET } from 'components/Web3Provider/playwrightMockWallet'
import { resolveUniswapWalletGetCapabilities } from 'uniswap/src/features/smartWallet/eip7702/walletGetCapabilities'

export type PlaywrightEthereumProviderRequestArgs = {
  readonly method: string
  readonly params?: unknown[]
}

type RejectSwitchStub = { readonly type: 'rejectSwitch'; readonly code?: number; readonly message?: string }
type AddChainStub = { readonly type: 'addChainOn4902' }
type HangSwitchStub = { readonly type: 'hangSwitch' }

export type PlaywrightWalletRequestStubMode = RejectSwitchStub | AddChainStub | HangSwitchStub

type StoredBatch = {
  chainId: string
  txHashes: string[]
  status: number
  atomicRequired: boolean
}

const storedBatches = new Map<string, StoredBatch>()

/** Simulated wallet chain (Anvil fork stays mainnet; wagmi reads this via `eth_chainId` + `chainChanged`). */
let mockWalletChainIdHex = '0x1'

const isPlaywrightE2EBundle = process.env.REACT_APP_PLAYWRIGHT_E2E === '1'

const PLAYWRIGHT_SWAP_WALLET_RPC_METHODS = new Set([
  'eth_sendTransaction',
  'eth_sendRawTransaction',
  'eth_signTypedData_v4',
  'eth_signTypedData',
  'personal_sign',
  'eth_sign',
])

function trackWalletRequestCall(args: JsonRpcRequest): void {
  if (typeof window === 'undefined') {
    return
  }
  if (!window.__pwWalletRequestCalls) {
    window.__pwWalletRequestCalls = []
  }
  window.__pwWalletRequestCalls.push(args)
}

function applyWalletRequestStub(
  method: string,
  params: unknown[] | undefined,
): 'continue' | 'handled' | 'reject' {
  const stub = typeof window !== 'undefined' ? window.__pwWalletRequestStubMode : undefined
  if (!stub) {
    return 'continue'
  }

  trackWalletRequestCall({ method, params })

  if (stub.type === 'rejectSwitch' && method === 'wallet_switchEthereumChain') {
    if (stub.code === 4001) {
      throw new UserRejectedRequestError(new Error(stub.message ?? 'User rejected the request'))
    }
    const error = new Error(stub.message ?? 'User rejected the request')
    if (stub.code !== undefined) {
      ;(error as Error & { code?: number }).code = stub.code
    }
    throw error
  }

  if (stub.type === 'addChainOn4902') {
    const state = window.__pwWalletRequestStubState ?? { chainAdded: false }
    window.__pwWalletRequestStubState = state
    if (method === 'wallet_switchEthereumChain') {
      if (!state.chainAdded) {
        const error = new Error('Unrecognized chain')
        ;(error as Error & { code?: number }).code = 4902
        throw error
      }
      return 'continue'
    }
    if (method === 'wallet_addEthereumChain') {
      state.chainAdded = true
      return 'handled'
    }
  }

  if (stub.type === 'hangSwitch' && method === 'wallet_switchEthereumChain') {
    return 'reject'
  }

  return 'continue'
}

function parseSwitchChainIdHex(params: unknown[] | undefined): string {
  const chainId = (params?.[0] as { chainId?: string } | undefined)?.chainId
  if (!chainId || typeof chainId !== 'string') {
    throw new Error('wallet_switchEthereumChain: chainId required')
  }
  return chainId
}

type Eip1193ProviderWithEvents = Eip1193RequestProvider & {
  emit?: (event: string, ...args: unknown[]) => void
  on?: (event: string, listener: (...args: unknown[]) => void) => void
  removeListener?: (event: string, listener: (...args: unknown[]) => void) => void
}

function attachEip1193EventEmitter<T extends Eip1193RequestProvider>(
  baseProvider: T,
  request: EIP1193Provider['request'],
): T {
  const listeners = new Map<string, Set<(...args: unknown[]) => void>>()
  const base = baseProvider as Eip1193ProviderWithEvents

  const on = (event: string, listener: (...args: unknown[]) => void): void => {
    if (!listeners.has(event)) {
      listeners.set(event, new Set())
    }
    listeners.get(event)!.add(listener)
    base.on?.(event, listener)
  }

  const removeListener = (event: string, listener: (...args: unknown[]) => void): void => {
    listeners.get(event)?.delete(listener)
    base.removeListener?.(event, listener)
  }

  const emit = (event: string, ...args: unknown[]): void => {
    listeners.get(event)?.forEach((listener) => {
      try {
        listener(...args)
      } catch {
        // E2E provider — mirror extension shim
      }
    })
    base.emit?.(event, ...args)
  }

  return { ...baseProvider, request, on, removeListener, emit } as T
}

function emitChainChanged(provider: Eip1193ProviderWithEvents, chainIdHex: string): void {
  provider.emit?.('chainChanged', chainIdHex)
}

function randomBatchId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return `0x${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`
}

type JsonRpcRequest = {
  method: string
  params?: unknown[]
}

async function providerRequest(provider: Eip1193RequestProvider, args: JsonRpcRequest): Promise<unknown> {
  return provider.request(args as Parameters<EIP1193Provider['request']>[0])
}

/** Minimal EIP-1193 surface (wagmi mock transport exposes at least `request`). */
type Eip1193RequestProvider = Pick<EIP1193Provider, 'request'>

/**
 * Playwright mock wallet: EIP-5792 + EIP-7702 RPC shims for E2E closed-loop tests.
 * Executes batched calls sequentially via the underlying Anvil provider.
 */
export function wrapPlaywrightProviderForEip5792<T extends Eip1193RequestProvider>(baseProvider: T): T {
  if (typeof window !== 'undefined') {
    window.__pwMockWalletChainIdHex = mockWalletChainIdHex
    if (!window.__pwMockWalletAccounts?.length) {
      window.__pwMockWalletAccounts = [PLAYWRIGHT_MOCK_WALLET]
    }
  }
  const request = (async (args) => {
    const { method, params } = args as JsonRpcRequest

    if (isPlaywrightE2EBundle && PLAYWRIGHT_SWAP_WALLET_RPC_METHODS.has(method)) {
      trackWalletRequestCall({ method, params })
    }

    if (method === 'eth_accounts' || method === 'eth_requestAccounts') {
      const override =
        typeof window !== 'undefined' ? window.__pwMockWalletAccounts : undefined
      if (override?.length) {
        return override
      }
    }

    const stubOutcome = applyWalletRequestStub(method, params)
    if (stubOutcome === 'handled') {
      // MetaMask switches onto the added chain after wallet_addEthereumChain succeeds.
      if (method === 'wallet_addEthereumChain') {
        const addedChainIdHex = (params?.[0] as { chainId?: string } | undefined)?.chainId
        if (addedChainIdHex && typeof addedChainIdHex === 'string') {
          mockWalletChainIdHex = addedChainIdHex
          if (typeof window !== 'undefined') {
            window.__pwMockWalletChainIdHex = mockWalletChainIdHex
          }
          emitChainChanged(baseProvider as Eip1193ProviderWithEvents, addedChainIdHex)
        }
      }
      return null
    }
    if (stubOutcome === 'reject' && method === 'wallet_switchEthereumChain') {
      return new Promise(() => {
        /* intentionally never resolves */
      })
    }

    if (method === 'wallet_getCapabilities') {
      // Same resolver as Uniswap Extension / Hardhat parity (EIP-5792 params[1] chainIds).
      return resolveUniswapWalletGetCapabilities(params)
    }

    if (method === 'wallet_requestPermissions') {
      const accounts = (await providerRequest(baseProvider, { method: 'eth_accounts' })) as string[]
      const accts = Array.isArray(accounts) ? accounts : []
      return [
        {
          parentCapability: 'eth_accounts',
          caveats: [{ type: 'restrictReturnedAccounts', value: accts }],
        },
      ]
    }

    if (method === 'wallet_sendCalls') {
      const payload = params?.[0] as {
        from: string
        chainId: string
        calls: Array<{ to?: string; data?: string; value?: string }>
        atomicRequired?: boolean
      }
      const batchId = randomBatchId()
      const txHashes: string[] = []

      if (typeof window !== 'undefined') {
        const win = window as Window & {
          __playwrightSendCallsInvocations?: Array<{
            callCount: number
            atomicRequired: boolean
            batchId: string
          }>
        }
        win.__playwrightSendCallsInvocations = win.__playwrightSendCallsInvocations ?? []
        win.__playwrightSendCallsInvocations.push({
          callCount: payload.calls?.length ?? 0,
          atomicRequired: payload.atomicRequired === true,
          batchId,
        })
      }

      for (const call of payload.calls) {
        // Route through this wrap so Playwright wallet RPC monitors observe eth_sendTransaction
        // the same way as a production wallet executing a batch.
        const hash = (await request({
          method: 'eth_sendTransaction',
          params: [
            {
              from: payload.from,
              to: call.to,
              data: call.data ?? '0x',
              value: call.value ?? '0x0',
            },
          ],
        } as Parameters<EIP1193Provider['request']>[0])) as string
        txHashes.push(hash)
      }

      storedBatches.set(batchId, {
        chainId: payload.chainId,
        txHashes,
        status: 200,
        atomicRequired: payload.atomicRequired === true,
      })

      return { id: batchId, capabilities: {} }
    }

    if (method === 'wallet_getCallsStatus') {
      const batchId = params?.[0] as string
      const batch = storedBatches.get(batchId)
      if (!batch) {
        throw new Error(`Batch not found: ${batchId}`)
      }
      const result = {
        id: batchId,
        version: '2.0.0',
        chainId: batch.chainId,
        status: batch.status,
        atomic: batch.atomicRequired,
        receipts: batch.txHashes.map((transactionHash) => ({
          transactionHash,
          status: '0x1',
        })),
      }
      if (typeof window !== 'undefined') {
        const win = window as Window & {
          __playwrightGetCallsStatusResults?: Array<{
            batchId: string
            status: number
            receiptCount: number
            atomic: boolean
          }>
        }
        win.__playwrightGetCallsStatusResults = win.__playwrightGetCallsStatusResults ?? []
        win.__playwrightGetCallsStatusResults.push({
          batchId,
          status: batch.status,
          receiptCount: batch.txHashes.length,
          atomic: batch.atomicRequired,
        })
      }
      return result
    }

    if (method === 'wallet_signAuthorization') {
      const auth = params?.[0] as {
        chainId: number
        address: string
        nonce?: number
      }
      return {
        chainId: auth.chainId,
        address: auth.address,
        nonce: auth.nonce ?? 0,
        r: `0x${'11'.repeat(32)}`,
        s: `0x${'22'.repeat(32)}`,
        yParity: 0,
      }
    }

    // Cypress cypress-hardhat parity: EIP-1193 chain switch updates wagmi via `chainChanged`,
    // not via Anvil (fork stays chain 1). Do not forward wallet_* to `/api/rpc`.
    if (method === 'wallet_switchEthereumChain') {
      const chainIdHex = parseSwitchChainIdHex(params)
      mockWalletChainIdHex = chainIdHex
      if (typeof window !== 'undefined') {
        window.__pwWalletSwitchEthereumChainCallCount =
          (window.__pwWalletSwitchEthereumChainCallCount ?? 0) + 1
        window.__pwMockWalletChainIdHex = mockWalletChainIdHex
      }
      emitChainChanged(baseProvider, chainIdHex)
      return null
    }

    if (method === 'wallet_addEthereumChain') {
      return null
    }

    if (method === 'eth_chainId') {
      return mockWalletChainIdHex
    }

    return providerRequest(baseProvider, { method, params })
  }) as EIP1193Provider['request']

  return attachEip1193EventEmitter(baseProvider, request)
}
