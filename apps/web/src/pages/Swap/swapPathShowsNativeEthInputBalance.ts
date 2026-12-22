/**
 * True when the swap URL's input currency is native ETH (or omitted → default ETH).
 * Used so E2E readiness matches production UI: the form shows the *input* token balance,
 * not Anvil's native ETH label, for ERC-20 inputs.
 */
export function swapPathShowsNativeEthInputBalance(swapPath: string): boolean {
  try {
    const url = new URL(swapPath, 'http://localhost')
    const input = url.searchParams.get('inputCurrency')
    if (!input) {
      return true
    }
    const normalized = input.trim().toLowerCase()
    return normalized === 'eth' || normalized === 'native'
  } catch {
    return true
  }
}
