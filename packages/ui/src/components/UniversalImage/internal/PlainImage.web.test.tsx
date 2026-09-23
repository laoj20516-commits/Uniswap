/**
 * @see jest.config.web.cjs — `PlainImage.web.tsx` + jsdom.
 */
import { render, screen } from '@testing-library/react'
import {
  PlainImage,
  resizeModeToObjectFit,
} from 'ui/src/components/UniversalImage/internal/PlainImage.web'
import { UniversalImageResizeMode } from 'ui/src/components/UniversalImage/types'
import { SharedUIUniswapProvider } from 'ui/src/test/render'

describe('resizeModeToObjectFit', () => {
  it('maps all UniversalImageResizeMode values to CSS object-fit', () => {
    expect(resizeModeToObjectFit(UniversalImageResizeMode.Contain)).toBe('contain')
    expect(resizeModeToObjectFit(UniversalImageResizeMode.Cover)).toBe('cover')
    expect(resizeModeToObjectFit(UniversalImageResizeMode.Stretch)).toBe('fill')
    expect(resizeModeToObjectFit(UniversalImageResizeMode.Center)).toBe('scale-down')
  })

  it('defaults to contain when resizeMode is omitted', () => {
    expect(resizeModeToObjectFit(undefined)).toBe('contain')
  })
})

describe('PlainImage.web', () => {
  it('uses View testID + native img src (avoids RN-web Image background z-index layer)', () => {
    const uri = 'https://example.com/token.png'
    render(
      <SharedUIUniswapProvider>
        <PlainImage size={{ width: 16, height: 16 }} testID="plain-web" uri={uri} />
      </SharedUIUniswapProvider>,
    )

    const host = screen.getByTestId('plain-web')
    expect(host.tagName).toBe('DIV')
    const raster = host.querySelector('img')
    expect(raster?.getAttribute('src')).toBe(uri)
  })

  it('maps resizeMode Cover to object-fit cover on the img', () => {
    const uri = 'https://example.com/a.png'
    render(
      <SharedUIUniswapProvider>
        <PlainImage
          resizeMode={UniversalImageResizeMode.Cover}
          size={{ width: 8, height: 8 }}
          uri={uri}
        />
      </SharedUIUniswapProvider>,
    )

    const img = document.querySelector(`img[src="${uri}"]`) as HTMLImageElement | null
    expect(img).toBeTruthy()
    expect(window.getComputedStyle(img!).objectFit).toBe('cover')
  })

  it('maps resizeMode Stretch to object-fit fill on the img', () => {
    const uri = 'https://example.com/b.png'
    render(
      <SharedUIUniswapProvider>
        <PlainImage
          resizeMode={UniversalImageResizeMode.Stretch}
          size={{ width: 8, height: 8 }}
          uri={uri}
        />
      </SharedUIUniswapProvider>,
    )

    const img = document.querySelector(`img[src="${uri}"]`) as HTMLImageElement | null
    expect(img).toBeTruthy()
    expect(window.getComputedStyle(img!).objectFit).toBe('fill')
  })
})
