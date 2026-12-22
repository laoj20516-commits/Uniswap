import Vibrant from 'node-vibrant'
import type { Palette } from 'node-vibrant/lib/color'
import type { Swatch } from 'node-vibrant/lib/color'

type ImageColorsQuality = 'lowest' | 'low' | 'high' | 'highest' | undefined

type WebGetColorsConfig = {
  fallback?: string
  quality?: ImageColorsQuality
  key?: string
  cache?: boolean
}

/** Matches `react-native-image-colors` web payload consumed by `getExtractedColors`. */
type WebImageColorsResult = {
  dominant: string
  vibrant: string
  darkVibrant: string
  lightVibrant: string
  darkMuted: string
  lightMuted: string
  muted: string
  platform: 'web'
}

function getQuality(quality: ImageColorsQuality): number {
  switch (quality) {
    case 'lowest':
      return 10
    case 'low':
      return 5
    case 'high':
      return 1.333
    case 'highest':
      return 1
    default:
      return getQuality('low')
  }
}

function getDominantSwatch(palette: Palette): Swatch | undefined {
  let dominant: Swatch | undefined
  let highestPopulation = -1
  for (const key of Object.keys(palette)) {
    const swatch = palette[key]
    if (swatch && swatch.population > highestPopulation) {
      dominant = swatch
      highestPopulation = swatch.population
    }
  }
  return dominant
}

/**
 * Wait until the browser has decoded the image so `naturalWidth` / `naturalHeight` are non-zero.
 * `react-native-image-colors` `module.web` sets `src` and immediately runs Vibrant, which uses a 0-wide
 * canvas and throws `IndexSizeError` — that is fixed here at the integration boundary.
 */
function loadDecodedImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'

    const finish = (): void => {
      if (img.naturalWidth === 0 || img.naturalHeight === 0) {
        reject(new Error('Image has zero intrinsic dimensions'))
        return
      }
      resolve(img)
    }

    img.onload = (): void => {
      finish()
    }
    img.onerror = (): void => {
      reject(new Error('Image failed to load'))
    }
    img.src = src
  })
}

export default {
  getColors: async (src: string, config: WebGetColorsConfig): Promise<WebImageColorsResult> => {
    const fallback = config.fallback ?? 'accent1'
    const img = await loadDecodedImage(src)
    const vibrant = new Vibrant(img, {
      useWorker: true,
      quality: getQuality(config.quality),
    })
    const palette = await vibrant.getPalette()
    const dominantSwatch = getDominantSwatch(palette)

    return {
      dominant: dominantSwatch?.hex ?? fallback,
      vibrant: palette.Vibrant?.hex ?? fallback,
      darkVibrant: palette.DarkVibrant?.hex ?? fallback,
      lightVibrant: palette.LightVibrant?.hex ?? fallback,
      darkMuted: palette.DarkMuted?.hex ?? fallback,
      lightMuted: palette.LightMuted?.hex ?? fallback,
      muted: palette.Muted?.hex ?? fallback,
      platform: 'web',
    }
  },
}
