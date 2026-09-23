import type {
  RumEvent,
  RumEventDomainContext,
  RumFetchResourceEventDomainContext,
} from '@datadog/browser-rum'
import {
  getBrowserDatadogLogs,
  getBrowserDatadogRum,
} from 'utilities/src/logger/datadog/browserDatadogSdkLazy'
import { config } from 'uniswap/src/config'
import {
  DatadogIgnoredErrorsConfigKey,
  DatadogIgnoredErrorsValType,
  DatadogSessionSampleRateKey,
  DatadogSessionSampleRateValType,
  DynamicConfigs,
} from 'uniswap/src/features/gating/configs'
import { Experiments } from 'uniswap/src/features/gating/experiments'
import {
  WALLET_FEATURE_FLAG_NAMES,
  WEB_FEATURE_FLAG_NAMES,
} from 'uniswap/src/features/gating/flags'
import { getDynamicConfigValue } from 'uniswap/src/features/gating/hooks'
import { getStatsigClient } from 'uniswap/src/features/gating/sdk/statsig'
import { flushDatadogRumUserPropertyQueue } from 'uniswap/src/utils/datadogRumUserProperty'
import { getUniqueId } from 'utilities/src/device/getUniqueId.web'
import { datadogEnabledBuild, localDevDatadogEnabled } from 'utilities/src/environment/constants'
import { isBetaEnv } from 'utilities/src/environment/env'
import { getDatadogEnvironment } from 'utilities/src/logger/datadog/env'
import { isLocalDatadogObservabilityMode } from 'utilities/src/logger/datadog/isLocalDatadog'
import {
  ensureLocalDatadogBridge,
  pushLocalDatadog,
} from 'utilities/src/logger/datadog/localDatadogSink'
import { getLogger } from 'utilities/src/logger/logger'
import { isExtension, isInterface } from 'utilities/src/platform'

// In case Statsig is not available
const EXTENSION_DEFAULT_DATADOG_SESSION_SAMPLE_RATE = 10 // percent
const INTERFACE_DEFAULT_DATADOG_SESSION_SAMPLE_RATE = 10 // percent

/** Statsig `onInit` / React Strict Mode 可能多次触发；Datadog 不支持重复 `datadogRum.init` */
let datadogWebInitOnce: Promise<void> | undefined

