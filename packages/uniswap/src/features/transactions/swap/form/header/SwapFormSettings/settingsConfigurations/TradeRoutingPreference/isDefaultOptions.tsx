import {
  DEFAULT_PROTOCOL_OPTIONS,
  FrontendSupportedProtocol,
} from 'uniswap/src/features/transactions/swap/utils/protocols'

/**
 * Compare user protocol selection to product defaults.
 * Partial persist / migrations may omit `selectedProtocols` — treat missing as defaults
 * (same as `initialTransactionSettingsState`) so settings UI does not throw on open.
 */
export function isDefaultTradeRouteOptions(
  selectedProtocols: FrontendSupportedProtocol[] | null | undefined,
  isV4HookPoolsEnabled: boolean,
  isV4HooksToggleFFEnabled: boolean,
): boolean {
  const protocols = selectedProtocols ?? DEFAULT_PROTOCOL_OPTIONS
  return (
    new Set(protocols).size === new Set([...protocols, ...DEFAULT_PROTOCOL_OPTIONS]).size &&
    (isV4HooksToggleFFEnabled ? isV4HookPoolsEnabled : true)
  )
}
