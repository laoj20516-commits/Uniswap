import type { SearchTokensWebQuery } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import {
  Chain,
  ProtectionResult,
  SafetyLevel,
  TokenStandard,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'

export type GqlSearchToken = NonNullable<NonNullable<SearchTokensWebQuery['searchTokens']>[number]>

/** Deep-partial `project` / `logo` so tests can override only `project.logo.url` (merged with defaults). */
type CreateGqlSearchTokenProjectOverride = Partial<
  Omit<NonNullable<GqlSearchToken['project']>, 'logo'>
> & {
  logo?: Partial<NonNullable<NonNullable<GqlSearchToken['project']>['logo']>>
}

export type CreateGqlSearchTokenParams = Pick<GqlSearchToken, 'id' | 'chain'> &
  Omit<Partial<GqlSearchToken>, 'project'> & {
    project?: CreateGqlSearchTokenProjectOverride
  }

/** Default `project` block — fields match `SimpleToken.graphql` / `TokenBasicProjectParts`. */
function createSimpleTokenProject(logoUrl = ''): NonNullable<GqlSearchToken['project']> {
  return {
    __typename: 'TokenProject',
    id: 'test-project',
    name: 'Test Token',
    isSpam: false,
    safetyLevel: SafetyLevel.Verified,
    logo: {
      __typename: 'Image',
      id: 'test-logo',
      url: logoUrl,
    },
  }
}

/** Defaults for `TokenFeeDataParts` + `TokenProtectionInfoParts` on `SimpleTokenDetails`. */
function createSimpleTokenFeeAndProtection(): Pick<GqlSearchToken, 'feeData' | 'protectionInfo'> {
  return {
    feeData: {
      __typename: 'FeeData',
    },
    protectionInfo: {
      __typename: 'ProtectionInfo',
      result: ProtectionResult.Benign,
      attackTypes: [],
      blockaidFees: {
        __typename: 'BlockaidFees',
      },
    },
  }
}

/**
 * `SearchTokensWeb` row shaped like `SimpleTokenDetails` (`TokenBasicInfoParts` + project + fee/protection).
 */
export function createGqlSearchToken(params: CreateGqlSearchTokenParams): GqlSearchToken {
  const { id, chain, project, ...rest } = params
  const base: GqlSearchToken = {
    __typename: 'Token',
    id,
    chain,
    address: undefined,
    decimals: 18,
    name: 'Test Token',
    symbol: 'UNKNOWN',
    standard: TokenStandard.Erc20,
    project: createSimpleTokenProject(),
    ...createSimpleTokenFeeAndProtection(),
  }
  return {
    ...base,
    ...rest,
    id,
    chain,
    project: project
      ? {
          ...base.project!,
          ...project,
          logo: project.logo ? { ...base.project!.logo!, ...project.logo } : base.project!.logo,
        }
      : base.project,
  }
}

export { Chain as GqlSearchTokenChain }
