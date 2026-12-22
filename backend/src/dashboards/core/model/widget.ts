/** CloudWatch Dashboard widget model (aligned with packages/routing-api/lib/dashboards/core/model/widget.ts). */

export type WidgetType = 'text' | 'metric' | 'log'

export type Widget = {
  type: WidgetType
  width: number
  height: number
  properties: Record<string, unknown>
}
