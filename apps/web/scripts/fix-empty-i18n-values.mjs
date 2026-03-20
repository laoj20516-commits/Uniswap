/* eslint-env node */

// idk why but defaultValue int working in i18next-parser.config.js

import { readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { getAppsWebRoot } from './utils/repoPaths.mjs'

const localePath = join(getAppsWebRoot(), 'src/i18n/locales/source/en-US.json')
const contents = JSON.parse(readFileSync(localePath, 'utf-8'))

for (const key in contents) {
  if (contents[key] === '') {
    contents[key] = key
  }
}

writeFileSync(localePath, JSON.stringify(contents, null, 2))
