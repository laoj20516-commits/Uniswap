import * as cdk from 'aws-cdk-lib'
import type { BackendDnsConfig, BackendDnsMode } from './stacks/backend-dns'
import type { BackendSecretsConfig } from './stacks/backend-secrets'

function contextString(app: cdk.App, key: string): string | undefined {
  const value = app.node.tryGetContext(key)
  if (typeof value !== 'string') {
    return undefined
  }
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

function contextBool(app: cdk.App, key: string): boolean {
  const value = app.node.tryGetContext(key)
  return value === true || value === 'true'
}

export function readDeployServiceContext(app: cdk.App): boolean {
  return contextBool(app, 'deployService')
}

export function readStageContext(app: cdk.App): string {
  return contextString(app, 'stage') ?? 'prod'
}

export function readContainerImageUriContext(app: cdk.App): string | undefined {
  return contextString(app, 'containerImageUri')
}

export function readSecretsContext(app: cdk.App): BackendSecretsConfig | undefined {
  const secretArn = contextString(app, 'backendSecretArn')
  const secretName = contextString(app, 'backendSecretName')
  const createSecret = contextBool(app, 'createBackendSecret')

  if (!secretArn && !secretName && !createSecret) {
    return undefined
  }

  return { secretArn, secretName, createSecret }
}

export function readDnsContext(app: cdk.App): BackendDnsConfig | undefined {
  const mode = (contextString(app, 'dnsMode') ?? 'none') as BackendDnsMode
  if (mode === 'none') {
    return { mode: 'none' }
  }

  return {
    mode,
    apiHostname: contextString(app, 'apiHostname'),
    hostedZoneName: contextString(app, 'hostedZoneName'),
    hostedZoneId: contextString(app, 'hostedZoneId'),
    certificateArn: contextString(app, 'certificateArn'),
  }
}
