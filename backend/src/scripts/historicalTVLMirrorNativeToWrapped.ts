/**
 * historicalTVL.json：原生序列 → wrapped native 键（CLI）。
 * 与 historicalVolume 镜像逻辑相同，见 {@link mirrorHistoricalTokenSeriesNativeToWrapped.ts}
 */
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import type { HistoricalTVLDataPointStructure } from '../types/dataSource.types.js'
import { mirrorNativeTokenTimeSeriesToWrappedInPlace } from './mirrorHistoricalTokenSeriesNativeToWrapped.js'
import { getBackendWebDir } from '../utils/runtimePaths.js'

export type MirrorNativeTvlResult = import('./mirrorHistoricalTokenSeriesNativeToWrapped.js').MirrorNativeSeriesResult

export function mirrorNativeHistoricalTVLToWrappedInPlace(
  data: Record<string, Record<string, HistoricalTVLDataPointStructure[]>>,
): MirrorNativeTvlResult {
  return mirrorNativeTokenTimeSeriesToWrappedInPlace(data as Record<string, Record<string, unknown[]>>)
}

function runCli(): void {
  const tvlPath = path.join(getBackendWebDir(), 'historicalTVL.json')
  if (!fs.existsSync(tvlPath)) {
    console.error(`File not found: ${tvlPath}`)
    process.exit(1)
  }
  const parsed = JSON.parse(fs.readFileSync(tvlPath, 'utf8')) as Record<string, Record<string, unknown[]>>
  const result = mirrorNativeTokenTimeSeriesToWrappedInPlace(parsed)
  fs.writeFileSync(tvlPath, JSON.stringify(parsed, null, 2), 'utf8')
  console.log(JSON.stringify({ ...result, path: tvlPath }, null, 2))
}

const thisFile = path.normalize(fileURLToPath(import.meta.url))
const entry = process.argv[1] ? path.normalize(path.resolve(process.argv[1])) : ''
if (
  entry &&
  (entry === thisFile || entry.replace(/\\/g, '/').endsWith('historicalTVLMirrorNativeToWrapped.ts'))
) {
  runCli()
}
