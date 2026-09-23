import { QUOTE_SLIPPAGE_TOLERANCE_MAX } from '@uniswap/trading-api-route-types'
import {
  E2E_ANVIL_FORK_SWAP_SLIPPAGE_TOLERANCE_PERCENT,
  E2E_V3_TOO_LITTLE_RECEIVED_SELECTOR,
} from 'utilities/src/e2e/swapForkSlippage.js'

describe('swapForkSlippage constants', () => {
  it('should match production quote slippage max and UR V3 revert selector', () => {
    expect(E2E_ANVIL_FORK_SWAP_SLIPPAGE_TOLERANCE_PERCENT).toBe(QUOTE_SLIPPAGE_TOLERANCE_MAX)
    expect(E2E_V3_TOO_LITTLE_RECEIVED_SELECTOR).toBe('0x39d35496')
  })
})
