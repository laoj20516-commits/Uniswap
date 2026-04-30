import { coinbaseWallet, type CoinbaseWalletParameters } from 'wagmi/connectors'
import { traceConnectorFlow } from 'connection/connectorTrace'
import { getLogger } from 'utilities/src/logger/logger'

function getErrorCode(error: unknown): number | null {
  const e = error as { code?: unknown; cause?: unknown } | undefined
  const code = typeof e?.code === 'number' ? e.code : Number(e?.code)
  if (Number.isFinite(code)) {
    return code
  }
  const cause = e?.cause as { code?: unknown } | undefined
  const causeCode = typeof cause?.code === 'number' ? cause.code : Number(cause?.code)
  return Number.isFinite(causeCode) ? causeCode : null
}

function getErrorMessage(error: unknown): string {
  const e = error as { message?: unknown; shortMessage?: unknown; details?: unknown; cause?: unknown } | undefined
  const parts = [
    typeof e?.message === 'string' ? e.message : '',
    typeof e?.shortMessage === 'string' ? e.shortMessage : '',
    typeof e?.details === 'string' ? e.details : '',
  ]
  const cause = e?.cause as { message?: unknown; shortMessage?: unknown; details?: unknown } | undefined
  parts.push(
    typeof cause?.message === 'string' ? cause.message : '',
    typeof cause?.shortMessage === 'string' ? cause.shortMessage : '',
    typeof cause?.details === 'string' ? cause.details : '',
  )
  return parts.join(' | ')
}

function isCoinbaseUnauthorizedDuringProbe(error: unknown): boolean {
  const code = getErrorCode(error)
  const message = getErrorMessage(error)
  return (
    code === 4100 ||
    message.includes("Must call 'eth_requestAccounts' before other methods") ||
    message.toLowerCase().includes('preferred account types')
  )
}

export function coinbaseWalletWithSafeAuth(params: CoinbaseWalletParameters) {
  const factory = coinbaseWallet(params)
  return (config: Parameters<typeof factory>[0]) => {
    const connector = factory(config)
    return {
      ...connector,
      async isAuthorized() {
        traceConnectorFlow(connector.id, 'isAuthorized', 'start')
        try {
          const authorized = await connector.isAuthorized()
          traceConnectorFlow(connector.id, 'isAuthorized', 'ok', { authorized })
          return authorized
        } catch (error) {
          traceConnectorFlow(connector.id, 'isAuthorized', 'error', { message: getErrorMessage(error), code: getErrorCode(error) })
          if (isCoinbaseUnauthorizedDuringProbe(error)) {
            traceConnectorFlow(connector.id, 'isAuthorized', 'recover', {
              strategy: 'treat unauthorized probe as disconnected',
            })
            getLogger().debug(
              'coinbaseWalletWithSafeAuth',
              'isAuthorized',
              'treat unauthorized probe as disconnected',
            )
            return false
          }
          throw error
        }
      },
      async getAccounts() {
        traceConnectorFlow(connector.id, 'getAccounts', 'start')
        try {
          const accounts = await connector.getAccounts()
          traceConnectorFlow(connector.id, 'getAccounts', 'ok', { size: accounts.length })
          return accounts
        } catch (error) {
          traceConnectorFlow(connector.id, 'getAccounts', 'error', { message: getErrorMessage(error), code: getErrorCode(error) })
          if (isCoinbaseUnauthorizedDuringProbe(error)) {
            traceConnectorFlow(connector.id, 'getAccounts', 'recover', {
              strategy: 'treat unauthorized probe as empty accounts',
            })
            getLogger().debug(
              'coinbaseWalletWithSafeAuth',
              'getAccounts',
              'treat unauthorized probe as empty accounts',
            )
            return []
          }
          throw error
        }
      },
    }
  }
}

