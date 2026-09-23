/**
 * Embedded Wallet 本地桩：使用与本地 Anvil 一致的私钥做 EIP-191 / 交易 / EIP-712 签名。
 * 私钥：`EMBEDDED_WALLET_LOCAL_ANVIL_PRIVATE_KEY`，默认 Foundry Anvil 账户 #0。
 * 助记词：`EMBEDDED_WALLET_LOCAL_STUB_MNEMONIC`，默认与 Anvil #0 一致（ExportSeedPhrase RSA-OAEP）。
 */
import { constants, createPublicKey, publicEncrypt } from 'node:crypto'
import { privateKeyToAccount, type PrivateKeyAccount } from 'viem/accounts'
import type { Address, Hex, SignableMessage, TransactionSerializable } from 'viem'
import { getAddress, isHex } from 'viem'
import { loadRepoEnvDefaultsOnce } from '../config/loadRepoEnvDefaults.js'
import { getLogger } from '../utils/logger.js'

/** Foundry Anvil 默认账户 #0（与 `cast wallet address` 一致） */
export const ANVIL_DEFAULT_ACCOUNT_0_PRIVATE_KEY: Hex =
  '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80'

/** Foundry Anvil 默认账户 #0 助记词（与 `ANVIL_DEFAULT_ACCOUNT_0_PRIVATE_KEY` 一致） */
export const ANVIL_DEFAULT_ACCOUNT_0_MNEMONIC =
  'test test test test test test test test test test test junk'

function trimEnv(key: string): string {
  return (process.env[key] ?? '').trim()
}

export function getEmbeddedWalletStubPrivateKey(): Hex {
  loadRepoEnvDefaultsOnce()
  const raw = trimEnv('EMBEDDED_WALLET_LOCAL_ANVIL_PRIVATE_KEY')
  if (raw === '') {
    return ANVIL_DEFAULT_ACCOUNT_0_PRIVATE_KEY
  }
  const normalized = raw.startsWith('0x') ? raw : `0x${raw}`
  if (!isHex(normalized) || normalized.length !== 66) {
    getLogger().warn('embeddedWalletLocalStubSigning: invalid EMBEDDED_WALLET_LOCAL_ANVIL_PRIVATE_KEY, using Anvil #0')
    return ANVIL_DEFAULT_ACCOUNT_0_PRIVATE_KEY
  }
  return normalized as Hex
}

export function getEmbeddedWalletStubAccount(): PrivateKeyAccount {
  return privateKeyToAccount(getEmbeddedWalletStubPrivateKey())
}

export function getEmbeddedWalletStubMnemonic(): string {
  loadRepoEnvDefaultsOnce()
  const raw = trimEnv('EMBEDDED_WALLET_LOCAL_STUB_MNEMONIC')
  if (raw === '') {
    return ANVIL_DEFAULT_ACCOUNT_0_MNEMONIC
  }
  return raw
}

/**
 * RSA-OAEP SHA-256，与 `packages/uniswap/src/features/passkey/utils.web.ts` / Web Crypto 对齐。
 */
export function encryptSeedPhraseForStubExport(mnemonic: string, b64SpkiPublicKey: string): string {
  const keyDer = Buffer.from(b64SpkiPublicKey, 'base64')
  if (keyDer.length === 0) {
    throw new Error('b64EncryptionPublicKey must decode to non-empty SPKI DER')
  }
  const publicKey = createPublicKey({ key: keyDer, format: 'der', type: 'spki' })
  const encrypted = publicEncrypt(
    {
      key: publicKey,
      padding: constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: 'sha256',
    },
    Buffer.from(mnemonic, 'utf8'),
  )
  return encrypted.toString('base64')
}

/**
 * 与私钥一致的地址；若设置了 `EMBEDDED_WALLET_LOCAL_STUB_WALLET_ADDRESS` 且与私钥地址不一致则告警并以私钥为准。
 */
