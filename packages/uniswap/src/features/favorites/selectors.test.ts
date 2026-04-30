import { selectHasCustomFavoriteTokens } from 'uniswap/src/features/favorites/selectors'
import { initialFavoritesState } from 'uniswap/src/features/favorites/slice'
import { UniswapRootState } from 'uniswap/src/state'

function createStateWithFavoriteTokens(tokens: string[]): UniswapRootState {
  return {
    favorites: {
      ...initialFavoritesState,
      tokens,
    },
  } as UniswapRootState
}

describe('selectHasCustomFavoriteTokens', () => {
  it('returns false when only default favorites are present', () => {
    const state = createStateWithFavoriteTokens([...initialFavoritesState.tokens])

    expect(selectHasCustomFavoriteTokens(state)).toBe(false)
  })

  it('returns true when a user-added favorite token exists', () => {
    const state = createStateWithFavoriteTokens([
      ...initialFavoritesState.tokens,
      '1-0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'.toLowerCase(),
    ])

    expect(selectHasCustomFavoriteTokens(state)).toBe(true)
  })
})

