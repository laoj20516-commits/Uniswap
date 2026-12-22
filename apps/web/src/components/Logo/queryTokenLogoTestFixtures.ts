import type { PartialMessage } from '@bufbuild/protobuf'
import type { TokenProject } from '@uniswap/client-explore/dist/uniswap/explore/v1/service_pb'
import { TimePeriod } from 'graphql/data/util'
import { convertTokenStatsToTokenStat } from 'state/explore/tokenTimePeriodPipeline'
import { createSampleTokenStats } from 'state/explore/exploreStatsTestFixtures'
import type { TokenStat } from 'state/explore/types'
import { getChainUrlParam } from 'utils/chainParams'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

const DEFAULT_USDC_MAINNET = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'

/** Test overrides — `project` accepts plain ConnectRPC partials, not full `TokenProject` Message instances. */
type CreateQueryTokenLogoTokenStatParams = Omit<Partial<TokenStat>, 'project'> & {
  project?: PartialMessage<TokenProject>
}

/** Merge canonical logo URL with other Explore row overrides (avoids spread typing noise in tests). */
export function withQueryTokenLogoUrl(
  url: string,
  overrides: Omit<CreateQueryTokenLogoTokenStatParams, 'project' | 'logo'> = {},
): CreateQueryTokenLogoTokenStatParams {
  return { ...overrides, project: { logo: { url } } }
}

function resolveLogoUrlFromOverrides(overrides: CreateQueryTokenLogoTokenStatParams): string | undefined {
  const projectUrl = overrides.project?.logo?.url?.trim()
  if (projectUrl) {
    return projectUrl
  }
  return overrides.logo?.trim() || undefined
}

function buildTokenStatProject(
  logoUrl: string | undefined,
  projectOverride?: PartialMessage<TokenProject>,
): PartialMessage<TokenProject> | undefined {
  if (!logoUrl && !projectOverride) {
    return undefined
  }
  return {
    ...projectOverride,
    logo: {
      ...projectOverride?.logo,
      ...(logoUrl ? { url: logoUrl } : {}),
    },
  }
}

/**
 * Explore `TokenStat` for {@link QueryTokenLogo} tests — logo on `project.logo.url`
 * (canonical); flat `logo` in overrides is mapped into `project` for convenience.
 */
export function createQueryTokenLogoTokenStat(
  overrides: CreateQueryTokenLogoTokenStatParams = {},
): TokenStat {
  const chainUrlParam = overrides.chain ?? getChainUrlParam(UniverseChainId.Mainnet)
  const logoUrl = resolveLogoUrlFromOverrides(overrides)
  const project = buildTokenStatProject(logoUrl, overrides.project)

  const proto = createSampleTokenStats({
    address: overrides.address ?? DEFAULT_USDC_MAINNET,
    symbol: overrides.symbol ?? 'USDC',
    name: overrides.name ?? 'USD Coin',
    ...(project ? { project } : {}),
  })
  const stat = convertTokenStatsToTokenStat(proto, TimePeriod.DAY)
  const { logo: _legacyLogo, project: _project, chain: _chain, ...rest } = overrides
  return {
    ...stat,
    chain: chainUrlParam,
    ...rest,
    ...(project ? { project } : {}),
  } as TokenStat
}

/** Explore row with empty `chain` (unmapped → Mainnet in {@link QueryTokenLogo}). */
export function createQueryTokenLogoTokenStatMissingChain(
  overrides: Omit<CreateQueryTokenLogoTokenStatParams, 'chain'> = {},
): TokenStat {
  return createQueryTokenLogoTokenStat({ ...overrides, chain: '' })
}
