import http from 'http'
import https from 'https'
import {
  Agent as UndiciAgent,
  getGlobalDispatcher,
  setGlobalDispatcher,
  type Dispatcher,
} from 'undici'

let configured = false
/** Agents installed by {@link disableNodeHttpGlobalAgentKeepAlive} (`keepAlive: false`). */
let installedHttpAgent: http.Agent | undefined
let installedHttpsAgent: https.Agent | undefined

/**
 * Install undici's process-wide dispatcher with zero keep-alive so Node `fetch` does not
 * retain pooled sockets (same class of leak as `http.globalAgent.keepAlive === true`).
 *
 * Official Node + undici contract ({@link https://nodejs.org/docs/latest-v22.x/api/globals.html#custom-dispatcher}):
 * {@link setGlobalDispatcher} with an {@link UndiciAgent} affects both the `undici` package and
 * Node's built-in `fetch`. Do **not** rebind `globalThis.fetch` — that is not the supported
 * integration path (and fights DOM vs undici `Request`/`Response` typings).
 *
 * Do **not** {@link Dispatcher.close} / {@link Dispatcher.destroy} this dispatcher between tests —
 * closing then reusing `fetch` leaves half-torn-down pools that keep Jest workers alive
 * ("failed to exit gracefully"). Destroy only the *previous* dispatcher at install time.
 *
 * **Bundle boundary:** this module is Node/Jest only (`*.node.ts`). Web/RN use platform no-ops so
 * webpack/metro never resolve `http` / `https` / `undici`.
 */
function installUndiciShortLivedGlobalDispatcher(): void {
  const agent = new UndiciAgent({
    keepAliveTimeout: 0,
    keepAliveMaxTimeout: 0,
    pipelining: 0,
  })

  let previous: Dispatcher
  try {
    previous = getGlobalDispatcher()
  } catch {
    setGlobalDispatcher(agent)
    return
  }

  setGlobalDispatcher(agent)

  if (previous !== agent) {
    previous.destroy(() => {
      // Prior keep-alive pool torn down.
    })
  }
}

/**
 * ethers v5 `@ethersproject/web` `getUrl` always uses Node's `http`/`https` **global** agents
 * (no `agent` option). On Node 19+/22 those agents default to `keepAlive: true`, so every
 * `StaticJsonRpcProvider` request leaves pooled sockets open — Jest workers then
 * "failed to exit gracefully", and short-lived Node processes leak FDs.
 *
 * Production contract (call once per process):
 * 1. Replace {@link http.globalAgent} / {@link https.globalAgent} with
 *    `new http.Agent({ keepAlive: false })` / `new https.Agent({ keepAlive: false })`
 * 2. {@link setGlobalDispatcher} a zero keep-alive {@link UndiciAgent}
 */
export function disableNodeHttpGlobalAgentKeepAlive(): void {
  if (configured) {
    return
  }
  if (typeof process === 'undefined' || !process.versions?.node) {
    return
  }
  configured = true

  const previousHttp = http.globalAgent
  const previousHttps = https.globalAgent
  installedHttpAgent = new http.Agent({ keepAlive: false })
  installedHttpsAgent = new https.Agent({ keepAlive: false })
  http.globalAgent = installedHttpAgent
  https.globalAgent = installedHttpsAgent
  previousHttp.destroy()
  previousHttps.destroy()

  installUndiciShortLivedGlobalDispatcher()
}

/**
 * @returns Whether the process globals still point at the agents installed with
 * {@link http.AgentOptions.keepAlive} `false` by {@link disableNodeHttpGlobalAgentKeepAlive}.
 */
export function isNodeHttpGlobalAgentKeepAliveDisabled(): boolean {
  if (typeof process === 'undefined' || !process.versions?.node) {
    return true
  }
  return (
    installedHttpAgent !== undefined &&
    installedHttpsAgent !== undefined &&
    http.globalAgent === installedHttpAgent &&
    https.globalAgent === installedHttpsAgent
  )
}
