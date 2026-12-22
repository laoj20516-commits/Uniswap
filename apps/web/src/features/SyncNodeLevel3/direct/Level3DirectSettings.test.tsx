import userEvent from '@testing-library/user-event'
import { useSyncNodeConnectedWallet } from 'features/SyncNodeDelegate/useSyncNodeWallet'
import { Level3DirectSettings } from 'features/SyncNodeLevel3/direct/Level3DirectSettings'
import {
  LEVEL3_FIXTURE_ACCOUNT,
  LEVEL3_FIXTURE_CHAIN_ID,
  LEVEL3_FIXTURE_CONTROLLER,
  createLevel3DirectPlan,
} from 'features/SyncNodeLevel3/direct/level3Direct.fixtures'
import { planLevel3Direct } from 'features/SyncNodeLevel3/direct/level3DirectApi'
import { getLevel3DirectCopy } from 'features/SyncNodeLevel3/direct/level3DirectCopy'
import { isLevel3DirectEnabled } from 'features/SyncNodeLevel3/direct/level3DirectEnv'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'

jest.mock('react-i18next', () => ({
  ...jest.requireActual('react-i18next'),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'zh-CN' } }),
}))
jest.mock('features/SyncNodeDelegate/useSyncNodeWallet', () => ({
  useSyncNodeConnectedWallet: jest.fn(),
}))
jest.mock('features/SyncNodeLevel3/direct/level3DirectEnv', () => ({
  ...jest.requireActual('features/SyncNodeLevel3/direct/level3DirectEnv'),
  isLevel3DirectEnabled: jest.fn(),
}))
jest.mock('features/SyncNodeLevel3/direct/level3DirectApi', () => ({
  ...jest.requireActual('features/SyncNodeLevel3/direct/level3DirectApi'),
  planLevel3Direct: jest.fn(),
}))
jest.mock('features/SyncNodeDelegate/useSyncNodeTokenDisplay', () => ({
  useSyncNodeTokenDisplay: () => ({
    symbol: 'USDC',
    format: (raw: bigint) => `${raw.toString()} units`,
  }),
}))
jest.mock('uniswap/src/components/modals/Modal', () => ({
  Modal: ({ children, isModalOpen }: { children: React.ReactNode; isModalOpen?: boolean }) =>
    isModalOpen ? <div data-testid="level3-direct-modal">{children}</div> : null,
}))

const copy = getLevel3DirectCopy('zh-CN')
const mockEnabled = jest.mocked(isLevel3DirectEnabled)

beforeEach(() => {
  jest
    .mocked(useSyncNodeConnectedWallet)
    .mockReturnValue({ owner: LEVEL3_FIXTURE_CONTROLLER, chainId: LEVEL3_FIXTURE_CHAIN_ID })
})
afterEach(() => {
  jest.resetAllMocks()
})

describe('Level3DirectSettings', () => {
  it('should render nothing while the web switch is off', async () => {
    mockEnabled.mockReturnValue(false)
    await renderAndFlush(<Level3DirectSettings />)
    expect(screen.queryByText(copy.sectionTitle)).not.toBeInTheDocument()
  })

  it('should keep the EIP-7702 path labelled as unsupported next to the new entry', async () => {
    mockEnabled.mockReturnValue(true)
    await renderAndFlush(<Level3DirectSettings />)
    expect(screen.getByText(copy.sectionTitle)).toBeInTheDocument()
    expect(screen.getByText(copy.legacyUnsupported)).toBeInTheDocument()
  })

  it('should show the execution account and the policy terms before any signature', async () => {
    mockEnabled.mockReturnValue(true)
    const plan = createLevel3DirectPlan({ reset: true })
    jest.mocked(planLevel3Direct).mockResolvedValueOnce({ state: 'ISSUED', plan })
    await renderAndFlush(<Level3DirectSettings />)

    await userEvent.click(screen.getByText(copy.start))

    expect(await screen.findByTestId('level3-direct-execution-account')).toHaveTextContent(
      LEVEL3_FIXTURE_ACCOUNT,
    )
    expect(screen.getByText(copy.callsNotice(4))).toBeInTheDocument()
    expect(screen.getByText(`${plan.policy.lifetimeBudget.toString()} units`)).toBeInTheDocument()
    expect(screen.getByText(copy.approveAndSign)).toBeInTheDocument()
    expect(screen.getAllByText(LEVEL3_FIXTURE_ACCOUNT).length).toBeGreaterThan(0)
  })
})
