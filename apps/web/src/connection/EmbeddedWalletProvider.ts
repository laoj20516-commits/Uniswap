import { getOrderedJsonRpcHttpUrls } from 'constants/rpcProxy'
import { parseChainIdInput } from 'state/embeddedWallet/parseChainIdInput'
import {
  getEmbeddedWalletAccountAddresses,
  getEmbeddedWalletState,
  setChainId,
} from 'state/embeddedWallet/store'
import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import { isUniverseChainId, UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  signMessagesWithPasskey,
  signTransactionWithPasskey,
  signTypedDataWithPasskey,
} from 'uniswap/src/features/passkey/embeddedWallet'
import { resolveEmbeddedWalletGetCapabilities } from 'uniswap/src/features/smartWallet/eip7702/walletGetCapabilities'
import { getLogger } from 'utilities/src/logger/logger'
import {
  Account,
  Hash,
  SignableMessage,
  createPublicClient,
  fallback,
  getAddress,
  http,
  ResourceUnavailableRpcError,
} from 'viem'

export type Listener = (payload: any) => void

type RequestArgs = {
  method: string
  params?: any[]
}

// JSON.stringify does not handle BigInts, so we need to convert them to strings
const safeJSONStringify = (param: any): any => {
  return JSON.stringify(
    param,
    (_, value) => (typeof value === 'bigint' ? value.toString() : value), // return everything else unchanged
  )
}

const NoWalletFoundError = new Error(
  'Attempted embedded wallet function with no embedded wallet connected',
)

const EMBEDDED_WALLET_CHAIN_STORAGE_KEY = 'embeddedUniswapWallet.chainId'

/** Applied on top of explicit or estimated gas limit (12/10 = +20%). Tunable without magic inline. */
const EMBEDDED_WALLET_GAS_LIMIT_BUFFER_NUMERATOR = 12n
const EMBEDDED_WALLET_GAS_LIMIT_BUFFER_DENOMINATOR = 10n

function readPersistedEmbeddedChainId(): number | null {
  try {
    const raw = localStorage.getItem(EMBEDDED_WALLET_CHAIN_STORAGE_KEY)
    if (raw == null || raw === '') {
      return null
    }
    const n = Number.parseInt(raw, 10)
    return Number.isFinite(n) ? n : null
  } catch {
    return null
  }
}

export class EmbeddedWalletProvider {
  listeners: Map<string, Set<Listener>>
  chainId: UniverseChainId
  publicClient?: ReturnType<typeof createPublicClient>
  static _instance: EmbeddedWalletProvider

  private constructor() {
    this.listeners = new Map()
    this.chainId = EmbeddedWalletProvider.resolveInitialChainId()
    this.publicClient = undefined
  }

  /** Wagmi / UI: emit when `linkedWalletAddresses` or primary `walletAddress` changes (store calls via dynamic import). */
  emitAccountsChanged(): void {
    this.emit('accountsChanged', this.getRpcAccountAddresses())
  }

  private static resolveInitialChainId(): UniverseChainId {
    const fromState = getEmbeddedWalletState().chainId
    if (fromState != null && isUniverseChainId(fromState)) {
      return fromState
    }
    const fromStorage = readPersistedEmbeddedChainId()
    if (fromStorage != null && isUniverseChainId(fromStorage)) {
      return fromStorage
    }
    return UniverseChainId.Mainnet
  }

  /**
   * When connecting: prefer explicit `chainId`, else Redux-persisted state, else wagmi-localStorage, else Mainnet.
   */
  private resolveConnectChainId(explicit?: number): UniverseChainId {
    if (explicit !== undefined && explicit !== null && isUniverseChainId(explicit)) {
      return explicit
    }
    return EmbeddedWalletProvider.resolveInitialChainId()
  }

  private normalizeToUniverseChainId(input: unknown): UniverseChainId {
    const n = parseChainIdInput(input)
    if (n === null || !isUniverseChainId(n)) {
      throw new Error(`Unsupported or invalid chain id: ${String(input)}`)
    }
    return n
  }

  private persistChainId(chainId: UniverseChainId): void {
    this.chainId = chainId
    setChainId(chainId)
    try {
      localStorage.setItem(EMBEDDED_WALLET_CHAIN_STORAGE_KEY, `${chainId}`)
    } catch {
      // private mode / quota
    }
    this.publicClient = undefined
  }

