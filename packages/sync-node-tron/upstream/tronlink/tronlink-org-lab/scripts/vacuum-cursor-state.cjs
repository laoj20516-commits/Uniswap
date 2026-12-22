/**
 * One-shot: VACUUM Cursor globalStorage state.vscdb to reclaim disk.
 * Run from repo root so better-sqlite3 resolves: node packages/.../vacuum-cursor-state.cjs
 */
const Database = require('better-sqlite3')
const fs = require('fs')
const path = require('path')

const p = path.join(process.env.APPDATA, 'Cursor', 'User', 'globalStorage', 'state.vscdb')
if (!fs.existsSync(p)) {
  console.error('missing', p)
  process.exit(1)
}

const before = fs.statSync(p).size
console.log('size_before_mb', +(before / 1024 / 1024).toFixed(1))

let db
try {
  db = new Database(p, { timeout: 15000, fileMustExist: true })
  const tables = db.prepare("select name from sqlite_master where type='table'").all().map((r) => r.name)
  console.log('tables', tables)
  for (const t of tables) {
    try {
      const n = db.prepare(`select count(*) as c from "${t}"`).get().c
      console.log('count', t, n)
    } catch (e) {
      console.log('count_fail', t, e.message)
    }
  }
  console.log('vacuuming...')
  db.exec('VACUUM')
  console.log('vacuum done')
} catch (e) {
  console.error('VACUUM failed:', e.message)
  // Fallback: backup to sibling then vacuum the copy (safe while live DB is locked)
  try {
    if (db) db.close()
  } catch (_) {}
  const out = p + '.vacuumed'
  if (fs.existsSync(out)) fs.unlinkSync(out)
  console.log('trying offline copy vacuum ->', out)
  const src = new Database(p, { timeout: 15000, fileMustExist: true, readonly: true })
  src.backup(out)
  src.close()
  const dst = new Database(out)
  dst.exec('VACUUM')
  dst.close()
  console.log('copy_size_mb', +(fs.statSync(out).size / 1024 / 1024).toFixed(1))
  console.log('NOTE: leave Cursor fully quit, then replace state.vscdb with state.vscdb.vacuumed')
  process.exit(2)
} finally {
  try {
    if (db) db.close()
  } catch (_) {}
}

console.log('size_after_mb', +(fs.statSync(p).size / 1024 / 1024).toFixed(1))
