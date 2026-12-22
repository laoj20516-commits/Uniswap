/**
 * historicalPrice.json：原生序列 → wrapped native 键（CLI）。
 * 逻辑见 {@link mirrorHistoricalTokenSeriesNativeToWrapped.ts}
 */
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import type { HistoricalPriceDataPointStructure } from '../types/dataSource.types.js'
import { mirrorNativeTokenTimeSeriesToWrappedInPlace } from './mirrorHistoricalTokenSeriesNativeToWrapped.js'
import { getBackendWebDir } from '../utils/runtimePaths.js'

export type MirrorNativePriceResult = import('./mirrorHistoricalTokenSeriesNativeToWrapped.js').MirrorNativeSeriesResult

export function mirrorNativeHistoricalPriceToWrappedInPlace(
  data: Record<string, Record<string, HistoricalPriceDataPointStructure[]>>,
): MirrorNativePriceResult {
  return mirrorNativeTokenTimeSeriesToWrappedInPlace(data as Record<string, Record<string, unknown[]>>)
}

function runCli(): void {
  const pricePath = path.join(getBackendWebDir(), 'historicalPrice.json')
  if (!fs.existsSync(pricePath)) {
    console.error(`File not found: ${pricePath}`)
    process.exit(1)
  }
  const parsed = JSON.parse(fs.readFileSync(pricePath, 'utf8')) as Record<string, Record<string, unknown[]>>
  const result = mirrorNativeTokenTimeSeriesToWrappedInPlace(parsed)
  fs.writeFileSync(pricePath, JSON.stringify(parsed, null, 2), 'utf8')
  console.log(JSON.stringify({ ...result, path: pricePath }, null, 2))
}

const thisFile = path.normalize(fileURLToPath(import.meta.url))
const entry = process.argv[1] ? path.normalize(path.resolve(process.argv[1])) : ''
if (
  entry &&
  (entry === thisFile || entry.replace(/\\/g, '/').endsWith('historicalPriceMirrorNativeToWrapped.ts'))
) {
  runCli()
}
