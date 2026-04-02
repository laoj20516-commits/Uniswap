/**
 * WalletConnect-style metadata (description, url, icons) for injected providers.
 * Keys match the primary `is*` flag label from walletMeta (e.g. isMetaMask → MetaMask).
 *
 * Icons use the same bundled assets as the connection UI:
 * @see `components/Web3Provider/constants.ts` (CONNECTOR_ICON_OVERRIDE_MAP)
 * @see `components/Web3Provider/injectedWithFallback.ts` (generic browser wallet icon)
 */
import COINBASE_ICON from 'assets/wallets/coinbase-icon.svg'
import METAMASK_ICON from 'assets/wallets/metamask-icon.svg'
import INJECTED_FALLBACK_ICON from 'assets/wallets/browser-wallet-light.svg'

export type InjectedWalletBranding = {
  description: string
  url: string
  icons: string[]
}

type BrandingSeed = {
  description: string
  url: string
  /** Bundled asset URL (same strings as connector / wallet modal icons). */
  icon: string
}

/** Matches non–MetaMask injected fallback in `injectedWithFallback` (Browser Wallet). */
const GENERIC_INJECTED_ICON = INJECTED_FALLBACK_ICON

/**
 * Metadata seeds keyed by the primary injected wallet label (`names[0]` in walletMeta).
 * Only MetaMask and Coinbase Wallet have dedicated art in `assets/wallets/`; others use the generic icon.
 */
const INJECTED_WALLET_BRANDING_SEEDS: Record<string, BrandingSeed> = {
  MetaMask: {
    description: 'A crypto wallet and gateway to blockchain applications.',
    url: 'https://metamask.io/',
    icon: METAMASK_ICON,
  },
  CoinbaseWallet: {
    description: 'A self-custody crypto wallet by Coinbase.',
    url: 'https://www.coinbase.com/wallet',
    icon: COINBASE_ICON,
  },
  BraveWallet: {
    description: 'Native crypto wallet built into the Brave browser.',
    url: 'https://brave.com/wallet/',
    icon: GENERIC_INJECTED_ICON,
  },
  Rabby: {
    description: 'A security-focused Ethereum wallet for desktop browsers.',
    url: 'https://rabby.io/',
    icon: GENERIC_INJECTED_ICON,
  },
  Trust: {
    description: 'Multi-chain crypto wallet and gateway to Web3.',
    url: 'https://trustwallet.com/',
    icon: GENERIC_INJECTED_ICON,
  },
  TrustWallet: {
    description: 'Multi-chain crypto wallet and gateway to Web3.',
    url: 'https://trustwallet.com/',
    icon: GENERIC_INJECTED_ICON,
  },
  LedgerConnect: {
    description: 'Connect Ledger hardware wallets via Ledger Live and browser extensions.',
    url: 'https://www.ledger.com/',
    icon: GENERIC_INJECTED_ICON,
  },
  Phantom: {
    description: 'Crypto wallet for Solana, Ethereum, and Polygon; also used as an injected EVM provider.',
    url: 'https://phantom.app/',
    icon: GENERIC_INJECTED_ICON,
  },
  Opera: {
    description: 'Built-in crypto wallet in the Opera browser.',
    url: 'https://www.opera.com/crypto',
    icon: GENERIC_INJECTED_ICON,
  },
  BitKeep: {
    description: 'Multi-chain Web3 wallet (Bitget Wallet).',
    url: 'https://web3.bitget.com/',
    icon: GENERIC_INJECTED_ICON,
  },
  OkxWallet: {
    description: 'Multi-chain wallet by OKX.',
    url: 'https://www.okx.com/web3',
    icon: GENERIC_INJECTED_ICON,
  },
  OKExWallet: {
    description: 'Multi-chain wallet by OKX.',
    url: 'https://www.okx.com/web3',
    icon: GENERIC_INJECTED_ICON,
  },
  TokenPocket: {
    description: 'Multi-chain digital asset wallet.',
    url: 'https://www.tokenpocket.pro/',
    icon: GENERIC_INJECTED_ICON,
  },
  Tokenary: {
    description: 'Safari-focused Ethereum wallet.',
    url: 'https://tokenary.io/',
    icon: GENERIC_INJECTED_ICON,
  },
  Zerion: {
    description: 'Smart wallet and portfolio for Web3.',
    url: 'https://zerion.io/',
    icon: GENERIC_INJECTED_ICON,
  },
  MathWallet: {
    description: 'Multi-chain wallet extension and mobile app.',
    url: 'https://mathwallet.org/',
    icon: GENERIC_INJECTED_ICON,
  },
  BlockWallet: {
    description: 'Privacy-oriented browser wallet.',
    url: 'https://blockwallet.io/',
    icon: GENERIC_INJECTED_ICON,
  },
  KuCoinWallet: {
    description: 'Self-custody wallet by KuCoin.',
    url: 'https://www.kucoin.com/kucoin-wallet',
    icon: GENERIC_INJECTED_ICON,
  },
  ApexWallet: {
    description: 'Apex wallet browser extension.',
    url: 'https://apexwallet.xyz/',
    icon: GENERIC_INJECTED_ICON,
  },
  Portal: {
    description: 'Embedded wallet infrastructure and browser wallet.',
    url: 'https://www.portalhq.io/',
    icon: GENERIC_INJECTED_ICON,
  },
  Avalanche: {
    description: 'Core wallet for the Avalanche network.',
    url: 'https://core.app/',
    icon: GENERIC_INJECTED_ICON,
  },
  OneInchIOSWallet: {
    description: '1inch mobile wallet (iOS).',
    url: 'https://1inch.io/',
    icon: GENERIC_INJECTED_ICON,
  },
  OneInchAndroidWallet: {
    description: '1inch mobile wallet (Android).',
    url: 'https://1inch.io/',
    icon: GENERIC_INJECTED_ICON,
  },
}

export function getInjectedWalletBranding(primaryIsFlagLabel: string | undefined): InjectedWalletBranding | undefined {
  if (!primaryIsFlagLabel) {
    return undefined
  }
  const seed = INJECTED_WALLET_BRANDING_SEEDS[primaryIsFlagLabel]
  if (!seed) {
    return undefined
  }
  return {
    description: seed.description,
    url: seed.url,
    icons: [seed.icon],
  }
}
