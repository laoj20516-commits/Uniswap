/* eslint-env node */
/* eslint-env node */

// idk why but defaultValue int working in i18next-parser.config.js

import { readFileSync, writeFileSync } from 'fs'

const path = './src/i18n/locales/source/en-US.json'
const contents = JSON.parse(readFileSync(path, 'utf-8'))

for (const key in contents) {
  if (contents[key] === '') {
    contents[key] = key
  }
}

writeFileSync(path, JSON.stringify(contents, null, 2))
