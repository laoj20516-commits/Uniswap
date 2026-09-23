import {
  clearJestErc20SymbolReadFixtures,
  listJestErc20SymbolReadFixturesInCalldata,
  registerJestErc20SymbolReadFixture,
} from 'test-utils/jestErc20RpcReadFixtures'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

const ADDR_MAL0 = '0x75E5509029c85fE08e4934B1275c5575aA5538bE'

/** Recorded wagmi `useReadContracts` → Multicall3 `aggregate3` calldata (single ERC20.symbol). */
const WAGMI_AGGREGATE3_SYMBOL_CALLDATA =
  '0x82ad56cb000000000000000000000000000000000000000000000000000000000000002000000000000000000000000000000000000000000000000000000000000000010000000000000000000000000000000000000000000000000000000000000002000000000000000000000000075e5509029c85fe08e4934b1275c5575aa5538be000000000000000000000000000000000000000000000000000000000000000100000000000000000000000000000000000000000000000000000000000000060000000000000000000000000000000000000000000000000000000000000000495d89b4100000000000000000000000000000000000000000000000000000000'

describe('jestErc20RpcReadFixtures', () => {
  afterEach(() => {
    clearJestErc20SymbolReadFixtures()
  })

  it('finds registered symbol fixtures inside wagmi aggregate3 calldata', () => {
    registerJestErc20SymbolReadFixture(UniverseChainId.Mainnet, ADDR_MAL0, 'Uniswap-LP.org')

    expect(
      listJestErc20SymbolReadFixturesInCalldata(UniverseChainId.Mainnet, WAGMI_AGGREGATE3_SYMBOL_CALLDATA),
    ).toEqual([{ address: ADDR_MAL0.toLowerCase(), symbol: 'Uniswap-LP.org' }])
  })
})
