/* eslint-env node */
/* eslint-disable @typescript-eslint/no-var-requires */

import { mkdirSync, writeFileSync } from 'fs'
import { join, dirname } from 'path'
import { getAppsWebRoot } from './utils/repoPaths.mjs'
import Ajv from 'ajv'
import standaloneCode from 'ajv/dist/standalone/index.js'
import addFormats from 'ajv-formats'
import schema from '@uniswap/token-lists/dist/tokenlist.schema.json' with { type: 'json' }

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
