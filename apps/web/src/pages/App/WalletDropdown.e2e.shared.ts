/** Shared Wallet Dropdown E2E helpers (split files for parallel workers). */

import type { Page } from '@playwright/test'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

export function localCurrencyInSettings(page: Page, currency: string) {
  return page.getByTestId(TestID.LocalCurrencySettingsButton).getByText(currency, { exact: true })
}

export async function openWalletSettings(page: Page): Promise<void> {
  await page.getByTestId(TestID.Web3StatusConnected).click()
  const settings = page.getByTestId(TestID.WalletSettings)
  await settings.scrollIntoViewIfNeeded()
  await settings.click({ force: true })
}

export async function selectWalletLanguage(page: Page, languageLabel: string): Promise<void> {
  await page
    .getByTestId(TestID.WalletLanguageItem)
    .getByText(languageLabel, { exact: true })
    .click({ force: true })
}
