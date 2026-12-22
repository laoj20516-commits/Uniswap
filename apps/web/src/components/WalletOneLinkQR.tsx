import { useTheme } from 'lib/styled-components'
import type { ComponentProps } from 'react'
import { getPublicAssetUrl } from 'utils/publicAssetUrl'

// NOTE: until this view is simplified / optimized, it must stay out of the initial bundle!
/** QR art lives under `public/` and is loaded by URL (no SVGR / webpack asset pipeline). */
export const WalletOneLinkQR = (props: ComponentProps<'img'>) => {
  const theme = useTheme()
  const name = theme.darkMode
    ? 'wallet/wallet-one-link-qr-dark.svg'
    : 'wallet/wallet-one-link-qr-light.svg'
  const src = getPublicAssetUrl(name)

  return <img src={src} alt="" {...props} />
}
