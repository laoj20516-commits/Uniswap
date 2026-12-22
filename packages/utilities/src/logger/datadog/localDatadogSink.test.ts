import {
  clearLocalDatadog,
  getLocalDatadogSnapshot,
  pushLocalDatadog,
} from 'utilities/src/logger/datadog/localDatadogSink'

describe('localDatadogSink', () => {
  beforeEach(() => {
    clearLocalDatadog()
  })

  it('should retain entries up to the ring cap', () => {
    const cap = 500
    for (let i = 0; i < cap + 50; i += 1) {
      pushLocalDatadog({ type: 'log', ts: i, level: 'info', message: `m${i}` })
    }
    const snap = getLocalDatadogSnapshot()
    expect(snap).toHaveLength(cap)
    expect(snap[0]).toMatchObject({ message: 'm50' })
    expect(snap[cap - 1]).toMatchObject({ message: `m${cap + 49}` })
  })

  it('should clear the buffer', () => {
    pushLocalDatadog({ type: 'log', ts: 1, level: 'info', message: 'x' })
    clearLocalDatadog()
    expect(getLocalDatadogSnapshot()).toHaveLength(0)
  })
})
