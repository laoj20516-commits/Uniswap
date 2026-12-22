import type { LinearGradientProps } from 'tamagui/linear-gradient'
import { normalizeColor } from 'ui/src/tamagui/normalizeColor'

type GradientPoint = LinearGradientProps['start']

function toUnitPoint(point: GradientPoint): [number, number] | undefined {
  if (point == null) {
    return undefined
  }
  if (Array.isArray(point)) {
    return [point[0] ?? 0, point[1] ?? 0]
  }
  if (typeof point === 'object' && 'x' in point && 'y' in point) {
    return [point.x, point.y]
  }
  return undefined
}

/**
 * Matches @tamagui/linear-gradient web angle math (unit box) so GradientText aligns with LinearGradient.
 */
function calculatePseudoAngle(
  width: number,
  height: number,
  startPoint?: [number, number] | null,
  endPoint?: [number, number] | null,
): number {
  const start = startPoint ?? ([0, 0] as const)
  const end = endPoint ?? ([0, 1] as const)
  const sx = start[0] * width
  const sy = start[1] * height
  const ex = end[0] * width
  const ey = end[1] * height
  const py = ey - sy
  const px = ex - sx
  return 90 + (Math.atan2(py, px) * 180) / Math.PI
}

function calculateGradientColorStops(colors: string[], locations?: number[] | null): string[] {
  return colors.map((color: string, index: number): string => {
    const output = normalizeColor(color) ?? color
    if (locations != null && locations[index] != null) {
      const location = Math.max(0, Math.min(1, locations[index] as number))
      const percentage = location * 100
      return `${output} ${percentage}%`
    }
    return output
  })
}

/**
 * Returns a CSS `linear-gradient(...)` string for use as `backgroundImage` (e.g. gradient text on web).
 */
export function buildLinearGradientCssBackground(
  colors: string[],
  locations: number[] | null | undefined,
  start: GradientPoint,
  end: GradientPoint,
  width = 1,
  height = 1,
): string {
  const list = colors.length > 0 ? colors : ['#000000', '#ffffff']
  const gradientColors = calculateGradientColorStops(list, locations)
  const angle = calculatePseudoAngle(width, height, toUnitPoint(start), toUnitPoint(end))
  return `linear-gradient(${angle}deg, ${gradientColors.join(', ')})`
}
