const defaultUrls = ['http://localhost:3000/', 'http://localhost:3000/swap', 'http://localhost:3000/pool']

test.each(defaultUrls)('should return base app shell for default routes', async (defaultUrl) => {
  const body = await fetch(new Request(defaultUrl)).then((res) => res.text())
  expect(body).toContain('<title>Uniswap Interface</title>')
  expect(body).toContain('<div id="root"></div>')
  // Default routes now render base shell without functions-level OG injection.
  expect(body).not.toContain('<meta property="og:title"')
  expect(body).not.toContain('<meta property="twitter:title"')
})
