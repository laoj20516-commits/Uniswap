'use strict'

/**
 * Dump leftover Node handles after the wallet Jest suite (opt-in via WALLET_DUMP_ACTIVE_HANDLES=1).
 * Helps find production-lifecycle leaks that keep the worker alive without --forceExit.
 */
module.exports = async function walletJestGlobalTeardown() {
  if (process.env.WALLET_DUMP_ACTIVE_HANDLES !== '1') {
    return
  }

  const handles = process._getActiveHandles?.() ?? []
  const requests = process._getActiveRequests?.() ?? []

  const summarizeHandle = (h) => {
    const type = h?.constructor?.name
    const base = {
      type,
      hasRef: typeof h?.hasRef === 'function' ? h.hasRef() : undefined,
    }
    if (type === 'Socket' || type === 'TLSSocket') {
      return {
        ...base,
        localAddress: h.localAddress,
        localPort: h.localPort,
        remoteAddress: h.remoteAddress,
        remotePort: h.remotePort,
        destroyed: h.destroyed,
        readyState: h.readyState,
        servername: h.servername,
        host: h._host,
        authorizationError: h.authorizationError,
      }
    }
    if (type === 'Server') {
      return { ...base, listening: h.listening, address: typeof h.address === 'function' ? h.address() : undefined }
    }
    if (type === 'Timeout' || type === 'Immediate') {
      return {
        ...base,
        _onTimeoutName: h._onTimeout?.name,
        _idleTimeout: h._idleTimeout,
      }
    }
    return base
  }

   
  console.error('[wallet-jest-globalTeardown] active handles:', handles.map(summarizeHandle))
   
  console.error('[wallet-jest-globalTeardown] active requests:', requests.map((r) => r?.constructor?.name))
}
