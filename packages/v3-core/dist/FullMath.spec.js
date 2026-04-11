"use strict";

// test/FullMath.spec.ts
var import_hardhat = require("hardhat");

// test/shared/expect.ts
var import_chai = require("chai");
var import_chai2 = require("@ethereum-waffle/chai");
var import_mocha_chai_jest_snapshot = require("mocha-chai-jest-snapshot");
(0, import_chai.use)(import_chai2.waffleChai);
(0, import_chai.use)((0, import_mocha_chai_jest_snapshot.jestSnapshotPlugin)());

// test/FullMath.spec.ts
var import_decimal = require("decimal.js");
var {
  BigNumber,
  constants: { MaxUint256 }
} = import_hardhat.ethers;
var Q128 = BigNumber.from(2).pow(128);
import_decimal.Decimal.config({ toExpNeg: -500, toExpPos: 500 });
describe("FullMath", () => {
  let fullMath;
  before("deploy FullMathTest", async () => {
    const factory = await import_hardhat.ethers.getContractFactory("FullMathTest");
    fullMath = await factory.deploy();
  });
  describe("#mulDiv", () => {
    it("reverts if denominator is 0", async () => {
      await (0, import_chai.expect)(fullMath.mulDiv(Q128, 5, 0)).to.be.reverted;
    });
    it("reverts if denominator is 0 and numerator overflows", async () => {
      await (0, import_chai.expect)(fullMath.mulDiv(Q128, Q128, 0)).to.be.reverted;
    });
    it("reverts if output overflows uint256", async () => {
      await (0, import_chai.expect)(fullMath.mulDiv(Q128, Q128, 1)).to.be.reverted;
    });
    it("reverts if output overflows uint256", async () => {
      await (0, import_chai.expect)(fullMath.mulDiv(Q128, Q128, 1)).to.be.reverted;
    });
    it("reverts on overflow with all max inputs", async () => {
      await (0, import_chai.expect)(fullMath.mulDiv(MaxUint256, MaxUint256, MaxUint256.sub(1))).to.be.reverted;
    });
    it("all max inputs", async () => {
      (0, import_chai.expect)(await fullMath.mulDiv(MaxUint256, MaxUint256, MaxUint256)).to.eq(MaxUint256);
    });
    it("accurate without phantom overflow", async () => {
      const result = Q128.div(3);
      (0, import_chai.expect)(
        await fullMath.mulDiv(
          Q128,
          /*0.5=*/
          BigNumber.from(50).mul(Q128).div(100),
          /*1.5=*/
          BigNumber.from(150).mul(Q128).div(100)
        )
      ).to.eq(result);
    });
    it("accurate with phantom overflow", async () => {
      const result = BigNumber.from(4375).mul(Q128).div(1e3);
      (0, import_chai.expect)(await fullMath.mulDiv(Q128, BigNumber.from(35).mul(Q128), BigNumber.from(8).mul(Q128))).to.eq(result);
    });
    it("accurate with phantom overflow and repeating decimal", async () => {
      const result = BigNumber.from(1).mul(Q128).div(3);
      (0, import_chai.expect)(await fullMath.mulDiv(Q128, BigNumber.from(1e3).mul(Q128), BigNumber.from(3e3).mul(Q128))).to.eq(result);
    });
  });
  describe("#mulDivRoundingUp", () => {
    it("reverts if denominator is 0", async () => {
      await (0, import_chai.expect)(fullMath.mulDivRoundingUp(Q128, 5, 0)).to.be.reverted;
    });
    it("reverts if denominator is 0 and numerator overflows", async () => {
      await (0, import_chai.expect)(fullMath.mulDivRoundingUp(Q128, Q128, 0)).to.be.reverted;
    });
    it("reverts if output overflows uint256", async () => {
      await (0, import_chai.expect)(fullMath.mulDivRoundingUp(Q128, Q128, 1)).to.be.reverted;
    });
    it("reverts on overflow with all max inputs", async () => {
      await (0, import_chai.expect)(fullMath.mulDivRoundingUp(MaxUint256, MaxUint256, MaxUint256.sub(1))).to.be.reverted;
    });
    it("reverts if mulDiv overflows 256 bits after rounding up", async () => {
      await (0, import_chai.expect)(
        fullMath.mulDivRoundingUp(
          "535006138814359",
          "432862656469423142931042426214547535783388063929571229938474969",
          "2"
        )
      ).to.be.reverted;
    });
    it("reverts if mulDiv overflows 256 bits after rounding up case 2", async () => {
      await (0, import_chai.expect)(
        fullMath.mulDivRoundingUp(
          "115792089237316195423570985008687907853269984659341747863450311749907997002549",
          "115792089237316195423570985008687907853269984659341747863450311749907997002550",
          "115792089237316195423570985008687907853269984653042931687443039491902864365164"
        )
      ).to.be.reverted;
    });
    it("all max inputs", async () => {
      (0, import_chai.expect)(await fullMath.mulDivRoundingUp(MaxUint256, MaxUint256, MaxUint256)).to.eq(MaxUint256);
    });
    it("accurate without phantom overflow", async () => {
      const result = Q128.div(3).add(1);
      (0, import_chai.expect)(
        await fullMath.mulDivRoundingUp(
          Q128,
          /*0.5=*/
          BigNumber.from(50).mul(Q128).div(100),
          /*1.5=*/
          BigNumber.from(150).mul(Q128).div(100)
        )
      ).to.eq(result);
    });
    it("accurate with phantom overflow", async () => {
      const result = BigNumber.from(4375).mul(Q128).div(1e3);
      (0, import_chai.expect)(await fullMath.mulDivRoundingUp(Q128, BigNumber.from(35).mul(Q128), BigNumber.from(8).mul(Q128))).to.eq(
        result
      );
    });
    it("accurate with phantom overflow and repeating decimal", async () => {
      const result = BigNumber.from(1).mul(Q128).div(3).add(1);
      (0, import_chai.expect)(
        await fullMath.mulDivRoundingUp(Q128, BigNumber.from(1e3).mul(Q128), BigNumber.from(3e3).mul(Q128))
      ).to.eq(result);
    });
  });
  function pseudoRandomBigNumber() {
    return BigNumber.from(new import_decimal.Decimal(MaxUint256.toString()).mul(Math.random().toString()).round().toString());
  }
  it.skip("check a bunch of random inputs against JS implementation", async () => {
    const tests = Array(1e3).fill(null).map(() => {
      return {
        x: pseudoRandomBigNumber(),
        y: pseudoRandomBigNumber(),
        d: pseudoRandomBigNumber()
      };
    }).map(({ x, y, d }) => {
      return {
        input: {
          x,
          y,
          d
        },
        floored: fullMath.mulDiv(x, y, d),
        ceiled: fullMath.mulDivRoundingUp(x, y, d)
      };
    });
    await Promise.all(
      tests.map(async ({ input: { x, y, d }, floored, ceiled }) => {
        if (d.eq(0)) {
          await (0, import_chai.expect)(floored).to.be.reverted;
          await (0, import_chai.expect)(ceiled).to.be.reverted;
          return;
        }
        if (x.eq(0) || y.eq(0)) {
          await (0, import_chai.expect)(floored).to.eq(0);
          await (0, import_chai.expect)(ceiled).to.eq(0);
        } else if (x.mul(y).div(d).gt(MaxUint256)) {
          await (0, import_chai.expect)(floored).to.be.reverted;
          await (0, import_chai.expect)(ceiled).to.be.reverted;
        } else {
          (0, import_chai.expect)(await floored).to.eq(x.mul(y).div(d));
          (0, import_chai.expect)(await ceiled).to.eq(
            x.mul(y).div(d).add(x.mul(y).mod(d).gt(0) ? 1 : 0)
          );
        }
      })
    );
  });
});
