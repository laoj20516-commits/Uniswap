import { WalletOneLinkQR } from 'components/WalletOneLinkQR'
import { renderAndFlush } from 'test-utils/renderAndFlush'

const mockUseTheme = jest.fn(() => ({ darkMode: false }))

jest.mock('lib/styled-components', () => {
  const actual = jest.requireActual<typeof import('lib/styled-components')>('lib/styled-components')
  return {
    __esModule: true,
    ...actual,
    default: actual.default,
    useTheme: () => mockUseTheme(),
  }
})

describe('WalletOneLinkQR', () => {
  beforeEach(() => {
    mockUseTheme.mockReturnValue({ darkMode: false })
  })

  it('should render an img root', async () => {
    const { container } = await renderAndFlush(<WalletOneLinkQR />)
    expect(container.querySelector('img')).toBeInTheDocument()
  })

  it('should use the light asset when theme is light', async () => {
    mockUseTheme.mockReturnValue({ darkMode: false })
    const { container } = await renderAndFlush(<WalletOneLinkQR />)
    const img = container.querySelector('img')
    expect(img?.getAttribute('src')).toContain('wallet/wallet-one-link-qr-light')
  })

  it('should use the dark asset when theme is dark', async () => {
    mockUseTheme.mockReturnValue({ darkMode: true })
    const { container } = await renderAndFlush(<WalletOneLinkQR />)
    const img = container.querySelector('img')
    expect(img?.getAttribute('src')).toContain('wallet/wallet-one-link-qr-dark')
  })

  it('should forward img props and merge style', async () => {
    mockUseTheme.mockReturnValue({ darkMode: false })
    const { container } = await renderAndFlush(
      <WalletOneLinkQR width={200} height={200} style={{ opacity: 0.5 }} className="qr-test" />,
    )
    const img = container.querySelector('img')
    expect(img).toHaveAttribute('width', '200')
    expect(img).toHaveAttribute('height', '200')
    expect(img).toHaveClass('qr-test')
    expect(img?.style.opacity).toBe('0.5')
    expect(img?.getAttribute('src')).toContain('wallet/wallet-one-link-qr-light')
  })
})
