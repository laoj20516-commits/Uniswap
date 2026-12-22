import path from 'path'

const fiatOnRampFixturesDir = path.resolve(__dirname, '../../../cypress/fixtures/fiatOnRamp')
const moonpayFixturesDir = path.resolve(__dirname, '../../../cypress/fixtures/moonpay')

export const Mocks = {
  FiatOnRamp: {
    get_country: path.join(fiatOnRampFixturesDir, 'get-country.json'),
    supported_fiat_currencies: path.join(fiatOnRampFixturesDir, 'supported-fiat-currencies.json'),
    supported_countries: path.join(fiatOnRampFixturesDir, 'supported-countries.json'),
    supported_tokens: path.join(fiatOnRampFixturesDir, 'supported-tokens.json'),
    supported_tokens_eth_bare_symbol: path.resolve(
      __dirname,
      'fiatOnRamp/supported-tokens-eth-bare-symbol.json',
    ),
    quotes: path.join(fiatOnRampFixturesDir, 'quotes.json'),
  },
  /**
   * Legacy Cypress MoonPay `/v4/ip_address` payloads (`isBuyAllowed`).
   * Production Buy now uses FOR GetCountry + SupportedFiatCurrencies; E2E maps these fixtures
   * onto that path (see `pages/Swap/Buy/buyE2e.ts` / `Buy.moonpay.e2e.test.ts`).
   */
  MoonPay: {
    ip_address_valid: path.join(moonpayFixturesDir, 'ip_address_valid.json'),
    ip_address_invalid: path.join(moonpayFixturesDir, 'ip_address_invalid.json'),
  },
  PortfolioBalances: {
    test_wallet: path.resolve(__dirname, 'graphql/PortfolioBalances/test_wallet.json'),
    /** Slim drawer fixture (JIZZ/DAI/ETH) — account-info smoke contract. */
    account_information: path.resolve(
      __dirname,
      'graphql/PortfolioBalances/account_information.json',
    ),
    /** Real-wallet Cypress recording (201 balances) — TokensTab virtualization closed loop. */
    large_wallet: path.resolve(__dirname, '../../../cypress/fixtures/mini-portfolio/tokens.json'),
  },
  Token: {
    token_warning: path.resolve(__dirname, 'graphql/Token/token_warning.json'),
    uni_mainnet: path.resolve(__dirname, 'graphql/Token/uni_mainnet.json'),
    eth_native: path.resolve(__dirname, 'graphql/Token/eth_native.json'),
    eth_native_bare_symbol_logo: path.resolve(
      __dirname,
      'graphql/Token/eth_native_bare_symbol_logo.json',
    ),
  },
  TokenProjects: {
    token_spam: path.resolve(__dirname, 'graphql/TokenProjects/token_warning.json'),
    uni_mainnet: path.resolve(__dirname, 'graphql/TokenProjects/uni_mainnet.json'),
    eth_native: path.resolve(__dirname, 'graphql/TokenProjects/eth_native.json'),
    eth_native_bare_symbol_logo: path.resolve(
      __dirname,
      'graphql/TokenProjects/eth_native_bare_symbol_logo.json',
    ),
  },
  TokenWeb: {
    token_warning: path.resolve(__dirname, 'graphql/TokenWeb/token_warning.json'),
    usdc_mainnet: path.resolve(__dirname, 'graphql/TokenWeb/usdc_mainnet.json'),
    usdt_arbitrum: path.resolve(__dirname, 'graphql/TokenWeb/usdt_arbitrum.json'),
    usdt_mainnet: path.resolve(__dirname, 'graphql/TokenWeb/usdt_mainnet.json'),
    uni_mainnet: path.resolve(__dirname, 'graphql/TokenWeb/uni_mainnet.json'),
    eth_native: path.resolve(__dirname, 'graphql/TokenWeb/eth_native.json'),
    eth_native_bare_symbol_logo: path.resolve(
      __dirname,
      'graphql/TokenWeb/eth_native_bare_symbol_logo.json',
    ),
  },
  TokenPrice: {
    usdc_stale_day: path.resolve(__dirname, 'graphql/TokenPrice/usdc_stale_day.json'),
    token_warning_empty: path.resolve(__dirname, 'graphql/TokenPrice/token_warning_empty.json'),
    uni_mainnet_empty: path.resolve(__dirname, 'graphql/TokenPrice/uni_mainnet_empty.json'),
    eth_native_empty: path.resolve(__dirname, 'graphql/TokenPrice/eth_native_empty.json'),
  },
  Tokens: {
    uni_mainnet: path.resolve(__dirname, 'graphql/Tokens/uni_mainnet.json'),
    eth_native: path.resolve(__dirname, 'graphql/Tokens/eth_native.json'),
  },
  Positions: {
    get_position: path.resolve(__dirname, 'rest/positions/get_position.json'),
  },
}
