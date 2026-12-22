import type { JsonFragment } from '@ethersproject/abi'
import { describe, expect, it } from '@jest/globals'
import { Interface } from '@laotl5342/ethers-lib-utils'
import WETH9Artifact from '@laotl5342/v3-periphery/test/contracts/WETH9.json'
import { BigNumber } from 'ethers'
import UniversalRouterArtifact from '../artifacts/contracts/UniversalRouter.sol/UniversalRouter.json'
import {
  dedupeAbiFragments,
  encodeUniversalRouterExecute,
  encodeWeth9Deposit,
  encodeWeth9Withdraw,
  parseUniversalRouterRevertError,
  UNIVERSAL_ROUTER_CONTRACT_ABI,
  UNIVERSAL_ROUTER_EXECUTE_ABI,
  UNIVERSAL_ROUTER_INTERFACE,
} from './contractEncoding.js'

const UNIVERSAL_ROUTER_EXECUTE_INTERFACE = new Interface(UNIVERSAL_ROUTER_EXECUTE_ABI as JsonFragment[])

const WETH9_INTERFACE = new Interface(WETH9Artifact.abi as JsonFragment[])

describe('contractEncoding', () => {
  it('encodeUniversalRouterExecute matches IUniversalRouter artefact selector', () => {
    const data = encodeUniversalRouterExecute('0x0b', ['0x'], BigNumber.from(999))
    expect(data.startsWith('0x')).toBe(true)
    expect(data.slice(0, 10)).toBe(UNIVERSAL_ROUTER_EXECUTE_INTERFACE.getSighash('execute(bytes,bytes[],uint256)'))
  })

  it('encodeWeth9Deposit and encodeWeth9Withdraw use standard WETH9 selectors', () => {
    expect(encodeWeth9Deposit().slice(0, 10)).toBe(WETH9_INTERFACE.getSighash('deposit()'))
    const withdraw = encodeWeth9Withdraw(BigNumber.from(1))
    expect(withdraw.slice(0, 10)).toBe(WETH9_INTERFACE.getSighash('withdraw(uint256)'))
  })

  it('UNIVERSAL_ROUTER_INTERFACE includes V4 revert errors from full UniversalRouter artefact', () => {
    expect(UNIVERSAL_ROUTER_INTERFACE.getSighash('V4TooLittleReceived(uint256,uint256)')).toMatch(/^0x/)
    expect(UNIVERSAL_ROUTER_INTERFACE.getSighash('ExecutionFailed(uint256,bytes)')).toMatch(/^0x/)
  })

  it('parseUniversalRouterRevertError decodes ExecutionFailed from artefact ABI', () => {
    const encoded = UNIVERSAL_ROUTER_INTERFACE.encodeErrorResult('ExecutionFailed', [1, '0x'])
    const parsed = parseUniversalRouterRevertError(encoded)
    expect(parsed.name).toBe('ExecutionFailed')
    expect(parsed.args[0].toString()).toBe('1')
  })

  it('should keep a single SliceOutOfBounds error after ABI dedupe', () => {
    const raw = UniversalRouterArtifact.abi as JsonFragment[]
    const sliceError = raw.find((f) => f.type === 'error' && f.name === 'SliceOutOfBounds')
    expect(sliceError).toBeDefined()

    // run-typechain may already have rewritten artifacts/ in place; still verify dedupe is
    // idempotent and contractEncoding exports a single SliceOutOfBounds fragment.
    const withDupes = [...raw, sliceError as JsonFragment, sliceError as JsonFragment]
    expect(withDupes.filter((f) => f.type === 'error' && f.name === 'SliceOutOfBounds').length).toBeGreaterThan(1)
    expect(
      dedupeAbiFragments(withDupes).filter((f) => f.type === 'error' && f.name === 'SliceOutOfBounds').length,
    ).toBe(1)

    const exportedSliceCount = UNIVERSAL_ROUTER_CONTRACT_ABI.filter(
      (f) => f.type === 'error' && f.name === 'SliceOutOfBounds',
    ).length
    expect(exportedSliceCount).toBe(1)
    expect(dedupeAbiFragments(raw).length).toBe(UNIVERSAL_ROUTER_CONTRACT_ABI.length)
    expect(UNIVERSAL_ROUTER_INTERFACE.getSighash('SliceOutOfBounds()')).toMatch(/^0x/)
  })
})
