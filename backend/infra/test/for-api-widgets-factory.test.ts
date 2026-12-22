import { ForApiWidgetsFactory } from '../lib/dashboards/for-api-widgets-factory'

describe('ForApiWidgetsFactory (backend infra)', () => {
  it('generates FOR CloudWatch widgets', () => {
    const widgets = new ForApiWidgetsFactory('Uniswap', 'us-east-1').generateWidgets()
    expect(widgets.length).toBeGreaterThan(0)
    expect(JSON.stringify(widgets)).toContain('FOR_Quote_SUCCESS')
    expect(JSON.stringify(widgets)).toContain('BackendFOR')
  })
})
