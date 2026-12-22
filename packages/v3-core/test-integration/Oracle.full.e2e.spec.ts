/* eslint-disable no-console -- long-running suite logs growth progress */
/**
 * Max-cardinality oracle suite: grows to 65535 observations and runs observe/gas checks.
 * Not included in default `hardhat test` (only `./test/**`); run:
 *   yarn test:oracle-full
 */
import type { BigNumberish } from 'ethers'
import { ethers } from 'hardhat'
import { loadFixture } from '@nomicfoundation/hardhat-network-helpers'
import { OracleTest } from '../typechain/test/OracleTest'
import { expect } from '../test/shared/expect'
import snapshotGasCost from '../test/shared/snapshotGasCost'
import { TEST_POOL_START_TIME } from '../test/shared/fixtures'

describe('Oracle — full oracle (max cardinality)', function () {
  this.timeout(1_200_000)

  const oracleFixture = async () => {
    const oracleTestFactory = await ethers.getContractFactory('OracleTest')
    return (await oracleTestFactory.deploy()) as OracleTest
  }

  let oracle: OracleTest

  const BATCH_SIZE = 300

  const STARTING_TIME = TEST_POOL_START_TIME

  const maxedOutOracleFixture = async () => {
    const o = await oracleFixture()
    await o.initialize({ liquidity: 0, tick: 0, time: STARTING_TIME })
    let cardinalityNext = await o.cardinalityNext()
    while (cardinalityNext < 65535) {
      const growTo = Math.min(65535, cardinalityNext + BATCH_SIZE)
      console.log('growing from', cardinalityNext.toString(), 'to', growTo)
      await o.grow(growTo)
      cardinalityNext = growTo
    }

    for (let i = 0; i < 65535; i += BATCH_SIZE) {
      console.log('batch update starting at', i)
      const batch = Array(BATCH_SIZE)
        .fill(null)
        .map((_, j) => ({
          advanceTimeBy: 13,
          tick: -i - j,
          liquidity: i + j,
        }))
      await o.batchUpdate(batch)
    }

    return o
  }

  beforeEach('create a full oracle', async () => {
    oracle = await loadFixture(maxedOutOracleFixture)
  })

  it('has max cardinality next', async () => {
    expect(await oracle.cardinalityNext()).to.eq(65535)
  })

  it('has max cardinality', async () => {
    expect(await oracle.cardinality()).to.eq(65535)
  })

  it('index wrapped around', async () => {
    expect(await oracle.index()).to.eq(165)
  })

  async function checkObserve(
    secondsAgo: number,
    expected?: { tickCumulative: BigNumberish; secondsPerLiquidityCumulativeX128: BigNumberish }
  ) {
    const { tickCumulatives, secondsPerLiquidityCumulativeX128s } = await oracle.observe([secondsAgo])
    const check = {
      tickCumulative: tickCumulatives[0].toString(),
      secondsPerLiquidityCumulativeX128: secondsPerLiquidityCumulativeX128s[0].toString(),
    }
    if (typeof expected === 'undefined') {
      expect(check).to.matchSnapshot()
    } else {
      expect(check).to.deep.eq({
        tickCumulative: expected.tickCumulative.toString(),
        secondsPerLiquidityCumulativeX128: expected.secondsPerLiquidityCumulativeX128.toString(),
      })
    }
  }

  it('can observe into the ordered portion with exact seconds ago', async () => {
    await checkObserve(100 * 13, {
      secondsPerLiquidityCumulativeX128: '60465049086512033878831623038233202591033',
      tickCumulative: '-27970560813',
    })
  })

  it('can observe into the ordered portion with unexact seconds ago', async () => {
    await checkObserve(100 * 13 + 5, {
      secondsPerLiquidityCumulativeX128: '60465023149565257990964350912969670793706',
      tickCumulative: '-27970232823',
    })
  })

  it('can observe at exactly the latest observation', async () => {
    await checkObserve(0, {
      secondsPerLiquidityCumulativeX128: '60471787506468701386237800669810720099776',
      tickCumulative: '-28055903863',
    })
  })

  it('can observe at exactly the latest observation after some time passes', async () => {
    await oracle.advanceTime(5)
    await checkObserve(5, {
      secondsPerLiquidityCumulativeX128: '60471787506468701386237800669810720099776',
      tickCumulative: '-28055903863',
    })
  })

  it('can observe after the latest observation counterfactual', async () => {
    await oracle.advanceTime(5)
    await checkObserve(3, {
      secondsPerLiquidityCumulativeX128: '60471797865298117996489508104462919730461',
      tickCumulative: '-28056035261',
    })
  })

  it('can observe into the unordered portion of array at exact seconds ago of observation', async () => {
    await checkObserve(200 * 13, {
      secondsPerLiquidityCumulativeX128: '60458300386499273141628780395875293027404',
      tickCumulative: '-27885347763',
    })
  })

  it('can observe into the unordered portion of array at seconds ago between observations', async () => {
    await checkObserve(200 * 13 + 5, {
      secondsPerLiquidityCumulativeX128: '60458274409952896081377821330361274907140',
      tickCumulative: '-27885020273',
    })
  })

  it('can observe the oldest observation 13*65534 seconds ago', async () => {
    await checkObserve(13 * 65534, {
      secondsPerLiquidityCumulativeX128: '33974356747348039873972993881117400879779',
      tickCumulative: '-175890',
    })
  })

  it('can observe the oldest observation 13*65534 + 5 seconds ago if time has elapsed', async () => {
    await oracle.advanceTime(5)
    await checkObserve(13 * 65534 + 5, {
      secondsPerLiquidityCumulativeX128: '33974356747348039873972993881117400879779',
      tickCumulative: '-175890',
    })
  })

  it('gas cost of observe(0)', async () => {
    await snapshotGasCost(oracle.getGasCostOfObserve([0]))
  })
  it('gas cost of observe(200 * 13)', async () => {
    await snapshotGasCost(oracle.getGasCostOfObserve([200 + 13]))
  })
  it('gas cost of observe(200 * 13 + 5)', async () => {
    await snapshotGasCost(oracle.getGasCostOfObserve([200 + 13 + 5]))
  })
  it('gas cost of observe(0) after 5 seconds', async () => {
    await oracle.advanceTime(5)
    await snapshotGasCost(oracle.getGasCostOfObserve([0]))
  })
  it('gas cost of observe(5) after 5 seconds', async () => {
    await oracle.advanceTime(5)
    await snapshotGasCost(oracle.getGasCostOfObserve([5]))
  })
  it('gas cost of observe(oldest)', async () => {
    await snapshotGasCost(oracle.getGasCostOfObserve([65534 * 13]))
  })
  it('gas cost of observe(oldest) after 5 seconds', async () => {
    await oracle.advanceTime(5)
    await snapshotGasCost(oracle.getGasCostOfObserve([65534 * 13 + 5]))
  })
})
