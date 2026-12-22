import {
  isUniswapUiIconComponent,
  markUniswapUiIcon,
} from 'ui/src/components/factories/uniswapUiIconMarker'

describe('uniswapUiIconMarker', () => {
  it('marks and detects Uniswap UI icon components', () => {
    function PlainIcon(): null {
      return null
    }

    expect(isUniswapUiIconComponent(PlainIcon)).toBe(false)

    markUniswapUiIcon(PlainIcon)

    expect(isUniswapUiIconComponent(PlainIcon)).toBe(true)
  })
})
