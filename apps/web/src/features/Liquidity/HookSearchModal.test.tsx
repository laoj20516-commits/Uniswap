import { HookEntry, HookFlags } from '@uniswap/client-liquidity/dist/uniswap/liquidity/v2/types_pb'
import { HookSearchModal } from 'features/Liquidity/HookSearchModal'
import userEvent from '@testing-library/user-event'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

const REGISTERED = new HookEntry({
  address: '0x1111111111111111111111111111111111111111',
  chain: 'Ethereum',
  chainId: UniverseChainId.Mainnet,
  name: 'AlphaHook',
  description: 'A registered hook',
  verifiedSource: true,
  flags: new HookFlags({ beforeSwap: true }),
})

const OTHER_CHAIN = new HookEntry({
  address: '0x2222222222222222222222222222222222222222',
  chain: 'Base',
  chainId: 8453,
  name: 'BaseOnly',
  verifiedSource: false,
})

const mockUseQuery = jest.fn()

jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual<typeof import('@tanstack/react-query')>('@tanstack/react-query'),
  useQuery: (...args: unknown[]) => mockUseQuery(...args),
}))

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

jest.mock('uniswap/src/features/search/SearchTextInput', () => ({
  SearchTextInput: ({
    value,
    onChangeText,
    placeholder,
  }: {
    value?: string
    onChangeText?: (value: string) => void
    placeholder?: string
  }) => (
    <input
      value={value ?? ''}
      placeholder={placeholder}
      onChange={(event) => onChangeText?.(event.target.value)}
    />
  ),
}))

const UNREGISTERED = '0x1234567890123456789012345678901234567890'

describe('HookSearchModal', () => {
  const onClose = jest.fn()
  const onSelectHook = jest.fn()
  const onSelectAddress = jest.fn()

  beforeEach(() => {
    onClose.mockClear()
    onSelectHook.mockClear()
    onSelectAddress.mockClear()
    mockUseQuery.mockReturnValue({ data: { hooks: [REGISTERED, OTHER_CHAIN] }, isLoading: false })
  })

  async function renderModal() {
    return renderAndFlush(
      <HookSearchModal
        isOpen
        onClose={onClose}
        onSelectHook={onSelectHook}
        onSelectAddress={onSelectAddress}
        chainId={UniverseChainId.Mainnet}
      />,
    )
  }

  it('should list registered hooks for the current chain only', async () => {
    await renderModal()

    expect(screen.getByText('AlphaHook')).toBeInTheDocument()
    expect(screen.queryByText('BaseOnly')).not.toBeInTheDocument()
  })

  it('should filter registered hooks by name', async () => {
    const user = userEvent.setup()
    await renderModal()

    await user.type(screen.getByPlaceholderText('hook.search.placeholder'), 'nope')
    expect(screen.getByText('hook.search.empty')).toBeInTheDocument()
  })

  it('should select a registered hook and close', async () => {
    const user = userEvent.setup()
    await renderModal()

    await user.click(screen.getAllByTestId(TestID.HookRowAddButton)[0])
    expect(onSelectHook).toHaveBeenCalledWith(REGISTERED)
    expect(onClose).toHaveBeenCalled()
  })

  it('should offer an unregistered valid address as a selectable row', async () => {
    const user = userEvent.setup()
    await renderModal()

    await user.type(screen.getByPlaceholderText('hook.search.placeholder'), UNREGISTERED)
    await user.click(screen.getByTestId(TestID.HookRowAddButton))

    expect(onSelectAddress).toHaveBeenCalled()
    expect(onClose).toHaveBeenCalled()
  })

  it('should show empty state while loading finishes with no matches', async () => {
    mockUseQuery.mockReturnValue({ data: { hooks: [] }, isLoading: false })
    await renderModal()
    expect(screen.getByText('hook.search.empty')).toBeInTheDocument()
  })

  it('should show a loading state while the registry is fetching', async () => {
    mockUseQuery.mockReturnValue({ data: undefined, isLoading: true })
    await renderModal()
    expect(screen.getByText('common.loading')).toBeInTheDocument()
    expect(screen.queryByText('AlphaHook')).not.toBeInTheDocument()
  })
})
