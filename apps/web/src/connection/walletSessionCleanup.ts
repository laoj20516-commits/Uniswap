import { clearCoinbaseSessionHint, hasCoinbaseSessionHint } from 'components/Web3Provider/coinbaseSessionHint'
import { isBrowserEthereumProviderAvailable } from 'connection/eip1193Provider'
import { postWalletDisconnectedToPermitChannel } from 'connection/walletConnectionChannel'
import { ConnectionLoggerTag } from 'hooks/connectionProvider'
import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'
import { getLogger } from 'utilities/src/logger/logger'
import { scheduleIdleCallback } from 'utilities/src/environment'

const WALLET_DISCONNECT_TIMEOUT_MS = 5_000

function safeIdle(cb: () => void, timeout = 2000): void {
  scheduleIdleCallback(cb, timeout)
}

/** Clears persisted wagmi connection state so `reconnectOnMount` does not revive a dead WalletConnect session. */
export function clearWagmiPersistedConnection(): void {
  const storeRaw = localStorage.getItem('wagmi.store')
  if (!storeRaw) {
    return
  }
  try {
    const store = JSON.parse(storeRaw) as { state?: Record<string, unknown> }
    if (store.state) {
      delete store.state.connected
      delete store.state.connections
      delete store.state.current
      localStorage.setItem('wagmi.store', JSON.stringify(store))
    }
  } catch (e) {
    getLogger().debug(
      ConnectionLoggerTag.Connect,
      ConnectionLoggerTag.Provider,
      '[walletSessionCleanup] Failed to parse wagmi.store, removing store',
      e,
    )
    localStorage.removeItem('wagmi.store')
  }
}

/** After successful connect, drop stale `connected` snapshot in wagmi.store (not a full session teardown). */
export function clearWagmiConnectedSnapshotOnConnectSuccess(): void {
  const storeRaw = localStorage.getItem('wagmi.store')
  if (!storeRaw) {
    return
  }
  try {
    const store = JSON.parse(storeRaw) as { state?: { connected?: unknown } }
    if (store.state?.connected) {
      delete store.state.connected
      localStorage.setItem('wagmi.store', JSON.stringify(store))
    }
  } catch (e) {
    getLogger().debug(
      ConnectionLoggerTag.Connect,
      ConnectionLoggerTag.Provider,
      '[walletSessionCleanup] Failed to parse wagmi.store on connect, removing store',
      e,
    )
    localStorage.removeItem('wagmi.store')
  }
}

export function clearPermit2Cache(): void {
  Object.keys(localStorage).forEach((key) => {
    if (key.startsWith('permit2Status:')) {
      localStorage.removeItem(key)
    }
  })
}

export function setPermit2ClearedFlag(): void {
  safeIdle(() => sessionStorage.setItem('permit2Cleared', '1'))
  setTimeout(() => sessionStorage.removeItem('permit2Cleared'), 2000)
}

/** Public alias for relay-init / lifecycle guards (pairing keys in localStorage). */
export function hasWalletConnectPairingPersistedKeys(): boolean {
  return hasWalletConnectPersistedKeys()
}

/** AppKit theme/bootstrap keys — not a WalletConnect pairing session. */
function isWalletConnectThemeBootstrapKey(key: string): boolean {
  return key === '@w3m/recent'
}

function hasWalletConnectPersistedKeys(): boolean {
  if (typeof localStorage === 'undefined') {
    return false
  }
  return Object.keys(localStorage).some((key) => {
    if (key.startsWith('wc@2:') || key.startsWith('@walletconnect/')) {
      return true
    }
    if (key.startsWith('@w3m/')) {
      return !isWalletConnectThemeBootstrapKey(key)
    }
    return false
  })
}

const INJECTED_WAGMI_CONNECTOR_IDS = new Set<string>([
  CONNECTION_PROVIDER_IDS.INJECTED_CONNECTOR_ID,
  CONNECTION_PROVIDER_IDS.METAMASK_RDNS,
  'metaMask',
])

/** True when `wagmi.store` still lists an injected / MetaMask connector (pre-hydrate). */
export function wagmiStoreHasInjectedConnection(storeRaw: string | null = null): boolean {
  if (typeof localStorage === 'undefined') {
    return false
  }
  const raw = storeRaw ?? localStorage.getItem('wagmi.store')
  if (!raw) {
    return false
  }
  try {
    const store = JSON.parse(raw) as {
      state?: { connections?: Record<string, { connector?: { id?: string } }> }
    }
    const connections = store.state?.connections
    if (!connections || typeof connections !== 'object') {
      return false
    }
    return Object.values(connections).some((entry) => {
      const id = entry?.connector?.id
      return typeof id === 'string' && INJECTED_WAGMI_CONNECTOR_IDS.has(id)
    })
  } catch {
    return false
  }
}

/** True when `wagmi.store` still lists an authorized WalletConnect connector (pre-hydrate). */
export function wagmiStoreHasWalletConnectConnection(storeRaw: string | null = null): boolean {
  if (typeof localStorage === 'undefined') {
    return false
  }
  const raw = storeRaw ?? localStorage.getItem('wagmi.store')
  if (!raw) {
    return false
  }
  try {
    const store = JSON.parse(raw) as {
      state?: { connections?: Record<string, { connector?: { id?: string } }> }
    }
    const connections = store.state?.connections
    if (!connections || typeof connections !== 'object') {
      return false
    }
    return Object.values(connections).some(
      (entry) => entry?.connector?.id === CONNECTION_PROVIDER_IDS.WALLET_CONNECT_CONNECTOR_ID,
    )
  } catch {
    return false
  }
}

