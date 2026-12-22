/**
 * Hardhat 本地网络账户助记词（须与 `hardhat.config.ts` 中 `networks.hardhat.accounts.mnemonic` 一致）。
 * 使用标准 BIP39 校验和合法的 12 词；不可用任意重复词串（`Wallet.fromMnemonic` 会报 invalid checksum）。
 */
export const HARDHAT_TEST_MNEMONIC =
  'test test test test test test test test test test test junk' as const
