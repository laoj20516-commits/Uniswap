import {
  isWebTableExternalRowLink,
  webTableTransactionRowLink,
} from 'components/Table/webTableRowLink'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

describe('webTableRowLink', () => {
  it('should build a block explorer transaction URL for the chain', () => {
    const link = webTableTransactionRowLink(UniverseChainId.Mainnet, '0xabc')
    expect(link).toMatch(/^https?:\/\//)
    expect(link).toContain('0xabc')
  })

  it('should treat http(s) URLs as external row links', () => {
    expect(isWebTableExternalRowLink('https://etherscan.io/tx/0x1')).toBe(true)
    expect(isWebTableExternalRowLink('/explore/tokens/ethereum/0xabc')).toBe(false)
  })
})
