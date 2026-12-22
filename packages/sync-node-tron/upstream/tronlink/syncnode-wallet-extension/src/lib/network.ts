import {z} from 'zod'

export const NetworkIdSchema = z.enum(['mainnet', 'nile', 'shasta'])
export type NetworkId = z.infer<typeof NetworkIdSchema>

export const NETWORKS: Record<
  NetworkId,
  {label: string; chainId: string; fullHost: string; explorersHint: string}
> = {
  mainnet: {
    label: 'Mainnet',
    chainId: '0x2b6653dc',
    fullHost: 'https://api.trongrid.io',
    explorersHint: 'tronscan.org',
  },
  nile: {
    label: 'Nile',
    chainId: '0xcd8690dc',
    fullHost: 'https://nile.trongrid.io',
    explorersHint: 'nile.tronscan.org',
  },
  shasta: {
    label: 'Shasta',
    chainId: '0x94a9059e',
    fullHost: 'https://api.shasta.trongrid.io',
    explorersHint: 'shasta.tronscan.org',
  },
}

export const DEFAULT_NETWORK: NetworkId = 'nile'
