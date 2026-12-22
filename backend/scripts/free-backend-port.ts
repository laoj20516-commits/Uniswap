/**
 * CLI entry for yarn dev (before nodemon). Same logic as index.ts pre-listen hook.
 */
import '../src/config/env.js'
import '../src/config/loadEnvWithTier.js'
import {
  freeStaleNodeListeningPort,
  resolveBackendListenPort,
} from '../src/utils/freeListeningPort.js'

const port = resolveBackendListenPort()
const result = await freeStaleNodeListeningPort(port)
if (result.killedPids.length > 0) {
  // eslint-disable-next-line no-console
  console.log(
    `[free-backend-port] Freed port ${port} (stopped pids: ${result.killedPids.join(', ')})`,
  )
}
