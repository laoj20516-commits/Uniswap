import { AccountType } from 'uniswap/src/features/accounts/types'

// Address is global from root index.d.ts. Validation: utilities/src/addresses.
export interface SearchableRecipient {
  address: Address
  name?: string | null
  isUnitag?: boolean
  type?: AccountType
}
