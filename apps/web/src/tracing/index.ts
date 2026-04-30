import { setupAmplitude } from 'tracing/amplitude'
import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv'
import { isRemoteReportingEnabled } from 'utils/env'

if (isRemoteReportingEnabled()) {
  // Dump some metadata into the window to allow client verification.
  window.GIT_COMMIT_HASH = readReactAppEnvVar('REACT_APP_GIT_COMMIT_HASH')
}

setupAmplitude()
