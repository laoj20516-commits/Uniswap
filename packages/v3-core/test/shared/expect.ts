import { expect, use } from 'chai'
import { jestSnapshotPlugin } from 'mocha-chai-jest-snapshot'

use(jestSnapshotPlugin({ updateSnapshot: process.env.UPDATE_SNAPSHOT === '1' }))

export { expect }
