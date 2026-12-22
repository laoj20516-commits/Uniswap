"use strict";

// test/shared/expect.ts
var import_chai = require("chai");
var import_mocha_chai_jest_snapshot = require("mocha-chai-jest-snapshot");
(0, import_chai.use)((0, import_mocha_chai_jest_snapshot.jestSnapshotPlugin)());

// test/BitMath.spec.ts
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

// test/BitMath.spec.ts
var { BigNumber: BigNumber2 } = import_hardhat.ethers;
describe("BitMath", () => {
  let bitMath;
  const fixture = async () => {
    const factory = await import_hardhat.ethers.getContractFactory("BitMathTest");
    return await factory.deploy();
  };
  beforeEach("deploy BitMathTest", async () => {
    bitMath = await (0, import_hardhat_network_helpers.loadFixture)(fixture);
  });
  describe("#mostSignificantBit", () => {
    it("0", async () => {
      await (0, import_chai.expect)(bitMath.mostSignificantBit(0)).to.be.reverted;
    });
    it("1", async () => {
      (0, import_chai.expect)(await bitMath.mostSignificantBit(1)).to.eq(0);
    });
    it("2", async () => {
      (0, import_chai.expect)(await bitMath.mostSignificantBit(2)).to.eq(1);
    });
    it("all powers of 2", async () => {
      const results = await Promise.all(
        [...Array(255)].map((_, i) => bitMath.mostSignificantBit(BigNumber2.from(2).pow(i)))
      );
      (0, import_chai.expect)(results).to.deep.eq([...Array(255)].map((_, i) => i));
    });
    it("uint256(-1)", async () => {
      (0, import_chai.expect)(await bitMath.mostSignificantBit(BigNumber2.from(2).pow(256).sub(1))).to.eq(255);
    });
    it("gas cost of smaller number", async () => {
      await snapshotGasCost(bitMath.getGasCostOfMostSignificantBit(BigNumber2.from(3568)));
    });
    it("gas cost of max uint128", async () => {
      await snapshotGasCost(bitMath.getGasCostOfMostSignificantBit(BigNumber2.from(2).pow(128).sub(1)));
    });
    it("gas cost of max uint256", async () => {
      await snapshotGasCost(bitMath.getGasCostOfMostSignificantBit(BigNumber2.from(2).pow(256).sub(1)));
    });
  });
  describe("#leastSignificantBit", () => {
    it("0", async () => {
      await (0, import_chai.expect)(bitMath.leastSignificantBit(0)).to.be.reverted;
    });
    it("1", async () => {
      (0, import_chai.expect)(await bitMath.leastSignificantBit(1)).to.eq(0);
    });
    it("2", async () => {
      (0, import_chai.expect)(await bitMath.leastSignificantBit(2)).to.eq(1);
    });
    it("all powers of 2", async () => {
      const results = await Promise.all(
        [...Array(255)].map((_, i) => bitMath.leastSignificantBit(BigNumber2.from(2).pow(i)))
      );
      (0, import_chai.expect)(results).to.deep.eq([...Array(255)].map((_, i) => i));
    });
    it("uint256(-1)", async () => {
      (0, import_chai.expect)(await bitMath.leastSignificantBit(BigNumber2.from(2).pow(256).sub(1))).to.eq(0);
    });
    it("gas cost of smaller number", async () => {
      await snapshotGasCost(bitMath.getGasCostOfLeastSignificantBit(BigNumber2.from(3568)));
    });
    it("gas cost of max uint128", async () => {
      await snapshotGasCost(bitMath.getGasCostOfLeastSignificantBit(BigNumber2.from(2).pow(128).sub(1)));
    });
    it("gas cost of max uint256", async () => {
      await snapshotGasCost(bitMath.getGasCostOfLeastSignificantBit(BigNumber2.from(2).pow(256).sub(1)));
    });
  });
});
