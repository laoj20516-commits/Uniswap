#!/usr/bin/env node
/**
 * Download Uniswap/interface features/Liquidity/charts into apps/web and
 * rewrite imports for this monorepo (baseUrl + local ProtocolVersion / GraphQL).
 */
import fs from 'node:fs'
import path from 'node:path'
import https from 'node:https'

const ROOT = path.resolve(import.meta.dirname, '..')
const OUT_ROOT = path.join(ROOT, 'apps', 'web', 'src')
const MANIFEST = path.join(ROOT, '.tmp-liquidity-charts-files.json')
const COMMIT = process.env.UPSTREAM_COMMIT || 'da6d36f71c4d2fd665b0aae1a052a4ffda917b31'
const RAW = `https://raw.githubusercontent.com/Uniswap/interface/${COMMIT}/`

function fetchText(url) {
  return new Promise((resolve, reject) => {
    https
      .get(url, { headers: { 'User-Agent': 'uniswap-local-sync' } }, (res) => {
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          fetchText(res.headers.location).then(resolve, reject)
          return
        }
        if (res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode} for ${url}`))
          res.resume()
          return
        }
        const chunks = []
        res.on('data', (c) => chunks.push(c))
        res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
      })
      .on('error', reject)
  })
}

function rewriteSource(src) {
  return (
    src
      // Keep ~/ — tsconfig/craco alias maps ~/ → src/
      .replace(
        /from '@uniswap\/client-data-api\/dist\/data\/v1\/poolTypes_pb'/g,
        "from '@uniswap/client-pools/dist/pools/v1/types_pb'",
      )
      .replace(
        /from "@uniswap\/client-data-api\/dist\/data\/v1\/poolTypes_pb"/g,
        'from "@uniswap/client-pools/dist/pools/v1/types_pb"',
      )
      // GraphQLApi namespace → local graphql types helper
      .replace(/import \{ GraphQLApi \} from '@universe\/api'/g, "import { GraphQLApi } from 'graphql/data/graphqlApi'")
      .replace(/import \{ GraphQLApi \} from "@universe\/api"/g, 'import { GraphQLApi } from "graphql/data/graphqlApi"')
      .replace(
        /from '@universe\/gating'/g,
        "from 'uniswap/src/features/gating/flags'",
      )
      .replace(
        /from "@universe\/gating"/g,
        'from "uniswap/src/features/gating/flags"',
      )
      .replace(
        /from '@universe\/environment'/g,
        "from 'utilities/src/platform'",
      )
      .replace(
        /from "@universe\/environment"/g,
        'from "utilities/src/platform"',
      )
      .replace(/\bisMobileWeb\b/g, (match, offset, string) => {
        // Only rewrite identifier imports that came from environment — leave property access alone.
        // If file imported isMobileWeb from environment, map to isMobileWeb from platform if exists,
        // else isWeb. Done below via explicit import rewrite if needed.
        return match
      })
  )
}

async function main() {
  if (!fs.existsSync(MANIFEST)) {
    throw new Error(`Missing manifest ${MANIFEST}`)
  }
  const files = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'))
  let ok = 0
  let fail = 0
  for (const repoPath of files) {
    // apps/web/src/features/... → features/...
    const rel = repoPath.replace(/^apps\/web\/src\//, '')
    const dest = path.join(OUT_ROOT, rel)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    try {
      const raw = await fetchText(RAW + repoPath)
      const rewritten = rewriteSource(raw)
      fs.writeFileSync(dest, rewritten, 'utf8')
      ok++
      process.stdout.write(`OK ${rel}\n`)
    } catch (e) {
      fail++
      process.stderr.write(`FAIL ${rel}: ${e.message}\n`)
    }
  }
  console.log(`done ok=${ok} fail=${fail}`)
  if (fail) process.exitCode = 1
}

main()
