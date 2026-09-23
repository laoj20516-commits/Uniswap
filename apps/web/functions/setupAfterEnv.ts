// Fetches may error, but they go through a proxy so they cannot be mocked.
// To avoid flakes from a bad backend, we retry.
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { registerE2eBackendDiaryWriter } from 'utilities/src/e2e/recordPagesFunctionsE2eTrace'
import { recordE2eBackendTrace } from 'utilities/src/e2e/recordBackendIssue'

registerE2eBackendDiaryWriter(recordE2eBackendTrace)

const envMarkerPath = path.join(__dirname, '.jest-cloud-env.json')
if (existsSync(envMarkerPath)) {
  try {
    const markers = JSON.parse(readFileSync(envMarkerPath, 'utf8')) as Record<string, string>
    for (const [key, value] of Object.entries(markers)) {
      if (typeof value === 'string' && value.length > 0) {
        process.env[key] = value
      }
    }
  } catch {
    // ignore corrupt marker file
  }
}

const forceManagedStack =
  process.env.CLOUD_TEST_FORCE_MANAGED_STACK === '1' ||
  process.env.CLOUD_TEST_FORCE_MANAGED_STACK === 'true'
jest.retryTimes(forceManagedStack ? 1 : 3, { logErrorsBeforeRetry: !forceManagedStack })

const managedByJest = process.env.CLOUD_TEST_DEV_SERVER_MANAGED_BY_JEST
if (managedByJest === '1') {
  // eslint-disable-next-line no-console
  console.info('[functions test] Pages/Wrangler mode: auto-started by Jest globalSetup')
} else if (managedByJest === '0') {
  // eslint-disable-next-line no-console
  console.info('[functions test] Pages/Wrangler mode: using externally running service')
} else {
  // eslint-disable-next-line no-console
  console.info('[functions test] Pages/Wrangler mode: unknown (globalSetup marker missing)')
}

const backendManagedByJest = process.env.CLOUD_TEST_BACKEND_MANAGED_BY_JEST
if (backendManagedByJest === '1') {
  // eslint-disable-next-line no-console
  console.info('[functions test] backend GraphQL mode: auto-started by Jest globalSetup')
} else if (backendManagedByJest === '0') {
  // eslint-disable-next-line no-console
  console.info('[functions test] backend GraphQL mode: using externally running service')
} else {
  // eslint-disable-next-line no-console
  console.info('[functions test] backend GraphQL mode: unknown (globalSetup marker missing)')
}
