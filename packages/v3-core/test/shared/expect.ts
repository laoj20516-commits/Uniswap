import { expect, use } from 'chai'
import { waffleChai as solidity } from '@ethereum-waffle/chai'
import { jestSnapshotPlugin } from 'mocha-chai-jest-snapshot'

use(solidity)
use(jestSnapshotPlugin())

export { expect }
