/**
 * Shared helpers for SVG → icon codegen (kept free of `import.meta` for Jest).
 *
 * @see componentize-icons.ts — production contract: no prop-types; typing via createIcon/SvgProps.
 */

/** Map SVG/XML tag names (cheerio) → react-native-svg import specifier. */
const SVG_TAG_TO_IMPORT: Record<string, string> = {
  svg: 'Svg',
  circle: 'Circle as _Circle',
  ellipse: 'Ellipse',
  g: 'G',
  'linear-gradient': 'LinearGradient',
  lineargradient: 'LinearGradient',
  'radial-gradient': 'RadialGradient',
  radialgradient: 'RadialGradient',
  path: 'Path',
  line: 'Line',
  polygon: 'Polygon',
  polyline: 'Polyline',
  rect: 'Rect',
  symbol: 'Symbol',
  text: 'Text as _Text',
  use: 'Use',
  defs: 'Defs',
  stop: 'Stop',
  clippath: 'ClipPath',
  'clip-path': 'ClipPath',
}

/** Prefer stable import order matching historical hand-written icons. */
const IMPORT_ORDER = [
  'Svg',
  'Ellipse',
  'G',
  'LinearGradient',
  'RadialGradient',
  'Line',
  'Path',
  'Polygon',
  'Polyline',
  'Rect',
  'Symbol',
  'Use',
  'Defs',
  'Stop',
  'ClipPath',
  'Text as _Text',
  'Circle as _Circle',
]

export function collectSvgImportSpecifiers(tagNames: Iterable<string>): string[] {
  const used = new Set<string>()
  used.add('Svg')
  for (const raw of tagNames) {
    const key = raw.toLowerCase()
    if (key === 'svg') {
      continue
    }
    const spec = SVG_TAG_TO_IMPORT[key]
    if (spec) {
      used.add(spec)
    }
  }
  return IMPORT_ORDER.filter((spec) => used.has(spec))
}

export function buildReactNativeSvgImportBlock(importSpecs: string[]): string {
  if (importSpecs.length === 1) {
    return `import { ${importSpecs[0]} } from 'react-native-svg'`
  }
  return `import {\n${importSpecs.map((s) => `  ${s},`).join('\n')}\n} from 'react-native-svg'`
}
