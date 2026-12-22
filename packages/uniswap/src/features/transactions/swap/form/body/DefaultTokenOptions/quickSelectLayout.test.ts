import { iconSizes } from 'ui/src/theme'
import {
  MAX_NUMBER_OF_TOKENS_DESKTOP,
  MAX_NUMBER_OF_TOKENS_MOBILE,
} from 'uniswap/src/features/transactions/swap/form/body/DefaultTokenOptions/quickSelectLayout'

function loadQuickSelectLayoutForPlatform(platform: {
  isInterfaceDesktop: boolean
  isHoverable: boolean
}): typeof import('uniswap/src/features/transactions/swap/form/body/DefaultTokenOptions/quickSelectLayout') {
  let layoutModule: typeof import('uniswap/src/features/transactions/swap/form/body/DefaultTokenOptions/quickSelectLayout')

  jest.isolateModules(() => {
    jest.doMock('utilities/src/platform', () => ({
      ...jest.requireActual('utilities/src/platform'),
      isInterfaceDesktop: platform.isInterfaceDesktop,
      isHoverable: platform.isHoverable,
    }))
    layoutModule = require('uniswap/src/features/transactions/swap/form/body/DefaultTokenOptions/quickSelectLayout')
  })

  return layoutModule!
}

describe('quickSelectLayout platform branches', () => {
  afterEach(() => {
    jest.resetModules()
    jest.dontMock('utilities/src/platform')
  })

  it('should use desktop-header layout on interface desktop', () => {
    const { getQuickSelectLayoutVariant, getMaxQuickSelectTokens, getQuickSelectDisplayConfig } =
      loadQuickSelectLayoutForPlatform({ isInterfaceDesktop: true, isHoverable: true })

    expect(getQuickSelectLayoutVariant()).toBe('desktop-header')
    expect(getMaxQuickSelectTokens()).toBe(MAX_NUMBER_OF_TOKENS_DESKTOP)

    const config = getQuickSelectDisplayConfig()
    expect(config.variant).toBe('desktop-header')
    expect(config.gap).toBe('$gap4')
    expect(config.logoSize).toBe(iconSizes.icon20)
    expect(config.showHoverReveal).toBe(true)
    expect(config.extraMarginForHoverAnimation).toBeGreaterThan(0)
  })

  it('should use mobile-inline layout on mobile web and native', () => {
    const { getQuickSelectLayoutVariant, getMaxQuickSelectTokens, getQuickSelectDisplayConfig } =
      loadQuickSelectLayoutForPlatform({ isInterfaceDesktop: false, isHoverable: false })

    expect(getQuickSelectLayoutVariant()).toBe('mobile-inline')
    expect(getMaxQuickSelectTokens()).toBe(MAX_NUMBER_OF_TOKENS_MOBILE)

    const config = getQuickSelectDisplayConfig()
    expect(config.variant).toBe('mobile-inline')
    expect(config.gap).toBe('$gap8')
    expect(config.logoSize).toBe(iconSizes.icon24)
    expect(config.showHoverReveal).toBe(false)
    expect(config.extraMarginForHoverAnimation).toBe(0)
  })
})
