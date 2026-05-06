import { ThemeController } from '@reown/appkit-controllers'
import { mix, rgba } from 'polished'
import type { DefaultTheme } from 'lib/styled-components'
import { zIndexes } from 'ui/src/theme'

function mixFg(a: string, b: string, weight: number): string {
  return mix(weight, b, a)
}

/**
 * Maps interface tokens to AppKit `themeVariables` keys consumed by the patched
 * `@reown/appkit-ui` ThemeUtil (`wuiVar(...)` fallbacks). See `.yarn/patches/@reown-appkit-ui-npm-*.patch`.
 */
function buildInterfaceWalletConnectThemeVariables(theme: DefaultTheme): Record<string, string | number> {
  const { neutral1, neutral2, neutral3 } = theme
  const fg125 = mixFg(neutral1, neutral2, 0.22)
  const fg150 = mixFg(neutral1, neutral2, 0.4)
  const fg175 = mixFg(neutral1, neutral2, 0.55)
  const fg200 = neutral2
  const fg225 = mixFg(neutral2, neutral3, 0.25)
  const fg250 = mixFg(neutral2, neutral3, 0.45)
  const fg275 = mixFg(neutral2, neutral3, 0.6)
  const fg300 = neutral3
  const fg325 = mixFg(neutral3, neutral1, 0.35)
  const fg350 = mixFg(neutral3, neutral1, 0.65)

  const {
    surface1,
    surface2,
    surface3,
    surface4,
    surface5,
    accent1,
    accent2,
    blue400,
    success,
    warning,
    critical,
    scrim,
    white,
    black,
  } = theme

  const brandBlue = mix(0.4, accent1, blue400)
  const brandBlueMid = mix(0.55, accent1, blue400)
  const brandBlueSoft = mix(0.7, accent1, blue400)

  return {
    '--w3m-font-family': '"Inter custom", Inter, system-ui, sans-serif',
    '--w3m-accent': accent1,
    '--w3m-z-index': zIndexes.modal,
    '--w3m-border-radius-master': '12px',
    '--w3m-font-size-master': '10px',
    '--w3m-qr-color': neutral1,
    '--w3m-color-mix': surface2,
    '--w3m-color-mix-strength': 18,

    '--wui-color-modal-bg-base': surface1,

    '--wui-color-fg-100': neutral1,
    '--wui-color-fg-125': fg125,
    '--wui-color-fg-150': fg150,
    '--wui-color-fg-175': fg175,
    '--wui-color-fg-200': fg200,
    '--wui-color-fg-225': fg225,
    '--wui-color-fg-250': fg250,
    '--wui-color-fg-275': fg275,
    '--wui-color-fg-300': fg300,
    '--wui-color-fg-325': fg325,
    '--wui-color-fg-350': fg350,

    '--wui-color-bg-100': surface1,
    '--wui-color-bg-125': surface2,
    '--wui-color-bg-150': surface2,
    '--wui-color-bg-175': surface3,
    '--wui-color-bg-200': surface3,
    '--wui-color-bg-225': surface3,
    '--wui-color-bg-250': surface4,
    '--wui-color-bg-275': surface4,
    '--wui-color-bg-300': surface5,
    '--wui-color-bg-325': surface2,
    '--wui-color-bg-350': surface1,

    '--wui-color-blueberry-100': brandBlue,
    '--wui-color-blueberry-090': brandBlueMid,
    '--wui-color-blueberry-080': brandBlueSoft,
    '--wui-color-blueberry-050': mix(0.85, brandBlue, surface1),

    '--wui-color-success-base-100': success,
    '--wui-color-success-base-125': mix(0.35, success, surface1),
    '--wui-color-warning-base-100': warning,
    '--wui-color-error-base-100': critical,
    '--wui-color-error-base-125': mix(0.35, critical, surface1),

    '--wui-color-success-glass-001': rgba(success, 0.01),
    '--wui-color-success-glass-002': rgba(success, 0.02),
    '--wui-color-success-glass-005': rgba(success, 0.05),
    '--wui-color-success-glass-010': rgba(success, 0.1),
    '--wui-color-success-glass-015': rgba(success, 0.15),
    '--wui-color-success-glass-020': rgba(success, 0.2),
    '--wui-color-success-glass-025': rgba(success, 0.25),
    '--wui-color-success-glass-030': rgba(success, 0.3),
    '--wui-color-success-glass-060': rgba(success, 0.6),
    '--wui-color-success-glass-080': rgba(success, 0.8),
    '--wui-color-success-glass-reown-020': rgba(mix(0.25, success, surface1), 0.2),

    '--wui-color-warning-glass-reown-020': rgba(mix(0.2, warning, surface1), 0.2),

    '--wui-color-error-glass-001': rgba(critical, 0.01),
    '--wui-color-error-glass-002': rgba(critical, 0.02),
    '--wui-color-error-glass-005': rgba(critical, 0.05),
    '--wui-color-error-glass-010': rgba(critical, 0.1),
    '--wui-color-error-glass-015': rgba(critical, 0.15),
    '--wui-color-error-glass-020': rgba(critical, 0.2),
    '--wui-color-error-glass-025': rgba(critical, 0.25),
    '--wui-color-error-glass-030': rgba(critical, 0.3),
    '--wui-color-error-glass-060': rgba(critical, 0.6),
    '--wui-color-error-glass-080': rgba(critical, 0.8),
    '--wui-color-error-glass-reown-020': rgba(mix(0.25, critical, surface1), 0.2),
    '--wui-color-blue-base-100': blue400,
    '--wui-color-blue-base-90': mix(0.2, blue400, surface1),

    '--wui-cover': scrim,
    '--wui-all-wallets-bg-100': surface2,
    '--wui-avatar-border-base': surface3,
    '--wui-thumbnail-border-base': surface3,
    '--wui-icon-box-bg-error-base-100': mix(0.75, critical, surface1),
    '--wui-icon-box-bg-blue-base-100': mix(0.8, blue400, surface1),
    '--wui-icon-box-bg-success-base-100': mix(0.75, success, surface1),
    '--wui-icon-box-bg-inverse-base-100': mix(0.82, accent2, surface1),
    '--wui-color-inverse-100': white,
    '--wui-color-inverse-000': black,
    '--w3m-card-embedded-shadow-color': mix(0.88, neutral1, surface1),
  }
}

/**
 * Keeps Reown / WalletConnect Web3Modal aligned with styled-components `ThemeProvider`.
 * Patched `@reown/appkit-ui` reads extended keys via `wuiVar` in `createRootStyles` (see Yarn patch).
 *
 * Also invoked once from `wagmiConfig.ts` at module load (`prefers-color-scheme`) so AppKit has variables
 * if connectors initialise before `ThemeProvider`; the provider’s `useLayoutEffect` overwrites with the real theme.
 */
export function applyInterfaceThemeToWalletConnectModal(theme: DefaultTheme): void {
  if (typeof window === 'undefined') {
    return
  }
  try {
    const mode = theme.darkMode ? 'dark' : 'light'
    ThemeController.setThemeVariables(
      buildInterfaceWalletConnectThemeVariables(theme) as Parameters<
        typeof ThemeController.setThemeVariables
      >[0],
    )
    ThemeController.setThemeMode(mode)
  } catch {
    // AppKit may not be loaded yet (SSR, tests, or very early boot).
  }
}
