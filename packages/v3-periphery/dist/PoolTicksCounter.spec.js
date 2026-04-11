"use strict";

// test/PoolTicksCounter.spec.ts
var import_hardhat = require("hardhat");

// test/shared/expect.ts
var import_chai = require("chai");
var import_ethereum_waffle = require("ethereum-waffle");
var import_mocha_chai_jest_snapshot = require("mocha-chai-jest-snapshot");
(0, import_chai.use)(import_ethereum_waffle.solidity);
(0, import_chai.use)((0, import_mocha_chai_jest_snapshot.jestSnapshotPlugin)());

// test/PoolTicksCounter.spec.ts
var import_ethereum_waffle2 = require("ethereum-waffle");
describe("PoolTicksCounter", () => {
  const TICK_SPACINGS = [200, 60, 10];
  TICK_SPACINGS.forEach((TICK_SPACING) => {
    let PoolTicksCounter;
    let pool;
    let PoolAbi;
    const bitIdxToTick = (idx, page = 0) => {
      return idx * TICK_SPACING + page * 256 * TICK_SPACING;
    };
    before(async () => {
      const wallets = await import_hardhat.ethers.getSigners();
      PoolAbi = await import_hardhat.artifacts.readArtifact("IUniswapV3Pool");
      const poolTicksHelperFactory = await import_hardhat.ethers.getContractFactory("PoolTicksCounterTest");
      PoolTicksCounter = await poolTicksHelperFactory.deploy();
      pool = await (0, import_ethereum_waffle2.deployMockContract)(wallets[0], PoolAbi.abi);
      await pool.mock.tickSpacing.returns(TICK_SPACING);
    });
    describe(`[Tick Spacing: ${TICK_SPACING}]: tick after is bigger`, async () => {
      it("same tick initialized", async () => {
        await pool.mock.tickBitmap.withArgs(0).returns(12);
        const result = await PoolTicksCounter.countInitializedTicksCrossed(
          pool.address,
          bitIdxToTick(2),
          bitIdxToTick(2)
        );
        (0, import_chai.expect)(result).to.be.eq(1);
      });
      it("same tick not-initialized", async () => {
        await pool.mock.tickBitmap.withArgs(0).returns(12);
        const result = await PoolTicksCounter.countInitializedTicksCrossed(
          pool.address,
          bitIdxToTick(1),
          bitIdxToTick(1)
        );
        (0, import_chai.expect)(result).to.be.eq(0);
      });
      it("same page", async () => {
        await pool.mock.tickBitmap.withArgs(0).returns(12);
        const result = await PoolTicksCounter.countInitializedTicksCrossed(
          pool.address,
          bitIdxToTick(0),
          bitIdxToTick(255)
        );
        (0, import_chai.expect)(result).to.be.eq(2);
      });
      it("multiple pages", async () => {
        await pool.mock.tickBitmap.withArgs(0).returns(12);
        await pool.mock.tickBitmap.withArgs(1).returns(13);
        const result = await PoolTicksCounter.countInitializedTicksCrossed(
          pool.address,
          bitIdxToTick(0),
          bitIdxToTick(255, 1)
        );
        (0, import_chai.expect)(result).to.be.eq(5);
      });
      it("counts all ticks in a page except ending tick", async () => {
        await pool.mock.tickBitmap.withArgs(0).returns(import_hardhat.ethers.constants.MaxUint256);
        await pool.mock.tickBitmap.withArgs(1).returns(0);
        const result = await PoolTicksCounter.countInitializedTicksCrossed(
          pool.address,
          bitIdxToTick(0),
          bitIdxToTick(255, 1)
        );
        (0, import_chai.expect)(result).to.be.eq(255);
      });
      it("counts ticks to left of start and right of end on same page", async () => {
        await pool.mock.tickBitmap.withArgs(0).returns(61711);
        const result = await PoolTicksCounter.countInitializedTicksCrossed(
          pool.address,
          bitIdxToTick(8),
          bitIdxToTick(255)
        );
        (0, import_chai.expect)(result).to.be.eq(4);
      });
      it("counts ticks to left of start and right of end across on multiple pages", async () => {
        await pool.mock.tickBitmap.withArgs(0).returns(61711);
        await pool.mock.tickBitmap.withArgs(1).returns(61711);
        const result = await PoolTicksCounter.countInitializedTicksCrossed(
          pool.address,
          bitIdxToTick(8),
          bitIdxToTick(8, 1)
        );
        (0, import_chai.expect)(result).to.be.eq(9);
      });
      it("counts ticks when before and after are initialized on same page", async () => {
        await pool.mock.tickBitmap.withArgs(0).returns(252);
        const startingTickInit = await PoolTicksCounter.countInitializedTicksCrossed(
          pool.address,
          bitIdxToTick(2),
          bitIdxToTick(255)
        );
        (0, import_chai.expect)(startingTickInit).to.be.eq(5);
        const endingTickInit = await PoolTicksCounter.countInitializedTicksCrossed(
          pool.address,
          bitIdxToTick(0),
          bitIdxToTick(3)
        );
        (0, import_chai.expect)(endingTickInit).to.be.eq(2);
        const bothInit = await PoolTicksCounter.countInitializedTicksCrossed(
          pool.address,
          bitIdxToTick(2),
          bitIdxToTick(5)
        );
        (0, import_chai.expect)(bothInit).to.be.eq(3);
      });
      it("counts ticks when before and after are initialized on multiple page", async () => {
        await pool.mock.tickBitmap.withArgs(0).returns(252);
        await pool.mock.tickBitmap.withArgs(1).returns(252);
        const startingTickInit = await PoolTicksCounter.countInitializedTicksCrossed(
          pool.address,
          bitIdxToTick(2),
          bitIdxToTick(255)
        );
        (0, import_chai.expect)(startingTickInit).to.be.eq(5);
        const endingTickInit = await PoolTicksCounter.countInitializedTicksCrossed(
          pool.address,
          bitIdxToTick(0),
          bitIdxToTick(3, 1)
        );
        (0, import_chai.expect)(endingTickInit).to.be.eq(8);
        const bothInit = await PoolTicksCounter.countInitializedTicksCrossed(
          pool.address,
          bitIdxToTick(2),
          bitIdxToTick(5, 1)
        );
        (0, import_chai.expect)(bothInit).to.be.eq(9);
      });
      it("counts ticks with lots of pages", async () => {
        await pool.mock.tickBitmap.withArgs(0).returns(252);
        await pool.mock.tickBitmap.withArgs(1).returns(255);
        await pool.mock.tickBitmap.withArgs(2).returns(0);
        await pool.mock.tickBitmap.withArgs(3).returns(0);
        await pool.mock.tickBitmap.withArgs(4).returns(252);
        const bothInit = await PoolTicksCounter.countInitializedTicksCrossed(
          pool.address,
          bitIdxToTick(4),
          bitIdxToTick(5, 4)
        );
        (0, import_chai.expect)(bothInit).to.be.eq(15);
      });
    });
    describe(`[Tick Spacing: ${TICK_SPACING}]: tick after is smaller`, async () => {
      it("same page", async () => {
        await pool.mock.tickBitmap.withArgs(0).returns(12);
        const result = await PoolTicksCounter.countInitializedTicksCrossed(
          pool.address,
          bitIdxToTick(255),
          bitIdxToTick(0)
        );
        (0, import_chai.expect)(result).to.be.eq(2);
      });
      it("multiple pages", async () => {
        await pool.mock.tickBitmap.withArgs(0).returns(12);
        await pool.mock.tickBitmap.withArgs(-1).returns(12);
        const result = await PoolTicksCounter.countInitializedTicksCrossed(
          pool.address,
          bitIdxToTick(255),
          bitIdxToTick(0, -1)
        );
        (0, import_chai.expect)(result).to.be.eq(4);
      });
      it("counts all ticks in a page", async () => {
        await pool.mock.tickBitmap.withArgs(0).returns(import_hardhat.ethers.constants.MaxUint256);
        await pool.mock.tickBitmap.withArgs(-1).returns(0);
        const result = await PoolTicksCounter.countInitializedTicksCrossed(
          pool.address,
          bitIdxToTick(255),
          bitIdxToTick(0, -1)
        );
        (0, import_chai.expect)(result).to.be.eq(256);
      });
      it("counts ticks to right of start and left of end on same page", async () => {
        await pool.mock.tickBitmap.withArgs(0).returns(61711);
        const result = await PoolTicksCounter.countInitializedTicksCrossed(
          pool.address,
          bitIdxToTick(15),
          bitIdxToTick(2)
        );
        (0, import_chai.expect)(result).to.be.eq(6);
      });
      it("counts ticks to right of start and left of end on multiple pages", async () => {
        await pool.mock.tickBitmap.withArgs(0).returns(61711);
        await pool.mock.tickBitmap.withArgs(-1).returns(61711);
        const result = await PoolTicksCounter.countInitializedTicksCrossed(
          pool.address,
          bitIdxToTick(8),
          bitIdxToTick(8, -1)
        );
        (0, import_chai.expect)(result).to.be.eq(9);
      });
      it("counts ticks when before and after are initialized on same page", async () => {
        await pool.mock.tickBitmap.withArgs(0).returns(252);
        const startingTickInit = await PoolTicksCounter.countInitializedTicksCrossed(
          pool.address,
          bitIdxToTick(3),
          bitIdxToTick(0)
        );
        (0, import_chai.expect)(startingTickInit).to.be.eq(2);
        const endingTickInit = await PoolTicksCounter.countInitializedTicksCrossed(
          pool.address,
          bitIdxToTick(255),
          bitIdxToTick(2)
        );
        (0, import_chai.expect)(endingTickInit).to.be.eq(5);
        const bothInit = await PoolTicksCounter.countInitializedTicksCrossed(
          pool.address,
          bitIdxToTick(5),
          bitIdxToTick(2)
        );
        (0, import_chai.expect)(bothInit).to.be.eq(3);
      });
      it("counts ticks when before and after are initialized on multiple page", async () => {
        await pool.mock.tickBitmap.withArgs(0).returns(252);
        await pool.mock.tickBitmap.withArgs(-1).returns(252);
        const startingTickInit = await PoolTicksCounter.countInitializedTicksCrossed(
          pool.address,
          bitIdxToTick(2),
          bitIdxToTick(3, -1)
        );
        (0, import_chai.expect)(startingTickInit).to.be.eq(5);
        const endingTickInit = await PoolTicksCounter.countInitializedTicksCrossed(
          pool.address,
          bitIdxToTick(5),
          bitIdxToTick(255, -1)
        );
        (0, import_chai.expect)(endingTickInit).to.be.eq(4);
        const bothInit = await PoolTicksCounter.countInitializedTicksCrossed(
          pool.address,
          bitIdxToTick(2),
          bitIdxToTick(5, -1)
        );
        (0, import_chai.expect)(bothInit).to.be.eq(3);
      });
      it("counts ticks with lots of pages", async () => {
        await pool.mock.tickBitmap.withArgs(0).returns(252);
        await pool.mock.tickBitmap.withArgs(-1).returns(255);
        await pool.mock.tickBitmap.withArgs(-2).returns(0);
        await pool.mock.tickBitmap.withArgs(-3).returns(0);
        await pool.mock.tickBitmap.withArgs(-4).returns(252);
        const bothInit = await PoolTicksCounter.countInitializedTicksCrossed(
          pool.address,
          bitIdxToTick(3),
          bitIdxToTick(6, -4)
        );
        (0, import_chai.expect)(bothInit).to.be.eq(11);
      });
    });
  });
});
