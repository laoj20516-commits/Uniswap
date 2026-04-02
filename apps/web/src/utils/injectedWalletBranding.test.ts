import METAMASK_ICON from 'assets/wallets/metamask-icon.svg'
import { getInjectedWalletBranding } from 'utils/injectedWalletBranding'
import INJECTED_FALLBACK_ICON from 'assets/wallets/browser-wallet-light.svg'

describe('injectedWalletBranding', () => {
  it('returns undefined when primary label is missing', () => {
    expect(getInjectedWalletBranding(undefined)).toBeUndefined()
  })

  it('returns undefined for unknown wallet labels', () => {
    expect(getInjectedWalletBranding('UnknownDexWallet')).toBeUndefined()
  })

  it('uses the same bundled MetaMask icon as CONNECTOR_ICON_OVERRIDE_MAP', () => {
    const b = getInjectedWalletBranding('MetaMask')
    expect(b).toEqual({
      description: expect.stringContaining('wallet'),
      url: 'https://metamask.io/',
      icons: [METAMASK_ICON],
    })
  })

  it('uses generic injected browser-wallet-light for wallets without dedicated art', () => {
    const b = getInjectedWalletBranding('BraveWallet')
    expect(b?.icons).toEqual([INJECTED_FALLBACK_ICON])
  })
})
