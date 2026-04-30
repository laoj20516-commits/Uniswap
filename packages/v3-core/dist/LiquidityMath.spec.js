"use strict";

// test/shared/expect.ts
var import_chai = require("chai");
var import_mocha_chai_jest_snapshot = require("mocha-chai-jest-snapshot");
(0, import_chai.use)((0, import_mocha_chai_jest_snapshot.jestSnapshotPlugin)());

// test/LiquidityMath.spec.ts
var import_hardhat = require("hardhat");
var import_hardhat_network_helpers = require("@nomicfoundation/hardhat-network-helpers");

// test/shared/snapshotGasCost.ts
var import_ethers = require("ethers");
async function snapshotGasCost(x) {
  const resolved = await x;
  if ("deployTransaction" in resolved) {
    const receipt = await resolved.deployTransaction.wait();
    (0, import_chai.expect)(receipt.gasUsed.toNumber()).toMatchSnapshot();
  } else if ("wait" in resolved) {
    const waited = await resolved.wait();
    (0, import_chai.expect)(waited.gasUsed.toNumber()).toMatchSnapshot();
  } else if (import_ethers.BigNumber.isBigNumber(resolved)) {
    (0, import_chai.expect)(resolved.toNumber()).toMatchSnapshot();
  }
}

// test/LiquidityMath.spec.ts
var { BigNumber: BigNumber2 } = import_hardhat.ethers;
describe("LiquidityMath", () => {
  let liquidityMath;
  const fixture = async () => {
    const factory = await import_hardhat.ethers.getContractFactory("LiquidityMathTest");
    return await factory.deploy();
  };
  beforeEach("deploy LiquidityMathTest", async () => {
    liquidityMath = await (0, import_hardhat_network_helpers.loadFixture)(fixture);
  });
  describe("#addDelta", () => {
    it("1 + 0", async () => {
      (0, import_chai.expect)(await liquidityMath.addDelta(1, 0)).to.eq(1);
    });
    it("1 + -1", async () => {
      (0, import_chai.expect)(await liquidityMath.addDelta(1, -1)).to.eq(0);
    });
    it("1 + 1", async () => {
      (0, import_chai.expect)(await liquidityMath.addDelta(1, 1)).to.eq(2);
    });
    it("2**128-15 + 15 overflows", async () => {
      await (0, import_chai.expect)(liquidityMath.addDelta(BigNumber2.from(2).pow(128).sub(15), 15)).to.be.revertedWith("LA");
    });
    it("0 + -1 underflows", async () => {
      await (0, import_chai.expect)(liquidityMath.addDelta(0, -1)).to.be.revertedWith("LS");
    });
    it("3 + -4 underflows", async () => {
      await (0, import_chai.expect)(liquidityMath.addDelta(3, -4)).to.be.revertedWith("LS");
    });
    it("gas add", async () => {
      await snapshotGasCost(liquidityMath.getGasCostOfAddDelta(15, 4));
    });
    it("gas sub", async () => {
      await snapshotGasCost(liquidityMath.getGasCostOfAddDelta(15, -4));
    });
  });
});
