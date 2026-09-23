/**
 * Cypress `fixtures/moonpay/ip_address_*.json` — MoonPay `/v4/ip_address` shape.
 * Production Buy gates via FOR GetCountry + SupportedFiatCurrencies; map geo here.
 */
export type MoonPayIpAddressFixture = {
  alpha2: string
  alpha3?: string
  country: string
  ipAddress?: string
  isAllowed?: boolean
  isBuyAllowed: boolean
  isNftAllowed?: boolean
  isSellAllowed?: boolean
  state?: string
}

/**
 * Map MoonPay IP geo → FOR `GetCountry` body (production Buy uses aggregator GetCountry, not
 * MoonPay ip_address directly).
 */
export function moonpayIpAddressToGetCountry(ip: MoonPayIpAddressFixture): {
  countryCode: string
  displayName: string
  state?: string
} {
  const state =
    typeof ip.state === 'string' && ip.state.length > 0
      ? ip.state.includes('-')
        ? ip.state
        : `${ip.alpha2}-${ip.state}`
      : undefined
  return {
    countryCode: ip.alpha2,
    displayName: ip.country,
    ...(state ? { state } : {}),
  }
}
