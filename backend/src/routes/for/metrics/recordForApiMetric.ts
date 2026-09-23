import { config } from '../../../config/env.js'
import { getLogger } from '../../../utils/logger.js'
import { recordForApiRequest } from '../../../utils/metrics.js'
import {
  buildForRequestMetricName,
  FOR_CLOUDWATCH_NAMESPACE,
  FOR_CLOUDWATCH_SERVICE_DIMENSION,
  type ForMetricOutcome,
} from './forMetricNames.js'

export type RecordForApiMetricParams = {
  pathName: string
  outcome: ForMetricOutcome
  statusCode: number
  durationMs?: number
}

function isForCloudWatchEmfEnabled(): boolean {
  const v = (process.env.FOR_CLOUDWATCH_EMF_ENABLED ?? '').trim().toLowerCase()
  return v === 'true' || v === '1' || v === 'yes'
}

/** Structured Embedded Metric Format log for CloudWatch Logs → metrics (optional). */
export function emitForCloudWatchEmf(params: RecordForApiMetricParams): void {
  if (!isForCloudWatchEmfEnabled()) {
    return
  }
  const metricName = buildForRequestMetricName(params.pathName, params.outcome)
  const timestamp = Date.now()
  const emf = {
    _aws: {
      Timestamp: timestamp,
      CloudWatchMetrics: [
        {
          Namespace: FOR_CLOUDWATCH_NAMESPACE,
          Dimensions: [['Service']],
          Metrics: [{ Name: metricName, Unit: 'Count' }],
        },
      ],
    },
    Service: FOR_CLOUDWATCH_SERVICE_DIMENSION,
    [metricName]: 1,
  }
  if (params.durationMs !== undefined) {
    const latencyName = `FOR_${params.pathName.replace(/[^A-Za-z0-9]/g, '_')}_LATENCY_MS`
    emf._aws.CloudWatchMetrics[0].Metrics.push({ Name: latencyName, Unit: 'Milliseconds' })
    ;(emf as Record<string, unknown>)[latencyName] = params.durationMs
  }
  getLogger().info('FOR CloudWatch EMF', emf)
}

export function recordForApiMetric(params: RecordForApiMetricParams): void {
  if (config?.metrics?.enabled) {
    recordForApiRequest({
      path: params.pathName,
      outcome: params.outcome,
      statusCode: params.statusCode,
    })
  }
  emitForCloudWatchEmf(params)
}

export function outcomeFromStatusCode(statusCode: number): ForMetricOutcome {
  if (statusCode >= 200 && statusCode < 400) {
    return 'SUCCESS'
  }
  if (statusCode === 502) {
    return 'VALIDATION_FAILED'
  }
  return 'FAILURE'
}
