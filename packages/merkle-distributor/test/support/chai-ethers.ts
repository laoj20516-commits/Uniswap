/**
 * Minimal chai matchers for ethers v5: revertedWith, emit().withArgs().
 * Use instead of ethereum-waffle to avoid typechain dependency.
 */
import chai from 'chai'
import { BigNumber, Contract } from 'ethers'

function getRevertReason(error: unknown): string {
  if (error && typeof error === 'object' && 'data' in error) {
    const data = (error as { data?: unknown }).data
    if (typeof data === 'string' && data.startsWith('0x')) {
      const selector = data.slice(0, 10).toLowerCase()
      const customErrors: Record<string, string> = {
        '0x09bde339': 'InvalidProof()',
        '0x646cf558': 'AlreadyClaimed()',
        '0xec9a2f6e': 'EndTimeInPast()',
        '0xd365f611': 'ClaimWindowFinished()',
        '0xee56a2b0': 'NoWithdrawDuringClaim()',
      }
      if (customErrors[selector]) return customErrors[selector]
      if (selector === '0x08c379a0' && data.length > 10) {
        try {
          const { defaultAbiCoder } = require('ethers/lib/utils')
          const decoded = defaultAbiCoder.decode(['string'], '0x' + data.slice(10))
          return decoded[0] as string
        } catch {
          return data
        }
      }
      return data
    }
    if (typeof data === 'object' && data !== null && 'message' in data) return String((data as { message: unknown }).message)
  }
  if (error instanceof Error) return error.message
  return String(error)
}

chai.use(function (chai: Chai.ChaiStatic) {
  chai.Assertion.overwriteMethod('eq', function (original: (v: unknown) => void) {
    return function (this: Chai.AssertionStatic, expected: unknown) {
      if (BigNumber.isBigNumber(this._obj) || (this._obj && typeof this._obj === 'object' && '_hex' in this._obj)) {
        const bn = BigNumber.from(this._obj as object)
        const ok = typeof expected === 'number' ? bn.eq(expected) : typeof expected === 'string' && expected.startsWith('0x') ? bn.eq(BigNumber.from(expected)) : bn.eq(BigNumber.from(expected as string))
        this.assert(ok, `expected ${bn.toString()} to equal ${expected}`, `expected ${bn.toString()} to not equal ${expected}`, expected, bn)
        return
      }
      return original.apply(this, arguments as unknown as [unknown])
    }
  })

  chai.Assertion.addMethod('revertedWith', function (expectedMessage: string) {
    const promise = this._obj as Promise<unknown>
    const assertion = this as Chai.AssertionStatic
    return promise
      .then(() => {
        assertion.assert(false, 'expected transaction to revert', 'expected transaction to not revert', undefined, undefined)
      })
      .catch((err: unknown) => {
        const reason = getRevertReason(err)
        assertion.assert(
          reason.includes(expectedMessage),
          `expected revert with "${expectedMessage}" but got "${reason}"`,
          `expected revert not to include "${expectedMessage}"`,
          expectedMessage,
          reason
        )
      })
  })

  chai.Assertion.addChainableMethod('emit', function (contract: Contract, eventName: string) {
    const promise = this._obj as Promise<{ wait: () => Promise<{ logs: unknown[] }> }>
    const assertion = this
    ;(assertion as unknown as { _emitContract: Contract; _emitEvent: string })._emitContract = contract
    ;(assertion as unknown as { _emitContract: Contract; _emitEvent: string })._emitEvent = eventName
    ;(assertion as unknown as { _emitPromise: Promise<unknown> })._emitPromise = promise
    return assertion
  })

  chai.Assertion.addMethod('withArgs', function (...expectedArgs: unknown[]) {
    const assertion = this as Chai.AssertionStatic & {
      _emitContract?: Contract
      _emitEvent?: string
      _emitPromise?: Promise<{ wait: () => Promise<{ logs: Array<{ address: string; topics: string[] }> }> }>
    }
    const contract = assertion._emitContract
    const eventName = assertion._emitEvent
    const promise = assertion._emitPromise
    if (!contract || !eventName || !promise) {
      throw new Error('emit(contract, eventName) must be chained before withArgs(...)')
    }
    return promise.then(async (tx) => {
      const receipt = await tx.wait()
      const iface = (contract as Contract & { interface: { getEvent: (n: string) => unknown; getEventTopic: (f: unknown) => string; parseLog: (l: unknown) => { args: unknown[] } } }).interface
      const fragment = iface.getEvent(eventName)
      const topic0 = iface.getEventTopic(fragment)
      const log = (receipt.logs as Array<{ address: string; topics: string[] }>).find(
        (l) => l.address === contract.address && l.topics[0] === topic0
      )
      assertion.assert(log !== undefined, `expected event "${eventName}" to be emitted`, 'expected event not to be emitted', undefined, receipt.logs)
      if (!log) return
      const parsed = iface.parseLog(log)
      const decodedArgs = parsed.args as unknown[]
      expectedArgs.forEach((expected, i) => {
        const actual = decodedArgs[i]
        let eq = expected === actual
        if (!eq && (BigNumber.isBigNumber(actual) || (typeof actual === 'object' && actual !== null && '_hex' in actual))) {
          const actualBN = BigNumber.from(actual as object)
          if (typeof expected === 'number') eq = actualBN.eq(expected)
          else if (typeof expected === 'string' && expected.startsWith('0x')) eq = actualBN.eq(BigNumber.from(expected))
        } else if (!eq && typeof expected === 'string' && expected.startsWith('0x') && typeof actual === 'number') {
          eq = BigNumber.from(expected).eq(actual)
        }
        assertion.assert(eq, `expected arg[${i}] to equal ${expected} but got ${actual}`, '', expected, actual)
      })
    })
  })
})

export {}
