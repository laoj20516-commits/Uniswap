#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const envPath = join(root, 'node_modules', 'react-scripts', 'config', 'env.js')
const oldContent = readFileSync(envPath, 'utf8')
writeFileSync(join(root, 'env-wds-diff-old.js'), oldContent)

const insert = `
// MONOREPO: HMR — align WDS_SOCKET_PORT with PORT. Shell/IDE may export WDS_SOCKET_PORT=9997;
// dotenv does not override pre-set env vars; getClientEnvironment() would otherwise inject wrong port.
(function alignWdsSocketPortWithDevServer() {
  if (process.env.NODE_ENV !== 'development') {
    return;
  }
  if (
    process.env.WDS_SOCKET_ALLOW_MISMATCH === '1' ||
    process.env.WDS_SOCKET_ALLOW_MISMATCH === 'true'
  ) {
    return;
  }
  process.env.WDS_SOCKET_PORT = String(process.env.PORT || '3000');
})();
`

const newContent = oldContent.replace(
  /\}\)\(\);\r?\n\r?\n\/\/ We support resolving modules according to `NODE_PATH`\./,
  `})();\n${insert}\n// We support resolving modules according to \`NODE_PATH\`.`,
)
if (newContent === oldContent) {
  console.error('gen-wds-env-patch-hunk: pattern not found; env.js layout changed')
  process.exit(1)
}
writeFileSync(join(root, 'env-wds-diff-new.js'), newContent)

// git diff returns exit 1 when files differ (expected).
const r = spawnSync(
  'git',
  ['diff', '--no-index', 'env-wds-diff-old.js', 'env-wds-diff-new.js'],
  { cwd: root, encoding: 'utf8' },
)
if (r.error) throw r.error
if (r.status !== 0 && r.status !== 1) {
  process.stderr.write(r.stderr || '')
  process.exit(r.status ?? 1)
}
process.stdout.write(r.stdout || '')
