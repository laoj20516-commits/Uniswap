import { Page, downloadAppModalPageAtom, GetTheAppModal } from 'components/NavBar/DownloadApp/Modal'
import { useModalState } from 'hooks/useModalState'
import { Provider as JotaiProvider, createStore } from 'jotai'
import { act, render, screen } from 'test-utils/render'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

jest.mock('uniswap/src/features/gating/hooks', () => ({
  useFeatureFlag: jest.fn(),
}))

jest.mock('hooks/useModalState', () => ({
  useModalState: jest.fn(),
}))

jest.mock('components/AccountDrawer/MiniPortfolio/hooks', () => ({
  useAccountDrawer: () => ({ open: jest.fn(), close: jest.fn(), toggle: jest.fn() }),
}))

jest.mock('components/NavBar/DownloadApp/Modal/GetStarted', () => ({
  GetStarted: () => <div data-testid="get-started-page">GetStarted</div>,
}))

jest.mock('components/NavBar/DownloadApp/Modal/DownloadApps', () => ({
  DownloadAppsModal: () => <div data-testid="get-app-page">GetApp</div>,
}))

jest.mock('components/NavBar/DownloadApp/Modal/ChooseUnitag', () => ({
  ChooseUnitagModal: () => <div data-testid="choose-unitag-page">ChooseUnitag</div>,
}))

jest.mock('components/NavBar/DownloadApp/Modal/PasskeyGeneration', () => ({
  PasskeyGenerationModal: () => <div data-testid="passkey-generation-page">Passkey</div>,
}))

jest.mock('uniswap/src/components/modals/Modal', () => ({
  Modal: ({
    children,
    isModalOpen,
  }: {
    children: React.ReactNode
    isModalOpen: boolean
  }) => (isModalOpen ? <div data-testid="download-app-modal-shell">{children}</div> : null),
}))

const useFeatureFlagMock = jest.mocked(useFeatureFlag)
const useModalStateMock = jest.mocked(useModalState)
const mockCloseModal = jest.fn()

describe('GetTheAppModal page seeding', () => {
  beforeEach(() => {
    useFeatureFlagMock.mockReturnValue(true)
    useModalStateMock.mockReturnValue({
      isOpen: true,
      openModal: jest.fn(),
      closeModal: mockCloseModal,
      onClose: mockCloseModal,
      toggleModal: jest.fn(),
    })
  })

  it('should not reset page when EmbeddedWallet flag flickers while modal stays open', async () => {
    const store = createStore()
    store.set(downloadAppModalPageAtom, Page.GetStarted)

    const { rerender } = render(
      <JotaiProvider store={store}>
        <GetTheAppModal />
      </JotaiProvider>,
    )

    expect(screen.getByTestId(TestID.DownloadUniswapModal)).toBeInTheDocument()
    expect(screen.getByTestId('get-started-page')).toBeInTheDocument()

    await act(async () => {
      store.set(downloadAppModalPageAtom, Page.ChooseUnitag)
    })
    rerender(
      <JotaiProvider store={store}>
        <GetTheAppModal />
      </JotaiProvider>,
    )
    expect(screen.getByTestId('choose-unitag-page')).toBeInTheDocument()

    // Statsig / URL override can flip the gate while the user is already on ChooseUnitag.
    useFeatureFlagMock.mockReturnValue(false)
    rerender(
      <JotaiProvider store={store}>
        <GetTheAppModal />
      </JotaiProvider>,
    )

    expect(store.get(downloadAppModalPageAtom)).toBe(Page.ChooseUnitag)
    expect(screen.getByTestId('choose-unitag-page')).toBeInTheDocument()
    expect(screen.queryByTestId('get-app-page')).not.toBeInTheDocument()
  })
})
