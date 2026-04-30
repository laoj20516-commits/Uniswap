import { ReceiveScreen } from 'src/app/features/receive/ReceiveScreen'
import { render, screen } from 'src/test/test-utils'
import { ACCOUNT, preloadedWalletPackageState } from 'wallet/src/test/fixtures'

const preloadedState = preloadedWalletPackageState({
  account: ACCOUNT,
})

describe('ReceiveScreen', () => {
  it('renders without error', async () => {
    const view = render(<ReceiveScreen />, { preloadedState })

    await screen.findByTestId('wallet-qr-code')
    expect(view).toMatchSnapshot()
  })

  it('renders a QR code', async () => {
    render(<ReceiveScreen />, { preloadedState })

    const qrCode = await screen.findByTestId('wallet-qr-code')
    expect(qrCode).toBeInTheDocument()
  })
})
