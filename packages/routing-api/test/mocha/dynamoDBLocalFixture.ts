import AWS, { DynamoDB } from 'aws-sdk'
import { ChildProcess } from 'child_process'
import DDBLocal from 'dynamodb-local'
import net from 'net'
import { deleteAllTables } from './dbSetup'

// DynamoDB Local spawns `java` without a shell — ensure java.exe is on PATH (Windows).
require('./ensureJavaOnPath.cjs')
// Truncated JAR otherwise permanently skips reinstall (dynamodb-local only checks existence).
require('./ensureDynamoDbLocal.cjs')

process.env.AWS_ACCESS_KEY_ID = 'myaccesskey'
process.env.AWS_SECRET_ACCESS_KEY = 'mysecretkey'

/** Default 8001 to avoid conflict with local Graph Node / subgraph on 8000 (see repo .env.defaults). */
const dbPort = Number(process.env.DYNAMODB_LOCAL_PORT || 8001)

let dbInstance: ChildProcess | undefined
;(global as any)['__DYNAMODB_LOCAL__'] = true

function waitForPort(port: number, host = '127.0.0.1', timeoutMs = 60000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  return new Promise((resolve, reject) => {
    const tryOnce = () => {
      const socket = net.createConnection({ port, host }, () => {
        socket.end()
        resolve()
      })
      socket.on('error', () => {
        socket.destroy()
        if (Date.now() >= deadline) {
          reject(new Error(`Timeout waiting for DynamoDB Local at http://${host}:${port}`))
        } else {
          setTimeout(tryOnce, 150)
        }
      })
    }
    tryOnce()
  })
}

export const mochaGlobalSetup = async () => {
  try {
    console.log('Starting DynamoDB')
    dbInstance = await DDBLocal.launch(dbPort, null)
    console.log('Started DynamoDB')

    await waitForPort(dbPort)

    const ddb = new DynamoDB({
      endpoint: `http://127.0.0.1:${dbPort}`,
      sslEnabled: false,
      region: 'local',
    })

    dbConnectionSetup()

    exportDDBInstance(ddb)

    await deleteAllTables()
  } catch (e) {
    console.log('Error instantiating DynamoDB', e)
    throw e
  }
}

// Overrides the default config to use the local instance of DynamoDB in tests
export const dbConnectionSetup = () => {
  const config: any = AWS.config

  const dynamoLocalPort = Number(process.env.DYNAMODB_LOCAL_PORT || 8001)
  config.endpoint = `http://127.0.0.1:${dynamoLocalPort}`
  config.sslEnabled = false
  config.region = 'local'
}

const exportDDBInstance = (ddb: DynamoDB) => {
  ;(global as any)['__DYNAMODB_CLIENT__'] = ddb
}

export const mochaGlobalTeardown = async () => {
  console.log('Stopping DynamoDB')
  if (dbInstance !== undefined) {
    await DDBLocal.stopChild(dbInstance)
  }
  console.log('Stopped DynamoDB')
}
