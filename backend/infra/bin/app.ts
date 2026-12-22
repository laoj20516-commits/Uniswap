#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib'
import 'source-map-support/register'
import {
  readContainerImageUriContext,
  readDeployServiceContext,
  readDnsContext,
  readSecretsContext,
  readStageContext,
} from './context'
import { BackendDashboardStack } from './stacks/backend-dashboard-stack'
import { BackendServiceStack } from './stacks/backend-service-stack'

const app = new cdk.App()

const stage = readStageContext(app)
const deployService = readDeployServiceContext(app)
const containerImageUri = readContainerImageUriContext(app)
const secrets = readSecretsContext(app)
const dns = readDnsContext(app)

const env: cdk.Environment = {
  account: process.env.CDK_DEFAULT_ACCOUNT,
  region: process.env.CDK_DEFAULT_REGION ?? 'us-east-1',
}

new BackendDashboardStack(app, 'BackendDashboardStack', {
  env,
  stage,
  description: `Uniswap interface backend CloudWatch dashboards (${stage})`,
})

if (deployService) {
  new BackendServiceStack(app, 'BackendServiceStack', {
    env,
    stage,
    containerImageUri,
    secrets,
    dns,
    description: `Uniswap interface backend ECS Fargate + ALB (${stage})`,
  })
}

app.synth()
