/**
 * Force LF in vendored trees (skip binary / NUL bytes) so Windows copies do not
 * trigger mass `CRLF will be replaced by LF` on `git add`.
 */
import fs from 'node:fs'
import path from 'node:path'

export function normalizeVendoredTreeLF(rootDir) {
  if (!fs.existsSync(rootDir)) return

  function walk(dir) {
    let names
    try {
      names = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const ent of names) {
      const p = path.join(dir, ent.name)
      if (ent.isDirectory()) {
        if (ent.name === '.git') continue
        walk(p)
        continue
      }
      if (!ent.isFile()) continue
      let buf
      try {
        buf = fs.readFileSync(p)
      } catch {
        continue
      }
      if (buf.length === 0 || buf.includes(0)) continue
      if (!buf.includes(0x0d)) continue
      try {
        const s = buf.toString('utf8')
        fs.writeFileSync(p, s.replace(/\r\n/g, '\n').replace(/\r/g, '\n'), 'utf8')
      } catch {
        /* skip non-utf8 */
      }
    }
  }

  walk(path.resolve(rootDir))
}
