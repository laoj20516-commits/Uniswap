import type { MockedResponse } from '@apollo/client/testing'
import { PoolDetailsTableTab } from 'components/Pools/PoolDetails/PoolDetailsTable'
import { useAccount } from 'hooks/useAccount'
import { screen, waitFor, within } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { flushMockedApolloMacrotasks } from 'test-utils/apolloMockFlush'
import {
  createMockAppAccountConnected,
  createMockAppAccountDisconnected,
} from 'test-utils/appAccountTestDoubles'
import {
  installIntersectingIntersectionObserver,
  restoreIntersectionObserver,
} from 'test-utils/intersectionObserverIntersectingPolyfill'
import { mocked } from 'test-utils/mocked'
import { validBEPoolToken0, validBEPoolToken1, validParams } from 'test-utils/pools/fixtures'
import {
  Chain,
  PoolTransactionType,
  ProtocolVersion,
  V3PoolTransactionsDocument,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { toGraphQLChain } from 'uniswap/src/features/chains/utils'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import type { Connector } from 'wagmi'

jest.mock('hooks/useAccount', () => ({
  useAccount: jest.fn(),
}))

let previousIntersectionObserverCtor: typeof IntersectionObserver

const ADDR_T0 = '0x1111111111111111111111111111111111111111'
const ADDR_T1 = '0x2222222222222222222222222222222222222222'

function poolTxToken(chain: Chain, address: string, symbol: string) {
  return {
    __typename: 'Token' as const,
    id: `${chain}_${address}`,
    address,
    symbol,
    chain,
    decimals: 18,
    project: {
      __typename: 'TokenProject' as const,
      id: `proj_${address}`,
      name: symbol,
      logo: { __typename: 'Image' as const, id: `img_${address}`, url: 'https://example.com/l.png' },
    },
  }
}

function v3ChainAndAddress(chain: Chain, address: string) {
  return (v: Record<string, unknown>) =>
    v?.chain === chain && String(v?.address ?? '').trim().toLowerCase() === address.trim().toLowerCase()
}

function isInitialTxPageVariables(v: Record<string, unknown>) {
  return v.cursor == null && (v.after == null || v.after === undefined)
}

function v3PoolTransactionsMock(
  chain: Chain,
  address: string,
  match: (v: Record<string, unknown>) => boolean,
  transactions: Array<{
    __typename: 'PoolTransaction'
    timestamp: number
    hash: string
    account: string
    token0: ReturnType<typeof poolTxToken>
    token1: ReturnType<typeof poolTxToken>
    token0Quantity: string
    token1Quantity: string
    usdValue: { __typename: 'Amount'; value: number }
    type: PoolTransactionType
  }>,
): MockedResponse {
  return {
    request: { query: V3PoolTransactionsDocument },
    variableMatcher: match,
    maxUsageCount: Number.MAX_SAFE_INTEGER,
    result: { data: { v3Pool: { __typename: 'V3Pool' as const, id: `${chain}_${address}`, transactions } } },
  }
}

describe('PoolDetailsTableTab', () => {
  const chain = toGraphQLChain(UniverseChainId.Mainnet)
  const poolAddress = validParams.poolAddress
  const testConnector = { name: 'jest' } as Connector

  beforeAll(() => {
    previousIntersectionObserverCtor = installIntersectingIntersectionObserver()
  })

  afterAll(() => {
    restoreIntersectionObserver(previousIntersectionObserverCtor)
  })

  beforeEach(() => {
    mocked(useAccount).mockReturnValue(createMockAppAccountDisconnected())
  })

  it('shows the transactions tab and hides positions when the wallet is disconnected', async () => {
    const tx = {
      __typename: 'PoolTransaction' as const,
      timestamp: 1_700_010_000,
      hash: '0xpooltable_txhash_01',
      account: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      token0: poolTxToken(chain, ADDR_T0, 'T0'),
      token1: poolTxToken(chain, ADDR_T1, 'T1'),
      token0Quantity: '1',
      token1Quantity: '-1',
      usdValue: { __typename: 'Amount' as const, value: 123.45 },
      type: PoolTransactionType.Swap,
    }
    await renderAndFlush(
      <PoolDetailsTableTab
        poolAddress={poolAddress}
        token0={validBEPoolToken0}
        token1={validBEPoolToken1}
        protocolVersion={ProtocolVersion.V3}
      />,
      {
        apolloMocks: [
          v3PoolTransactionsMock(chain, poolAddress, (v) => v3ChainAndAddress(chain, poolAddress)(v) && isInitialTxPageVariables(v), [tx]),
        ],
      },
    )
    await flushMockedApolloMacrotasks()

    expect(screen.getByText('Transactions')).toBeInTheDocument()
    expect(screen.queryByText(/^Positions/)).not.toBeInTheDocument()

    const table = await waitFor(() => screen.getByTestId(TestID.PoolDetailsTransactionsTable))
    // eslint-disable-next-line security/detect-non-literal-regexp -- token symbol from fixture
    expect(await within(table).findByText(new RegExp(`Buy\\s+${validBEPoolToken0.symbol}`, 'i'))).toBeInTheDocument()
  })

  it('surfaces pool transaction GraphQL errors via the nested transactions table', async () => {
    await renderAndFlush(
      <PoolDetailsTableTab
        poolAddress={poolAddress}
        token0={validBEPoolToken0}
        token1={validBEPoolToken1}
        protocolVersion={ProtocolVersion.V3}
      />,
      {
        apolloMocks: [
          {
            request: { query: V3PoolTransactionsDocument },
            variableMatcher: (v) => v3ChainAndAddress(chain, poolAddress)(v) && isInitialTxPageVariables(v),
            error: new Error('tx query failed'),
          },
        ],
      },
    )
    await flushMockedApolloMacrotasks()
    expect(await screen.findByTestId('table-error-modal')).toBeInTheDocument()
  })

  it('shows the positions tab when the wallet is connected (without switching away from transactions)', async () => {
    mocked(useAccount).mockReturnValue(
      createMockAppAccountConnected({
        address: '0xcccccccccccccccccccccccccccccccccccccccc',
        chainId: UniverseChainId.Mainnet,
        connector: testConnector,
      }),
    )
    await renderAndFlush(
      <PoolDetailsTableTab
        poolAddress={poolAddress}
        token0={validBEPoolToken0}
        token1={validBEPoolToken1}
        protocolVersion={ProtocolVersion.V3}
      />,
      { apolloMocks: [] },
    )
    expect(screen.getByText('Transactions')).toBeInTheDocument()
    expect(screen.getByText(/^Positions/)).toBeInTheDocument()
  })
})
