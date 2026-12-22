import { EXTENSION_PASSKEY_AUTH_PATH } from 'uniswap/src/features/passkey/constants'

export const GRID_AREAS = {
  HEADER: 'header',
  MAIN: 'main',
  MOBILE_BOTTOM_BAR: 'mobile-bar',
}

/** Routes that render {@link Body} without the standard {@link AppLayout} shell. */
const OVERRIDE_PAGE_LAYOUT = [EXTENSION_PASSKEY_AUTH_PATH] as const

export function isOverridePageLayoutPath(pathname: string): boolean {
  return OVERRIDE_PAGE_LAYOUT.some((path) => path === pathname)
}
