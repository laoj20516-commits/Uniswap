/** Wrangler Pages origin for live HTTP tests (`yarn test:cloud` globalSetup). */
export function cloudTestWebOrigin(): string {
  return (process.env.CLOUD_TEST_WEB_ORIGIN ?? 'http://127.0.0.1:3000').replace(/\/$/, '')
}
