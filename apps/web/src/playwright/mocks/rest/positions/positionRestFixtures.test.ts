import { Position } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import listPositionsOpenFixture from 'cypress/fixtures/mini-portfolio/list_positions_open.json'
import getPositionFixture from 'playwright/mocks/rest/positions/get_position.json'

function v4PoolPosition(position: Record<string, unknown>): Record<string, unknown> | undefined {
  const v4 = position.v4Position as { poolPosition?: Record<string, unknown> } | undefined
  return v4?.poolPosition
}

describe('position REST fixtures (upstream @uniswap/client-pools proto)', () => {
  it('get_position round-trips through Position.fromJson', () => {
    const position = Position.fromJson(getPositionFixture.position)
    expect(position.position.case).toBe('v4Position')
    expect(position.protocolVersion).toBeDefined()
    expect(position.status).toBeDefined()
  })

  it('list_positions_open round-trips each entry through Position.fromJson', () => {
    for (const raw of listPositionsOpenFixture.positions) {
      const position = Position.fromJson(raw)
      expect(position.position.case).toBe('v4Position')
    }
  })

  it('keeps list_positions_open aligned with get_position (Playwright stub parity)', () => {
    expect(listPositionsOpenFixture.positions[0]).toEqual(getPositionFixture.position)
  })

  it('keeps ListPositions and GetPosition stubs aligned on tokenId and poolId', () => {
    const fromGet = v4PoolPosition(getPositionFixture.position as Record<string, unknown>)
    const fromList = v4PoolPosition(
      listPositionsOpenFixture.positions[0] as Record<string, unknown>,
    )
    expect(fromGet).toBeDefined()
    expect(fromList).toBeDefined()
    expect(fromList?.tokenId).toBe(fromGet?.tokenId)
    expect(fromList?.poolId).toBe(fromGet?.poolId)
    expect(fromList?.owner).toBe(fromGet?.owner)
  })
})
