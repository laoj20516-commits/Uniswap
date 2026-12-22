import { Percent } from '@uniswap/sdk-core'
import MenuButton from 'pages/MigrateV2/Settings/MenuButton'
import { useUserSlippageTolerance } from 'state/user/hooks'
import { SlippageTolerance } from 'state/user/types'
import { mocked } from 'test-utils/mocked'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import noop from 'utilities/src/react/noop'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

jest.mock('state/user/hooks', () => ({
  ...jest.requireActual<typeof import('state/user/hooks')>('state/user/hooks'),
  useUserSlippageTolerance: jest.fn(),
}))

const renderButton = async (compact = false) => {
  await renderAndFlush(<MenuButton compact={compact} disabled={false} onClick={noop} isActive={false} />)
}

describe('MenuButton', () => {
  it('should render an icon when slippage is Auto', async () => {
    mocked(useUserSlippageTolerance).mockReturnValue([SlippageTolerance.Auto, noop])
    await renderButton()
    expect(screen.queryByText('slippage')).not.toBeInTheDocument()
  })
  it('should render an icon with a custom slippage value', async () => {
    mocked(useUserSlippageTolerance).mockReturnValue([new Percent(5, 10_000), noop])
    await renderButton()
    expect(screen.queryByText('0.05% slippage')).toBeInTheDocument()
  })
  it('should render without "slippage" with a custom slippage value and compact', async () => {
    mocked(useUserSlippageTolerance).mockReturnValue([new Percent(5, 10_000), noop])
    await renderButton(/* compact= */ true)
    expect(screen.queryByText('0.05%')).toBeInTheDocument()
    expect(screen.queryByText('slippage')).not.toBeInTheDocument()
  })
  it('should render an icon with a custom slippage and a warning when value is out of bounds', async () => {
    mocked(useUserSlippageTolerance).mockReturnValue([new Percent(1, 10_000), noop])
    await renderButton()
    expect(screen.getByTestId(TestID.SettingsIconWithSlippage)).toHaveStyle({
      backgroundColor: 'warning2',
    })
  })
})