export function resolveEmbeddedWalletStubWalletAddress(): Address {
  const fromKey = getEmbeddedWalletStubAccount().address
  const explicit = trimEnv('EMBEDDED_WALLET_LOCAL_STUB_WALLET_ADDRESS')
  if (explicit === '') {
    return fromKey
  }
  try {
    const a = getAddress(explicit as `0x${string}`)
    if (a !== fromKey) {
      getLogger().warn('embeddedWalletLocalStubSigning: EMBEDDED_WALLET_LOCAL_STUB_WALLET_ADDRESS does not match private key; using key address', {
        explicit: a,
        fromKey,
      })
    }
    return fromKey
  } catch {
    getLogger().warn('embeddedWalletLocalStubSigning: invalid EMBEDDED_WALLET_LOCAL_STUB_WALLET_ADDRESS, using key address')
    return fromKey
  }
}

function toBigIntCoerce(v: unknown): bigint | undefined {
  if (v === undefined || v === null) {
    return undefined
  }
  if (typeof v === 'bigint') {
    return v
  }
  if (typeof v === 'number' && Number.isFinite(v)) {
    return BigInt(Math.trunc(v))
  }
  if (typeof v === 'string' && v !== '') {
    if (v.startsWith('0x')) {
      return BigInt(v)
    }
    return BigInt(v)
  }
  return undefined
}

/** 与 apps/web EmbeddedWalletProvider 传入的 `message.toString()` 对齐。 */
export function parseSignableMessageForStub(msg: string): SignableMessage {
  const t = msg.trim()
  if (t.startsWith('0x') && t.length > 2 && (t.length - 2) % 2 === 0) {
    try {
      return { raw: t as Hex }
    } catch {
      /* fall through */
    }
  }
  return msg
}

/**
 * 将 `safeJSONStringify(transaction)` 解析为 viem 可签名交易（EIP-1559 优先，否则 legacy）。
 */
export function normalizeTransactionJsonForStub(raw: Record<string, unknown>): TransactionSerializable {
  const chainId = toBigIntCoerce(raw['chainId'])
  const nonce = toBigIntCoerce(raw['nonce'])
  const value = toBigIntCoerce(raw['value']) ?? 0n
  const data = (typeof raw['data'] === 'string' ? raw['data'] : '0x') as Hex
  const gas = toBigIntCoerce(raw['gas'])
  const to =
    typeof raw['to'] === 'string' && raw['to'] !== '' ? (getAddress(raw['to'] as `0x${string}`) as Address) : undefined

  const maxFeePerGas = toBigIntCoerce(raw['maxFeePerGas'])
  const maxPriorityFeePerGas = toBigIntCoerce(raw['maxPriorityFeePerGas'])
  const gasPrice = toBigIntCoerce(raw['gasPrice'])

  const chainIdNum = chainId !== undefined ? Number(chainId) : undefined
  const nonceNum = nonce !== undefined ? Number(nonce) : undefined

  if (maxFeePerGas !== undefined && maxPriorityFeePerGas !== undefined && chainIdNum !== undefined && nonceNum !== undefined) {
    const base: TransactionSerializable = {
      type: 'eip1559',
      chainId: chainIdNum,
      nonce: nonceNum,
      to,
      value,
      data,
      gas,
      maxFeePerGas,
      maxPriorityFeePerGas,
    }
    return base
  }

  if (gasPrice !== undefined && chainIdNum !== undefined && nonceNum !== undefined) {
    return {
      type: 'legacy',
      chainId: chainIdNum,
      nonce: nonceNum,
      to,
      value,
      data,
      gas,
      gasPrice,
    }
  }

  throw new Error(
    'Transaction JSON missing required fields (need EIP-1559: chainId, nonce, maxFeePerGas, maxPriorityFeePerGas; or legacy: chainId, nonce, gasPrice)',
  )
}

export function parseTypedDataJsonForStub(jsonStr: string): Record<string, unknown> {
  const parsed = JSON.parse(jsonStr) as unknown
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Typed data must be a JSON object with domain, types, primaryType, message')
  }
  return parsed as Record<string, unknown>
}
