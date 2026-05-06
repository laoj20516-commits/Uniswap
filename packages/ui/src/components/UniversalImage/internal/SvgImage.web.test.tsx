/**
 * Web/jsdom: `SvgImage.tsx` + `PlainImage.web.tsx` (see `jest.config.web.cjs`).
 * Native path is covered in `UniversalImage.test.tsx` (WebView).
 */
import { render, waitFor } from '@testing-library/react'
import { SvgImage } from 'ui/src/components/UniversalImage/internal/SvgImage'
import { PlainImage } from 'ui/src/components/UniversalImage/internal/PlainImage'
import { SharedUIUniswapProvider } from 'ui/src/test/render'

describe('SvgImage (web / PlainImage.web)', () => {
  const originalFetch = global.fetch

  afterEach(() => {
    global.fetch = originalFetch
  })

  it('loads SVG via useSvgData then renders an img with the remote uri (PlainImage.web)', async () => {
    const svgMarkup = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 20"></svg>'
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        text: () => Promise.resolve(svgMarkup),
      }),
    ) as unknown as typeof fetch

    const uri = 'https://example.com/icon.svg'
    const { container } = render(
      <SharedUIUniswapProvider>
        <SvgImage autoplay uri={uri} size={{ width: 24, height: 24 }} />
      </SharedUIUniswapProvider>,
    )

    await waitFor(
      () => {
        const img = container.querySelector('img')
        expect(img).toBeTruthy()
        expect(img?.getAttribute('src')).toBe(uri)
      },
      { timeout: 4000 },
    )

    expect(global.fetch).toHaveBeenCalled()
  })

  it('PlainImage.web renders an img for https raster URIs', () => {
    const uri = 'https://example.com/token.png'
    const { container } = render(
      <SharedUIUniswapProvider>
        <PlainImage size={{ width: 16, height: 16 }} testID="plain-web" uri={uri} />
      </SharedUIUniswapProvider>,
    )

    const img = container.querySelector('img')
    expect(img).toBeTruthy()
    expect(img?.getAttribute('src')).toBe(uri)
  })
})
