import { Writable } from 'stream'
import { default as bunyan } from 'bunyan'

/**
 * Discards all log records (no stdout/stderr) so heavy RPC unit tests do not interleave JSON lines
 * with IDE terminal banners (e.g. "Terminal will be reused..."), which can corrupt the last line.
 *
 * Verbose JSON logs: `ROUTING_API_MOCHA_RPC_LOGS=1 yarn test:unit` (or same env when running mocha via run-mocha-with-tsx).
 */
class NullWritable extends Writable {
  _write(_chunk: Buffer, _encoding: BufferEncoding, callback: (error?: Error | null) => void): void {
    callback()
  }
}

const verboseRpcLogs = (): boolean => {
  const v = process.env.ROUTING_API_MOCHA_RPC_LOGS
  return v === '1' || v === 'true' || v === 'yes'
}

export function createRpcMochaBunyanLogger(name: string): bunyan {
  if (verboseRpcLogs()) {
    return bunyan.createLogger({
      name,
      serializers: bunyan.stdSerializers,
      level: bunyan.DEBUG,
      streams: [{ level: bunyan.DEBUG, stream: process.stdout }],
    })
  }
  return bunyan.createLogger({
    name,
    serializers: bunyan.stdSerializers,
    level: bunyan.TRACE,
    streams: [{ level: bunyan.TRACE, stream: new NullWritable() }],
  })
}
