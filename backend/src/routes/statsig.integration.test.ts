/**
 * Integration tests for local Statsig proxy: real Express + supertest, no mocks of router logic.
 * Request bodies mirror `@statsig/js-client` initialize / check_gate / get_experiment / get_dynamic_config.
 *
 * Run: `yarn test --runTestsByPath src/routes/statsig.integration.test.ts` (from backend/)
 */
import { beforeEach, describe, expect, it } from '@jest/globals'
import express from 'express'
import request from 'supertest'
import type { Express } from 'express'

import statsigRouter, { buildLocalStatsigInitializeResponse, clearFeatureFlagCache } from './statsig.js'
import { DynamicConfigs } from './gatingConfigs.js'
import { SWAP_PAGE_LAYER_DEFAULTS, SWAP_PAGE_LAYER_NAME } from './statsigLocalLayerConfigs.js'

function createTestApp(): Express {
  const app = express()
  app.use(express.json())
  app.use('/v1/statsig-proxy', statsigRouter)
  return app
}

/** Same shape Statsig JS client posts to `initialize` (see `@statsig/js-client` Network + `_populateRequestBody`). */
function statsigInitializeBody(tier: string) {
  return {
    user: {
      userID: 'integration-test-user',
      statsigEnvironment: { tier },
    },
    hash: 'djb2',
    deltasResponseRequested: false,
  }
}

describe('Statsig local proxy (tier rules, real HTTP)', () => {
  let app: Express

  beforeEach(() => {
    app = createTestApp()
    clearFeatureFlagCache()
  })

  it('POST /initialize — development tier enables embedded_wallet when FEATURE_FLAG not set', async () => {
    const res = await request(app)
      .post('/v1/statsig-proxy/initialize')
      .send(statsigInitializeBody('development'))
      .expect(200)

    expect(res.body.feature_gates.embedded_wallet?.value).toBe(true)
    expect(res.body.feature_gates['smart-wallet']?.value).toBe(true)
  })

  it('POST /initialize — includes swap-page layer configs for client bootstrap', async () => {
    const res = await request(app)
      .post('/v1/statsig-proxy/initialize')
      .send(statsigInitializeBody('development'))
      .expect(200)

    expect(res.body.layer_configs[SWAP_PAGE_LAYER_NAME]?.value).toEqual(SWAP_PAGE_LAYER_DEFAULTS)
  })

  it('POST /get_layer — returns swap-page defaults', async () => {
    const res = await request(app)
      .post('/v1/statsig-proxy/get_layer')
      .send({
        layerName: SWAP_PAGE_LAYER_NAME,
        user: { userID: 'integration-test-user', statsigEnvironment: { tier: 'development' } },
      })
      .expect(200)

    expect(res.body.name).toBe(SWAP_PAGE_LAYER_NAME)
    expect(res.body.value).toEqual(SWAP_PAGE_LAYER_DEFAULTS)
  })

  it('buildLocalStatsigInitializeResponse — layer_configs match HTTP initialize', async () => {
    const body = statsigInitializeBody('development')
    const direct = buildLocalStatsigInitializeResponse(body)
    const http = await request(app).post('/v1/statsig-proxy/initialize').send(body).expect(200)

    expect(direct.layer_configs[SWAP_PAGE_LAYER_NAME]?.value).toEqual(SWAP_PAGE_LAYER_DEFAULTS)
    expect(http.body.layer_configs[SWAP_PAGE_LAYER_NAME]?.value).toEqual(SWAP_PAGE_LAYER_DEFAULTS)
  })

  it('POST /initialize — staging vs production: dummy_flag_test and swap_config tradingApiSwapRequestMs', async () => {
    const resStaging = await request(app)
      .post('/v1/statsig-proxy/initialize')
      .send(statsigInitializeBody('staging'))
      .expect(200)

    const resProd = await request(app)
      .post('/v1/statsig-proxy/initialize')
      .send(statsigInitializeBody('production'))
      .expect(200)

    expect(resStaging.body.feature_gates.dummy_flag_test.value).toBe(true)
    expect(resProd.body.feature_gates.dummy_flag_test.value).toBe(false)

    expect(resStaging.body.dynamic_configs[DynamicConfigs.Swap].value.tradingApiSwapRequestMs).toBe(45000)
    expect(resProd.body.dynamic_configs[DynamicConfigs.Swap].value.tradingApiSwapRequestMs).toBe(30000)
    expect(resProd.body.dynamic_configs[DynamicConfigs.Permit2MismatchDelegates].value.delegateAddresses).toEqual(
      [],
    )
  })

  it('POST /check_gate — respects user.statsigEnvironment.tier', async () => {
    const staging = await request(app)
      .post('/v1/statsig-proxy/check_gate')
      .send({
        gateName: 'dummy_flag_test',
        user: { statsigEnvironment: { tier: 'staging' } },
      })
      .expect(200)

    const production = await request(app)
      .post('/v1/statsig-proxy/check_gate')
      .send({
        gateName: 'dummy_flag_test',
        user: { statsigEnvironment: { tier: 'production' } },
      })
      .expect(200)

    expect(staging.body.value).toBe(true)
    expect(production.body.value).toBe(false)
  })

  it('POST /get_experiment private_rpc — tier overlays refund_percent', async () => {
    const staging = await request(app)
      .post('/v1/statsig-proxy/get_experiment')
      .send({
        experimentName: 'private_rpc',
        user: { statsigEnvironment: { tier: 'staging' } },
      })
      .expect(200)

    const production = await request(app)
      .post('/v1/statsig-proxy/get_experiment')
      .send({
        experimentName: 'private_rpc',
        user: { statsigEnvironment: { tier: 'production' } },
      })
      .expect(200)

    expect(staging.body.value.refund_percent).toBe(55)
    expect(production.body.value.refund_percent).toBe(50)
  })

  it('POST /get_dynamic_config — merge swap_config overlay for staging', async () => {
    const res = await request(app)
      .post('/v1/statsig-proxy/get_dynamic_config')
      .send({
        configName: DynamicConfigs.Swap,
        user: { statsigEnvironment: { tier: 'staging' } },
      })
      .expect(200)

    expect(res.body.value.tradingApiSwapRequestMs).toBe(45000)
    expect(res.body.name).toBe(DynamicConfigs.Swap)
  })

  it('GET /flags — query tier=staging vs tier=production', async () => {
    const st = await request(app).get('/v1/statsig-proxy/flags').query({ tier: 'staging' }).expect(200)
    const pr = await request(app).get('/v1/statsig-proxy/flags').query({ tier: 'production' }).expect(200)

    expect(st.body.tier).toBe('staging')
    expect(pr.body.tier).toBe('production')
    expect(st.body.web.dummy_flag_test).toBe(true)
    expect(pr.body.web.dummy_flag_test).toBe(false)
  })

  it('GET /sdk-config — lists tiers aligned with interface StatsigEnvName', async () => {
    const res = await request(app).get('/v1/statsig-proxy/sdk-config').expect(200)
    expect(res.body.statsigEnvironmentTiers.sort()).toEqual(['beta', 'development', 'production', 'staging'])
    expect(res.body.clientKey).toBe('local-statsig-dev-client-key')
  })
})
