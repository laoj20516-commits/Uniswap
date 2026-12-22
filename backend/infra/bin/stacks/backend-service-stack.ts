import * as cdk from 'aws-cdk-lib'
import { Duration, RemovalPolicy } from 'aws-cdk-lib'
import * as ec2 from 'aws-cdk-lib/aws-ec2'
import * as ecs from 'aws-cdk-lib/aws-ecs'
import * as ecs_patterns from 'aws-cdk-lib/aws-ecs-patterns'
import * as elbv2 from 'aws-cdk-lib/aws-elasticloadbalancingv2'
import * as logs from 'aws-cdk-lib/aws-logs'
import { Construct } from 'constructs'
import * as path from 'path'
import {
  BACKEND_FOR_SERVICE_DIMENSION,
  BACKEND_METRICS_NAMESPACE,
  DEFAULT_BACKEND_PORT,
} from '../constants'
import { type BackendDnsConfig, resolveBackendDns } from './backend-dns'
import {
  type BackendSecretsConfig,
  grantBackendSecretsRead,
  resolveBackendSecrets,
} from './backend-secrets'

export interface BackendServiceStackProps extends cdk.StackProps {
  stage: string
  /**
   * ECR image URI for production (recommended). When omitted, CDK builds from `backend/Dockerfile` via asset.
   */
  containerImageUri?: string
  desiredCount?: number
  cpu?: number
  memoryLimitMiB?: number
  /** Enable CloudWatch Container Insights v2 on the ECS cluster (default: enabled) */
  containerInsights?: boolean
  secrets?: BackendSecretsConfig
  dns?: BackendDnsConfig
}

/**
 * Production-shaped backend: ECS Fargate + internet-facing ALB + `/health` check.
 * Optional Route53 alias + ACM, or Cloudflare origin (CNAME → ALB) with imported cert.
 */
export class BackendServiceStack extends cdk.Stack {
  public readonly loadBalancerDnsName: string
  public readonly service: ecs_patterns.ApplicationLoadBalancedFargateService
  public readonly apiBaseUrl?: string

  constructor(scope: Construct, id: string, props: BackendServiceStackProps) {
    super(scope, id, props)

    const vpc = new ec2.Vpc(this, 'Vpc', {
      maxAzs: 2,
      natGateways: 1,
    })

    const cluster = new ecs.Cluster(this, 'Cluster', {
      vpc,
      containerInsightsV2:
        props.containerInsights === false
          ? ecs.ContainerInsights.DISABLED
          : ecs.ContainerInsights.ENABLED,
      clusterName: `uniswap-backend-${props.stage}`,
    })

    const logGroup = new logs.LogGroup(this, 'LogGroup', {
      logGroupName: `/aws/ecs/uniswap-backend-${props.stage}`,
      retention: logs.RetentionDays.ONE_MONTH,
      removalPolicy: RemovalPolicy.DESTROY,
    })

    const usePlaceholderImage =
      this.node.tryGetContext('usePlaceholderImage') === true ||
      this.node.tryGetContext('usePlaceholderImage') === 'true'

    const image = props.containerImageUri
      ? ecs.ContainerImage.fromRegistry(props.containerImageUri)
      : usePlaceholderImage
      ? ecs.ContainerImage.fromRegistry('public.ecr.aws/ecs-sample-image/amazon-ecs-sample:latest')
      : ecs.ContainerImage.fromAsset(path.join(__dirname, '../../..'), {
          file: 'Dockerfile',
        })

    const resolvedDns = resolveBackendDns(this, props.dns)
    const { secret: backendSecret, ecsSecrets } = resolveBackendSecrets(
      this,
      props.stage,
      props.secrets,
    )

    this.service = new ecs_patterns.ApplicationLoadBalancedFargateService(this, 'ApiService', {
      cluster,
      serviceName: `uniswap-backend-api-${props.stage}`,
      cpu: props.cpu ?? 1024,
      memoryLimitMiB: props.memoryLimitMiB ?? 2048,
      desiredCount: props.desiredCount ?? 2,
      publicLoadBalancer: true,
      assignPublicIp: true,
      healthCheckGracePeriod: Duration.seconds(120),
      protocol: resolvedDns.enableHttps
        ? elbv2.ApplicationProtocol.HTTPS
        : elbv2.ApplicationProtocol.HTTP,
      certificate: resolvedDns.certificate,
      domainName: resolvedDns.domainName,
      domainZone: resolvedDns.domainZone,
      redirectHTTP: resolvedDns.enableHttps,
      taskImageOptions: {
        image,
        containerPort: DEFAULT_BACKEND_PORT,
        environment: {
          NODE_ENV: 'production',
          BACKEND_PORT: String(DEFAULT_BACKEND_PORT),
          ENABLE_METRICS: 'true',
          FOR_CLOUDWATCH_EMF_ENABLED: 'true',
        },
        secrets: ecsSecrets,
        logDriver: ecs.LogDrivers.awsLogs({
          logGroup,
          streamPrefix: 'api',
        }),
      },
    })

    grantBackendSecretsRead(backendSecret, this.service.taskDefinition)

    this.service.targetGroup.configureHealthCheck({
      path: '/health',
      healthyHttpCodes: '200',
      interval: Duration.seconds(30),
      timeout: Duration.seconds(5),
    })

    this.loadBalancerDnsName = this.service.loadBalancer.loadBalancerDnsName

    if (resolvedDns.enableHttps && props.dns?.apiHostname) {
      this.apiBaseUrl = `https://${props.dns.apiHostname}`
    }

    new cdk.CfnOutput(this, 'LoadBalancerDNS', {
      value: this.loadBalancerDnsName,
      description: 'ALB hostname (Cloudflare origin / temporary URL)',
    })

    if (this.apiBaseUrl) {
      new cdk.CfnOutput(this, 'ApiBaseUrl', {
        value: this.apiBaseUrl,
        description: 'Public API base URL',
      })
    }

    if (backendSecret) {
      new cdk.CfnOutput(this, 'BackendEnvSecretArn', {
        value: backendSecret.secretArn,
        description: 'Fill JSON keys in Secrets Manager, then force ECS deployment',
      })
    }

    if (props.dns?.mode === 'cloudflare' && props.dns.apiHostname) {
      new cdk.CfnOutput(this, 'CloudflareDnsRecord', {
        value: `CNAME ${props.dns.apiHostname} -> ${this.loadBalancerDnsName}`,
        description:
          'Cloudflare: DNS only (grey cloud) or proxied (orange); SSL Full (strict) needs valid ACM on ALB',
      })
      new cdk.CfnOutput(this, 'CloudflareOriginServerName', {
        value: props.dns.apiHostname,
        description: 'Cloudflare origin SNI / Host header (same as api hostname)',
      })
    }

    new cdk.CfnOutput(this, 'MetricsNamespace', {
      value: `${BACKEND_METRICS_NAMESPACE} / Service=${BACKEND_FOR_SERVICE_DIMENSION}`,
    })
  }
}
