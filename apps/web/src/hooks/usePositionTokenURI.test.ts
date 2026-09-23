import { BigNumber } from '@ethersproject/bignumber'
import { waitFor } from '@testing-library/react'
import {
  getPositionTokenUriQueryKey,
  parseOnchainPositionTokenURI,
  POSITION_TOKEN_URI_JSON_PREFIX,
  positionTokenUriQueryInputHex,
  usePositionTokenURI,
} from 'hooks/usePositionTokenURI'
import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import JSBI from 'jsbi'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import { webTestQueryClient } from 'test-utils/webTestQueryClient'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

function sampleOnchainTokenUri() {
  const payload = { name: 'P-1', description: 'd', image: 'https://example.com/i.png' }
  return POSITION_TOKEN_URI_JSON_PREFIX + btoa(JSON.stringify(payload))
}

describe('positionTokenUriQueryInputHex', () => {
  it('should return null when tokenId is undefined', () => {
    expect(positionTokenUriQueryInputHex(undefined)).toBeNull()
  })

  it('should return hex from number including zero', () => {
    expect(positionTokenUriQueryInputHex(0)).toBe('0')
    expect(positionTokenUriQueryInputHex(26)).toBe('1a')
  })

  it('should return BigNumber.toHexString for ethers BigNumber', () => {
    expect(positionTokenUriQueryInputHex(BigNumber.from(26))).toBe(BigNumber.from(26).toHexString())
  })

  it('should return radix-16 string for JSBI', () => {
    expect(positionTokenUriQueryInputHex(JSBI.BigInt(26))).toBe('1a')
  })
})

describe('parseOnchainPositionTokenURI', () => {
  it('should return invalid for null or empty', () => {
    expect(parseOnchainPositionTokenURI(null)).toEqual({ valid: false })
    expect(parseOnchainPositionTokenURI('')).toEqual({ valid: false })
  })

  it('should return invalid when prefix does not match', () => {
    expect(parseOnchainPositionTokenURI('data:image/png;base64,abcd')).toEqual({ valid: false })
  })

  it('should return invalid when base64 or JSON is malformed', () => {
    expect(parseOnchainPositionTokenURI(`${POSITION_TOKEN_URI_JSON_PREFIX}not-base64!!!`)).toEqual({
      valid: false,
    })
    expect(
      parseOnchainPositionTokenURI(`${POSITION_TOKEN_URI_JSON_PREFIX}${btoa('not-json')}`),
    ).toEqual({ valid: false })
  })

  it('should parse valid data URI JSON metadata', () => {
    const uri = sampleOnchainTokenUri()
    const parsed = parseOnchainPositionTokenURI(uri)
    expect(parsed).toEqual({
      valid: true,
      result: {
        name: 'P-1',
        description: 'd',
        image: 'https://example.com/i.png',
      },
    })
  })
})

describe('usePositionTokenURI', () => {
  it('should return invalid without loading when tokenId is undefined', async () => {
    const { result } = await renderHookAndFlush(() => usePositionTokenURI(undefined))
    expect(result.current).toEqual({ valid: false, loading: false })
  })

  it('should settle to invalid when contract is unavailable (Jest) and tokenId is set', async () => {
    const { result } = await renderHookAndFlush(() =>
      usePositionTokenURI(BigNumber.from(1), undefined, ProtocolVersion.V3),
    )
    await waitFor(() => {
      expect(result.current).toEqual({ valid: false, loading: false })
    })
  })

  it('should use V4 NFT manager branch the same way when contract is missing', async () => {
    const { result } = await renderHookAndFlush(() =>
      usePositionTokenURI(BigNumber.from(1), undefined, ProtocolVersion.V4),
    )
    await waitFor(() => {
      expect(result.current).toEqual({ valid: false, loading: false })
    })
  })

  it('should accept numeric token id zero without treating as missing', async () => {
    const { result } = await renderHookAndFlush(() => usePositionTokenURI(0, undefined, ProtocolVersion.V3))
    await waitFor(() => {
      expect(result.current).toEqual({ valid: false, loading: false })
    })
  })

  it('should expose parsed metadata when query cache is hydrated (no immediate refetch while stale)', async () => {
    const tokenId = BigNumber.from(1)
    const chainId = UniverseChainId.Mainnet
    const version = ProtocolVersion.V3
    const uri = sampleOnchainTokenUri()
    webTestQueryClient.setQueryData(getPositionTokenUriQueryKey(tokenId, chainId, version), uri)

    const { result } = await renderHookAndFlush(() => usePositionTokenURI(tokenId, chainId, version))

    await waitFor(() => {
      expect(result.current).toMatchObject({
        valid: true,
        loading: false,
        result: { name: 'P-1', description: 'd', image: 'https://example.com/i.png' },
      })
    })
  })
})
