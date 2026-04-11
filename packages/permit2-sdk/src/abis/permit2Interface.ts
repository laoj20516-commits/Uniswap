import { Interface } from '@ethersproject/abi'

import permit2AbiJson from './Permit2.abi.js'

/**
 * Permit2 contract interface from generated `Permit2.abi.ts` (source: `Permit2.json`; avoids JSON ESM imports under NodeNext).
 * Use with {@link Contract} from `@ethersproject/contracts` as a {@link ContractInterface}.
 */
export const PERMIT2_INTERFACE = new Interface(JSON.stringify(permit2AbiJson))
