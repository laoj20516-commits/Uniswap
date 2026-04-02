/* eslint-env node */
/**
 * Must run before any other setup that imports `uniswap` code pulling in `chainInfo` → `wagmi/chains`.
 */
jest.mock('wagmi/chains', () => require('./jest-wagmi-chains-stub.cjs'))
