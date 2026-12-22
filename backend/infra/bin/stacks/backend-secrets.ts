import * as ecs from 'aws-cdk-lib/aws-ecs'
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager'
import { Construct } from 'constructs'
import { BACKEND_SECRET_ENV_KEYS, buildBackendSecretTemplate } from '../backend-secret-keys'

export interface BackendSecretsConfig {
  /** Import an existing secret by complete ARN */
  secretArn?: string
  /** Import by secret name */
  secretName?: string
  /**
   * Create `uniswap-backend/{stage}/env` with placeholder JSON keys.
   * Do not use in prod if you already manage secrets elsewhere.
   */
  createSecret?: boolean
}

export interface ResolvedBackendSecrets {
  secret?: secretsmanager.ISecret
  ecsSecrets: Record<string, ecs.Secret>
}

export function resolveBackendSecrets(
  scope: Construct,
  stage: string,
  config: BackendSecretsConfig | undefined,
): ResolvedBackendSecrets {
  const ecsSecrets: Record<string, ecs.Secret> = {}
  if (!config) {
    return { ecsSecrets }
  }

  let secret: secretsmanager.ISecret | undefined

  if (config.createSecret) {
    secret = new secretsmanager.Secret(scope, 'BackendEnvSecret', {
      secretName: `uniswap-backend/${stage}/env`,
      description: `Interface backend (${stage}) — fill JSON keys then redeploy ECS`,
      generateSecretString: {
        secretStringTemplate: JSON.stringify(buildBackendSecretTemplate()),
        generateStringKey: '_cdk_generated',
        passwordLength: 48,
        excludeCharacters: ' %+~`#$&*()|[]{}:;<>?!\'/@"\\',
      },
    })
  } else if (config.secretArn?.trim()) {
    secret = secretsmanager.Secret.fromSecretCompleteArn(
      scope,
      'BackendEnvSecret',
      config.secretArn.trim(),
    )
  } else if (config.secretName?.trim()) {
    secret = secretsmanager.Secret.fromSecretNameV2(
      scope,
      'BackendEnvSecret',
      config.secretName.trim(),
    )
  }

  if (!secret) {
    return { ecsSecrets }
  }

  for (const key of BACKEND_SECRET_ENV_KEYS) {
    ecsSecrets[key] = ecs.Secret.fromSecretsManager(secret, key)
  }

  return { secret, ecsSecrets }
}

export function grantBackendSecretsRead(
  secret: secretsmanager.ISecret | undefined,
  taskDefinition: ecs.FargateTaskDefinition,
): void {
  if (!secret) {
    return
  }
  secret.grantRead(taskDefinition.taskRole)
  if (taskDefinition.executionRole) {
    secret.grantRead(taskDefinition.executionRole)
  }
}
