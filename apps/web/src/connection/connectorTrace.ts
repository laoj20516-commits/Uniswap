import { getLogger } from 'utilities/src/logger/logger'

type ConnectorTraceStep = 'connect' | 'isAuthorized' | 'getAccounts' | 'requestAccounts'
type ConnectorTracePhase = 'start' | 'ok' | 'error' | 'recover'

function shouldTraceConnectorFlow(): boolean {
  return process.env.NODE_ENV === 'development' && typeof window !== 'undefined'
}

export function traceConnectorFlow(
  connectorId: string | undefined,
  step: ConnectorTraceStep,
  phase: ConnectorTracePhase,
  details?: Record<string, unknown>,
): void {
  if (!shouldTraceConnectorFlow()) {
    return
  }

  getLogger().debug('connectorTrace', `${step}:${phase}`, `[connector=${connectorId ?? 'unknown'}]`, details ?? {})
}

