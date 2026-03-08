/* eslint-env node */
/* eslint-disable @typescript-eslint/no-var-requires */

import { mkdirSync, writeFileSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import Ajv from 'ajv'

const __dirname = dirname(fileURLToPath(import.meta.url))
import standaloneCode from 'ajv/dist/standalone/index.js'
import addFormats from 'ajv-formats'
import schema from '@uniswap/token-lists/dist/tokenlist.schema.json' with { type: 'json' }

const tokenListAjv = new Ajv({ code: { source: true, esm: true } })
addFormats(tokenListAjv)
const validateTokenList = tokenListAjv.compile(schema)
let tokenListModuleCode = standaloneCode(tokenListAjv, validateTokenList)
const tokenListOutputPath = join(__dirname, '../src/utils/__generated__/validateTokenList.js')
mkdirSync(dirname(tokenListOutputPath), { recursive: true })
writeFileSync(tokenListOutputPath, tokenListModuleCode)

const tokensAjv = new Ajv({ code: { source: true, esm: true } })
addFormats(tokensAjv)
const validateTokens = tokensAjv.compile({ ...schema, required: ['tokens'] })
let tokensModuleCode = standaloneCode(tokensAjv, validateTokens)
const tokensOutputPath = join(__dirname, '../src/utils/__generated__/validateTokens.js')
mkdirSync(dirname(tokensOutputPath), { recursive: true })
writeFileSync(tokensOutputPath, tokensModuleCode)
