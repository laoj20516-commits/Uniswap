import { FOR_TRACKED_PATHS } from '../routes/for/metrics/forMetricNames.js'
import type { Widget } from './core/model/widget.js'
import { WidgetsFactory } from './core/widgets-factory.js'

/**
 * CloudWatch dashboard widgets for backend FOR API metrics.
 * Metric names: FOR_{Path}_{SUCCESS|FAILURE|LOCAL_STUB|VALIDATION_FAILED}
 * Namespace / dimension aligned with routing-api RpcProvidersWidgetsFactory.
 *
 * CDK deploy: `backend/infra` (`BackendDashboardStack`). Keep in sync with `backend/infra/lib/dashboards/for-api-widgets-factory.ts`.
 */
export class ForApiWidgetsFactory implements WidgetsFactory {
  constructor(
    private readonly namespace: string,
    private readonly region: string,
    private readonly serviceDimension = 'BackendFOR',
  ) {}

  generateWidgets(): Widget[] {
    return [
      this.markdownHeader('# FOR API — Request volume'),
      ...this.generateRequestVolumeWidgets(),
      this.markdownHeader('# FOR API — Success rate by endpoint'),
      ...FOR_TRACKED_PATHS.flatMap((path) => this.generateSuccessRateWidget(path)),
      this.markdownHeader('# FOR API — Local stub usage'),
      ...this.generateLocalStubWidgets(),
    ]
  }

  private markdownHeader(markdown: string): Widget {
    return {
      type: 'text',
      width: 24,
      height: 1,
      properties: { markdown },
    }
  }

  private generateRequestVolumeWidgets(): Widget[] {
    const metrics = FOR_TRACKED_PATHS.flatMap((path) => [
      [
        this.namespace,
        `FOR_${path}_SUCCESS`,
        'Service',
        this.serviceDimension,
        { label: `${path} success` },
      ],
      ['.', `FOR_${path}_FAILURE`, '.', '.', { label: `${path} failure` }],
    ])

    return [
      {
        type: 'metric',
        width: 24,
        height: 8,
        properties: {
          view: 'timeSeries',
          stacked: true,
          metrics,
          region: this.region,
          title: 'FOR requests (success vs failure)',
          period: 300,
          stat: 'Sum',
        },
      },
    ]
  }

  private generateSuccessRateWidget(path: string): Widget[] {
    return [
      {
        type: 'metric',
        width: 12,
        height: 6,
        properties: {
          view: 'timeSeries',
          stacked: false,
          metrics: [
            [{ expression: 'm1/(m1+m2)*100', label: 'Success %', id: 'e1' }],
            [
              this.namespace,
              `FOR_${path}_SUCCESS`,
              'Service',
              this.serviceDimension,
              { id: 'm1', visible: false },
            ],
            ['.', `FOR_${path}_FAILURE`, '.', '.', { id: 'm2', visible: false }],
          ],
          region: this.region,
          title: `${path} success rate`,
          period: 300,
          stat: 'Sum',
          yAxis: { left: { min: 0, max: 100 } },
        },
      },
    ]
  }

  private generateLocalStubWidgets(): Widget[] {
    const stubPaths = [
      'Quote',
      'TransferServiceProviders',
      'WidgetUrl',
      'TransferWidgetUrl',
      'Transaction',
      'OffRampWidgetUrl',
    ]
    const metrics = stubPaths.map((path) => [
      this.namespace,
      `FOR_${path}_LOCAL_STUB`,
      'Service',
      this.serviceDimension,
      { label: path },
    ])

    return [
      {
        type: 'metric',
        width: 24,
        height: 6,
        properties: {
          view: 'timeSeries',
          stacked: false,
          metrics,
          region: this.region,
          title: 'FOR local stub responses',
          period: 300,
          stat: 'Sum',
        },
      },
    ]
  }
}
