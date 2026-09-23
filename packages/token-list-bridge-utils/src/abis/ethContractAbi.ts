import type { Eth } from 'web3-eth'

/**
 * ABI shape accepted by `web3.eth.Contract` (web3-eth), avoiding duplicate web3-utils AbiItem versions in DTS.
 */
export type EthContractJsonInterface = ConstructorParameters<Eth['Contract']>[0]
