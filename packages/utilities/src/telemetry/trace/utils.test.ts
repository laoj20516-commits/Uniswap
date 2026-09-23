import React from 'react'
import { getLogger } from 'utilities/src/logger/logger'
import { getEventHandlers } from 'utilities/src/telemetry/trace/utils'

jest.mock('utilities/src/platform', () => ({
  isWeb: true,
}))

jest.mock('utilities/src/telemetry/analytics/analytics', () => ({
  analytics: {
    sendEvent: jest.fn(),
  },
}))

jest.mock('utilities/src/logger/logger', () => ({
  getLogger: jest.fn(),
}))

const { analytics } = jest.requireMock('utilities/src/telemetry/analytics/analytics') as {
  analytics: { sendEvent: jest.Mock }
}
const mockSendEvent = analytics.sendEvent
const mockDebug = jest.fn()

describe('getEventHandlers', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    const mockGetLogger = getLogger as jest.Mock
    mockGetLogger.mockReturnValue({
      debug: mockDebug,
    })
  })

  it('should call original dom handler and send analytics event', () => {
    const onClick = jest.fn()
    const child = React.createElement('button', { onClick })

    const handlers = getEventHandlers(
      child,
      { section: 'swap' } as never,
      ['onClick'],
      'swap_click',
      'swap-button',
      { source: 'test' },
    )

    handlers.onClick?.({ type: 'click' } as Event)

    expect(onClick).toHaveBeenCalledTimes(1)
    expect(mockSendEvent).toHaveBeenCalledWith('swap_click', {
      element: 'swap-button',
      section: 'swap',
      source: 'test',
    })
    expect(mockDebug).not.toHaveBeenCalled()
  })

  it('should fallback to onPress when onClick is missing on web', () => {
    const onPress = jest.fn()
    const child = React.createElement('button', { onPress })

    const handlers = getEventHandlers(child, {} as never, ['onClick'], 'wallet_open')

    handlers.onClick?.({ type: 'click' } as Event)

    expect(onPress).toHaveBeenCalledTimes(1)
    expect(mockSendEvent).toHaveBeenCalledWith('wallet_open', { element: undefined })
  })

  it('should log debug and still send analytics when no handler exists', () => {
    const child = React.createElement('div', {})

    const handlers = getEventHandlers(
      child,
      { page: 'landing' } as never,
      ['onClick'],
      'landing_click',
    )

    handlers.onClick?.({ type: 'click' } as Event)

    expect(mockDebug).toHaveBeenCalledWith(
      'trace/utils.ts',
      'getEventHandlers',
      'Found a null handler while logging an event',
      {
        eventName: 'landing_click',
        page: 'landing',
      },
    )
    expect(mockSendEvent).toHaveBeenCalledWith('landing_click', {
      element: undefined,
      page: 'landing',
    })
  })
})
