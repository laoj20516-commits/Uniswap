import { _DJB2 } from '@statsig/client-core'
import { serializeStatsigInitializeBootstrapJson } from 'uniswap/src/features/gating/sdk/serializeStatsigInitializeBootstrapJson'

describe('serializeStatsigInitializeBootstrapJson', () => {
  it('should normalize local backend camelCase gates and djb2-hash keys for js-client bootstrap', () => {
    const json = serializeStatsigInitializeBootstrapJson(
      { userID: 'u1' },
      {
        feature_gates: {
          embedded_wallet: {
            name: 'embedded_wallet',
            value: true,
            ruleID: 'local-rule',
            idType: 'userID',
            secondaryExposures: [],
          },
        },
        dynamic_configs: {},
        has_updates: true,
        time: 123,
      },
    )
    const parsed = JSON.parse(json) as {
      feature_gates: Record<string, { rule_id: string; value: boolean } | undefined>
      hash_used: string
      user: { userID: string }
    }
    const gate = parsed.feature_gates[_DJB2('embedded_wallet')]
    expect(parsed.hash_used).toBe('djb2')
    expect(gate).toBeDefined()
    expect(gate?.value).toBe(true)
    expect(gate?.rule_id).toBe('local-rule')
    expect(parsed.user.userID).toBe('u1')
  })

  it('should accept production gateway snake_case initialize shape', () => {
    const json = serializeStatsigInitializeBootstrapJson(
      { userID: 'probe', statsigEnvironment: { tier: 'development' } } as Parameters<
        typeof serializeStatsigInitializeBootstrapJson
      >[0],
      {
        feature_gates: {
          embedded_wallet: {
            name: 'embedded_wallet',
            value: false,
            rule_id: 'production-rule',
            id_type: 'userID',
            secondary_exposures: [],
          },
        },
        dynamic_configs: {
          swap_settings: {
            name: 'swap_settings',
            value: { foo: 1 },
            rule_id: 'production-config',
            secondary_exposures: [],
          },
        },
        has_updates: true,
        time: 1_700_000_000,
      },
    )
    const parsed = JSON.parse(json) as {
      feature_gates: Record<string, { rule_id: string }>
      dynamic_configs: Record<string, { rule_id: string; value: Record<string, unknown> }>
    }
    expect(parsed.feature_gates[_DJB2('embedded_wallet')]?.rule_id).toBe('production-rule')
    expect(parsed.dynamic_configs[_DJB2('swap_settings')]?.value).toEqual({ foo: 1 })
  })
})
