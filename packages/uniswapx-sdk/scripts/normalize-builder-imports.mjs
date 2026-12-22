/**
 * Enforce ESM-relative `.js` import specifiers in src/builder (tsconfig moduleResolution: bundler).
 */
import fs from 'fs'
import path from 'path'

const builderDir = path.join(import.meta.dirname, '../src/builder')

const replacements = [
  [/from "\.\.\/constants"/g, 'from "../constants.js"'],
  [/from '\.\.\/constants'/g, "from '../constants.js'"],
  [/from "\.\.\/errors"/g, 'from "../errors.js"'],
  [/from '\.\.\/errors'/g, "from '../errors.js'"],
  [/from "\.\.\/order"/g, 'from "../order/index.js"'],
  [/from '\.\.\/order'/g, "from '../order/index.js'"],
  [/from "\.\.\/order\/validation"/g, 'from "../order/validation.js"'],
  [/from '\.\.\/order\/validation'/g, "from '../order/validation.js'"],
  [/from "\.\.\/order\/DutchOrder"/g, 'from "../order/DutchOrder.js"'],
  [/from "\.\.\/order\/RelayOrder"/g, 'from "../order/RelayOrder.js"'],
  [/from "\.\.\/utils"/g, 'from "../utils/index.js"'],
  [/from '\.\.\/utils'/g, "from '../utils/index.js'"],
  [/from "\.\/OrderBuilder"/g, 'from "./OrderBuilder.js"'],
  [/from "\.\/DutchOrderBuilder"/g, 'from "./DutchOrderBuilder.js"'],
  [/from "\.\/V2DutchOrderBuilder"/g, 'from "./V2DutchOrderBuilder.js"'],
  [/from "\.\/RelayOrderBuilder"/g, 'from "./RelayOrderBuilder.js"'],
]

let changed = 0
for (const name of fs.readdirSync(builderDir)) {
  if (!name.endsWith('.ts')) continue
  const file = path.join(builderDir, name)
  const before = fs.readFileSync(file, 'utf8')
  let after = before
  for (const [pattern, replacement] of replacements) {
    after = after.replace(pattern, replacement)
  }
  if (after !== before) {
    fs.writeFileSync(file, after, 'utf8')
    changed++
    console.log('updated', name)
  }
}

console.log(`normalized ${changed} file(s)`)

