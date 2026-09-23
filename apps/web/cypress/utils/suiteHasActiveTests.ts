/** True when a spec file has at least one non-pending (non-`describe.skip`) test. */
export function suiteHasActiveTests(suite: Mocha.Suite | undefined): boolean {
  if (!suite) {
    return false
  }
  if (suite.tests.some((test) => !test.pending)) {
    return true
  }
  return suite.suites.some(suiteHasActiveTests)
}
