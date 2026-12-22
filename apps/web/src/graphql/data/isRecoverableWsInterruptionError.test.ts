import {
  isRecoverableWsInterruptionError,
  matchRecoverableWsInterruptionError,
} from 'graphql/data/isRecoverableWsInterruptionError'

describe('isRecoverableWsInterruptionError', () => {
  it('should return true for canonical graphql-ws interruption message', () => {
    expect(isRecoverableWsInterruptionError('Connection interrupted while trying to subscribe')).toBe(true)
  })

  it('should classify recoverable interruption with telemetry tag from whitelist', () => {
    expect(matchRecoverableWsInterruptionError('Connection interrupted while trying to subscribe')).toEqual({
      isRecoverable: true,
      telemetryTag: 'graphql_ws_subscribe_interrupted',
      message: 'Connection interrupted while trying to subscribe',
    })
  })

  it('should classify graphql ws close code 3000 invalid audience as recoverable', () => {
    expect(
      matchRecoverableWsInterruptionError(
        'WebSocket connection closed abnormally with code: 3000 (JWT validation error: Invalid audience)',
      ),
    ).toEqual({
      isRecoverable: true,
      telemetryTag: 'graphql_ws_close_3000_invalid_audience',
      message: 'WebSocket connection closed abnormally with code: 3000 (JWT validation error: Invalid audience)',
    })
  })

  it('should return true for Error with canonical interruption message', () => {
    expect(
      isRecoverableWsInterruptionError(new Error('Connection interrupted while trying to subscribe')),
    ).toBe(true)
  })

  it('should return false for non interruption messages', () => {
    expect(isRecoverableWsInterruptionError('Unexpected server response: 401')).toBe(false)
    expect(matchRecoverableWsInterruptionError('Unexpected server response: 401')).toEqual({
      isRecoverable: false,
      message: 'Unexpected server response: 401',
    })
  })

  it('should return false for non-message values', () => {
    expect(isRecoverableWsInterruptionError(undefined)).toBe(false)
    expect(isRecoverableWsInterruptionError({})).toBe(false)
  })
})

