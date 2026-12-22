/**
 * Experiment parameter names
 *
 * These must match parameter names on Statsig within an experiment
 */
export enum Experiments {
  SwapPresets = 'swap_presets',
  PriceUxUpdate = 'price_ux_update',
  PrivateRpc = 'private_rpc',
  NativeTokenPercentageBuffer = 'lp_native_buffer',
}

export enum Layers {
  SwapPage = 'swap-page',
}

// experiment groups

export enum NativeTokenPercentageBufferExperimentGroup {
  Control = 'Control',
  Buffer1 = 'Buffer1',
}

// experiment properties

export enum ArbitrumXV2SamplingProperties {
  RoutingType = 'routingType',
}

export enum SwapPresetsProperties {
  InputEnabled = 'inputEnabled',
  OutputEnabled = 'outputEnabled',
}

export enum PriceUxUpdateProperties {
  UpdatedPriceUX = 'updatedPriceUX',
}

export enum PrivateRpcProperties {
  FlashbotsEnabled = 'flashbots_enabled',
  RefundPercent = 'refund_percent',
  /**
   * Optional override for Protect `url=` (read-only JSON-RPC). Empty = use chain private HTTP RPC.
   * @see https://docs.flashbots.net/flashbots-protect/settings-guide#custom-read-rpc
   */
  FlashbotsReadRpcUrl = 'flashbots_read_rpc_url',
  /**
   * JSON array: `[{ "address": "0x…", "percent": 40 }, …]`. Sum of `percent` must be &lt; 100.
   * Empty / invalid = fall back to legacy single `refund` via {@link PrivateRpcProperties.RefundPercent} + signer.
   */
  FlashbotsMevRefundsJson = 'flashbots_mev_refunds_json',
}

export enum NativeTokenPercentageBufferProperties {
  BufferSize = 'bufferSize',
}

export type ExperimentProperties = {
  [Experiments.SwapPresets]: SwapPresetsProperties
  [Experiments.PriceUxUpdate]: PriceUxUpdateProperties
  [Experiments.PrivateRpc]: PrivateRpcProperties
  [Experiments.NativeTokenPercentageBuffer]: NativeTokenPercentageBufferProperties
}

// will be a spread of all experiment properties in that layer
export const LayerProperties: Record<Layers, string[]> = {
  [Layers.SwapPage]: Object.values({ ...SwapPresetsProperties, ...PriceUxUpdateProperties }),
}
