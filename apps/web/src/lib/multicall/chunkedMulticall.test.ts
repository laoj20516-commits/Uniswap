import { chunkedMulticall } from 'lib/multicall/chunkedMulticall'
import { INTERNAL_JSON_RPC_ERROR_CODE } from 'constants/misc'

describe('chunkedMulticall', () => {
  const call = { target: '0x0', callData: '0x', gasLimit: 1_000_000 }

  it('returns empty array for no calls', async () => {
    const multicall = { callStatic: { multicall: jest.fn() } }
    await expect(chunkedMulticall(multicall as never, [])).resolves.toEqual([])
    expect(multicall.callStatic.multicall).not.toHaveBeenCalled()
  })

  it('returns data from a successful multicall', async () => {
    const returnData = [{ success: true, returnData: '0x01' }]
    const multicall = {
      callStatic: {
        multicall: jest.fn().mockResolvedValue({ returnData }),
      },
    }
    await expect(chunkedMulticall(multicall as never, [call])).resolves.toEqual(returnData)
  })

  it('splits the batch when RPC reports out-of-gas', async () => {
    const gasError = Object.assign(new Error('execution ran out of gas'), {
      code: INTERNAL_JSON_RPC_ERROR_CODE,
    })
    const multicall = {
      callStatic: {
        multicall: jest
          .fn()
          .mockRejectedValueOnce(gasError)
          .mockResolvedValueOnce({ returnData: [{ success: true, returnData: '0xa' }] })
          .mockResolvedValueOnce({ returnData: [{ success: true, returnData: '0xb' }] }),
      },
    }
    const result = await chunkedMulticall(multicall as never, [call, call])
    expect(multicall.callStatic.multicall).toHaveBeenCalledTimes(3)
    expect(result).toEqual([
      { success: true, returnData: '0xa' },
      { success: true, returnData: '0xb' },
    ])
  })
})
