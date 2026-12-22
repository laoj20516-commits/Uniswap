import { loadFixture as hardhatLoadFixture } from '@nomicfoundation/hardhat-network-helpers'
import { network } from 'hardhat'

/**
 * Hardhat `loadFixture` first execution starts from the current tip. Prior files that
 * deploy outside fixtures (e.g. Base64) or other fixtures advance CREATE nonces →
 * address-dependent gas drift (NFTDescriptor SVG, WETH paths).
 *
 * Reset to genesis before each *new* fixture's first run. Mocha runs files
 * sequentially and each file typically owns one fixture, so invalidating other
 * files' snapshots is acceptable. Nested multi-fixture files that interleave
 * restores after a reset are not used in this package.
 */
const fixturesStartedFromGenesis = new Set<object>()

export async function loadFixture<T>(fixture: () => Promise<T>): Promise<T> {
  if (!fixturesStartedFromGenesis.has(fixture)) {
    await network.provider.request({ method: 'hardhat_reset', params: [] })
    fixturesStartedFromGenesis.clear()
    fixturesStartedFromGenesis.add(fixture)
  }
  return hardhatLoadFixture(fixture)
}
