import { describe, it, expect } from '@jest/globals'
import { ForApiWidgetsFactory } from '../../../../lib/dashboards/for-api-widgets-factory'

const factory = new ForApiWidgetsFactory('Uniswap', 'us-east-1')

describe('ForApiWidgetsFactory', () => {
  it('should generate CloudWatch widgets for backend FOR metrics', () => {
    const widgets = factory.generateWidgets()
    expect(widgets.length).toBeGreaterThan(0)
    const metricWidgets = widgets.filter((w) => w.type === 'metric')
    expect(metricWidgets.length).toBeGreaterThan(0)
    const volumeWidget = metricWidgets.find((w) =>
      String(w.properties?.title).includes('FOR requests')
    )
    expect(volumeWidget).toBeDefined()
    const metrics = volumeWidget?.properties?.metrics as unknown[]
    expect(Array.isArray(metrics)).toBe(true)
    expect(JSON.stringify(metrics)).toContain('FOR_Quote_SUCCESS')
    expect(JSON.stringify(metrics)).toContain('BackendFOR')
  })
})
