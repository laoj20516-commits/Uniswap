import type { ColorTokens } from 'tamagui'
import type { UseSporeColorsReturn } from 'ui/src/hooks/useSporeColors'
import {
  getCommonPinningStyles,
  type TablePinningColors,
  type TablePinningColumnMock,
} from 'components/Table/utils'

function createThemeColorToken(val: ColorTokens): UseSporeColorsReturn['surface2'] {
  return {
    val,
    get: () => val,
    variable: `mock-${val}`,
  }
}

function createMockPinningColors(): TablePinningColors {
  return {
    surface2: createThemeColorToken('$surface2'),
    surface3: createThemeColorToken('$surface3'),
  }
}

function createMockPinningColumn(size: number): TablePinningColumnMock {
  return {
    getIsPinned: () => false,
    getIsLastColumn: () => false,
    getIsFirstColumn: () => false,
    getStart: () => 0,
    getSize: () => size,
  }
}

describe('getCommonPinningStyles', () => {
  const colors = createMockPinningColors()

  it('should pin column widths so flex layout cannot squash headers', () => {
    const column = createMockPinningColumn(180)
    const styles = getCommonPinningStyles(column, colors)

    expect(styles.width).toBe(180)
    expect(styles.minWidth).toBe(180)
    expect(styles.maxWidth).toBe(180)
    expect(styles.flexShrink).toBe(0)
    expect(styles.flexGrow).toBe(0)
  })
})
