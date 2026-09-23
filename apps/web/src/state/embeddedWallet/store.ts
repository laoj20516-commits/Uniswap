import { useSyncExternalStore } from 'react'
import { buildEmbeddedWalletAccountAddresses } from 'state/embeddedWallet/embeddedWalletAccountList'
import { getLogger } from 'utilities/src/logger/logger'

export interface EmbeddedWalletState {
  walletAddress: string | null
  /** Additional EVM addresses authorized for this embedded session (primary is always `walletAddress`). */
  linkedWalletAddresses: string[]
  chainId: number | null
  isConnected: boolean
}

const initialState: EmbeddedWalletState = {
  walletAddress: null,
  linkedWalletAddresses: [],
  chainId: null,
  isConnected: false,
}

const embeddedWalletStateKey = 'embedded-wallet'

let state = initialState
const listeners = new Set<() => void>()

const getSnapshot = () => state

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function notifyEmbeddedWalletAccountsChanged(): void {
  queueMicrotask(() => {
    void import('connection/EmbeddedWalletProvider').then((m) => {
      m.embeddedWalletProvider.emitAccountsChanged()
    })
  })
}

const setState = (updates: Partial<EmbeddedWalletState>) => {
  state = { ...state, ...updates }
  listeners.forEach((listener) => listener())
  localStorage.setItem(embeddedWalletStateKey, JSON.stringify(state))
  if ('walletAddress' in updates || 'linkedWalletAddresses' in updates) {
    notifyEmbeddedWalletAccountsChanged()
  }
}

/** Normalizes JSON parsed from localStorage; safe for tests and hydration. */
export function normalizeEmbeddedWalletPersistedState(
  parsed: Partial<EmbeddedWalletState>,
): EmbeddedWalletState {
  return {
    ...initialState,
    ...parsed,
    linkedWalletAddresses: Array.isArray(parsed.linkedWalletAddresses)
      ? parsed.linkedWalletAddresses.filter((a): a is string => typeof a === 'string' && a.startsWith('0x'))
      : [],
  }
}

// Initialize state from localStorage
try {
  const persisted = localStorage.getItem(embeddedWalletStateKey)
  if (persisted) {
    state = normalizeEmbeddedWalletPersistedState(JSON.parse(persisted))
  }
} catch (e) {
  getLogger().info(
    'embeddedWallet',
    'store',
    `No existing embedded wallet state found for key ${embeddedWalletStateKey}`,
  )
}

/**
 * Hook to access and modify embedded wallet state. This is the preferred method of interacting with
 * embedded wallet state. All changes made through this hook are automatically persisted to localStorage.
 * @returns {object} An object containing the current state and setter functions
 * @property {string | null} walletAddress - The current wallet address, or null if not set
 * @property {number | null} chainId - The current chain ID, or null if not set
 * @property {boolean} isConnected - Whether the wallet is currently connected
 * @property {(address: string | null) => void} setWalletAddress - Function to update the wallet address
 * @property {(chainId: number | null) => void} setChainId - Function to update the chain ID
 * @property {(isConnected: boolean) => void} setIsConnected - Function to update the connection status
 */
export function useEmbeddedWalletState() {
  const currentState = useSyncExternalStore(subscribe, getSnapshot)

  return {
    ...currentState,
    setWalletAddress: (address: string | null) => {
      const s = getSnapshot()
      if (address === null) {
        setState({ walletAddress: null, linkedWalletAddresses: [] })
        return
      }
      const samePrimary =
        s.walletAddress !== null && s.walletAddress.toLowerCase() === address.toLowerCase()
      if (samePrimary) {
        setState({ walletAddress: address })
        return
      }
      setState({ walletAddress: address, linkedWalletAddresses: [] })
    },
    setChainId: (chainId: number | null) => setState({ chainId }),
    setIsConnected: (isConnected: boolean) => setState({ isConnected }),
    setLinkedWalletAddresses: (addresses: string[]) =>
      setState({ linkedWalletAddresses: [...addresses] }),
    addLinkedWalletAddress: (address: string) => {
      const s = getSnapshot()
      const lower = address.toLowerCase()
      if (s.walletAddress?.toLowerCase() === lower) {
        return
      }
      const linked = s.linkedWalletAddresses ?? []
      if (linked.some((a) => a.toLowerCase() === lower)) {
        return
      }
      setState({ linkedWalletAddresses: [...linked, address] })
    },
    removeLinkedWalletAddress: (address: string) => {
      const s = getSnapshot()
      setState({
        linkedWalletAddresses: (s.linkedWalletAddresses ?? []).filter(
          (a) => a.toLowerCase() !== address.toLowerCase(),
        ),
      })
    },
  }
}

/**
 * Direct accessor for embedded wallet state. Prefer using useEmbeddedWalletState() hook instead
 * as it provides reactive updates and setter functions.
 * @returns {EmbeddedWalletState} The current embedded wallet state
 * @property {string | null} walletAddress - The current wallet address, or null if not set
 * @property {number | null} chainId - The current chain ID, or null if not set
 * @property {boolean} isConnected - Whether the wallet is currently connected
 */
export function getEmbeddedWalletState(): EmbeddedWalletState {
  return getSnapshot()
}

/** Primary first, then linked; de-duplicated by lowercase. */
export function getEmbeddedWalletAccountAddresses(): string[] {
  const { walletAddress, linkedWalletAddresses } = getSnapshot()
  return buildEmbeddedWalletAccountAddresses(walletAddress, linkedWalletAddresses)
}

/** Reactive list of embedded wallet addresses (primary first, then linked). */
export function useEmbeddedWalletAccountAddresses(): string[] {
  const { walletAddress, linkedWalletAddresses } = useSyncExternalStore(subscribe, getSnapshot)
  return buildEmbeddedWalletAccountAddresses(walletAddress, linkedWalletAddresses)
}

export function setChainId(chainId: number | null) {
  setState({ chainId })
}
