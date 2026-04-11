"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// test/shared/fixtures.ts
var fixtures_exports = {};
__export(fixtures_exports, {
  TEST_POOL_START_TIME: () => TEST_POOL_START_TIME,
  poolFixture: () => poolFixture
});
module.exports = __toCommonJS(fixtures_exports);
var import_ethers = require("ethers");
var import_hardhat = require("hardhat");
async function factoryFixture() {
  const factoryFactory = await import_hardhat.ethers.getContractFactory("UniswapV3Factory");
  const factory = await factoryFactory.deploy();
  return { factory };
}
async function tokensFixture() {
  const tokenFactory = await import_hardhat.ethers.getContractFactory("TestERC20");
  const tokenA = await tokenFactory.deploy(import_ethers.BigNumber.from(2).pow(255));
  const tokenB = await tokenFactory.deploy(import_ethers.BigNumber.from(2).pow(255));
  const tokenC = await tokenFactory.deploy(import_ethers.BigNumber.from(2).pow(255));
  const [token0, token1, token2] = [tokenA, tokenB, tokenC].sort(
    (tokenA2, tokenB2) => tokenA2.address.toLowerCase() < tokenB2.address.toLowerCase() ? -1 : 1
  );
  return { token0, token1, token2 };
}
var TEST_POOL_START_TIME = 1601906400;
var poolFixture = async function() {
  const { factory } = await factoryFixture();
  const { token0, token1, token2 } = await tokensFixture();
  const MockTimeUniswapV3PoolDeployerFactory = await import_hardhat.ethers.getContractFactory("MockTimeUniswapV3PoolDeployer");
  const MockTimeUniswapV3PoolFactory = await import_hardhat.ethers.getContractFactory("MockTimeUniswapV3Pool");
  const calleeContractFactory = await import_hardhat.ethers.getContractFactory("TestUniswapV3Callee");
  const routerContractFactory = await import_hardhat.ethers.getContractFactory("TestUniswapV3Router");
  const swapTargetCallee = await calleeContractFactory.deploy();
  const swapTargetRouter = await routerContractFactory.deploy();
  return {
    token0,
    token1,
    token2,
    factory,
    swapTargetCallee,
    swapTargetRouter,
    createPool: async (fee, tickSpacing, firstToken = token0, secondToken = token1) => {
      const mockTimePoolDeployer = await MockTimeUniswapV3PoolDeployerFactory.deploy();
      const tx = await mockTimePoolDeployer.deploy(
        factory.address,
        firstToken.address,
        secondToken.address,
        fee,
        tickSpacing
      );
      const receipt = await tx.wait();
      const poolAddress = receipt.events?.[0].args?.pool;
      return MockTimeUniswapV3PoolFactory.attach(poolAddress);
    }
  };
};
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  TEST_POOL_START_TIME,
  poolFixture
});
