/**
 * One-shot check: GraphQL HTTP POST on backend and (optionally) via CRA dev proxy.
 * Run: yarn graphql:dev-smoke
 *
 * If 4000 fails → start backend (e.g. yarn dev or backend only).
 * If 3000 fails but 4000 OK → start apps/web dev server (craco) so setupProxy forwards.
 */
const query = JSON.stringify({ query: '{ __typename }' })

async function postJson(url) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: query,
    signal: AbortSignal.timeout(8000),
  })
  const text = await res.text()
  return { ok: res.ok, status: res.status, text: text.slice(0, 200) }
}

function fail(msg) {
  console.error(msg)
  process.exit(1)
}

const backendPort = Number(process.env.BACKEND_PORT) || 4000
const webPort = Number(process.env.PORT) || 3000
const backendUrl = `http://127.0.0.1:${backendPort}/v1/graphql`
const proxyUrl = `http://127.0.0.1:${webPort}/v1/graphql`

async function main() {
  console.log(`POST ${backendUrl} …`)
  try {
    const b = await postJson(backendUrl)
    if (!b.ok) {
      fail(`backend: HTTP ${b.status} body=${b.text}`)
    }
    console.log(`backend: OK (${b.status})`)
  } catch (e) {
    fail(`backend: unreachable (${e?.message ?? e}). Is backend listening on ${backendPort}?`)
  }

  console.log(`POST ${proxyUrl} …`)
  try {
    const p = await postJson(proxyUrl)
    if (!p.ok) {
      fail(
        `dev proxy: HTTP ${p.status} body=${p.text}. Backend is up; check web dev server + setupProxy (yarn web start / yarn dev).`,
      )
    }
    console.log(`dev proxy: OK (${p.status})`)
  } catch (e) {
    fail(
      `dev proxy: unreachable (${e?.message ?? e}). Backend is up; start web on PORT=${webPort} or ignore if you only need API.`,
    )
  }

  console.log('graphql:dev-smoke: all checks passed')
}

main()
