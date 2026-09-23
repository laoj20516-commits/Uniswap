import { waitFor } from '@testing-library/react-native'
import { SharedQueryClient } from 'uniswap/src/data/apiClients/SharedQueryClient'
import { useTokenProjects } from 'uniswap/src/features/dataApi/tokenProjects'
import { tokenProjectToCurrencyInfos } from 'uniswap/src/features/dataApi/utils'
import { SAMPLE_CURRENCY_ID_1, usdcTokenProject } from 'uniswap/src/test/fixtures'
import { resetTestApolloClients } from 'uniswap/src/test/mocks/gql/provider'
import { renderHook } from 'uniswap/src/test/test-utils'
import { queryResolvers } from 'uniswap/src/test/utils'

describe(useTokenProjects, () => {
  beforeEach(async () => {
    await SharedQueryClient.cancelQueries()
    await resetTestApolloClients()
  })

  it('returns undefined when there is no data', async () => {
    const { resolvers } = queryResolvers({
      tokenProjects: () => undefined,
    })
    const { result } = renderHook(() => useTokenProjects([SAMPLE_CURRENCY_ID_1]), {
      resolvers,
    })

    await waitFor(() => {
      expect(result.current.loading).toEqual(false)
      expect(result.current.data).toBe(undefined)
    })
  })

  it('renders without error', async () => {
    const expected = tokenProjectToCurrencyInfos([usdcTokenProject()])
    const { resolvers } = queryResolvers({
      tokenProjects: () => [usdcTokenProject()],
    })
    const { result } = renderHook(() => useTokenProjects([SAMPLE_CURRENCY_ID_1]), {
      resolvers,
    })

    await waitFor(() => {
      expect(result.current.loading).toBe(false)
      expect(result.current.data).toEqual(expected)
    })
  })
})
