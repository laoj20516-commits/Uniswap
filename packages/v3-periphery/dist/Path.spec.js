"use strict";

// test/Path.spec.ts
var import_hardhat = require("hardhat");

// test/shared/constants.ts
var import_ethers = require("ethers");
var MaxUint128 = import_ethers.BigNumber.from(2).pow(128).sub(1);

// test/shared/expect.ts
var import_chai = require("chai");
var import_ethereum_waffle = require("ethereum-waffle");
var import_mocha_chai_jest_snapshot = require("mocha-chai-jest-snapshot");
(0, import_chai.use)(import_ethereum_waffle.solidity);
(0, import_chai.use)((0, import_mocha_chai_jest_snapshot.jestSnapshotPlugin)());

// test/shared/path.ts
var import_ethers2 = require("ethers");
var ADDR_SIZE = 20;
var FEE_SIZE = 3;
var OFFSET = ADDR_SIZE + FEE_SIZE;
var DATA_SIZE = OFFSET + ADDR_SIZE;
function encodePath(path, fees) {
  if (path.length != fees.length + 1) {
    throw new Error("path/fee lengths do not match");
  }
  let encoded = "0x";
  for (let i = 0; i < fees.length; i++) {
    encoded += path[i].slice(2);
    encoded += fees[i].toString(16).padStart(2 * FEE_SIZE, "0");
  }
  encoded += path[path.length - 1].slice(2);
  return encoded.toLowerCase();
}
function decodeOne(tokenFeeToken) {
  const tokenABuf = tokenFeeToken.slice(0, ADDR_SIZE);
  const tokenA = import_ethers2.utils.getAddress("0x" + tokenABuf.toString("hex"));
  const feeBuf = tokenFeeToken.slice(ADDR_SIZE, OFFSET);
  const fee = feeBuf.readUIntBE(0, FEE_SIZE);
  const tokenBBuf = tokenFeeToken.slice(OFFSET, DATA_SIZE);
  const tokenB = import_ethers2.utils.getAddress("0x" + tokenBBuf.toString("hex"));
  return [[tokenA, tokenB], fee];
}
function decodePath(path) {
  let data = Buffer.from(path.slice(2), "hex");
  let tokens = [];
  let fees = [];
  let i = 0;
  let finalToken = "";
  while (data.length >= DATA_SIZE) {
    const [[tokenA, tokenB], fee] = decodeOne(data);
    finalToken = tokenB;
    tokens = [...tokens, tokenA];
    fees = [...fees, fee];
    data = data.slice((i + 1) * OFFSET);
    i += 1;
  }
  tokens = [...tokens, finalToken];
  return [tokens, fees];
}

// test/shared/snapshotGasCost.ts
var import_ethers3 = require("ethers");
async function snapshotGasCost(x) {
  const resolved = await x;
  if ("deployTransaction" in resolved) {
    const receipt = await resolved.deployTransaction.wait();
    (0, import_chai.expect)(receipt.gasUsed.toNumber()).toMatchSnapshot();
  } else if ("wait" in resolved) {
    const waited = await resolved.wait();
    (0, import_chai.expect)(waited.gasUsed.toNumber()).toMatchSnapshot();
  } else if (import_ethers3.BigNumber.isBigNumber(resolved)) {
    (0, import_chai.expect)(resolved.toNumber()).toMatchSnapshot();
  }
}

// test/Path.spec.ts
describe("Path", () => {
  let path;
  let tokenAddresses = [
    "0x5FC8d32690cc91D4c39d9d3abcBD16989F875707",
    "0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9",
    "0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9"
  ];
  let fees = [3e3 /* MEDIUM */, 3e3 /* MEDIUM */];
  const pathTestFixture = async () => {
    const pathTestFactory = await import_hardhat.ethers.getContractFactory("PathTest");
    return await pathTestFactory.deploy();
  };
  let loadFixture;
  before("create fixture loader", async () => {
    loadFixture = import_hardhat.waffle.createFixtureLoader(await import_hardhat.ethers.getSigners());
  });
  beforeEach("deploy PathTest", async () => {
    path = await loadFixture(pathTestFixture);
  });
  it("js encoding works as expected", async () => {
    let expectedPath = "0x" + tokenAddresses.slice(0, 2).map((tokenAddress) => tokenAddress.slice(2).toLowerCase()).join("000bb8");
    (0, import_chai.expect)(encodePath(tokenAddresses.slice(0, 2), fees.slice(0, 1))).to.eq(expectedPath);
    expectedPath = "0x" + tokenAddresses.map((tokenAddress) => tokenAddress.slice(2).toLowerCase()).join("000bb8");
    (0, import_chai.expect)(encodePath(tokenAddresses, fees)).to.eq(expectedPath);
  });
  it("js decoding works as expected", async () => {
    const encodedPath = encodePath(tokenAddresses, fees);
    const [decodedTokens, decodedFees] = decodePath(encodedPath);
    (0, import_chai.expect)(decodedTokens).to.deep.eq(tokenAddresses);
    (0, import_chai.expect)(decodedFees).to.deep.eq(fees);
  });
  describe("#hasMultiplePools / #decodeFirstPool / #skipToken / #getFirstPool", () => {
    const encodedPath = encodePath(tokenAddresses, fees);
    it("works on first pool", async () => {
      (0, import_chai.expect)(await path.hasMultiplePools(encodedPath)).to.be.true;
      const firstPool = await path.decodeFirstPool(encodedPath);
      (0, import_chai.expect)(firstPool.tokenA).to.be.eq(tokenAddresses[0]);
      (0, import_chai.expect)(firstPool.tokenB).to.be.eq(tokenAddresses[1]);
      (0, import_chai.expect)(firstPool.fee).to.be.eq(3e3 /* MEDIUM */);
      (0, import_chai.expect)(await path.decodeFirstPool(await path.getFirstPool(encodedPath))).to.deep.eq(firstPool);
    });
    const offset = 20 + 3;
    it("skips 1 item", async () => {
      const skipped = await path.skipToken(encodedPath);
      (0, import_chai.expect)(skipped).to.be.eq("0x" + encodedPath.slice(2 + offset * 2));
      (0, import_chai.expect)(await path.hasMultiplePools(skipped)).to.be.false;
      const { tokenA, tokenB, fee: decodedFee } = await path.decodeFirstPool(skipped);
      (0, import_chai.expect)(tokenA).to.be.eq(tokenAddresses[1]);
      (0, import_chai.expect)(tokenB).to.be.eq(tokenAddresses[2]);
      (0, import_chai.expect)(decodedFee).to.be.eq(3e3 /* MEDIUM */);
    });
  });
  it("gas cost", async () => {
    await snapshotGasCost(
      path.getGasCostOfDecodeFirstPool(encodePath([tokenAddresses[0], tokenAddresses[1]], [3e3 /* MEDIUM */]))
    );
  });
});