/** Exported for unit tests and passed to `datadogRum.init({ beforeSend })`. */
export function datadogWebRumBeforeSend(event: RumEvent, context: RumEventDomainContext): boolean {
  // otherwise DataDog will ignore error events
  event.view.url = event.view.url.replace(/^chrome-extension:\/\/[a-z]{32}\//i, '')
  if (event.error && event.type === 'error') {
    if (event.error.source === 'console') {
      return false
    }
    const ignoredErrors = getDynamicConfigValue<
      DynamicConfigs.DatadogIgnoredErrors,
      DatadogIgnoredErrorsConfigKey,
      DatadogIgnoredErrorsValType
    >(DynamicConfigs.DatadogIgnoredErrors, DatadogIgnoredErrorsConfigKey.Errors, [])

    const ignoredError = ignoredErrors.find(({ messageContains }) =>
      event.error?.message.includes(messageContains),
    )
    if (ignoredError && Math.random() > ignoredError.sampleRate) {
      return false
    }

    Object.defineProperty(event.error, 'stack', {
      value: event.error.stack?.replace(/chrome-extension:\/\/[a-z]{32}/gi, ''),
      writable: false,
      configurable: true,
    })
  }
  if (event.type === 'resource' && event.resource.url.includes('graphql')) {
    const requestBody = (context as RumFetchResourceEventDomainContext).requestInit?.body
    if (requestBody) {
      const body = JSON.parse(requestBody as string)
      event.context = {
        ...event.context,
        operationName: body.operationName,
      }
    }
  }

  return true
}

/** Allows Jest to re-run `initializeDatadog` across tests (guarded to test env only). */
export function resetDatadogWebInitForTests(): void {
  if (process.env.NODE_ENV !== 'test') {
    return
  }
  datadogWebInitOnce = undefined
}

export async function initializeDatadog(appName: string): Promise<void> {
  if (!datadogEnabledBuild && !isLocalDatadogObservabilityMode()) {
    return
  }
  datadogWebInitOnce ??= runDatadogWebInit(appName)
  await datadogWebInitOnce
}

async function runLocalDatadogWebInit(appName: string): Promise<void> {
  ensureLocalDatadogBridge(appName)
  getLogger().setDatadogEnabled(true)
  try {
    const userId = await getUniqueId()
    pushLocalDatadog({ type: 'local_init', ts: Date.now(), appName, userId })
  } catch (e) {
    getLogger().error(e, {
      tags: { file: 'datadog.web.ts', function: 'runLocalDatadogWebInit' },
    })
  }
}

async function runDatadogWebInit(appName: string): Promise<void> {
  if (isLocalDatadogObservabilityMode()) {
    await runLocalDatadogWebInit(appName)
    return
  }

  const sessionSampleRate = getDynamicConfigValue<
    DynamicConfigs.DatadogSessionSampleRate,
    DatadogSessionSampleRateKey,
    DatadogSessionSampleRateValType
  >(
    DynamicConfigs.DatadogSessionSampleRate,
    DatadogSessionSampleRateKey.Rate,
    isExtension
      ? EXTENSION_DEFAULT_DATADOG_SESSION_SAMPLE_RATE
      : INTERFACE_DEFAULT_DATADOG_SESSION_SAMPLE_RATE,
  )

  const sharedDatadogConfig = {
    clientToken: config.datadogClientToken,
    service: isInterface
      ? `web-${getDatadogEnvironment()}`
      : `extension-${getDatadogEnvironment()}`,
    env: getDatadogEnvironment(),
    // Web uses the git commit hash to indicate release version.
    version: isExtension ? process.env.VERSION : process.env.REACT_APP_GIT_COMMIT_HASH,
    trackingConsent: undefined,
  }

  const shouldUseFullSampleRate = localDevDatadogEnabled || (isInterface && isBetaEnv())

  const datadogRum = getBrowserDatadogRum()
  const datadogLogs = getBrowserDatadogLogs()
  if (!datadogRum || !datadogLogs) {
    return
  }

  datadogRum.init({
    ...sharedDatadogConfig,
    applicationId: config.datadogProjectId,
    sessionSampleRate: shouldUseFullSampleRate ? 100 : sessionSampleRate,
    sessionReplaySampleRate: 0,
    trackResources: true,
    trackLongTasks: true,
    trackUserInteractions: true,
    enablePrivacyForActionName: true,
    beforeSend: datadogWebRumBeforeSend,
  })

  flushDatadogRumUserPropertyQueue()

  // According to the Datadog RUM documentation:
  // https://docs.datadoghq.com/real_user_monitoring/browser/setup/client?tab=rum#access-internal-context
  // datadogRum.init() seems to be synchronous and internal context is immediately available.
  // Local testing confirms this behavior, explaining why no "onInitialization" callback is needed.
  const internalContext = datadogRum.getInternalContext()
  const sessionIsSampled = internalContext?.session_id !== undefined

  // we do not want to log anything if session is not sampled
  if (sessionIsSampled) {
    datadogLogs.init({
      ...sharedDatadogConfig,
      site: 'datadoghq.com',
      forwardErrorsToLogs: false,
    })
    getLogger().setDatadogEnabled(true)
  }

  try {
    const userId = await getUniqueId()
    datadogRum.setUser({
      id: userId,
    })
  } catch (e) {
    getLogger().error(e, {
      tags: { file: 'datadog.web.ts', function: 'runDatadogWebInit' },
    })
  }

  datadogRum.setGlobalContextProperty('app', appName)

  for (const [_, flagKey] of [
    ...WEB_FEATURE_FLAG_NAMES.entries(),
    ...WALLET_FEATURE_FLAG_NAMES.entries(),
  ]) {
    datadogRum.addFeatureFlagEvaluation(
      // Datadog has a limited set of accepted symbols in feature flags
      // https://docs.datadoghq.com/real_user_monitoring/guide/setup-feature-flag-data-collection/?tab=reactnative#feature-flag-naming
      flagKey.replaceAll('-', '_'),
      getStatsigClient().checkGate(flagKey),
    )
  }

  for (const experiment of Object.values(Experiments)) {
    datadogRum.addFeatureFlagEvaluation(
      // Datadog has a limited set of accepted symbols in feature flags
      // https://docs.datadoghq.com/real_user_monitoring/guide/setup-feature-flag-data-collection/?tab=reactnative#feature-flag-naming
      `experiment_${experiment.replaceAll('-', '_')}`,
      getStatsigClient().getExperiment(experiment).groupName,
    )
  }
}
