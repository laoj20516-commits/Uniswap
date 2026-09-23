import { describe, expect, it } from '@jest/globals'
import {
  SWAP_PAGE_LAYER_DEFAULTS,
  SWAP_PAGE_LAYER_NAME,
  buildLocalStatsigLayerConfigs,
  resolveLocalStatsigLayerResponse,
} from './statsigLocalLayerConfigs.js'

describe('statsigLocalLayerConfigs', () => {
  it('should include swap-page layer defaults in initialize map', () => {
    const layers = buildLocalStatsigLayerConfigs('test-user')
    expect(layers[SWAP_PAGE_LAYER_NAME]?.value).toEqual(SWAP_PAGE_LAYER_DEFAULTS)
    expect(layers[SWAP_PAGE_LAYER_NAME]?.idType).toBe('userID')
  })

  it('should resolve swap-page on get_layer and empty value for unknown layers', () => {
    const swapPage = resolveLocalStatsigLayerResponse(SWAP_PAGE_LAYER_NAME, 'layer-user')
    expect(swapPage.name).toBe(SWAP_PAGE_LAYER_NAME)
    expect(swapPage.value).toEqual(SWAP_PAGE_LAYER_DEFAULTS)

    const unknown = resolveLocalStatsigLayerResponse('other-layer')
    expect(unknown.name).toBe('other-layer')
    expect(unknown.value).toEqual({})
  })
})
