import {
  ETHERSCAN_V2_API_BASE,
  buildEtherscanV2ApiUrl,
  buildEtherscanV2GetAbiUrl,
} from 'uniswap/src/features/chains/etherscanV2Api'

describe('etherscanV2Api', () => {
  it('should build getabi URL with chainid on the V2 base', () => {
    const url = buildEtherscanV2GetAbiUrl(1, '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', 'KEY')
    expect(url.startsWith(ETHERSCAN_V2_API_BASE)).toBe(true)
    const parsed = new URL(url)
    expect(parsed.searchParams.get('chainid')).toBe('1')
    expect(parsed.searchParams.get('module')).toBe('contract')
    expect(parsed.searchParams.get('action')).toBe('getabi')
    expect(parsed.searchParams.get('address')).toBe('0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48')
    expect(parsed.searchParams.get('apikey')).toBe('KEY')
  })

  it('should include chainid for non-mainnet chains', () => {
    const url = buildEtherscanV2ApiUrl({
      chainId: 8453,
      module: 'contract',
      action: 'getsourcecode',
      params: { address: '0x0000000000000000000000000000000000000001' },
    })
    expect(new URL(url).searchParams.get('chainid')).toBe('8453')
  })
})
