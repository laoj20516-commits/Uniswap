/**
 * Chart / lightweight-charts Jest doubles（对齐 `jestNockCompatibleFetch` 的桥接思路）。
 *
 * - **壳层单测**（stale UI、touch、`Chart` 布局）：用 {@link createNoOpChartModelCtor} 作为 `Chart` 的 `Model` 注入点，
 *   不构造真实 `ChartModel` / canvas（类比 fetch 桥对非 `http:`/`https:` URL 走 `upstreamFetch` 透传）。
 * - **子类单测**（须跑 `ChartModel` 逻辑）：在**加载被测模块之前**调用 {@link installJestNoOpLightweightChartsCreateChart}，
 *   `afterEach` 里 {@link restoreJestNoOpLightweightChartsCreateChart}；勿在 `jest.mock('lightweight-charts')` 工厂里引用外层变量
 *   （Jest 隔离 factory，`createChart` 可能对已 import 的 `ChartModel` 仍返回 `undefined`）。
 */
import type { ChartModel, ChartModelParams } from 'components/Charts/ChartModel'
import type { SeriesDataItemType } from 'components/Charts/types'
import type { IChartApi } from 'lightweight-charts'

/** `Chart` 在 effect 里对 `Model` 实例调用的最小表面。 */
export type ChartModelLike<TDataType extends SeriesDataItemType = SeriesDataItemType> = {
  tooltipId: string
  updateOptions: (params: ChartModelParams<TDataType>) => void
  fitContent: () => void
  remove: () => void
}

/** `ChartModel` 构造里用到的 `IChartApi` 最小表面。 */
export type NoOpLightweightChartsApi = {
  subscribeCrosshairMove: jest.Mock
  applyOptions: jest.Mock
  timeScale: jest.Mock
  priceScale: jest.Mock
  paneSize: jest.Mock
  remove: jest.Mock
}

export function createNoOpLightweightChartsApi(): NoOpLightweightChartsApi {
  return {
    subscribeCrosshairMove: jest.fn(),
    applyOptions: jest.fn(),
    timeScale: jest.fn(() => ({ fitContent: jest.fn() })),
    priceScale: jest.fn(() => ({ width: jest.fn(() => 0) })),
    paneSize: jest.fn(() => ({ width: 240, height: 120 })),
    remove: jest.fn(),
  }
}

/**
 * 供 `Chart` 壳层测试注入的 no-op `Model` 构造器（不调用 `lightweight-charts`）。
 */
export function createNoOpChartModelCtor<TDataType extends SeriesDataItemType>(): new (
  chartDiv: HTMLDivElement,
  params: ChartModelParams<TDataType>,
) => ChartModelLike<TDataType> {
  return class NoOpChartModel implements ChartModelLike<TDataType> {
    public tooltipId = 'chart-tooltip-test'

    constructor(_chartDiv: HTMLDivElement, _params: ChartModelParams<TDataType>) {}

    updateOptions(_params: ChartModelParams<TDataType>): void {}

    fitContent(): void {}

    remove(): void {}
  }
}

/** `Chart` 的 `Model` prop 需要 `ChartModel` 子类类型；壳层测试用此断言。 */
export function asChartModelCtor<TDataType extends SeriesDataItemType>(
  ctor: new (chartDiv: HTMLDivElement, params: ChartModelParams<TDataType>) => ChartModelLike<TDataType>,
): new (chartDiv: HTMLDivElement, params: ChartModelParams<TDataType>) => ChartModel<TDataType> {
  return ctor as never
}

let lastNoOpCreateChartMock: jest.MockedFunction<() => IChartApi> | null = null
let createChartSpy: jest.SpiedFunction<typeof import('lightweight-charts').createChart> | null = null

/**
 * 在**尚未** `import` 使用 `createChart` 的模块之前调用；对已缓存的命名绑定无效。
 */
export function installJestNoOpLightweightChartsCreateChart(): jest.MockedFunction<() => IChartApi> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- 与 `jestNockCompatibleFetch` 一致，运行时取模块
  const lightweightCharts = require('lightweight-charts') as typeof import('lightweight-charts')
  const api = createNoOpLightweightChartsApi() as unknown as IChartApi
  const impl = jest.fn(() => api)
  createChartSpy = jest.spyOn(lightweightCharts, 'createChart').mockImplementation(impl)
  lastNoOpCreateChartMock = impl
  return impl
}

/** 每例结束后恢复；全局 `beforeEach` 可调用 {@link reapplyJestNoOpLightweightChartsCreateChartBindings} 与 fetch 桥一致。 */
export function restoreJestNoOpLightweightChartsCreateChart(): void {
  createChartSpy?.mockRestore()
  createChartSpy = null
  lastNoOpCreateChartMock = null
}

/** 其它 setup 若 `mockRestore` 掉 `createChart`，把 no-op 实现绑回去。 */
export function reapplyJestNoOpLightweightChartsCreateChartBindings(): void {
  if (lastNoOpCreateChartMock != null && createChartSpy != null) {
    createChartSpy.mockImplementation(lastNoOpCreateChartMock)
  }
}
