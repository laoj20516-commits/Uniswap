// Ordering is intentional and must be preserved: sideEffects followed by functionality.
import 'sideEffects'
import 'utils/polyfills' // 确保 polyfills 在其他导入之前加载

import { createRoot } from 'react-dom/client'
import { unregister as unregisterServiceWorker } from 'utils/serviceWorker'
import { primeBlockedPathsSnapshot } from 'utils/blockedPaths'
import { initializeScrollWatcher } from 'uniswap/src/components/modals/ScrollLock.web'
import { configureInterfaceEntryPreamble } from 'indexEntryPreamble'
import { InterfaceApplicationRoot } from 'indexRoot'
import { riveWasmReady } from 'setupRive'

configureInterfaceEntryPreamble()

const container = document.getElementById('root')

if (!container) {
  throw new Error('Failed to find the root element. Make sure there is a <div id="root"></div> in your HTML.')
}

primeBlockedPathsSnapshot()
initializeScrollWatcher()

/**
 * Wagmi / WalletConnect（Reown）在 `StrictMode` 下会因开发态「双挂载」重复注册 `disconnect` 等监听器，
 * 进而 MaxListeners 告警与中继 WebSocket 重连风暴。将 `Web3Provider`（`WagmiProvider`）置于 `StrictMode` 外，
 * 使钱包上下文只初始化一次；其余 UI 仍在 `StrictMode` 内保留检查。
 *
 * Also await bundled Rive WASM URL binding once before first render, so initial `useRive`
 * won't race and fallback to CDN (unpkg/jsdelivr), which is frequently blocked by CSP.
 */
void riveWasmReady.finally(() => {
  createRoot(container).render(<InterfaceApplicationRoot />)
})

// We once had a ServiceWorker, and users who have not visited since then may still have it registered.
// This ensures it is truly gone.
unregisterServiceWorker()
