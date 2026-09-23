import { ensureReactActEnvironmentForUnitTests } from 'utilities/src/environment/reactActTestEnvironment'

describe('ensureReactActEnvironmentForUnitTests', () => {
  it('should set IS_REACT_ACT_ENVIRONMENT on globalThis when in Jest', () => {
    ensureReactActEnvironmentForUnitTests()
    expect(globalThis.IS_REACT_ACT_ENVIRONMENT).toBe(true)
  })
})
