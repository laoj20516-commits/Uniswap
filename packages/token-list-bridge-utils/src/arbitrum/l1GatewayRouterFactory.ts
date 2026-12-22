import type { Interface } from '@ethersproject/abi'

type DecodeCalculateL2TokenAddressInterface = Pick<Interface, 'decodeFunctionResult'>

type L1GatewayRouterFactoryModule =
  typeof import('@arbitrum/sdk/dist/lib/abi/factories/L1GatewayRouter__factory.js')

type L1GatewayRouterFactoryClass = L1GatewayRouterFactoryModule['L1GatewayRouter__factory']

function isL1GatewayRouterFactoryClass(
  value: unknown,
): value is L1GatewayRouterFactoryClass {
  return (
    typeof value === 'function' &&
    'createInterface' in value &&
    typeof (value as L1GatewayRouterFactoryClass).createInterface === 'function'
  )
}

function resolveL1GatewayRouterFactory(
  mod: L1GatewayRouterFactoryModule,
): L1GatewayRouterFactoryClass {
  const candidate = mod.L1GatewayRouter__factory ?? mod.default
  if (!isL1GatewayRouterFactoryClass(candidate)) {
    throw new Error(
      'L1GatewayRouter__factory export missing from @arbitrum/sdk/dist/lib/abi/factories/L1GatewayRouter__factory.js',
    )
  }
  return candidate
}

/** Load ethers Interface for L1GatewayRouter (calculateL2TokenAddress, etc.). */
export async function loadL1GatewayRouterInterface(): Promise<Interface> {
  const mod: L1GatewayRouterFactoryModule = await import(
    '@arbitrum/sdk/dist/lib/abi/factories/L1GatewayRouter__factory.js'
  )
  return resolveL1GatewayRouterFactory(mod).createInterface()
}

export function decodeCalculateL2TokenAddress(
  iface: DecodeCalculateL2TokenAddressInterface,
  returnData: string,
): string {
  const decoded = iface.decodeFunctionResult('calculateL2TokenAddress', returnData)
  const l2Address = decoded[0]
  if (typeof l2Address !== 'string') {
    throw new Error(
      'calculateL2TokenAddress decode did not return an address string',
    )
  }
  return l2Address
}
