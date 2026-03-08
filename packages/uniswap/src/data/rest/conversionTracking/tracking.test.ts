import ms from 'ms'
import { Address } from 'viem'
import {
  DEFAULT_HEADERS,
  GOOGLE_CONVERSION_EVENTS,
  GOOGLE_CONVERSION_URL,
  REDDIT_CONVERSION_URL,
} from 'uniswap/src/data/rest/conversionTracking/constants'
import { buildProxyRequest } from 'uniswap/src/data/rest/conversionTracking/tracking'
import { BuildProxyRequestArgs, PlatformIdType, RequestType } from 'uniswap/src/data/rest/conversionTracking/types'
import { hashAddress } from 'uniswap/src/data/rest/conversionTracking/utils'

describe(buildProxyRequest, () => {
  it('properly formats event data to make a conversion proxy request', () => {
    const testEvent = GOOGLE_CONVERSION_EVENTS.Web.WalletConnected
    const testAddress: Address = '0x1234567890123456789012345678901234567890'
    const requestArgs: BuildProxyRequestArgs = {
      lead: {
        id: 'test',
        type: testEvent.platformIdType,
        timestamp: new Date().valueOf(),
        executedEvents: [],
      },
      address: testAddress,
      eventId: testEvent.eventId,
      eventName: testEvent.eventName,
    }

    const request = buildProxyRequest(requestArgs)

    expect(request.requestType).toEqual(testEvent.eventName)
    expect(request.identifier).toEqual(hashAddress(testAddress))
    expect(request.to).toEqual(GOOGLE_CONVERSION_URL)
    expect(request.method).toEqual(RequestType.POST)
    expect(request.headers).toContain(DEFAULT_HEADERS[0])
    expect(request.body).toBeDefined()
  })

  it('sets Reddit event_at to current time so it is within 5m limit', () => {
    const before = Date.now()
    const requestArgs: BuildProxyRequestArgs = {
      lead: {
        id: 'reddit-lead-id',
        type: PlatformIdType.Reddit,
        timestamp: Date.now(),
        executedEvents: [],
      },
      address: '0x1234567890123456789012345678901234567890' as Address,
      eventId: 'SignUp',
      eventName: 'Wallet Connected - Web - CAPI',
    }

    const request = buildProxyRequest(requestArgs)

    expect(request.to).toEqual(REDDIT_CONVERSION_URL)
    expect(request.body).toBeDefined()
    const body = JSON.parse(request.body as string)
    expect(body.events).toHaveLength(1)
    const eventAt = new Date(body.events[0].event_at).valueOf()
    const after = Date.now()
    expect(eventAt).toBeGreaterThanOrEqual(before - 1000)
    expect(eventAt).toBeLessThanOrEqual(after + 1000)
    const fiveMinutesMs = ms('5m')
    expect(eventAt).toBeLessThanOrEqual(Date.now() + fiveMinutesMs)
  })
})
