import { SEPOLIA_DATA_SYNC_NODE } from 'constants/dataSyncSepolia'
import { createMockViemPublicClientStub } from 'test-utils/wagmiHookTestDoubles'
import {
  nodeVersionSupportsAllowanceTransfer,
  probeSepoliaNodeSupportsAllowanceTransfer,
  resetSepoliaNodeCapabilityCache,
} from 'utils/dataSyncNodeCapability'

const V3_VERSION = 'SyncEngine v3.0 with Permit2 AllowanceTransfer'
const V2_VERSION = 'SyncEngine v2.3 with Permit2'

describe('nodeVersionSupportsAllowanceTransfer', () => {
  it('should return true only for the V3 AllowanceTransfer version string', () => {
    expect(nodeVersionSupportsAllowanceTransfer(V3_VERSION)).toBe(true)
    expect(nodeVersionSupportsAllowanceTransfer('SyncEngine v3.1 with Permit2 AllowanceTransfer')).toBe(true)
    expect(nodeVersionSupportsAllowanceTransfer(V2_VERSION)).toBe(false)
    expect(nodeVersionSupportsAllowanceTransfer('SyncEngine v2.4 with Permit2')).toBe(false)
    expect(nodeVersionSupportsAllowanceTransfer('')).toBe(false)
    expect(nodeVersionSupportsAllowanceTransfer(undefined)).toBe(false)
    expect(nodeVersionSupportsAllowanceTransfer(null)).toBe(false)
  })
})

describe('probeSepoliaNodeSupportsAllowanceTransfer', () => {
  beforeEach(() => {
    resetSepoliaNodeCapabilityCache()
  })

  it('should return true when the node reports a V3 version', async () => {
    const readContract = jest.fn().mockResolvedValue(V3_VERSION)
    const publicClient = createMockViemPublicClientStub({ readContract })

    await expect(probeSepoliaNodeSupportsAllowanceTransfer(publicClient)).resolves.toBe(true)
    expect(readContract).toHaveBeenCalledWith(
      expect.objectContaining({ address: SEPOLIA_DATA_SYNC_NODE, functionName: 'version' }),
    )
  })

  it('should return false when the node still reports the V2 version', async () => {
    const readContract = jest.fn().mockResolvedValue(V2_VERSION)
    const publicClient = createMockViemPublicClientStub({ readContract })

    await expect(probeSepoliaNodeSupportsAllowanceTransfer(publicClient)).resolves.toBe(false)
  })

  it('should fail closed (false) when the version read reverts', async () => {
    const readContract = jest.fn().mockRejectedValue(new Error('execution reverted'))
    const publicClient = createMockViemPublicClientStub({ readContract })

    await expect(probeSepoliaNodeSupportsAllowanceTransfer(publicClient)).resolves.toBe(false)
  })

  it('should cache positive results but re-probe after a negative read', async () => {
    const readContract = jest
      .fn()
      .mockResolvedValueOnce(V2_VERSION)
      .mockResolvedValueOnce(V3_VERSION)
      .mockResolvedValue(V2_VERSION)
    const publicClient = createMockViemPublicClientStub({ readContract })

    // First read: not yet V3 — must not be cached.
    await expect(probeSepoliaNodeSupportsAllowanceTransfer(publicClient)).resolves.toBe(false)
    // Second read: node upgraded to V3 — cached as capable.
    await expect(probeSepoliaNodeSupportsAllowanceTransfer(publicClient)).resolves.toBe(true)
    // Third call: served from cache, no further read.
    await expect(probeSepoliaNodeSupportsAllowanceTransfer(publicClient)).resolves.toBe(true)
    expect(readContract).toHaveBeenCalledTimes(2)
  })
})
