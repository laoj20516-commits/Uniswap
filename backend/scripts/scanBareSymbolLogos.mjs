import fs from 'fs'

const tokens = JSON.parse(fs.readFileSync('backend/src/web/localTokens.json', 'utf8'))
const arr = Array.isArray(tokens) ? tokens : tokens.tokens ?? Object.values(tokens)
const natives = arr.filter((t) => {
  const addr = String(t.address ?? '').toLowerCase()
  const sym = String(t.symbol ?? '')
  return (
    t.chainId === 1 &&
    (sym === 'ETH' ||
      addr === '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee' ||
      addr === '0x0000000000000000000000000000000000000000')
  )
})
console.log('native-like count', natives.length)
for (const t of natives.slice(0, 8)) {
  console.log({
    chainId: t.chainId,
    address: t.address,
    symbol: t.symbol,
    logoURI: t.logoURI,
    projectLogoUrl: t.project?.logoUrl,
    projectLogoURI: t.project?.logoURI,
    projectLogoUrlField: t.project?.logo?.url,
  })
}

function walk(obj, path, hits) {
  if (!obj || typeof obj !== 'object') return
  for (const [k, v] of Object.entries(obj)) {
    if (
      typeof v === 'string' &&
      (k === 'logoUrl' || k === 'logoURI' || (k === 'url' && path.includes('logo')))
    ) {
      if (!v.includes('/') && !v.includes('.') && v.length <= 8) {
        hits.push({ path: path.concat(k).join('.'), v, symbol: obj.symbol, address: obj.address })
      }
    } else if (v && typeof v === 'object') {
      walk(v, path.concat(k), hits)
    }
  }
}
const hits = []
walk(tokens, [], hits)
console.log('bare-ish logo fields', hits.slice(0, 30), 'total', hits.length)