  private getRpcAccountAddresses(): readonly `0x${string}`[] {
    if (!getEmbeddedWalletState().isConnected) {
      return []
    }
    return getEmbeddedWalletAccountAddresses().map((a) => getAddress(a as `0x${string}`))
  }

  private applyGasLimitBuffer(base: bigint): bigint {
    if (base <= 0n) {
      return base
    }
    return (base * EMBEDDED_WALLET_GAS_LIMIT_BUFFER_NUMERATOR) / EMBEDDED_WALLET_GAS_LIMIT_BUFFER_DENOMINATOR
  }

  private parseExplicitGasLimit(raw: Record<string, any>): bigint | null {
    const g = raw.gas ?? raw.gasLimit
    if (g === undefined || g === null) {
      return null
    }
    let v: bigint
    try {
      v = typeof g === 'bigint' ? g : BigInt(typeof g === 'number' ? Math.trunc(g) : String(g))
    } catch {
      return null
    }
    if (v <= 0n) {
      return null
    }
    return v
  }

  private async resolveSendTransactionGasLimit(
    raw: Record<string, any>,
    account: Account,
    publicClient: NonNullable<EmbeddedWalletProvider['publicClient']>,
  ): Promise<bigint> {
    const explicit = this.parseExplicitGasLimit(raw)
    if (explicit !== null) {
      return this.applyGasLimitBuffer(explicit)
    }
    const estimated = await publicClient.estimateGas({
      account: account.address,
      ...(raw.to ? { to: raw.to as `0x${string}` } : {}),
      data: raw.data as `0x${string}` | undefined,
      value: BigInt(raw.value ?? 0),
    })
    return this.applyGasLimitBuffer(estimated)
  }

  public static getInstance(): EmbeddedWalletProvider {
    if (!this._instance) {
      this._instance = new EmbeddedWalletProvider()
    }
    return this._instance
  }

  private getPublicClient(chainId: UniverseChainId) {
    if (!this.publicClient || this.publicClient.chain !== getChainInfo(chainId)) {
      const chainInfo = getChainInfo(chainId)
      const urls = getOrderedJsonRpcHttpUrls(chainId)
      const transport =
        urls.length === 1 ? http(urls[0]) : fallback(urls.map((u) => http(u)))
      this.publicClient = createPublicClient({
        chain: chainInfo,
        transport,
      })
    }
    return this.publicClient
  }

  async request(args: RequestArgs) {
    switch (args.method) {
      /** Web3Provider / 遥测：不要求已连接嵌入式钱包 */
      case 'web3_clientVersion':
        return 'UniswapEmbeddedWallet/1.0.0'
      /** 部分工具 / 旧版 RPC 探测 */
      case 'net_version':
        return String(this.getChainId())
      /** EIP-1193：与 eth_accounts 一致（未连接时可为 []） */
      case 'eth_requestAccounts':
        return this.requestAccounts()
      case 'eth_call':
        return this.call(args.params)
      case 'eth_estimateGas':
        return this.estimateGas(args.params)
      case 'eth_accounts':
        return this.getAccounts()
      case 'eth_sendTransaction':
        return this.sendTransaction(args.params)
      case 'eth_chainId':
        return this.getChainId()
      case 'eth_getTransactionByHash':
        return this.getTransactionByHash(args.params?.[0])
      case 'eth_getTransactionReceipt':
        return this.getTransactionReceipt(args.params?.[0])
      case 'wallet_switchEthereumChain':
        this.updateChainId(args.params?.[0]?.chainId)
        return null
      case 'eth_blockNumber':
        return this.getBlockNumber()
      case 'personal_sign':
        return this.signMessage(args)
      case 'eth_sign':
        return this.sign(args)
      case 'eth_signTypedData_v4':
        return this.signTypedData(args)
      case 'eth_getBlockByNumber':
        return this.getBlockNumber()
      case 'eth_getCode':
        return this.getCode(args)
      /** EIP-5792: wagmi probes on connect; EW has no wallet_sendCalls — return unsupported. */
      case 'wallet_getCapabilities':
        return resolveEmbeddedWalletGetCapabilities(args.params, this.chainId)
      default: {
        const method = args.method ?? '(missing)'
        getLogger().warn(
          'EmbeddedWalletProvider.ts',
          'request',
          `unsupported JSON-RPC method: ${method}`,
          { method },
        )
        throw new Error(`EmbeddedWalletProvider: unsupported JSON-RPC method "${method}"`)
      }
    }
  }

