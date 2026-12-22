type RecoverableWsInterruptionRule = {
  telemetryTag: string
  pattern: RegExp
}

const RECOVERABLE_WS_INTERRUPTION_WHITELIST: RecoverableWsInterruptionRule[] = [
  {
    telemetryTag: 'graphql_ws_subscribe_interrupted',
    pattern: /connection interrupted while trying to subscribe/i,
  },
  {
    telemetryTag: 'graphql_ws_close_3000_invalid_audience',
    pattern: /websocket connection closed abnormally with code:\s*3000.*invalid audience/i,
  },
]

function toErrorMessage(input: unknown): string {
  if (typeof input === 'string') {
    return input
  }
  if (input instanceof Error) {
    return input.message || input.name || ''
  }
  if (input && typeof input === 'object' && 'message' in input) {
    const message = (input as { message?: unknown }).message
    return typeof message === 'string' ? message : ''
  }
  return ''
}

export function isRecoverableWsInterruptionError(input: unknown): boolean {
  return matchRecoverableWsInterruptionError(input).isRecoverable
}

export function matchRecoverableWsInterruptionError(input: unknown): {
  isRecoverable: boolean
  telemetryTag?: string
  message: string
} {
  const message = toErrorMessage(input)
  if (!message) {
    return { isRecoverable: false, message: '' }
  }
  for (const rule of RECOVERABLE_WS_INTERRUPTION_WHITELIST) {
    if (rule.pattern.test(message)) {
      return { isRecoverable: true, telemetryTag: rule.telemetryTag, message }
    }
  }
  return { isRecoverable: false, message }
}

