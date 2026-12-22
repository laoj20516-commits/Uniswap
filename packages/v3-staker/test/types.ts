/// <reference path="./matchers/beWithin.ts"/>

import type { loadFixture } from '@nomicfoundation/hardhat-network-helpers'
import { UniswapFixtureType } from './shared/fixtures'

export type LoadFixtureFunction = typeof loadFixture

export type TestContext = UniswapFixtureType & {
  subject?: Function
}
