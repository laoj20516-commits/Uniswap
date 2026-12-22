import { ChainId } from '@laotl5342/sdk-core'
import { expect } from 'chai'
import { utils } from 'ethers'
import { UniGraphQLProvider } from '../../../../lib/graphql/graphql-provider'

/** 契约：地址为有效 EVM 地址；与后端 EIP-55 序列化对齐，不断言大小写字面量。 */
function sameEvmAddress(a: string, b: string): boolean {
  return utils.getAddress(a) === utils.getAddress(b)
}

/** 契约：无链上 transfer tax 时 buy/sell bps 不出现或非正（GraphQL 可能为 null 或 "0"）。 */
function hasNoEffectiveFeeBps(v: string | null | undefined): boolean {
  if (v == null || v === '') {
    return true
  }
  const n = Number(v)
  return !Number.isFinite(n) || n === 0
}

// eslint-disable-next-line @typescript-eslint/no-var-requires
require('../../../../scripts/loadRoutingApiEnv.cjs')

describe('integration test for UniGraphQLProvider', () => {
  let provider: UniGraphQLProvider

  beforeEach(() => {
    provider = new UniGraphQLProvider()
  })

  it('should fetch Ethereum token info', async () => {
    const address = '0xBbE460dC4ac73f7C13A2A2feEcF9aCF6D5083F9b'
    const chainId = ChainId.MAINNET
    const tokenInfoResponse = await provider.getTokenInfo(chainId, address)

    expect(tokenInfoResponse?.token).to.not.be.undefined
    expect(sameEvmAddress(tokenInfoResponse.token.address, address)).to.be.true
    expect(tokenInfoResponse.token.name).equals('Wick Finance')
    expect(tokenInfoResponse.token.symbol).equals('WICK')
    expect(tokenInfoResponse.token.feeData?.buyFeeBps).to.not.be.undefined
  })

  it('should fetch Ethereum low traffic token info', async () => {
    const address = '0x4a500ed6add5994569e66426588168705fcc9767'
    const chainId = ChainId.MAINNET
    const tokenInfoResponse = await provider.getTokenInfo(chainId, address)

    expect(tokenInfoResponse?.token).to.not.be.undefined
    expect(sameEvmAddress(tokenInfoResponse.token.address, address)).to.be.true
    expect(tokenInfoResponse.token.symbol).equals('BITBOY')
    expect(tokenInfoResponse.token.feeData?.buyFeeBps).to.not.be.undefined
    expect(tokenInfoResponse.token.feeData?.sellFeeBps).to.not.be.undefined
  })

  it('should fetch multiple Ethereum token info', async () => {
    const chainId = ChainId.MAINNET
    const addresses = ['0xBbE460dC4ac73f7C13A2A2feEcF9aCF6D5083F9b', '0x1f9840a85d5af5bf1d1762f925bdaddc4201f984']
    const tokensInfoResponse = await provider.getTokensInfo(chainId, addresses)

    expect(tokensInfoResponse?.tokens).to.not.be.undefined
    expect(tokensInfoResponse.tokens.length == 2)
    const token1 = tokensInfoResponse.tokens.find((tokenInfo) => sameEvmAddress(tokenInfo.address, addresses[0]))
    const token2 = tokensInfoResponse.tokens.find((tokenInfo) => sameEvmAddress(tokenInfo.address, addresses[1]))
    expect(token1).to.not.be.undefined
    expect(token2).to.not.be.undefined

    expect(token1?.symbol).equals('WICK')
    expect(token1?.feeData?.buyFeeBps).to.not.be.undefined
    expect(token1?.feeData?.sellFeeBps).to.not.be.undefined
    expect(token2?.symbol).equals('UNI')
    expect(hasNoEffectiveFeeBps(token2?.feeData?.buyFeeBps)).to.be.true
    expect(hasNoEffectiveFeeBps(token2?.feeData?.sellFeeBps)).to.be.true
  })
})
