import { parse, type DocumentNode } from 'graphql'

/**
 * Navbar SearchTokensWeb — **exact** selection set from apps/web generated hook
 * (`SearchTokensWeb` + `SimpleTokenDetails` / feeData / protectionInfo fragments).
 * Warmup must mirror production GraphQL or first live search hits cold feeData/protectionInfo (~5s/token).
 */
export const PLAYWRIGHT_SEARCH_TOKENS_WEB_DOCUMENT: DocumentNode = parse(/* GraphQL */ `
  query SearchTokensWeb($searchQuery: String!, $chains: [Chain!], $tokenSearchV2Enabled: Boolean) {
    searchTokens(
      searchQuery: $searchQuery
      chains: $chains
      tokenSearchV2Enabled: $tokenSearchV2Enabled
    ) {
      ...SimpleTokenDetails
      id
      decimals
      name
      chain
      standard
      address
      symbol
      market(currency: USD) {
        id
        price {
          id
          value
          currency
          __typename
        }
        pricePercentChange(duration: DAY) {
          id
          value
          __typename
        }
        volume24H: volume(duration: DAY) {
          id
          value
          currency
          __typename
        }
        __typename
      }
      project {
        id
        name
        logo {
          id
          url
          __typename
        }
        safetyLevel
        isSpam
        __typename
      }
      __typename
    }
  }

  fragment SimpleTokenDetails on Token {
    ...TokenBasicInfoParts
    project {
      id
      isSpam
      logo {
        id
        url
        __typename
      }
      name
      safetyLevel
      __typename
    }
    ...TokenFeeDataParts
    ...TokenProtectionInfoParts
    __typename
  }

  fragment TokenBasicInfoParts on Token {
    id
    address
    chain
    decimals
    name
    standard
    symbol
    __typename
  }

  fragment TokenFeeDataParts on Token {
    feeData {
      buyFeeBps
      sellFeeBps
      __typename
    }
    __typename
  }

  fragment TokenProtectionInfoParts on Token {
    protectionInfo {
      result
      attackTypes
      blockaidFees {
        buy
        sell
        transfer
        __typename
      }
      __typename
    }
    __typename
  }
`)

/**
 * TokenProjects — exact selection set from packages/uniswap `queries.graphql`
 * (TokenBasicInfo + feeData + protectionInfo). Diary 20260809-131607: cold batches ~5–7s.
 */
export const PLAYWRIGHT_TOKEN_PROJECTS_DOCUMENT: DocumentNode = parse(/* GraphQL */ `
  query TokenProjects($contracts: [ContractInput!]!) {
    tokenProjects(contracts: $contracts) {
      id
      logo {
        id
        url
        __typename
      }
      safetyLevel
      tokens {
        ...TokenBasicInfoParts
        ...TokenFeeDataParts
        ...TokenProtectionInfoParts
        __typename
      }
      __typename
    }
  }

  fragment TokenBasicInfoParts on Token {
    id
    address
    chain
    decimals
    name
    standard
    symbol
    __typename
  }

  fragment TokenFeeDataParts on Token {
    feeData {
      buyFeeBps
      sellFeeBps
      __typename
    }
    __typename
  }

  fragment TokenProtectionInfoParts on Token {
    protectionInfo {
      result
      attackTypes
      blockaidFees {
        buy
        sell
        transfer
        __typename
      }
      __typename
    }
    __typename
  }
`)

/**
 * Token — TokenParts selection (basic + project + feeData + protectionInfo).
 * Diary 20260809-131607: first Token GraphQL ~5.3s concurrent with TokenProjects.
 */
export const PLAYWRIGHT_TOKEN_DOCUMENT: DocumentNode = parse(/* GraphQL */ `
  query Token($chain: Chain!, $address: String) {
    token(chain: $chain, address: $address) {
      ...TokenBasicInfoParts
      project {
        id
        isSpam
        logo {
          id
          url
          __typename
        }
        name
        safetyLevel
        spamCode
        tokens {
          chain
          address
          __typename
        }
        __typename
      }
      ...TokenFeeDataParts
      ...TokenProtectionInfoParts
      __typename
    }
  }

  fragment TokenBasicInfoParts on Token {
    id
    address
    chain
    decimals
    name
    standard
    symbol
    __typename
  }

  fragment TokenFeeDataParts on Token {
    feeData {
      buyFeeBps
      sellFeeBps
      __typename
    }
    __typename
  }

  fragment TokenProtectionInfoParts on Token {
    protectionInfo {
      result
      attackTypes
      blockaidFees {
        buy
        sell
        transfer
        __typename
      }
      __typename
    }
    __typename
  }
`)

/**
 * Swap shell first paint — exact QuickTokenBalancesWeb selection set from
 * packages/uniswap/.../web/portfolios.graphql. Diary 20260811-100839: cold first hit ~12s.
 */
export const PLAYWRIGHT_QUICK_TOKEN_BALANCES_WEB_DOCUMENT: DocumentNode = parse(/* GraphQL */ `
  query QuickTokenBalancesWeb($ownerAddress: String!, $chains: [Chain!]!) {
    portfolios(ownerAddresses: [$ownerAddress], chains: $chains) {
      id
      tokenBalances {
        ...QuickTokenBalanceParts
        __typename
      }
      __typename
    }
  }

  fragment QuickTokenBalanceParts on TokenBalance {
    id
    quantity
    denominatedValue {
      id
      value
      currency
      __typename
    }
    token {
      id
      address
      chain
      standard
      __typename
    }
    __typename
  }
`)
