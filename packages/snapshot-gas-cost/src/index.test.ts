import { use } from 'chai'
import { jestSnapshotPlugin } from 'mocha-chai-jest-snapshot'
import snapshotGasCost from './index'

use(jestSnapshotPlugin())

describe('#snapshotGasCost', () => {
  it('works for a Promise<number>', async () => {
    await snapshotGasCost(Promise.resolve(100))
  })

  it('works for a number', async () => {
    await snapshotGasCost(100)
  })

  it('works for a bigint', async () => {
    await snapshotGasCost(100n)
  })
})
