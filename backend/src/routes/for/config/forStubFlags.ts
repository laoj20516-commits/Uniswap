function envFlagTrue(name: string): boolean {
  const v = (process.env[name] ?? '').trim().toLowerCase()
  return v === 'true' || v === '1' || v === 'yes'
}

export function isForTransactionLocalStubEnabled(): boolean {
  return envFlagTrue('FOR_TRANSACTION_LOCAL_STUB')
}

export function isForTransferServiceProvidersLocalStubEnabled(): boolean {
  return envFlagTrue('FOR_TRANSFER_SERVICE_PROVIDERS_LOCAL_STUB')
}

export function isForQuoteLocalStubEnabled(): boolean {
  return envFlagTrue('FOR_QUOTE_LOCAL_STUB')
}

export function isForWidgetUrlLocalStubEnabled(): boolean {
  return envFlagTrue('FOR_WIDGET_URL_LOCAL_STUB')
}

export function isForTransferWidgetUrlLocalStubEnabled(): boolean {
  return envFlagTrue('FOR_TRANSFER_WIDGET_URL_LOCAL_STUB')
}

export function isForOffRampWidgetUrlLocalStubEnabled(): boolean {
  return envFlagTrue('FOR_OFFRAMP_WIDGET_URL_LOCAL_STUB')
}
