/**
 * Shared layout dimensions for web Explore, token detail (TDP), and pool detail (PDP).
 * Use with `breakpoints` / `media` from this package for viewport rules; use these for
 * fixed max widths and chart dimensions so values stay centralized in the theme.
 */

/** Max width for Explore tables, tab rail, and LP position shells (aligns with legacy “.info” layout). */
export const exploreMaxContentWidthPx = 1200 as const

export const exploreMaxContentWidth = `${exploreMaxContentWidthPx}px` as const

/** Price / volume / TVL chart canvas height on token and pool detail pages. */
export const exploreDetailChartHeightPx = 356 as const

/** Token detail page: primary column max width (about + chart). */
export const tokenDetailsContentMaxWidthPx = 780 as const

/** Token detail page: swap module width before `$xl` stack layout. */
export const tokenDetailsSwapPanelWidthPx = 360 as const
