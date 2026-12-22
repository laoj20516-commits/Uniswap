import { describe, expect, it } from '@jest/globals'
import { readSyncNodeLevel3DirectConfig } from './syncNodeLevel3DirectConfig.js'

describe('readSyncNodeLevel3DirectConfig', () => {
  it('should be disabled unless SYNCNODE_LEVEL3_DIRECT_ENABLED is exactly true', () => {
    expect(readSyncNodeLevel3DirectConfig({})).toEqual({ enabled: false })
    expect(readSyncNodeLevel3DirectConfig({ SYNCNODE_LEVEL3_DIRECT_ENABLED: 'false' })).toEqual({ enabled: false })
    expect(readSyncNodeLevel3DirectConfig({ SYNCNODE_LEVEL3_DIRECT_ENABLED: 'yes' })).toEqual({ enabled: false })
    expect(readSyncNodeLevel3DirectConfig({ SYNCNODE_LEVEL3_DIRECT_ENABLED: 'TRUE' })).toEqual({ enabled: false })
  })

  it('should enable with default limits when switched on', () => {
    expect(readSyncNodeLevel3DirectConfig({ SYNCNODE_LEVEL3_DIRECT_ENABLED: 'true' })).toEqual({
      enabled: true,
      limits: { windowMs: 3_600_000, perIp: 30, perController: 5, global: 200 },
    })
  })

  it('should read explicit limits and stay disabled when any limit is malformed', () => {
    expect(
      readSyncNodeLevel3DirectConfig({
        SYNCNODE_LEVEL3_DIRECT_ENABLED: 'true',
        SYNCNODE_LEVEL3_DIRECT_WINDOW_MS: '60000',
        SYNCNODE_LEVEL3_DIRECT_LIMIT_PER_IP: '7',
        SYNCNODE_LEVEL3_DIRECT_LIMIT_PER_CONTROLLER: '2',
        SYNCNODE_LEVEL3_DIRECT_LIMIT_GLOBAL: '9',
      }),
    ).toEqual({ enabled: true, limits: { windowMs: 60_000, perIp: 7, perController: 2, global: 9 } })
    for (const bad of ['0', '-1', '1.5', 'abc']) {
      expect(
        readSyncNodeLevel3DirectConfig({ SYNCNODE_LEVEL3_DIRECT_ENABLED: 'true', SYNCNODE_LEVEL3_DIRECT_LIMIT_GLOBAL: bad }),
      ).toEqual({ enabled: false })
    }
  })
})
