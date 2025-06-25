// 通用 injected 钱包检测与引导工具
export interface InjectedWalletGuideConfig {
  name: string
  detect: () => boolean
  url: string
  i18nKey: string // 替换 message 字段为 i18n key
}

export const INJECTED_WALLETS_GUIDE: InjectedWalletGuideConfig[] = [
  {
    name: 'TronLink',
    detect: () => typeof window !== 'undefined' && !window.tronWeb,
    url: 'https://www.tronlink.org/',
    i18nKey: 'wallet.guide.tronlink',
  },
  {
    name: 'MetaMask',
    detect: () => typeof window !== 'undefined' && !(window as any).ethereum?.isMetaMask,
    url: 'https://metamask.io/download/',
    i18nKey: 'wallet.guide.metamask',
  },
  {
    name: 'OKX Wallet',
    detect: () => typeof window !== 'undefined' && !(window as any).okxwallet,
    url: 'https://www.okx.com/web3',
    i18nKey: 'wallet.guide.okx',
  },
  {
    name: 'BitKeep',
    detect: () => typeof window !== 'undefined' && !(window as any).bitkeep,
    url: 'https://web3.bitget.com/en/wallet-download',
    i18nKey: 'wallet.guide.bitkeep',
  },
  // 可继续扩展更多钱包
]

/**
 * 检测并引导用户安装未检测到的 injected 钱包。
 * @param t i18n t 函数，返回国际化文案
 * 检测到缺失钱包时弹窗提示并跳转安装，返回 true 表示已弹窗并中断后续流程。
 */
export function guideIfInjectedWalletMissing(t?: (key: string) => string): boolean {
  for (const wallet of INJECTED_WALLETS_GUIDE) {
    if (wallet.detect()) {
      const message = t ? t(wallet.i18nKey) : wallet.name + ' not detected, install?'
      if (window.confirm(message)) {
        window.open(wallet.url, '_blank')
      }
      return true
    }
  }
  return false
}
