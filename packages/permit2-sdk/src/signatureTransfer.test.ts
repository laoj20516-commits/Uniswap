import { describe, expect, it } from '@jest/globals'
import { _TypedDataEncoder } from '@ethersproject/hash'
import { PermitBatchTransferFrom, PermitTransferFrom, SignatureTransfer, Witness } from './signatureTransfer'
import { MaxUnorderedNonce, MaxSignatureTransferAmount, MaxSigDeadline } from './constants'

describe('SignatureTransfer', () => {
  describe('Max values', () => {
    it('max values', () => {
      expect(() =>
        SignatureTransfer.hash(
          {
            permitted: {
              token: '0x0000000000000000000000000000000000000000',
              amount: MaxSignatureTransferAmount.toString(),
            },
            spender: '0x0000000000000000000000000000000000000000',
            nonce: MaxUnorderedNonce.toString(),
            deadline: MaxSigDeadline.toString(),
          },
          '0x0000000000000000000000000000000000000000',
          1
        )
      ).not.toThrow()
    })

    it('nonce out of range', () => {
      expect(() =>
        SignatureTransfer.hash(
          {
            permitted: {
              token: '0x0000000000000000000000000000000000000000',
              amount: '0',
            },
            spender: '0x0000000000000000000000000000000000000000',
            nonce: MaxUnorderedNonce.add(1).toString(),
            deadline: '0',
          },
          '0x0000000000000000000000000000000000000000',
          1
        )
      ).toThrow('NONCE_OUT_OF_RANGE')
    })

    it('amount out of range', () => {
      expect(() =>
        SignatureTransfer.hash(
          {
            permitted: {
              token: '0x0000000000000000000000000000000000000000',
              amount: MaxSignatureTransferAmount.add(1).toString(),
            },
            spender: '0x0000000000000000000000000000000000000000',
            nonce: '0',
            deadline: '0',
          },
          '0x0000000000000000000000000000000000000000',
          1
        )
      ).toThrow('AMOUNT_OUT_OF_RANGE')
    })

    it('deadline out of range', () => {
      expect(() =>
        SignatureTransfer.hash(
          {
            permitted: {
              token: '0x0000000000000000000000000000000000000000',
              amount: '0',
            },
            spender: '0x0000000000000000000000000000000000000000',
            nonce: '0',
            deadline: MaxSigDeadline.add(1).toString(),
          },
          '0x0000000000000000000000000000000000000000',
          1
        )
      ).toThrow('SIG_DEADLINE_OUT_OF_RANGE')
    })
  })

  it('non-batch, no witness', () => {
    expect(
      SignatureTransfer.hash(
        {
          permitted: {
            token: '0x0000000000000000000000000000000000000000',
            amount: '0',
          },
          spender: '0x0000000000000000000000000000000000000000',
          nonce: '0',
          deadline: '0',
        },
        '0x0000000000000000000000000000000000000000',
        1
      )
    ).toBe('0xb9bf9813799d7f0de28d2142b0bc80ec289d4a6a5b9f41834149df4188804dc5')
  })

  it('non-batch, witness', () => {
    expect(
      SignatureTransfer.hash(
        {
          permitted: {
            token: '0x0000000000000000000000000000000000000000',
            amount: '0',
          },
          spender: '0x0000000000000000000000000000000000000000',
          nonce: '0',
          deadline: '0',
        },
        '0x0000000000000000000000000000000000000000',
        1,
        {
          witnessTypeName: 'MockWitness',
          witnessType: { MockWitness: [{ name: 'mock', type: 'uint256' }] },
          witness: { mock: '0x0000000000000000000000000000000000000000000000000000000000000000' },
        }
      )
    ).toBe('0x4236a4a7b3e8e65dbb4cc758ef10dc4887e2959853fb615140d0f5e0ae7be7c9')
  })

  it('batch, no witness', () => {
    expect(
      SignatureTransfer.hash(
        {
          permitted: [
            {
              token: '0x0000000000000000000000000000000000000000',
              amount: '0',
            },
          ],
          spender: '0x0000000000000000000000000000000000000000',
          nonce: '0',
          deadline: '0',
        },
        '0x0000000000000000000000000000000000000000',
        1
      )
    ).toBe('0x5ba40c5ba725fec181e4a862c717adf91682b012ad01ea99a978189106d66923')
  })

  it('batch, witness', () => {
    expect(
      SignatureTransfer.hash(
        {
          permitted: [
            {
              token: '0x0000000000000000000000000000000000000000',
              amount: '0',
            },
          ],
          spender: '0x0000000000000000000000000000000000000000',
          nonce: '0',
          deadline: '0',
        },
        '0x0000000000000000000000000000000000000000',
        1,
        {
          witnessTypeName: 'MockWitness',
          witnessType: { MockWitness: [{ name: 'mock', type: 'uint256' }] },
          witness: { mock: '0x0000000000000000000000000000000000000000000000000000000000000000' },
        }
      )
    ).toBe('0xb45d605b0a4d4f16930a4f48294d94c78f34411278fd3133626cc190273e3ccf')
  })

  describe('witness does not mutate the caller permit', () => {
    const PERMIT2 = '0x000000000022D473030F116dDEE9F6B43aC78BA3'
    const mockWitness = (mock: string): Witness => ({
      witnessTypeName: 'MockWitness',
      witnessType: { MockWitness: [{ name: 'mock', type: 'uint256' }] },
      witness: { mock },
    })
    const singlePermit = (): PermitTransferFrom => ({
      permitted: { token: '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238', amount: '1000000' },
      spender: '0x9A5825914C88931415E1B1bF8E92aF159364070D',
      nonce: '7',
      deadline: '1800000000',
    })

    it('should leave a single permit unchanged and return the witness on a copy', () => {
      const permit = singlePermit()
      const snapshot = singlePermit()

      const data = SignatureTransfer.getPermitData(permit, PERMIT2, 11155111, mockWitness('1'))

      expect(permit).toEqual(snapshot)
      expect('witness' in permit).toBe(false)
      expect(data.values).not.toBe(permit)
      expect(data.values).toEqual({ ...snapshot, witness: { mock: '1' } })
    })

    it('should leave a batch permit unchanged and return the witness on a copy', () => {
      const batch = (): PermitBatchTransferFrom => ({ ...singlePermit(), permitted: [singlePermit().permitted] })
      const permit = batch()

      const data = SignatureTransfer.getPermitData(permit, PERMIT2, 11155111, mockWitness('2'))

      expect(permit).toEqual(batch())
      expect('witness' in permit).toBe(false)
      expect(data.values).toEqual({ ...batch(), witness: { mock: '2' } })
    })

    it('should keep earlier results intact when the same permit is reused with another witness', () => {
      const permit = singlePermit()

      const first = SignatureTransfer.getPermitData(permit, PERMIT2, 11155111, mockWitness('1'))
      SignatureTransfer.getPermitData(permit, PERMIT2, 11155111, mockWitness('2'))

      expect(first.values).toEqual({ ...singlePermit(), witness: { mock: '1' } })
      expect(_TypedDataEncoder.hash(first.domain, first.types, first.values)).toBe(
        SignatureTransfer.hash(singlePermit(), PERMIT2, 11155111, mockWitness('1'))
      )
    })
  })
})
