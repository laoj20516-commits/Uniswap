import {
  liquidityRangeAreaRects,
  orderedRangeY,
} from '~/features/Liquidity/charts/D3LiquidityRangeInput/D3LiquidityRangeChart/store/renderers/rangeAreaGeometry'

describe('orderedRangeY', () => {
  it('should keep top above bottom when ticks are ordered', () => {
    expect(orderedRangeY(10, 50)).toEqual({ rangeTopY: 10, rangeBottomY: 50 })
  })

  it('should swap inverted handle Ys so height stays non-negative', () => {
    expect(orderedRangeY(50, 10)).toEqual({ rangeTopY: 10, rangeBottomY: 50 })
  })
})

describe('liquidityRangeAreaRects', () => {
  it('should return a non-negative height when the band is entirely below the dot', () => {
    const { rangeTopY, rangeBottomY } = orderedRangeY(80, 120)
    expect(liquidityRangeAreaRects({ rangeTopY, rangeBottomY, dotY: 40 })).toEqual([
      { y: 80, height: 40, token: 1 },
    ])
  })

  it('should return a non-negative height when the band is entirely above the dot', () => {
    const { rangeTopY, rangeBottomY } = orderedRangeY(10, 40)
    expect(liquidityRangeAreaRects({ rangeTopY, rangeBottomY, dotY: 80 })).toEqual([
      { y: 10, height: 30, token: 0 },
    ])
  })

  it('should split at the dot with non-negative heights', () => {
    const { rangeTopY, rangeBottomY } = orderedRangeY(10, 90)
    expect(liquidityRangeAreaRects({ rangeTopY, rangeBottomY, dotY: 40 })).toEqual([
      { y: 10, height: 30, token: 0 },
      { y: 40, height: 50, token: 1 },
    ])
  })

  it('should keep all heights non-negative when the original handle Ys are inverted', () => {
    const invertedYs = orderedRangeY(-160.91, 20)
    const rects = liquidityRangeAreaRects({ ...invertedYs, dotY: 0 })
    expect(rects.every((rect) => rect.height >= 0)).toBe(true)
  })
})
