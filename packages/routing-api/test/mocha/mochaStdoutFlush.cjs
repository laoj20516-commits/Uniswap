'use strict'

/**
 * After all Mocha suites, write a trailing newline and wait for stdout to drain.
 * Reduces garbled lines when the IDE injects task footers while Bunyan/Mocha still owns the cursor.
 */
exports.mochaHooks = {
  afterAll() {
    return new Promise((resolve) => {
      try {
        if (process.stdout.writable && !process.stdout.writableEnded) {
          process.stdout.write('\n', () => resolve())
        } else {
          resolve()
        }
      } catch {
        resolve()
      }
    })
  },
}
