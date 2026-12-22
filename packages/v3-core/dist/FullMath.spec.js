"use strict";

// test/FullMath.spec.ts
var import_ethers = require("ethers");
var import_hardhat = require("hardhat");

// test/shared/expect.ts
var import_chai = require("chai");
var import_mocha_chai_jest_snapshot = require("mocha-chai-jest-snapshot");
(0, import_chai.use)(
  (0, import_mocha_chai_jest_snapshot.jestSnapshotPlugin)({
    updateSnapshot: process.env.UPDATE_SNAPSHOT === "1"
  })
);

// test/FullMath.spec.ts
var { MaxUint256 } = import_ethers.constants;
var { defaultAbiCoder, keccak256 } = import_ethers.utils;
var Q128 = import_ethers.BigNumber.from(2).pow(128);
var MAX_U256 = (1n << 256n) - 1n;
function refMulDiv(x, y, d) {
  const dv = BigInt(d.toString());
  if (dv === 0n) return { revert: true };
  const xv = BigInt(x.toString());
  const yv = BigInt(y.toString());
  const q = xv * yv / dv;
  if (q > MAX_U256) return { revert: true };
  return { revert: false, q };
}
function refMulDivRoundingUp(x, y, d) {
  const dv = BigInt(d.toString());
  if (dv === 0n) return { revert: true };
  const xv = BigInt(x.toString());
  const yv = BigInt(y.toString());
  const prod = xv * yv;
  const q = prod / dv;
  const r = prod % dv;
  const out = r === 0n ? q : q + 1n;
  if (out > MAX_U256) return { revert: true };
  return { revert: false, q: out };
}
function randomBn(seed) {
  const h = keccak256(defaultAbiCoder.encode(["string"], [seed]));
  return import_ethers.BigNumber.from(h);
}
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
          import_ethers.BigNumber.from(50).mul(Q128).div(100),
          /*1.5=*/
          import_ethers.BigNumber.from(150).mul(Q128).div(100)
        )
      ).to.eq(result);
    });
    it("accurate with phantom overflow", async () => {
      const result = import_ethers.BigNumber.from(4375).mul(Q128).div(1e3);
      (0, import_chai.expect)(await fullMath.mulDiv(Q128, import_ethers.BigNumber.from(35).mul(Q128), import_ethers.BigNumber.from(8).mul(Q128))).to.eq(result);
    });
    it("accurate with phantom overflow and repeating decimal", async () => {
      const result = import_ethers.BigNumber.from(1).mul(Q128).div(3);
      (0, import_chai.expect)(await fullMath.mulDiv(Q128, import_ethers.BigNumber.from(1e3).mul(Q128), import_ethers.BigNumber.from(3e3).mul(Q128))).to.eq(result);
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
          import_ethers.BigNumber.from(50).mul(Q128).div(100),
          /*1.5=*/
          import_ethers.BigNumber.from(150).mul(Q128).div(100)
        )
      ).to.eq(result);
    });
    it("accurate with phantom overflow", async () => {
      const result = import_ethers.BigNumber.from(4375).mul(Q128).div(1e3);
      (0, import_chai.expect)(await fullMath.mulDivRoundingUp(Q128, import_ethers.BigNumber.from(35).mul(Q128), import_ethers.BigNumber.from(8).mul(Q128))).to.eq(
        result
      );
    });
    it("accurate with phantom overflow and repeating decimal", async () => {
      const result = import_ethers.BigNumber.from(1).mul(Q128).div(3).add(1);
      (0, import_chai.expect)(
        await fullMath.mulDivRoundingUp(Q128, import_ethers.BigNumber.from(1e3).mul(Q128), import_ethers.BigNumber.from(3e3).mul(Q128))
      ).to.eq(result);
    });
  });
  it("fuzz: mulDiv and mulDivRoundingUp match BigInt reference (deterministic)", async function() {
    this.timeout(12e4);
    const iterations = 256;
    for (let i = 0; i < iterations; i++) {
      const x = randomBn(`fm:x:${i}`);
      const y = randomBn(`fm:y:${i}`);
      const d = i % 17 === 0 ? import_ethers.BigNumber.from(0) : randomBn(`fm:d:${i}`);
      const refFloor = refMulDiv(x, y, d);
      const refCeil = refMulDivRoundingUp(x, y, d);
      if (refFloor.revert) {
        await (0, import_chai.expect)(fullMath.mulDiv(x, y, d)).to.be.reverted;
      } else {
        (0, import_chai.expect)(await fullMath.mulDiv(x, y, d)).to.eq(import_ethers.BigNumber.from(refFloor.q.toString()));
      }
      if (refCeil.revert) {
        await (0, import_chai.expect)(fullMath.mulDivRoundingUp(x, y, d)).to.be.reverted;
      } else {
        (0, import_chai.expect)(await fullMath.mulDivRoundingUp(x, y, d)).to.eq(import_ethers.BigNumber.from(refCeil.q.toString()));
      }
    }
  });
});
