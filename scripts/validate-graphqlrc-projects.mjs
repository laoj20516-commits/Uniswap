// Validates root .graphqlrc.yml: backend project excludes queries/interface/**/*.ts; mirror project loads.
// Run: node scripts/validate-graphqlrc-projects.mjs | yarn validate:graphqlrc
import { loadConfig } from 'graphql-config'
import fg from 'fast-glob'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function norm(p) {
  return p.replace(/\\/g, '/')
}

const INTERFACE_EXCLUDE = 'backend/src/graphql/queries/interface/**/*.ts'

const cfg = await loadConfig({ rootDir, throwOnMissing: true, throwOnEmpty: true })
if (!cfg) {
  console.error('graphql-config: loadConfig returned undefined')
  process.exit(1)
}

const backendProj = cfg.getProject('backend')
const rawExclude = backendProj.exclude
const exList = !rawExclude ? [] : Array.isArray(rawExclude) ? rawExclude : [rawExclude]
const hasInterfaceExclude = exList.some((e) => norm(String(e)) === norm(INTERFACE_EXCLUDE))
if (!hasInterfaceExclude) {
  console.error(`backend project exclude must include "${INTERFACE_EXCLUDE}". Got:`, exList)
  process.exit(1)
}

const tsUnderQueries = await fg('backend/src/graphql/queries/**/*.ts', {
  cwd: rootDir,
  onlyFiles: true,
})
const tsForSubgraphProject = tsUnderQueries.filter((f) => !norm(f).includes('/graphql/queries/interface/'))

const mirror = cfg.getProject('backend-interface-mirror')
let mirrorCount = 0
try {
  const mirrorDocs = await mirror.getDocuments()
  mirrorCount = mirrorDocs.length
} catch (e) {
  console.error('backend-interface-mirror getDocuments failed:', e)
  process.exit(1)
}

if (mirrorCount === 0) {
  console.error('backend-interface-mirror: expected at least one .graphql document')
  process.exit(1)
}

console.log(
  `graphqlrc OK | backend.exclude lists ${INTERFACE_EXCLUDE} | .ts under queries/ (excl. interface/): ${tsForSubgraphProject.length} | backend-interface-mirror: ${mirrorCount} document(s)`,
)
