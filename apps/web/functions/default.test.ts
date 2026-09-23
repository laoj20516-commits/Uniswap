import { cloudTestWebOrigin } from './test-utils/cloudTestWebOrigin'

const origin = cloudTestWebOrigin()
const defaultUrls = [`${origin}/`, `${origin}/swap`, `${origin}/pool`]

test.each(defaultUrls)('should inject default Uniswap Interface OG meta for SPA shell routes', async (defaultUrl) => {
  const body = await fetch(new Request(defaultUrl)).then((res) => res.text())
  expect(body).toContain('<title>Uniswap Interface</title>')
  expect(body).toContain('<div id="root"></div>')
  // Official Pages [[index]] injects site-wide OG for matched SPA paths (see functions/[[index]].ts).
  expect(body).toContain('<meta property="og:title" content="Uniswap Interface" data-rh="true">')
  expect(body).toContain('<meta property="twitter:title" content="Uniswap Interface" data-rh="true">')
  expect(body).toContain('/images/1200x630_Rich_Link_Preview_Image.png')
})
