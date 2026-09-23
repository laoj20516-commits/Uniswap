import {
  DynamicConfigs,
  ExternallyConnectableExtensionConfigKey,
} from 'uniswap/src/features/gating/configs'
import { useDynamicConfigValue } from 'uniswap/src/features/gating/hooks'
import { isDevEnv } from 'utilities/src/environment/env'
import { TRUSTED_CHROME_EXTENSION_IDS } from 'utilities/src/environment/extensionId'
import { isReactAppGatingUseLocalEnabled } from 'utilities/src/environment/statsigGatingEnv'

function getDefaultExternallyConnectableExtensionId(): string {
  // Local / CRA: prefer unpacked local ID so popup messages hit the right extension
  // without waiting for gating (empty prod fallback previously broke localhost).
  if (isDevEnv() || isReactAppGatingUseLocalEnabled()) {
    return TRUSTED_CHROME_EXTENSION_IDS.local
  }
  return TRUSTED_CHROME_EXTENSION_IDS.prod
}

export function useExternallyConnectableExtensionId(): string {
  const extensionId = useDynamicConfigValue<
    DynamicConfigs.ExternallyConnectableExtension,
    ExternallyConnectableExtensionConfigKey.ExtensionId,
    string
  >(
    DynamicConfigs.ExternallyConnectableExtension,
    ExternallyConnectableExtensionConfigKey.ExtensionId,
    getDefaultExternallyConnectableExtensionId(),
  )

  return extensionId
}
