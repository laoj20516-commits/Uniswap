const PATH_ALIAS_MAP: Record<string, string> = {
  quote: 'Quote',
  transferserviceproviders: 'TransferServiceProviders',
  widgeturl: 'WidgetUrl',
  transferwidgeturl: 'TransferWidgetUrl',
  transaction: 'Transaction',
  offrampwidgeturl: 'OffRampWidgetUrl',
  offramptransferdetails: 'OffRampTransferDetails',
  getcountry: 'GetCountry',
  supportedcountries: 'SupportedCountries',
  supportedtokens: 'SupportedTokens',
  supportedfiatcurrencies: 'SupportedFiatCurrencies',
}

export function resolveForPathName(reqPath: string): string {
  const rawPathName = reqPath.replace(/^\//, '').split('/')[0] || reqPath
  return PATH_ALIAS_MAP[rawPathName.toLowerCase()] ?? rawPathName
}

export const FOR_PROXY_ONLY_PATHS = new Set([
  'Quote',
  'TransferServiceProviders',
  'WidgetUrl',
  'TransferWidgetUrl',
  'Transaction',
  'OffRampWidgetUrl',
])
