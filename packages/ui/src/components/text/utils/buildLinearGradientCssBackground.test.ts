import { buildLinearGradientCssBackground } from 'ui/src/components/text/utils/buildLinearGradientCssBackground'

describe('buildLinearGradientCssBackground', () => {
  it('should build a horizontal gradient for UniswapX-style start/end points', () => {
    const css = buildLinearGradientCssBackground(
      ['#4673FA', '#7D55FB'],
      null,
      { x: -1.07, y: 0 },
      { x: 1.07, y: 0 },
    )
    expect(css).toMatch(/^linear-gradient\(90deg, /)
    expect(css).toContain('rgba(70,115,250,1)')
    expect(css).toContain('rgba(125,85,251,1)')
  })

  it('should include color stops when locations are provided', () => {
    const css = buildLinearGradientCssBackground(['#ff0000', '#0000ff'], [0, 1], [0, 0], [1, 0])
    expect(css).toBe(
      'linear-gradient(90deg, rgba(255,0,0,1) 0%, rgba(0,0,255,1) 100%)',
    )
  })

  it('should default to a black–white gradient when colors is empty', () => {
    const css = buildLinearGradientCssBackground([], null, undefined, undefined)
    expect(css).toBe('linear-gradient(180deg, rgba(0,0,0,1), rgba(255,255,255,1))')
  })
})
