/**
 * historicalVolume.json：原生序列 → wrapped native 键（CLI + 类型化 re-export）。
 * 逻辑见 {@link mirrorHistoricalTokenSeriesNativeToWrapped.ts}
 */
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import type { HistoricalVolumeDataPointStructure } from '../types/dataSource.types.js'
import { mirrorNativeTokenTimeSeriesToWrappedInPlace } from './mirrorHistoricalTokenSeriesNativeToWrapped.js'
import { getBackendWebDir } from '../utils/runtimePaths.js'

export type MirrorNativeVolumeResult = import('./mirrorHistoricalTokenSeriesNativeToWrapped.js').MirrorNativeSeriesResult

export function mirrorNativeHistoricalVolumeToWrappedInPlace(
  data: Record<string, Record<string, HistoricalVolumeDataPointStructure[]>>,
): MirrorNativeVolumeResult {
  return mirrorNativeTokenTimeSeriesToWrappedInPlace(data as Record<string, Record<string, unknown[]>>)
}

function runCli(): void {
  const volPath = path.join(getBackendWebDir(), 'historicalVolume.json')
  if (!fs.existsSync(volPath)) {
    console.error(`File not found: ${volPath}`)
    process.exit(1)
  }
  const parsed = JSON.parse(fs.readFileSync(volPath, 'utf8')) as Record<string, Record<string, unknown[]>>
  const result = mirrorNativeTokenTimeSeriesToWrappedInPlace(parsed)
  fs.writeFileSync(volPath, JSON.stringify(parsed, null, 2), 'utf8')
  console.log(JSON.stringify({ ...result, path: volPath }, null, 2))
}

const thisFile = path.normalize(fileURLToPath(import.meta.url))
const entry = process.argv[1] ? path.normalize(path.resolve(process.argv[1])) : ''
if (
  entry &&
  (entry === thisFile || entry.replace(/\\/g, '/').endsWith('historicalVolumeMirrorNativeToWrapped.ts'))
) {
  runCli()
}
