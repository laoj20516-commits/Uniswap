import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const p = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../integration/test/EventWatcher.ts',
)
let s = fs.readFileSync(p, 'utf8')
const startMarker = 'describe("UniswapXEventWatcher (DutchOrderReactor / DIRECT_FILL)"'
const endMarker = 'describe("RelayEventWatcher"'
const start = s.indexOf(startMarker)
const end = s.indexOf(endMarker)
if (start < 0 || end < 0) {
  throw new Error(`markers not found: start=${start} end=${end}`)
}
fs.writeFileSync(p, s.slice(0, start) + s.slice(end))
console.log('Removed non-official DutchOrderReactor EventWatcher describe block')
