/* eslint-env node */
/* eslint-disable @typescript-eslint/no-var-requires */

import { mkdirSync, readFileSync, writeFileSync } from 'fs'
import { join, dirname } from 'path'
import { createRequire } from 'module'
import { getAppsWebRoot } from './utils/repoPaths.mjs'
import Ajv from 'ajv'
import standaloneCode from 'ajv/dist/standalone/index.js'
import addFormats from 'ajv-formats'

const require = createRequire(import.meta.url)
const tokenListsEntry = require.resolve('@uniswap/token-lists')
const tokenListsSchemaPath = join(dirname(tokenListsEntry), 'tokenlist.schema.json')
const schema = JSON.parse(readFileSync(tokenListsSchemaPath, 'utf-8'))

const appRoot = getAppsWebRoot()
const tokenListAjv = new Ajv({ code: { source: true, esm: true } })
addFormats(tokenListAjv)
const validateTokenList = tokenListAjv.compile(schema)
let tokenListModuleCode = standaloneCode(tokenListAjv, validateTokenList)
const tokenListOutputPath = join(appRoot, 'src/utils/__generated__/validateTokenList.js')
mkdirSync(dirname(tokenListOutputPath), { recursive: true })
writeFileSync(tokenListOutputPath, tokenListModuleCode)

const tokensAjv = new Ajv({ code: { source: true, esm: true } })
addFormats(tokensAjv)
const validateTokens = tokensAjv.compile({ ...schema, required: ['tokens'] })
let tokensModuleCode = standaloneCode(tokensAjv, validateTokens)
const tokensOutputPath = join(appRoot, 'src/utils/__generated__/validateTokens.js')
mkdirSync(dirname(tokensOutputPath), { recursive: true })
writeFileSync(tokensOutputPath, tokensModuleCode)
