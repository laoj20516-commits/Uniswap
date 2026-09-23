import { describe, expect, it } from '@jest/globals'
import { ForApiWidgetsFactory } from './for-api-widgets-factory.js'

describe('ForApiWidgetsFactory', () => {
  it('should generate CloudWatch metric widgets for FOR paths', () => {
    const widgets = new ForApiWidgetsFactory('Uniswap', 'us-east-1').generateWidgets()
    expect(widgets.length).toBeGreaterThan(0)
    const metricWidgets = widgets.filter((w) => w.type === 'metric')
    expect(metricWidgets.length).toBeGreaterThan(0)
    const firstMetric = metricWidgets[0]?.properties?.metrics
    expect(Array.isArray(firstMetric)).toBe(true)
  })
})
