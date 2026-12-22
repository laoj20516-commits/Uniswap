// Fetches may error, but they go through a proxy so they cannot be mocked.
// To avoid flakes from a bad backend, we retry.
jest.retryTimes(3, { logErrorsBeforeRetry: true })

const managedByJest = process.env.CLOUD_TEST_DEV_SERVER_MANAGED_BY_JEST
if (managedByJest === '1') {
  // eslint-disable-next-line no-console
  console.info('[functions test] dev server mode: auto-started by Jest globalSetup')
} else if (managedByJest === '0') {
  // eslint-disable-next-line no-console
  console.info('[functions test] dev server mode: using externally running service')
} else {
  // eslint-disable-next-line no-console
  console.info('[functions test] dev server mode: unknown (globalSetup marker missing)')
}