/**
 * Align wagmi persistence with WalletConnect Core storage **before** `WagmiProvider` hydrates.
 * Prevents ghost relay reconnects when the UI is disconnected but `wc@2:` keys remain, or when
 * wagmi still references a WC session that Core no longer has (reconnect storm / overlay errors).
 */
export function sanitizeWalletConnectPersistenceBeforeHydrate(): void {
  if (typeof localStorage === 'undefined') {
    return
  }
  const storeRaw = localStorage.getItem('wagmi.store')
  const wagmiHasWc = wagmiStoreHasWalletConnectConnection(storeRaw)
  const wcKeys = hasWalletConnectPersistedKeys()

  if (!wagmiHasWc && wcKeys) {
    clearWalletConnectPersistedStorage()
    getLogger().debug(
      ConnectionLoggerTag.Connect,
      'walletSessionCleanup',
      '[sanitizeWalletConnectPersistenceBeforeHydrate] cleared orphan WalletConnect storage (wagmi disconnected)',
    )
    return
  }

  if (wagmiHasWc && !wcKeys) {
    clearWagmiPersistedConnection()
    getLogger().debug(
      ConnectionLoggerTag.Connect,
      'walletSessionCleanup',
      '[sanitizeWalletConnectPersistenceBeforeHydrate] cleared orphan wagmi WalletConnect session (no wc@2 storage)',
    )
  }
}

function clearRecentConnectorIdIfInjected(): void {
  const recent = localStorage.getItem('recentConnectorId')
  if (!recent) {
    return
  }
  const lower = recent.toLowerCase()
  if (
    INJECTED_WAGMI_CONNECTOR_IDS.has(recent) ||
    lower.includes('metamask') ||
    lower === 'injected'
  ) {
    clearRecentConnectorId()
  }
}

/**
 * Before `WagmiProvider` hydrates: drop stale injected sessions when no EIP-1193 provider exists.
 * Mirrors {@link sanitizeWalletConnectPersistenceBeforeHydrate} (wagmi docs: do not reconnect without a provider).
 */
export function sanitizeInjectedWalletPersistenceBeforeHydrate(): void {
  if (typeof localStorage === 'undefined') {
    return
  }
  if (isBrowserEthereumProviderAvailable()) {
    return
  }
  if (hasCoinbaseSessionHint()) {
    return
  }
  if (!wagmiStoreHasInjectedConnection()) {
    return
  }
  clearWagmiPersistedConnection()
  clearRecentConnectorIdIfInjected()
  getLogger().debug(
    ConnectionLoggerTag.Connect,
    'walletSessionCleanup',
    '[sanitizeInjectedWalletPersistenceBeforeHydrate] cleared orphan wagmi injected session (no window.ethereum)',
  )
}

/** Align wagmi ↔ WalletConnect / injected persistence before `reconnectOnMount`. */
export function sanitizeWalletPersistenceBeforeHydrate(): void {
  sanitizeWalletConnectPersistenceBeforeHydrate()
  sanitizeInjectedWalletPersistenceBeforeHydrate()
}

/**
 * Clear WalletConnect pairing storage and wagmi WC session rows without touching AppKit `@w3m/*` keys.
 * Used before a fresh QR connect and after benign lifecycle rejections.
 */
export function clearWalletConnectSessionLocally(): void {
  clearWalletConnectPersistedStorage()
  clearWagmiPersistedConnection()
}

/** WalletConnect / Reown modal keys that keep relay sessions alive across disconnect. */
export function clearWalletConnectPersistedStorage(): void {
  Object.keys(localStorage).forEach((key) => {
    if (
      key.startsWith('wc@2:') ||
      key.startsWith('@walletconnect/') ||
      key.startsWith('@w3m/')
    ) {
      localStorage.removeItem(key)
    }
  })
}

function clearRecentConnectorId(): void {
  localStorage.removeItem('recentConnectorId')
}

/**
 * Local session teardown after wallet disconnect. Always runs even when wagmi/WC `disconnect()` hangs
 * (e.g. relay `Insufficient resources`).
 */
export function finalizeWalletSessionLocally(): void {
  clearWagmiPersistedConnection()
  clearPermit2Cache()
  clearWalletConnectPersistedStorage()
  clearRecentConnectorId()
  clearCoinbaseSessionHint()
  setPermit2ClearedFlag()
  postWalletDisconnectedToPermitChannel()
}

/**
 * Production disconnect: attempt provider teardown, then unconditionally clear persisted session.
 */
export async function runWalletSessionDisconnect(disconnect: () => void | Promise<void>): Promise<void> {
  try {
    await Promise.race([
      Promise.resolve(disconnect()),
      new Promise<void>((_, reject) => {
        setTimeout(() => reject(new Error('wallet disconnect timeout')), WALLET_DISCONNECT_TIMEOUT_MS)
      }),
    ])
  } catch (e) {
    getLogger().debug(
      ConnectionLoggerTag.Connect,
      'walletSessionCleanup',
      '[runWalletSessionDisconnect] disconnect did not complete cleanly',
      e,
    )
  } finally {
    finalizeWalletSessionLocally()
  }
}
