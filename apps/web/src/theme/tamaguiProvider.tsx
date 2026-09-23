// Register apps/web `tamagui.config` before `ThemeToggle` (it imports `ui/src` barrel, which runs `packages/ui` Tamagui init).
import config from 'tamagui.config'
import {
  TamaguiProvider as OGTamaguiProvider,
  Theme,
  type TamaguiProviderProps,
} from 'tamagui'
import { useIsDarkMode } from 'theme/components/ThemeToggle'

export function TamaguiProvider({
  children,
  ...rest
}: Omit<TamaguiProviderProps, 'config'>): JSX.Element {
  const darkMode = useIsDarkMode()
  const themeName = darkMode ? 'dark' : 'light'
  return (
    <OGTamaguiProvider config={config} defaultTheme={themeName} {...rest}>
      <Theme name={themeName}>{children}</Theme>
    </OGTamaguiProvider>
  )
}
