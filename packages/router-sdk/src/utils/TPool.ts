import { Pool as V4Pool } from '@uniswap/v4-sdk'
import { Pair } from '@laotl5342/v2-sdk'
import { Pool as V3Pool } from '@laotl5342/v3-sdk'

export type TPool = Pair | V3Pool | V4Pool
