import { 
  parseAbi, 
  getAddress, 
  encodeFunctionData, 
  hexToSignature,
  Address,
  parseUnits,
  formatUnits,
  zeroAddress,
  maxUint256,
  isAddress,
  keccak256,
  encodeAbiParameters,
  encodePacked,
  toHex
} from 'viem';

// EIP-2612 标准 ABI
export const EIP2612_ABI = parseAbi([
  'function permit(address owner, address spender, uint256 value, uint256 deadline, uint8 v, bytes32 r, bytes32 s)',
  'function nonces(address owner) view returns (uint256)',
  'function DOMAIN_SEPARATOR() view returns (bytes32)',
  'function name() view returns (string)',
  'function symbol() view returns (string)',
  'function version() view returns (string)',
  'function decimals() view returns (uint8)'
]);

// 签名参数类型
export interface PermitParams {
  tokenAddress: Address;    // 代币合约地址
  spender: Address;         // 授权使用者地址
  value: bigint;           // 授权数量
  deadline: number;        // 过期时间戳（秒）
}

// 签名结果类型
export interface PermitData {
  owner: Address;           // 所有者地址
  spender: Address;         // 被授权者地址
  value: bigint;           // 授权金额
  nonce: bigint;           // 当前nonce
  deadline: number;        // 截止时间
  tokenAddress: Address;    // 代币地址
  tokenName: string;       // 代币名称
  tokenSymbol: string;     // 代币符号
  v: number;              // 签名的v
  r: `0x${string}`;      // 签名的r
  s: `0x${string}`;      // 签名的s
}

// 构建 EIP-712 域分隔符
export async function buildDomainSeparator(
  tokenAddress: Address,
  publicClient: any
): Promise<`0x${string}`> {
  const [name, version, chainId] = await Promise.all([
    publicClient.readContract({
      address: tokenAddress,
      abi: EIP2612_ABI,
      functionName: 'name'
    }),
    publicClient.readContract({
      address: tokenAddress,
      abi: EIP2612_ABI,
      functionName: 'version'
    }),
    publicClient.getChainId()
  ]);

  return keccak256(
    encodeAbiParameters(
      [
        { type: 'bytes32' },
        { type: 'bytes32' },
        { type: 'bytes32' },
        { type: 'uint256' },
        { type: 'address' }
      ],
      [
        keccak256(toHex('EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)')),
        keccak256(toHex(name)),
        keccak256(toHex(version)),
        BigInt(chainId),
        tokenAddress
      ]
    )
  );
}

// 构建 Permit 消息哈希
export function buildPermitMessage(
  owner: Address,
  spender: Address,
  value: bigint,
  nonce: bigint,
  deadline: number,
  domainSeparator: `0x${string}`
): `0x${string}` {
  return keccak256(
    encodePacked(
      ['bytes1', 'bytes1', 'bytes32', 'bytes32'],
      [
        '0x19',
        '0x01',
        domainSeparator,
        keccak256(
          encodeAbiParameters(
            [
              { type: 'bytes32' },
              { type: 'address' },
              { type: 'address' },
              { type: 'uint256' },
              { type: 'uint256' },
              { type: 'uint256' }
            ],
            [
              keccak256(toHex('Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)')),
              owner,
              spender,
              value,
              nonce,
              BigInt(deadline)
            ]
          )
        )
      ]
    )
  );
}

// 签名 Permit
export async function signPermit(
  params: PermitParams,
  publicClient: any,
  walletClient: any
): Promise<PermitData> {
  const { tokenAddress, spender, value, deadline } = params;
  const owner = walletClient.account.address;

  // 获取代币信息
  const [name, symbol, decimals, nonce] = await Promise.all([
    publicClient.readContract({
      address: tokenAddress,
      abi: EIP2612_ABI,
      functionName: 'name'
    }),
    publicClient.readContract({
      address: tokenAddress,
      abi: EIP2612_ABI,
      functionName: 'symbol'
    }),
    publicClient.readContract({
      address: tokenAddress,
      abi: EIP2612_ABI,
      functionName: 'decimals'
    }),
    publicClient.readContract({
      address: tokenAddress,
      abi: EIP2612_ABI,
      functionName: 'nonces',
      args: [owner]
    })
  ]);

  // 构建域分隔符
  const domainSeparator = await buildDomainSeparator(tokenAddress, publicClient);

  // 构建消息哈希
  const messageHash = buildPermitMessage(
    owner,
    spender,
    value,
    nonce,
    deadline,
    domainSeparator
  );

  // 签名消息
  const signature = await walletClient.signMessage({
    message: { raw: messageHash }
  });

  // 解析签名
  const { v, r, s } = hexToSignature(signature);

  return {
    owner,
    spender,
    value,
    nonce,
    deadline,
    tokenAddress,
    tokenName: name,
    tokenSymbol: symbol,
    v: Number(v),
    r,
    s
  };
}

// 提交 Permit 交易
export async function submitPermit(
  permitData: PermitData,
  publicClient: any
): Promise<`0x${string}`> {
  const {
    owner,
    spender,
    value,
    deadline,
    v,
    r,
    s
  } = permitData;

  // 构建交易数据
  const data = encodeFunctionData({
    abi: EIP2612_ABI,
    functionName: 'permit',
    args: [owner, spender, value, BigInt(deadline), v, r, s]
  });

  // 发送交易
  const hash = await publicClient.sendTransaction({
    to: permitData.tokenAddress,
    data
  });

  return hash;
} 