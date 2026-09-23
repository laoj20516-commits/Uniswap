import { ThemeMode, resolveIsDarkMode } from 'theme/components/ThemeToggle'

describe('resolveIsDarkMode', () => {
  it('should follow system dark preference when mode is Auto', () => {
    expect(resolveIsDarkMode(ThemeMode.AUTO, ThemeMode.DARK)).toBe(true)
  })

  it('should follow system light preference when mode is Auto', () => {
    expect(resolveIsDarkMode(ThemeMode.AUTO, ThemeMode.LIGHT)).toBe(false)
  })

  it('should ignore system preference when mode is Light', () => {
    expect(resolveIsDarkMode(ThemeMode.LIGHT, ThemeMode.DARK)).toBe(false)
  })

  it('should ignore system preference when mode is Dark', () => {
    expect(resolveIsDarkMode(ThemeMode.DARK, ThemeMode.LIGHT)).toBe(true)
  })
})
