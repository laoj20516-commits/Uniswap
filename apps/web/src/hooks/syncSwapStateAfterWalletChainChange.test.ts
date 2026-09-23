import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { AssetType } from 'uniswap/src/entities/assets'
import {
  resolveSwapStateAfterWalletChainChange,
  type WalletChainSwapSyncAction,
} from 'hooks/syncSwapStateAfterWalletChainChange'

const ethNative = {
  address: '0x0000000000000000000000000000000000000000' as const,
  chainId: UniverseChainId.Mainnet,
  type: AssetType.Currency as const,
}

const usdtMainnet = {
  address: '0xdAC17F958D2ee523a2206206994597C13D831ec7' as const,
  chainId: UniverseChainId.Mainnet,
  type: AssetType.Currency as const,
}

const usdcOptimism = {
  address: '0x0b2c639c533813f4aa9d7837caf62653d097ff85' as const,
  chainId: UniverseChainId.Optimism,
  type: AssetType.Currency as const,
}

type SyncUrlOnlyResult = Extract<WalletChainSwapSyncAction, { kind: 'sync-url-only' }>
type ResetFormResult = Extract<WalletChainSwapSyncAction, { kind: 'reset-form-and-url' }>

describe('resolveSwapStateAfterWalletChainChange', () => {
  it('should only sync URL chain for bridge pairs without resetting form', () => {
    const params = new URLSearchParams(
      'chain=ethereum&outputChain=optimism&inputCurrency=ETH&outputCurrency=0x0b2c639c533813f4aa9d7837caf62653d097ff85&value=1',
    )

    const result = resolveSwapStateAfterWalletChainChange({
      newChainId: UniverseChainId.Optimism,
      input: ethNative,
      output: usdcOptimism,
      searchParams: params,
    })

    expect(result.kind).toBe('sync-url-only')
    const { nextParams } = result as SyncUrlOnlyResult
    expect(nextParams.get('chain')).toBe('optimism')
    expect(nextParams.get('outputChain')).toBe('optimism')
    expect(nextParams.get('inputCurrency')).toBe('ETH')
    expect(nextParams.get('outputCurrency')).toBe('0x0b2c639c533813f4aa9d7837caf62653d097ff85')
    expect(nextParams.get('value')).toBe('1')
  })

  it('should only sync URL when input already matches the new wallet chain', () => {
    const params = new URLSearchParams('chain=optimism&outputCurrency=0x0b2c639c533813f4aa9d7837caf62653d097ff85')

    const optimismNative = { ...ethNative, chainId: UniverseChainId.Optimism }
    const result = resolveSwapStateAfterWalletChainChange({
      newChainId: UniverseChainId.Optimism,
      input: optimismNative,
      output: usdcOptimism,
      searchParams: params,
    })

    expect(result.kind).toBe('sync-url-only')
    const { nextParams } = result as SyncUrlOnlyResult
    expect(nextParams.get('chain')).toBe('optimism')
    expect(nextParams.get('outputCurrency')).toBe('0x0b2c639c533813f4aa9d7837caf62653d097ff85')
  })

  it('should reset form and clear URL currencies when wallet chain invalidates tokens', () => {
    const params = new URLSearchParams('inputCurrency=ETH&outputCurrency=0xdAC17F958D2ee523a2206206994597C13D831ec7&value=1')

    const result = resolveSwapStateAfterWalletChainChange({
      newChainId: UniverseChainId.Polygon,
      input: ethNative,
      output: usdtMainnet,
      searchParams: params,
    })

    expect(result.kind).toBe('reset-form-and-url')
    const { nextParams, formUpdate } = result as ResetFormResult
    expect(nextParams.get('chain')).toBe('polygon')
    expect(nextParams.has('inputCurrency')).toBe(false)
    expect(nextParams.has('outputCurrency')).toBe(false)
    expect(nextParams.has('value')).toBe(false)
    expect(formUpdate.input.chainId).toBe(UniverseChainId.Polygon)
    expect(formUpdate.output).toBeUndefined()
    expect(formUpdate.exactAmountToken).toBe('')
  })

  it('should not wipe URL currencies when wallet catches up to URL chain param', () => {
    const params = new URLSearchParams(
      'chain=optimism&outputCurrency=0x0b2c639c533813f4aa9d7837caf62653d097ff85',
    )

    // Form may still hold mainnet input while wallet finishes switching to URL chain.
    const result = resolveSwapStateAfterWalletChainChange({
      newChainId: UniverseChainId.Optimism,
      input: ethNative,
      output: undefined,
      searchParams: params,
    })

    expect(result.kind).toBe('sync-url-only')
    const { nextParams } = result as SyncUrlOnlyResult
    expect(nextParams.get('chain')).toBe('optimism')
    expect(nextParams.get('outputCurrency')).toBe('0x0b2c639c533813f4aa9d7837caf62653d097ff85')
  })
})
