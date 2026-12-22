import { expect, use } from 'chai'
import { jestSnapshotPlugin } from 'mocha-chai-jest-snapshot'

/** Solidity matchers come from `@nomicfoundation/hardhat-toolbox` (not `ethereum-waffle`, which conflicts). */
use(jestSnapshotPlugin())

export { expect }
