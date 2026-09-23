import { afterEach, describe, expect, it, jest } from '@jest/globals'

jest.mock('../../../config/env.js', () => ({
  config: { metrics: { enabled: true } },
}))

import { getMetrics, resetMetrics } from '../../../utils/metrics.js'
import { recordForApiMetric } from './recordForApiMetric.js'

describe('recordForApiMetric', () => {
  afterEach(() => {
    resetMetrics()
  })

  it('should increment for_api_requests_total when metrics enabled', async () => {
    recordForApiMetric({ pathName: 'GetCountry', outcome: 'SUCCESS', statusCode: 200 })
    const text = await getMetrics()
    expect(text).toContain('for_api_requests_total')
    expect(text).toMatch(/path="GetCountry"/)
    expect(text).toMatch(/outcome="SUCCESS"/)
  })
})
