import { CHART_STALE_VISUAL_PROPS } from 'components/Charts/chartStaleVisual'

describe('chartStaleVisual (WEB-3739)', () => {
  it('should match Loader loadingOpacityMixin grayscale and opacity', () => {
    expect(CHART_STALE_VISUAL_PROPS).toEqual({
      opacity: 0.6,
      filter: 'grayscale(1)',
    })
  })
})
