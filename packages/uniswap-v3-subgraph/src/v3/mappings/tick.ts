import { BigDecimal, BigInt, Bytes } from '@graphprotocol/graph-ts'

import { Tick } from '../../../generated/schema'
import { Mint as MintEvent } from '../../../generated/templates/Pool/Pool'
import { ONE_BD, ZERO_BI } from '../../common/constants'
import { fastExponentiation, safeDiv } from '../../common/utils'

// @ts-ignore - i32 is an AssemblyScript type, not TypeScript
export function createTick(tickId: string, tickIdx: i32, poolId: Bytes, event: MintEvent): Tick {
  const tick = new Tick(tickId)
  // @ts-ignore - i32 is an AssemblyScript type, not TypeScript
  tick.tickIdx = BigInt.fromI32(tickIdx)
  tick.pool = poolId
  tick.poolAddress = poolId

  tick.createdAtTimestamp = event.block.timestamp
  tick.createdAtBlockNumber = event.block.number
  tick.liquidityGross = ZERO_BI
  tick.liquidityNet = ZERO_BI

  tick.price0 = ONE_BD
  tick.price1 = ONE_BD

  // 1.0001^tick is token1/token0.
  // @ts-ignore - i32 to number conversion for AssemblyScript
  const price0 = fastExponentiation(BigDecimal.fromString('1.0001'), tickIdx as number)
  tick.price0 = price0
  tick.price1 = safeDiv(ONE_BD, price0)

  return tick
}