  on(event: string, listener: Listener) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set())
    }
    this.listeners.get(event)!.add(listener)
  }

  removeListener(event: string, listener: Listener) {
    if (this.listeners.has(event)) {
      this.listeners.get(event)!.delete(listener)
    }
  }

  off(event: string, listener: Listener) {
    if (this.listeners.has(event)) {
      this.listeners.get(event)!.delete(listener)
    }
  }

  emit(event: string, payload: any) {
    if (this.listeners.has(event)) {
      this.listeners.get(event)!.forEach((listener) => listener(payload))
    }
  }

  connect(chainId?: number) {
    const resolved = this.resolveConnectChainId(chainId)
    this.persistChainId(resolved)
    this.emit('connect', { chainId: this.chainId })
  }

  disconnect(error: any) {
    this.emit('disconnect', error)
  }

  getAccount() {
    const { walletAddress } = getEmbeddedWalletState()
    const address = walletAddress as `0x${string}` | undefined

    if (!address) {
      getLogger().debug('EmbeddedWalletProvider.ts', 'getAccount', 'No embedded wallet connected')
      return undefined
    }

    const signMessage = async ({
      message,
    }: {
      message: SignableMessage
    }): Promise<`0x${string}`> => {
      try {
        const signedMessages = await signMessagesWithPasskey([message.toString()])
        return signedMessages?.[0] as `0x${string}`
      } catch (e: any) {
        getLogger().error(e, {
          tags: { file: 'EmbeddedWalletProvider.ts', function: 'signMessage' },
        })
        throw e
      }
    }
    const signTransaction = async (transaction: any): Promise<`0x${string}`> => {
      try {
        const signedTransaction = await signTransactionWithPasskey([safeJSONStringify(transaction)])
        return signedTransaction?.[0] as `0x${string}`
      } catch (e: any) {
        getLogger().error(e, {
          tags: { file: 'EmbeddedWalletProvider.ts', function: 'signTransaction' },
        })
        throw e
      }
    }
    const signTypedData = async (transaction: any): Promise<`0x${string}`> => {
      try {
        const signedTypedData = await signTypedDataWithPasskey([safeJSONStringify(transaction)])
        return signedTypedData?.[0] as `0x${string}`
      } catch (e: any) {
        getLogger().error(e, {
          tags: { file: 'EmbeddedWalletProvider.ts', function: 'signTypedData' },
        })
        throw e
      }
    }
    const account: Account = {
      address,
      signMessage,
      signTransaction,
      signTypedData,
      publicKey: address,
      source: 'custom',
      type: 'local',
    }
    return account
  }

  async estimateGas(params: any) {
    const account = this.getAccount()
    if (!account) {
      const error = new Error(
        'Attempted embedded wallet function with no embedded wallet connected',
      )
      getLogger().error(error, {
        tags: { file: 'EmbeddedWalletProvider.ts', function: 'estimateGas' },
      })
      throw error
    }
    const client = this.getPublicClient(this.chainId)
    const data = await client.estimateGas({
      ...params[0],
      account: account.address,
      value: BigInt(params[0].value ?? 0),
    })
    return data
  }
  async call(params: any) {
    const client = this.getPublicClient(this.chainId)
    let blockNumber = params[1]
    if (blockNumber === 'latest') {
      blockNumber = await this.getBlockNumber()
    }
    const { data } = await client.call({ ...params[0], blockNumber })
    return data
  }

  async getAccounts() {
    return [...this.getRpcAccountAddresses()]
  }

  async requestAccounts() {
    const { isConnected, walletAddress } = getEmbeddedWalletState()
    if (!isConnected || walletAddress == null) {
      throw new ResourceUnavailableRpcError(
        new Error('Embedded wallet is not connected'),
      )
    }
    return [...this.getRpcAccountAddresses()]
  }

  async sendTransaction(transactions: any) {
    try {
      const account = this.getAccount()
      if (!account) {
        getLogger().error(NoWalletFoundError, {
          tags: { file: 'EmbeddedWalletProvider.ts', function: 'sendTransaction' },
        })
        throw NoWalletFoundError
      }
      const publicClient = this.getPublicClient(this.chainId)
      const [currentGasData, nonce] = await Promise.all([
        publicClient?.estimateFeesPerGas({ chain: getChainInfo(this.chainId) }),
        publicClient?.getTransactionCount({ address: account.address }),
      ])
      const raw = transactions[0] as Record<string, any>
      const gasLimit = await this.resolveSendTransactionGasLimit(raw, account, publicClient)
      const tx = {
        ...raw,
        gas: gasLimit,
        value: BigInt(raw.value ?? 0),
        chainId: this.chainId,
        maxFeePerGas: BigInt(raw.maxFeePerGas ?? currentGasData?.maxFeePerGas),
        maxPriorityFeePerGas: BigInt(raw.maxPriorityFeePerGas ?? currentGasData?.maxPriorityFeePerGas),
        nonce: raw.nonce ?? nonce,
      }
      const signedTx = await account.signTransaction(tx)
      const txHash = await publicClient.sendRawTransaction({ serializedTransaction: signedTx })
      return txHash
    } catch (e: any) {
      getLogger().debug('EmbeddedWalletProvider.ts', 'sendTransaction', e, transactions)
      return undefined
    }
  }
  updateChainId(chainId: UniverseChainId | string | number) {
    const id = this.normalizeToUniverseChainId(chainId)
    this.persistChainId(id)
    this.emit('chainChanged', id)
  }

  getChainId() {
    return this.chainId
  }

  async getCode(args: RequestArgs) {
    const client = this.getPublicClient(this.chainId)

    const data = await client.getBytecode({
      address: args?.params?.[0],
    })
    return data
  }

  async getBlockNumber() {
    const client = this.getPublicClient(this.chainId)

    return await client.getBlockNumber()
  }

  async getTransactionByHash(hash: Hash) {
    const client = this.getPublicClient(this.chainId)

    try {
      const rest = await client.getTransaction({
        hash,
      })
      // fixes a type mismatch where type was expected to be a BigNumber
      return { ...rest, type: rest.typeHex }
    } catch (e) {
      if (e.name === 'TransactionNotFoundError') {
        return null
      }
      getLogger().error(e, {
        tags: { file: 'EmbeddedWalletProvider.ts', function: 'getTransactionByHash' },
      })
      throw e
    }
  }

  async getTransactionReceipt(hash: Hash) {
    const client = this.getPublicClient(this.chainId)

    try {
      const { ...rest } = await client.getTransactionReceipt({
        hash,
      })

      return rest
    } catch (e) {
      if (e.name === 'TransactionNotFoundError') {
        return null
      }
      getLogger().error(e, {
        tags: { file: 'EmbeddedWalletProvider.ts', function: 'getTransactionReceipt' },
      })
      throw e
    }
  }

  async signMessage(args: RequestArgs) {
    const account = this.getAccount()
    if (!account) {
      getLogger().error(NoWalletFoundError, {
        tags: { file: 'EmbeddedWalletProvider.ts', function: 'signMessage' },
      })
      throw NoWalletFoundError
    }
    return await account.signMessage({ message: args.params?.[0] })
  }

  async sign(args: RequestArgs) {
    const account = this.getAccount()
    if (!account) {
      getLogger().error(NoWalletFoundError, {
        tags: { file: 'EmbeddedWalletProvider.ts', function: 'sign' },
      })
      throw NoWalletFoundError
    }
    return await account.signMessage(args.params?.[0])
  }

  async signTypedData(args: RequestArgs) {
    const account = this.getAccount()
    if (!account) {
      getLogger().error(NoWalletFoundError, {
        tags: { file: 'EmbeddedWalletProvider.ts', function: 'signTypedData' },
      })
      throw NoWalletFoundError
    }
    if (!args.params) {
      throw new Error('Missing params')
    }

    if (!args.params[0]) {
      throw new Error('Missing domain')
    }

    return await account.signTypedData(JSON.parse(args.params[1]))
  }
}

export const embeddedWalletProvider = EmbeddedWalletProvider.getInstance()
