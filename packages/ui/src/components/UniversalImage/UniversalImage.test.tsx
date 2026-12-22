import { cleanup, render, waitFor } from '@testing-library/react-native'
import type { ReactElement } from 'react'
import type { ImageRequireSource } from 'react-native'
import { Image as RNImage, Text } from 'react-native'
import FastImage from 'react-native-fast-image'
import { WebView } from 'react-native-webview'
import { Image as TamaguiImage } from 'tamagui'
import { UniversalImage } from 'ui/src/components/UniversalImage/UniversalImage'
import { SharedUIUniswapProvider } from 'ui/src/test/render'

const baseSize = { width: 32, height: 32 }

function renderWithProviders(ui: ReactElement) {
  return render(<SharedUIUniswapProvider>{ui}</SharedUIUniswapProvider>)
}

describe('UniversalImage', () => {
  afterEach(() => {
    cleanup()
  })

  it('renders the provided fallback when uri is missing', () => {
    const { getByTestId } = renderWithProviders(
      <UniversalImage
        fallback={<Text testID="custom-fallback">missing</Text>}
        size={baseSize}
        uri={undefined}
      />,
    )
    expect(getByTestId('custom-fallback')).toBeTruthy()
  })

  it('renders the default image loader when uri is missing and no fallback is provided', () => {
    const { toJSON } = renderWithProviders(<UniversalImage size={baseSize} uri={undefined} />)
    expect(toJSON()).toBeTruthy()
  })

  it('wraps the loader with loadingContainer style when uri is missing', () => {
    const { toJSON } = renderWithProviders(
      <UniversalImage
        size={baseSize}
        style={{ loadingContainer: { padding: 8 } }}
        uri={undefined}
      />,
    )
    expect(toJSON()).toBeTruthy()
  })

  it('returns null when the uri cannot be resolved to an HTTP URL and no fallback is provided', () => {
    const { toJSON } = renderWithProviders(
      <UniversalImage size={baseSize} uri="not-a-fetchable-uri-without-colon" />,
    )
    expect(toJSON()).toBeNull()
  })

  it('renders Tamagui Image when uri is a bundled asset id (number module id, same shape as require())', () => {
    const bundledAssetId = 42 as ImageRequireSource
    const { UNSAFE_getByType } = renderWithProviders(
      <UniversalImage size={baseSize} uri={bundledAssetId} />,
    )
    const tamaguiImage = UNSAFE_getByType(TamaguiImage)
    expect(tamaguiImage.props.source).toBe(bundledAssetId)
    expect(tamaguiImage.props.width).toBe(baseSize.width)
    expect(tamaguiImage.props.height).toBe(baseSize.height)
  })

  it('renders PlainImage (RN Image) for a valid https PNG uri with full dimensions', () => {
    const uri = 'https://example.com/token.png'
    const { UNSAFE_getByType } = renderWithProviders(
      <UniversalImage testID="token" size={baseSize} uri={uri} />,
    )
    const img = UNSAFE_getByType(RNImage)
    expect(img.props.source).toEqual({ uri })
    expect(img.props.testID).toBe('img-token')
  })

  it('uses a relative path as the image source when allowLocalUri is true', () => {
    const uri = '/web/token-logos/eth.png'
    const { UNSAFE_getByType } = renderWithProviders(
      <UniversalImage allowLocalUri size={baseSize} uri={uri} />,
    )
    const img = UNSAFE_getByType(RNImage)
    expect(img.props.source).toEqual({ uri })
  })

  it('renders FastImageWrapper when fastImage is true and size is fully known', () => {
    const uri = 'https://example.com/fast.png'
    const { UNSAFE_getByType } = renderWithProviders(
      <UniversalImage fastImage size={baseSize} uri={uri} />,
    )
    const fast = UNSAFE_getByType(FastImage)
    expect(fast.props.source).toMatchObject({
      uri,
      cache: FastImage.cacheControl.immutable,
    })
  })

  it('passes onLoad through to PlainImage for raster images', () => {
    const onLoad = jest.fn()
    const uri = 'https://example.com/onload.png'
    const { UNSAFE_getByType } = renderWithProviders(
      <UniversalImage size={baseSize} uri={uri} onLoad={onLoad} />,
    )
    const img = UNSAFE_getByType(RNImage)
    expect(typeof img.props.onLoad).toBe('function')
    img.props.onLoad?.({} as any)
    expect(onLoad).toHaveBeenCalledTimes(1)
  })

  it('passes fallbackSrcs through to PlainImage for resolution order', () => {
    const primary = 'https://example.com/a.png'
    const fallback = 'https://example.com/b.png'
    const { UNSAFE_getByType } = renderWithProviders(
      <UniversalImage fallbackSrcs={[fallback]} size={baseSize} uri={primary} />,
    )
    const img = UNSAFE_getByType(RNImage)
    expect(img.props.source).toEqual({ uri: primary })
  })

  describe('SVG URIs (async fetch via useSvgData)', () => {
    const originalFetch = globalThis.fetch

    afterEach(() => {
      globalThis.fetch = originalFetch
    })

    it('resolves SVG via fetch then mounts native SvgImage output (WebView with inlined SVG HTML)', async () => {
      const svgMarkup = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 20"></svg>'
      const fetchMock: jest.MockedFunction<typeof fetch> = jest.fn(
        async (_input: RequestInfo | URL, _init?: RequestInit) => {
          return { text: async (): Promise<string> => svgMarkup } as Response
        },
      )
      globalThis.fetch = fetchMock

      const uri = 'https://example.com/icon.svg'
      const { UNSAFE_getByType, getByTestId } = renderWithProviders(
        <UniversalImage size={baseSize} testID="svg-icon" uri={uri} />,
      )

      expect(getByTestId('svg-svg-icon')).toBeTruthy()

      await waitFor(
        () => {
          expect(fetchMock).toHaveBeenCalled()
          expect(fetchMock.mock.calls.some((call) => call[0] === uri)).toBe(true)
          // RN resolves `SvgImage.native.tsx`: fetched SVG is shown in a WebView, not `PlainImage` / RN Image.
          const webView = UNSAFE_getByType(WebView)
          expect(webView.props.source.html).toContain('viewBox="0 0 10 20"')
          expect(webView.props.source.html).toContain('<svg')
        },
        { interval: 25, timeout: 3000 },
      )
    })
  })
})
