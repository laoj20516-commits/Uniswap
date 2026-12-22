/** Linear mix between two `#RRGGBB` colors. `t=0` → `a`, `t=1` → `b`. */
export function mixHex(t: number, hexA: string, hexB: string): string {
  const u = Math.min(1, Math.max(0, t))
  const A = parseHexRgb(hexA)
  const B = parseHexRgb(hexB)
  const r = Math.round(A.r + (B.r - A.r) * u)
  const g = Math.round(A.g + (B.g - A.g) * u)
  const b = Math.round(A.b + (B.b - A.b) * u)
  return `#${toHex2(r)}${toHex2(g)}${toHex2(b)}`
}

/**
 * Alpha-composite `rgba(...)` / `rgb(...)` foreground over opaque `#RRGGBB` background (source-over).
 * Used to turn Spore semantic neutrals (e.g. `neutral2` on `surface1`) into solid legacy hex swatches.
 */
function parseRgbFunctionChannels(foreground: string): {
  r: number
  g: number
  b: number
  a: number
} {
  const s = foreground.trim()
  const open = s.indexOf('(')
  const close = s.lastIndexOf(')')
  if (open < 0 || close <= open) {
    throw new Error(`compositeRgbStringOnHex: expected rgb()/rgba(), got ${foreground}`)
  }
  const head = s.slice(0, open).toLowerCase()
  if (head !== 'rgb' && head !== 'rgba') {
    throw new Error(`compositeRgbStringOnHex: expected rgb()/rgba(), got ${foreground}`)
  }
  const inner = s.slice(open + 1, close)
  const parts = inner.split(',').map((p) => p.trim())
  if (parts.length < 3) {
    throw new Error(`compositeRgbStringOnHex: expected at least 3 components, got ${foreground}`)
  }
  const r = Number(parts[0])
  const g = Number(parts[1])
  const b = Number(parts[2])
  const a = parts.length >= 4 && parts[3] !== undefined ? Number(parts[3]) : 1
  return { r, g, b, a }
}

export function compositeRgbStringOnHex(foreground: string, backgroundHex: string): string {
  const { r: fr, g: fGreen, b: fb, a } = parseRgbFunctionChannels(foreground)
  const bg = parseHexRgb(backgroundHex)
  const ia = 1 - a
  const r = Math.round(fr * a + bg.r * ia)
  const g = Math.round(fGreen * a + bg.g * ia)
  const b = Math.round(fb * a + bg.b * ia)
  return `#${toHex2(r)}${toHex2(g)}${toHex2(b)}`
}

function parseHexRgb(hex: string): { r: number; g: number; b: number } {
  const n = hex.replace('#', '')
  if (n.length !== 6) {
    throw new Error(`mixHex: expected #RRGGBB, got ${hex}`)
  }
  return {
    r: Number.parseInt(n.slice(0, 2), 16),
    g: Number.parseInt(n.slice(2, 4), 16),
    b: Number.parseInt(n.slice(4, 6), 16),
  }
}

function toHex2(v: number): string {
  return v.toString(16).padStart(2, '0')
}

/** `t` in [0,1] sampled along evenly spaced `anchors`. */
export function sampleStops(anchors: string[], t: number): string {
  if (anchors.length === 0) {
    throw new Error('sampleStops: anchors required')
  }
  if (anchors.length === 1) {
    return anchors[0] as string
  }
  const u = Math.min(1, Math.max(0, t))
  const max = anchors.length - 1
  const x = u * max
  const i = Math.min(Math.floor(x), max - 1)
  const w = x - i
  return mixHex(w, anchors[i] as string, anchors[i + 1] as string)
}
