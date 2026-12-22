#!/usr/bin/env node
/**
 * Regenerates @laotl5342/subgraph-client types and fails if the working tree under
 * packages/subgraph-client/src/generated does not match HEAD (run `yarn subgraph-client:check`, then commit).
 */
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const generatedPath = 'packages/subgraph-client/src/generated'
const requiredRelative = [
  `${generatedPath}/types-v2.ts`,
  `${generatedPath}/types-v3.ts`,
  `${generatedPath}/types-v4.ts`,
]

const shell = process.platform === 'win32'

function run(cmd, args, inherit = false) {
  const r = spawnSync(cmd, args, {
    cwd: root,
    stdio: inherit ? 'inherit' : 'pipe',
    encoding: 'utf8',
    shell,
  })
  if (r.status !== 0) {
    process.exit(r.status ?? 1)
  }
  return r
}

run('yarn', ['workspace', '@laotl5342/subgraph-client', 'codegen'], true)
run('yarn', ['workspace', '@laotl5342/subgraph-client', 'typecheck'], true)

const ls = spawnSync('git', ['ls-files', '--', generatedPath], {
  cwd: root,
  encoding: 'utf8',
  shell,
})
if (ls.status !== 0) {
  console.error('git ls-files failed')
  process.exit(1)
}
const tracked = new Set(
  (ls.stdout ?? '')
    .trim()
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean),
)
for (const f of requiredRelative) {
  if (!tracked.has(f)) {
    console.error(
      `\n[@laotl5342/subgraph-client] Missing tracked file: ${f}\n` +
        'Run: yarn subgraph-client:check\n' +
        'Then: git add packages/subgraph-client/src/generated/types-*.ts && git commit\n',
    )
    process.exit(1)
  }
}

const diff = spawnSync('git', ['diff', '--exit-code', 'HEAD', '--', generatedPath], {
  cwd: root,
  stdio: 'pipe',
  shell,
})

if (diff.status !== 0) {
  console.error(
    '\n[@laotl5342/subgraph-client] Generated types differ from HEAD.\n' +
      'Run: yarn subgraph-client:check\n' +
      'Then commit: packages/subgraph-client/src/generated/types-*.ts\n',
  )
  spawnSync('git', ['--no-pager', 'diff', 'HEAD', '--', generatedPath], {
    cwd: root,
    stdio: 'inherit',
    shell,
  })
  process.exit(1)
}

console.log('subgraph-client generated types match HEAD.')
