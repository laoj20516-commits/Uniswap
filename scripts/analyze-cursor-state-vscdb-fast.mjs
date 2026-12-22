#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const dbPath = path.join(process.env.APPDATA, 'Cursor', 'User', 'globalStorage', 'state.vscdb')
const fileSize = fs.statSync(dbPath).size
const fmt = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(2)} GB` : b >= 1e6 ? `${(b / 1e6).toFixed(2)} MB` : `${(b / 1e3).toFixed(1)} KB`)

console.log('File:', fmt(fileSize))

const db = new DatabaseSync(dbPath, { readOnly: true, timeout: 120000 })

const pragma = db.prepare('PRAGMA page_size').get()
const pageCount = db.prepare('PRAGMA page_count').get()
const freelist = db.prepare('PRAGMA freelist_count').get()
console.log(`Pages: ${pageCount.page_count} x ${pragma.page_size} B | Freelist pages: ${freelist.freelist_count}`)

console.log('\n=== dbstat by name ===')
for (const row of db.prepare('SELECT name, SUM(pgsize) bytes FROM dbstat GROUP BY name ORDER BY bytes DESC').all()) {
  console.log(`${fmt(row.bytes).padStart(10)}  ${row.name}`)
}

console.log('\n=== ItemTable (391 rows) top 20 ===')
for (const row of db
  .prepare('SELECT key, length(value) bytes FROM ItemTable ORDER BY length(value) DESC LIMIT 20')
  .all()) {
  console.log(`${fmt(row.bytes).padStart(10)}  ${row.key.slice(0, 120)}`)
}

console.log('\n=== ItemTable prefix rollup ===')
for (const row of db
  .prepare(
    `SELECT substr(key,1,case when instr(key,'.')>0 then instr(key,'.')-1 else length(key) end) p,
            count(*) c, sum(length(value)) b FROM ItemTable GROUP BY p ORDER BY b DESC LIMIT 20`,
  )
  .all()) {
  console.log(`${fmt(row.b).padStart(10)}  ${String(row.c).padStart(4)} keys  ${row.p}`)
}

console.log('\n=== cursorDiskKV row count + value bytes (full scan) ===')
const t0 = Date.now()
const kv = db.prepare('SELECT COUNT(*) c, COALESCE(SUM(length(value)),0) b FROM cursorDiskKV').get()
console.log(`Rows ${kv.c}, values ${fmt(kv.b)}, scan ${((Date.now() - t0) / 1000).toFixed(1)}s`)

console.log('\n=== cursorDiskKV top 20 largest keys ===')
const t1 = Date.now()
for (const row of db
  .prepare('SELECT key, length(value) bytes FROM cursorDiskKV ORDER BY length(value) DESC LIMIT 20')
  .all()) {
  console.log(`${fmt(row.bytes).padStart(10)}  ${row.key.slice(0, 120)}`)
}
console.log(`top-N query ${((Date.now() - t1) / 1000).toFixed(1)}s`)

console.log('\n=== cursorDiskKV prefix rollup (before ":") top 25 ===')
const t2 = Date.now()
for (const row of db
  .prepare(
    `SELECT substr(key,1,case when instr(key,':')>0 then instr(key,':')-1 else length(key) end) p,
            count(*) c, sum(length(value)) b FROM cursorDiskKV GROUP BY p ORDER BY b DESC LIMIT 25`,
  )
  .all()) {
  console.log(`${fmt(row.b).padStart(10)}  ${String(row.c).padStart(10)} keys  ${row.p}`)
}
console.log(`prefix rollup ${((Date.now() - t2) / 1000).toFixed(1)}s`)

db.close()
