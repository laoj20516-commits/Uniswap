import {
  EnsLookupType,
  ensNamesBatchKeySegment,
  getEnsNamesForAddressesQueryKey,
} from 'uniswap/src/features/ens/api'
import { ReactQueryCacheKey } from 'utilities/src/reactQuery/cache'

describe('ensNamesBatchQuery (WEB-6283)', () => {
  it('ensNamesBatchKeySegment should be order-independent and lowercase-stable', () => {
    const a = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as Address
    const b = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' as Address
    expect(ensNamesBatchKeySegment([b, a])).toBe(ensNamesBatchKeySegment([a, b]))
    expect(ensNamesBatchKeySegment([a])).toBe(
      ensNamesBatchKeySegment(['0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' as Address]),
    )
  })

  it('ensNamesBatchKeySegment should return empty string for empty input', () => {
    expect(ensNamesBatchKeySegment([])).toBe('')
  })

  it('getEnsNamesForAddressesQueryKey should align with batch segment', () => {
    const addr = '0xabc0000000000000000000000000000000000001' as Address
    expect(getEnsNamesForAddressesQueryKey([addr])).toEqual([
      ReactQueryCacheKey.OnchainENS,
      EnsLookupType.Name,
      'batch',
      ensNamesBatchKeySegment([addr]),
    ])
  })
})
