/** Shared Uni tag / ENS Mini Portfolio E2E constants (split files for parallel workers). */

import path from 'node:path'
import { PORTFOLIO_E2E_HOVER_PREFETCH_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'

export const cypressFixturesDir = path.resolve(__dirname, '../../../cypress/fixtures')
export const TAG_UI_TIMEOUT_MS = PORTFOLIO_E2E_HOVER_PREFETCH_TIMEOUT_MS
export const UNUSED_ACCOUNT = '0xF030EaA01aFf57A23483dC8A1c3550d153be69Fb'
export const HAYDEN_ACCOUNT = '0x50EC05ADe8280758E2077fcBC08D878D4aef79C3'
