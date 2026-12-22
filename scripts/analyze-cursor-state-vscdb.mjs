#!/usr/bin/env node
/**
 * Read-only analysis of Cursor state.vscdb (SQLite) — SQL-aggregated for large cursorDiskKV.
 */
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const topN = Number.parseInt(process.argv.find((a) => a.startsWith('--top='))?.slice(6) ?? '25', 10)
const dbPath = path.join(
  process.env.APPDATA ?? path.join(process.env.USERPROFILE ?? '', 'AppData', 'Roaming'),
  'Cursor',
  'User',
  'globalStorage',
  'state.vscdb',
)

if (!fs.existsSync(dbPath)) {
  console.error('Not found:', dbPath)
  process.exit(1)
}

const fileSize = fs.statSync(dbPath).size

function fmt(bytes) {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(2)} MB`
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(2)} KB`
  return `${bytes} B`
}

console.log('Database:', dbPath)
console.log('File size:', `${fmt(fileSize)} (${fileSize.toLocaleString()} bytes)\n`)

const db = new DatabaseSync(dbPath, { readOnly: true })

const tables = db
  .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
  .all()

console.log('=== Tables ===')
for (const t of tables) {
  const countRow = db.prepare(`SELECT COUNT(*) AS c FROM "${t.name}"`).get()
  console.log(`- ${t.name}: ${Number(countRow.c).toLocaleString()} rows`)
}
console.log('')

try {
  const dbstatRows = db
    .prepare('SELECT name, SUM(pgsize) AS bytes FROM dbstat GROUP BY name ORDER BY bytes DESC')
    .all()
  if (dbstatRows.length > 0) {
    console.log('=== Storage by table/index (dbstat) ===')
    let total = 0
    for (const row of dbstatRows) {
      total += row.bytes
      console.log(`${fmt(row.bytes).padStart(10)}  ${row.name}`)
    }
    console.log(`${fmt(Math.max(0, fileSize - total)).padStart(10)}  [file minus dbstat sum ≈ freelist/WAL/overhead]`)
    console.log('')
  }
} catch {
  // dbstat unavailable
}

function printTopKeys(tableName, label) {
  const exists = tables.some((t) => t.name === tableName)
  if (!exists) return

  const stats = db
    .prepare(`SELECT COUNT(*) AS keyCount, COALESCE(SUM(length(value)), 0) AS valueBytes FROM "${tableName}"`)
    .get()

  console.log(`=== ${label} ===`)
  console.log(
    `Rows: ${Number(stats.keyCount).toLocaleString()} | Value blobs total: ${fmt(Number(stats.valueBytes))}`,
  )

  const largest = db
    .prepare(
      `SELECT key, length(value) AS valueBytes
       FROM "${tableName}"
       ORDER BY length(value) DESC
       LIMIT ?`,
    )
    .all(topN)

  console.log(`\nTop ${topN} largest keys:`)
  for (const row of largest) {
    const preview = row.key.length > 110 ? `${row.key.slice(0, 107)}...` : row.key
    console.log(`${fmt(row.valueBytes).padStart(10)}  ${preview}`)
  }

  // Prefix before first ':' or '.' — Cursor keys often look like bubbleId:... or composerData:...
  const prefixes = db
    .prepare(
      `SELECT
         CASE
           WHEN instr(key, ':') > 0 THEN substr(key, 1, instr(key, ':') - 1)
           WHEN instr(key, '.') > 0 THEN substr(key, 1, instr(key, '.') - 1)
           ELSE key
         END AS prefix,
         COUNT(*) AS keyCount,
         SUM(length(value)) AS valueBytes
       FROM "${tableName}"
       GROUP BY prefix
       ORDER BY valueBytes DESC
       LIMIT ?`,
    )
    .all(topN)

  console.log(`\nTop ${topN} key prefixes (segment before ':' or '.')`)
  for (const row of prefixes) {
    console.log(
      `${fmt(Number(row.valueBytes)).padStart(10)}  ${Number(row.keyCount).toLocaleString().padStart(10)} keys  ${row.prefix}`,
    )
  }
  console.log('')
}

printTopKeys('ItemTable', 'ItemTable (VS Code global key-value)')
printTopKeys('cursorDiskKV', 'cursorDiskKV (Cursor-specific storage)')

db.close()
console.log('Done (read-only).')
