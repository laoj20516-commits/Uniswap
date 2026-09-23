import RouterPreferenceSettings from 'pages/MigrateV2/Settings/RouterPreferenceSettings'
import store from 'state'
import { RouterPreference } from 'state/routing/types'
import { updateUserRouterPreference } from 'state/user/reducer'
import { fireEvent, screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

describe('RouterPreferenceSettings', () => {
  // Restore to default router preference before each unit test
  beforeEach(() => {
    store.dispatch(updateUserRouterPreference({ userRouterPreference: RouterPreference.API }))
  })
  it('toggles `Uniswap X` router preference', async () => {
    await renderAndFlush(<RouterPreferenceSettings />)

    const uniswapXToggle = screen.getByTestId(TestID.ToggleUniswapXButton)

    fireEvent.click(uniswapXToggle)
    expect(uniswapXToggle).toHaveAttribute('aria-selected', 'true')
    expect(store.getState().user.userRouterPreference).toEqual(RouterPreference.X)

    fireEvent.click(uniswapXToggle)

    expect(uniswapXToggle).toHaveAttribute('aria-selected', 'false')
    expect(store.getState().user.userRouterPreference).toEqual(RouterPreference.API)
  })
})
