/**
 * Jest factory for `lib/styled-components`: spread + `useTheme` override must keep `default` export
 * (plain object spread drops the callable default → `styled is not a function`).
 */
import type { DefaultTheme } from 'lib/styled-components'

export function createLibStyledComponentsMock(
  useThemeReturn: Partial<DefaultTheme>,
): typeof import('lib/styled-components') {
  const actual = jest.requireActual<typeof import('lib/styled-components')>('lib/styled-components')
  return {
    __esModule: true,
    ...actual,
    default: actual.default,
    useTheme: () => useThemeReturn as DefaultTheme,
  } as typeof import('lib/styled-components')
}
