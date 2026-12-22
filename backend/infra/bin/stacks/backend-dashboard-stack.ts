import * as cdk from 'aws-cdk-lib'
import * as aws_cloudwatch from 'aws-cdk-lib/aws-cloudwatch'
import { Construct } from 'constructs'
import { ForApiWidgetsFactory } from '../../lib/dashboards/for-api-widgets-factory'
import { BACKEND_FOR_SERVICE_DIMENSION, BACKEND_METRICS_NAMESPACE } from '../constants'

export interface BackendDashboardStackProps extends cdk.StackProps {
  /** CloudWatch dashboard name suffix, e.g. prod / staging */
  stage?: string
}

/**
 * CloudWatch dashboards for the interface backend (FOR API metrics, etc.).
 * Pair with {@link BackendServiceStack} and `FOR_CLOUDWATCH_EMF_ENABLED=true` on tasks.
 */
export class BackendDashboardStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: BackendDashboardStackProps) {
    super(scope, id, props)

    const region = cdk.Stack.of(this).region
    const stage = props?.stage ?? 'prod'
    const forWidgets = new ForApiWidgetsFactory(
      BACKEND_METRICS_NAMESPACE,
      region,
      BACKEND_FOR_SERVICE_DIMENSION,
    ).generateWidgets()

    new aws_cloudwatch.CfnDashboard(this, 'BackendForApiDashboard', {
      dashboardName: `BackendForApiDashboard-${stage}`,
      dashboardBody: JSON.stringify({
        periodOverride: 'inherit',
        widgets: forWidgets,
      }),
    })

    new aws_cloudwatch.CfnDashboard(this, 'BackendEcsOverview', {
      dashboardName: `BackendEcsOverview-${stage}`,
      dashboardBody: JSON.stringify({
        periodOverride: 'inherit',
        widgets: [
          {
            type: 'text',
            width: 24,
            height: 1,
            properties: {
              markdown: `# ECS Fargate — cluster \`uniswap-backend-${stage}\` (after BackendServiceStack deploy)`,
            },
          },
          {
            type: 'metric',
            width: 12,
            height: 6,
            properties: {
              view: 'timeSeries',
              stacked: false,
              region,
              stat: 'Average',
              period: 300,
              title: 'ECS CPU utilization',
              metrics: [
                [
                  'AWS/ECS',
                  'CPUUtilization',
                  'ClusterName',
                  `uniswap-backend-${stage}`,
                  'ServiceName',
                  `uniswap-backend-api-${stage}`,
                ],
              ],
            },
          },
          {
            type: 'metric',
            width: 12,
            height: 6,
            properties: {
              view: 'timeSeries',
              stacked: false,
              region,
              stat: 'Average',
              period: 300,
              title: 'ECS memory utilization',
              metrics: [
                [
                  'AWS/ECS',
                  'MemoryUtilization',
                  'ClusterName',
                  `uniswap-backend-${stage}`,
                  'ServiceName',
                  `uniswap-backend-api-${stage}`,
                ],
              ],
            },
          },
        ],
      }),
    })
  }
}
