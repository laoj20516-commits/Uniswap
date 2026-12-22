import { INIT_CODE_HASH, INIT_CODE_HASH_MAP } from './constants'
import { Pair } from './entities/pair'
import { Token } from '@laotl5342/sdk-core'

import { bytecode } from '@laotl5342/v2-core/build/UniswapV2Pair.json'
import { keccak256 } from '@ethersproject/solidity'

// this _could_ go in constants, except that it would cost every consumer of the sdk the CPU to compute the hash
// and load the JSON.
const COMPUTED_INIT_CODE_HASH = keccak256(['bytes'], [
  bytecode.startsWith('0x') ? bytecode : `0x${bytecode}`,
])

describe('constants', () => {
  describe('INIT_CODE_HASH', () => {
    it('matches computed bytecode hash', () => {
      expect(COMPUTED_INIT_CODE_HASH).toEqual(INIT_CODE_HASH)
    })
  })

  describe('INIT_CODE_HASH_MAP', () => {
    it('resolves mainnet DAI/WETH pair address', () => {
      const DAI = new Token(1, '0x6B175474E89094C44Da98b954EedeAC495271d0F', 18)
      const WETH = new Token(1, '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2', 18)
      expect(Pair.getAddress(DAI, WETH)).toEqual('0xA478c2975Ab1Ea89e8196811F51A7B7Ade33eB11')
      expect(INIT_CODE_HASH_MAP[1]).toEqual(
        '0x96e8ac4277198ff8b6f785478aa9a39f403cb768dd02cbee326c3e7da348845f',
      )
    })
  })
})
