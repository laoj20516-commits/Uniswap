// Register apps/web `tamagui.config` before `ThemeToggle` (it imports `ui/src` barrel, which runs `packages/ui` Tamagui init).
import config from 'tamagui.config'
import { TamaguiProvider as OGTamaguiProvider, type TamaguiProviderProps } from 'tamagui'
import { useIsDarkMode } from 'theme/components/ThemeToggle'

export function TamaguiProvider({
  children,
  ...rest
}: Omit<TamaguiProviderProps, 'config'>): JSX.Element {
  const darkMode = useIsDarkMode()
  return (
    <OGTamaguiProvider config={config} defaultTheme={darkMode ? 'dark' : 'light'} {...rest}>
      {children}
    </OGTamaguiProvider>
  )
}
