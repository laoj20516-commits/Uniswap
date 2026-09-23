import { TamaguiProvider as OGTamaguiProvider, TamaguiProviderProps } from 'tamagui'
import { getSharedTestTamaguiConfig } from 'ui/src/test/createTestTamaguiConfig'

/**
 * Helper component to wrap tests in a provider for tests.
 * Uses a no-op animation driver so Tamagui spring ticks do not schedule updates outside `act`.
 */
export function SharedUIUniswapProvider({
  children,
}: Pick<TamaguiProviderProps, 'children'>): JSX.Element {
  return (
    <OGTamaguiProvider config={getSharedTestTamaguiConfig()} defaultTheme="dark">
      {children}
    </OGTamaguiProvider>
  )
}
