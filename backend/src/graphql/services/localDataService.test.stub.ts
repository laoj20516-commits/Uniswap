/**
 * Jest 可选映射到本文件时，提供与生产同形的 `getLocalPoolsByChainId`（数据来自已提交的 `__fixtures__/localPools.min.json`）。
 * 勿再返回空数组；缺文件时抛错，便于 CI 发现 fixture 丢失或 JSON 损坏。
 */
export { loadLocalPoolsFixture as getLocalPoolsByChainId, loadLocalPoolsFixture, clearLocalPoolsFixtureCache } from './localPoolsFixture.js'
