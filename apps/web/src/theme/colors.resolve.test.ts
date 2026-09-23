import type { DefaultTheme } from 'lib/styled-components'
import { getTheme } from 'theme'
import { resolveInterfaceThemeColor, resolveThemedTextColor } from 'theme/colors'

describe('theme color resolvers', () => {
  it('should resolve palette and deprecated keys from DefaultTheme', () => {
    const theme = getTheme(false)
    expect(resolveInterfaceThemeColor(theme as DefaultTheme, 'neutral2')).toBe(theme.neutral2)
    expect(resolveInterfaceThemeColor(theme as DefaultTheme, 'deprecated_accentWarning')).toBe(
      theme.deprecated_accentWarning,
    )
  })

  it('should pass through CSS inherit for ThemedText', () => {
    expect(resolveThemedTextColor(getTheme(true) as DefaultTheme, 'inherit')).toBe('inherit')
  })
})
