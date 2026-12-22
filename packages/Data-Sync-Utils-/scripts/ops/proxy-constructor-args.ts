import {
  AbiCoder,
  Interface,
  concat,
  getAddress,
  getCreate2Address,
  keccak256,
} from 'ethers';

const initializeInterface = new Interface(['function initialize(address owner, address factory)']);

/** `initialize(owner, factory)` calldata the Factory passes to every node proxy. */
export function nodeInitializeData(owner: string, factory: string): string {
  return initializeInterface.encodeFunctionData('initialize', [getAddress(owner), getAddress(factory)]);
}

export interface ProxyConstructorArgs {
  implementation: string;
  initData: string;
  owner: string;
  ownerNonce: bigint;
}

/**
 * Constructor arguments of a node proxy deployed by a CREATE2 Factory. The proxy
 * keeps neither its first implementation (it has been upgraded since) nor its
 * first owner (ops/owner may have changed), so candidates are tried until one
 * reproduces the proxy address: CREATE2(factory, keccak256(abi.encode(owner,
 * nonce)), keccak256(ERC1967Proxy creation code ++ abi.encode(implementation,
 * initialize(owner, factory)))). Returns undefined when nothing matches.
 */
export function findCreate2ProxyConstructorArgs(input: {
  proxy: string;
  factory: string;
  proxyCreationCode: string;
  candidates: ReadonlyArray<{ owner: string; ownerNonceCount: bigint }>;
  implementations: readonly string[];
}): ProxyConstructorArgs | undefined {
  const proxy = getAddress(input.proxy);
  const factory = getAddress(input.factory);
  const coder = AbiCoder.defaultAbiCoder();
  const implementations = [...new Set(input.implementations.map(address => getAddress(address)))];
  for (const { owner: rawOwner, ownerNonceCount } of input.candidates) {
    const owner = getAddress(rawOwner);
    const initData = nodeInitializeData(owner, factory);
    for (let ownerNonce = 0n; ownerNonce < ownerNonceCount; ownerNonce += 1n) {
      const salt = keccak256(coder.encode(['address', 'uint256'], [owner, ownerNonce]));
      for (const implementation of implementations) {
        const initCode = concat([
          input.proxyCreationCode,
          coder.encode(['address', 'bytes'], [implementation, initData]),
        ]);
        if (getCreate2Address(factory, salt, keccak256(initCode)) === proxy) {
          return { implementation, initData, owner, ownerNonce };
        }
      }
    }
  }
  return undefined;
}
