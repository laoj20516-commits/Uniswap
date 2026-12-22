import {
  POSITION_FETCH_CONCURRENCY,
  getPositionQueryChainIds,
  normalizeNpmMulticallReturnEntry,
  runWithConcurrency,
} from 'lib/positions/v3NpmMulticall'
import { NONFUNGIBLE_POSITION_MANAGER_ADDRESSES } from '@uniswap/sdk-core'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

describe('getPositionQueryChainIds', () => {
  it('should keep only chains with a V3 NonfungiblePositionManager address', () => {
    const input = [
      UniverseChainId.Mainnet,
      UniverseChainId.Base,
      999_999 as UniverseChainId,
    ]
    const result = getPositionQueryChainIds(input)

    expect(result).toContain(UniverseChainId.Mainnet)
    expect(result).toContain(UniverseChainId.Base)
    expect(result).not.toContain(999_999)
    expect(result.every((id) => NONFUNGIBLE_POSITION_MANAGER_ADDRESSES[id] != null)).toBe(true)
  })

  it('should return an empty array when no chains are passed', () => {
    expect(getPositionQueryChainIds([])).toEqual([])
  })
})

describe('normalizeNpmMulticallReturnEntry', () => {
  it('should unwrap a single-element bytes array wrapper', () => {
    expect(normalizeNpmMulticallReturnEntry(['0x01'])).toBe('0x01')
  })

  it('should return a hex string unchanged', () => {
    expect(normalizeNpmMulticallReturnEntry('0x02')).toBe('0x02')
  })
})

describe('runWithConcurrency', () => {
  it('should preserve result order and cap concurrent workers', async () => {
    const items = [0, 1, 2, 3, 4, 5, 6, 7]
    let inFlight = 0
    let maxInFlight = 0

    const results = await runWithConcurrency(items, 3, async (item) => {
      inFlight += 1
      maxInFlight = Math.max(maxInFlight, inFlight)
      await new Promise((resolve) => setTimeout(resolve, 5))
      inFlight -= 1
      return item * 2
    })

    expect(results).toEqual([0, 2, 4, 6, 8, 10, 12, 14])
    expect(maxInFlight).toBeLessThanOrEqual(3)
    expect(maxInFlight).toBeGreaterThan(1)
  })

  it('should return an empty array for empty input', async () => {
    await expect(runWithConcurrency([], POSITION_FETCH_CONCURRENCY, async () => 1)).resolves.toEqual([])
  })
})
