import {
  moonpayIpAddressToGetCountry,
  type MoonPayIpAddressFixture,
} from 'pages/Swap/Buy/moonpayIpAddress'

describe('moonpayIpAddressToGetCountry', () => {
  it('should map Cypress moonpay IP fixture to FOR GetCountry fields', () => {
    const ip: MoonPayIpAddressFixture = {
      alpha2: 'US',
      alpha3: 'USA',
      country: 'United States of America',
      ipAddress: '142.154.213.230',
      isAllowed: true,
      isBuyAllowed: true,
      state: 'NY',
    }
    expect(moonpayIpAddressToGetCountry(ip)).toEqual({
      countryCode: 'US',
      displayName: 'United States of America',
      state: 'US-NY',
    })
  })

  it('should preserve already-prefixed state codes', () => {
    expect(
      moonpayIpAddressToGetCountry({
        alpha2: 'US',
        country: 'United States of America',
        isBuyAllowed: false,
        state: 'US-NY',
      }),
    ).toEqual({
      countryCode: 'US',
      displayName: 'United States of America',
      state: 'US-NY',
    })
  })
})
