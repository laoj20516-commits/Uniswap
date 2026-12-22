import { setupServer } from 'msw/node'
import 'uniswap/src/test/msw/jestMswNodePolyfills'

import { createWalletSearchMswHandlers } from 'uniswap/src/test/msw/walletSearchMswHandlers'

/** MSW server for suites that render wallet search (Unitags + ENS RPC), aligned with `apps/web` MSW setup style. */
export const walletSearchMswServer = setupServer(...createWalletSearchMswHandlers())
