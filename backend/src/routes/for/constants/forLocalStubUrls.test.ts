import { describe, expect, it, afterEach } from '@jest/globals'
import {
  DEFAULT_FOR_LOCAL_STUB_OFFRAMP_WIDGET_URL,
  DEFAULT_FOR_LOCAL_STUB_WIDGET_URL,
  getForOffRampWidgetUrlLocalStubResponse,
  getForTransferServiceProvidersLocalStubWidgetUrl,
  getForWidgetUrlLocalStubResponse,
  resolveForLocalStubOffRampWidgetUrl,
} from './forLocalStubUrls.js'

describe('forLocalStubUrls', () => {
  const prevOnRamp = process.env.FOR_LOCAL_STUB_WIDGET_URL
  const prevOffRamp = process.env.FOR_LOCAL_STUB_OFFRAMP_WIDGET_URL

  afterEach(() => {
    if (prevOnRamp === undefined) {
      delete process.env.FOR_LOCAL_STUB_WIDGET_URL
    } else {
      process.env.FOR_LOCAL_STUB_WIDGET_URL = prevOnRamp
    }
    if (prevOffRamp === undefined) {
      delete process.env.FOR_LOCAL_STUB_OFFRAMP_WIDGET_URL
    } else {
      process.env.FOR_LOCAL_STUB_OFFRAMP_WIDGET_URL = prevOffRamp
    }
  })

  it('should default on-ramp stub to /buy without hash (production redirect parity)', () => {
    delete process.env.FOR_LOCAL_STUB_WIDGET_URL
    expect(DEFAULT_FOR_LOCAL_STUB_WIDGET_URL).toBe('http://127.0.0.1:3000/buy')
    expect(getForTransferServiceProvidersLocalStubWidgetUrl()).toBe(
      'http://127.0.0.1:3000/buy',
    )
    expect(getForWidgetUrlLocalStubResponse().widgetUrl).toBe('http://127.0.0.1:3000/buy')
    expect(getForTransferServiceProvidersLocalStubWidgetUrl()).not.toContain('example.com')
    expect(getForTransferServiceProvidersLocalStubWidgetUrl()).not.toContain('#')
  })

  it('should default off-ramp stub to /sell without hash', () => {
    delete process.env.FOR_LOCAL_STUB_WIDGET_URL
    delete process.env.FOR_LOCAL_STUB_OFFRAMP_WIDGET_URL
    expect(DEFAULT_FOR_LOCAL_STUB_OFFRAMP_WIDGET_URL).toBe('http://127.0.0.1:3000/sell')
    expect(resolveForLocalStubOffRampWidgetUrl()).toBe('http://127.0.0.1:3000/sell')
    expect(getForOffRampWidgetUrlLocalStubResponse().widgetUrl).toBe(
      'http://127.0.0.1:3000/sell',
    )
  })

  it('should respect FOR_LOCAL_STUB_WIDGET_URL override', () => {
    process.env.FOR_LOCAL_STUB_WIDGET_URL = 'http://localhost:3000/buy?stub=1'
    expect(getForTransferServiceProvidersLocalStubWidgetUrl()).toBe(
      'http://localhost:3000/buy?stub=1',
    )
  })

  it('should derive /sell from overridden /buy on-ramp URL when offramp env unset', () => {
    process.env.FOR_LOCAL_STUB_WIDGET_URL = 'http://localhost:3000/buy'
    delete process.env.FOR_LOCAL_STUB_OFFRAMP_WIDGET_URL
    expect(resolveForLocalStubOffRampWidgetUrl()).toBe('http://localhost:3000/sell')
  })
})
