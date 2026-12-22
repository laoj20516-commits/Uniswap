import { expect, use } from 'chai'
import { jestSnapshotPlugin } from 'mocha-chai-jest-snapshot'

// Plugin accepts updateSnapshot at runtime; bundled typings only list Jest ProjectConfig fields.
use(
  jestSnapshotPlugin({
    updateSnapshot: process.env.UPDATE_SNAPSHOT === '1',
  } as Parameters<typeof jestSnapshotPlugin>[0]),
)

export { expect }
