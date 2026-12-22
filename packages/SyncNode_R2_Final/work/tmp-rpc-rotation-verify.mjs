import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { parse } from 'dotenv'

const OLD = new Set(['72436d5d8edd', 'a7cf4e1f3cd1'])
const VARS = ['SEPOLIA_RPC_URL', 'GOVERNANCE_RPC_URL', 'SEPOLIA_INFURA_RPC_URL', 'RPC_FALLBACK_URLS', 'RPC_LOGS_URLS']
const fp = (text) => createHash('sha256').update(text).digest('hex').slice(0, 12)
const keysIn = (text) => [...new Set(text.match(/\b[0-9a-fA-F]{32}\b/g) ?? [])]
const hits = (text) => keysIn(text).flatMap((key) => [fp(key), fp(key.toLowerCase())]).filter((f) => OLD.has(f))

const envPath = '.env'
const raw = readFileSync(envPath, 'utf8')
const env = parse(raw)
console.log(JSON.stringify({ check: 'env-file', modified: statSync(envPath).mtime.toISOString(), oldFingerprintHitsInWholeFile: [...new Set(hits(raw))] }))

const others = ['../../.env', '../../.env.local', '../../.env.defaults', '.env.local', '.env.example', '.env.sepolia']
for (const file of others) {
  if (!existsSync(file)) continue
  console.log(JSON.stringify({ check: 'other-env-file', file, oldFingerprintHits: [...new Set(hits(readFileSync(file, 'utf8')))] }))
}

for (const name of VARS) {
  const shellValue = process.env[name]
  console.log(JSON.stringify({ check: 'shell-override', name, setInShell: shellValue !== undefined }))
}

async function rpc(url, method, params = []) {
  const started = Date.now()
  const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(15000) })
  const body = await response.json().catch(() => null)
  return { http: response.status, ms: Date.now() - started, result: body?.result, error: body?.error?.code ?? null }
}

for (const name of VARS) {
  const value = env[name]
  if (value === undefined || value.trim() === '') {
    console.log(JSON.stringify({ check: 'rpc', name, present: false }))
    continue
  }
  const urls = value.split(',').map((part) => part.trim()).filter(Boolean)
  for (const [index, url] of urls.entries()) {
    const keys = keysIn(url)
    const out = { check: 'rpc', name, index, infura: /infura\.io/i.test(url), fingerprints: keys.map(fp), oldFingerprint: keys.some((key) => OLD.has(fp(key)) || OLD.has(fp(key.toLowerCase()))) }
    try {
      const chain = await rpc(url, 'eth_chainId')
      out.chainId = chain.result === undefined ? null : Number.parseInt(chain.result, 16)
      out.http = chain.http
      out.rpcError = chain.error
      out.ms = chain.ms
      const head = await rpc(url, 'eth_getBlockByNumber', ['finalized', false])
      out.finalizedBlock = head.result?.number === undefined ? null : Number.parseInt(head.result.number, 16)
      if (name === 'RPC_LOGS_URLS' && out.finalizedBlock !== null) {
        const from = `0x${(out.finalizedBlock - 10).toString(16)}`
        const logs = await rpc(url, 'eth_getLogs', [{ fromBlock: from, toBlock: head.result.number, address: '0x000000000022D473030F116dDEE9F6B43aC78BA3' }])
        out.getLogs = Array.isArray(logs.result) ? `ok:${logs.result.length}` : `error:${logs.error ?? logs.http}`
      }
    } catch (error) {
      out.failure = error instanceof Error ? error.name : 'unknown'
    }
    console.log(JSON.stringify(out))
  }
}
