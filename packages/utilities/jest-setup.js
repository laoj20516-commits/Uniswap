/* eslint-env es6, es2017, es2018 */
const { act } = require('react-test-renderer')

require('utilities/jest-package-mocks.cjs')

Object.assign(global, require('jest-chrome'))

// Match production useAsyncData (startTransition after await); absorb pending updates between tests.
afterEach(async () => {
  await act(async () => {
    await Promise.resolve()
  })
})
