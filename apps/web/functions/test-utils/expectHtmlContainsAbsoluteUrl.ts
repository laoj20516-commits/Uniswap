/**
 * Assert HTML contains an absolute URL when dev may use localhost or 127.0.0.1 (DOMAIN env).
 */
export function expectHtmlContainsAbsoluteUrl(body: string, absoluteUrl: string): void {
  const url = new URL(absoluteUrl)
  const pathWithQuery = `${url.pathname}${url.search}`
  const portPart = url.port ? `:${url.port}` : ''
  const hosts =
    url.hostname === 'localhost' || url.hostname === '127.0.0.1'
      ? ['localhost', '127.0.0.1']
      : [url.hostname]

  const found = hosts.some((host) => body.includes(`${url.protocol}//${host}${portPart}${pathWithQuery}`))
  expect(found).toBe(true)
}
