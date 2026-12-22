/**
 * WEB-3739: Chart de-emphasis when `params.stale` is true.
 * Opacity matches `TouchableAreaFrame` disabled variant (`opacity: 0.6`); web plot uses grayscale filter.
 */
export const CHART_STALE_VISUAL_PROPS = {
  opacity: 0.6,
  filter: 'grayscale(1)',
} as const
