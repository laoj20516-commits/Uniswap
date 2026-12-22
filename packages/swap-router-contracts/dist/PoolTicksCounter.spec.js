"use strict";

// test/PoolTicksCounter.spec.ts
var import_ethers = require("ethers");
var import_hardhat = require("hardhat");

// test/shared/asDeployedContract.ts
function asDeployedContract(deployed) {
  return deployed;
}

// test/shared/expect.ts
var import_chai = require("chai");
var import_mocha_chai_jest_snapshot = require("mocha-chai-jest-snapshot");
(0, import_chai.use)((0, import_mocha_chai_jest_snapshot.jestSnapshotPlugin)());

// test/PoolTicksCounter.spec.ts
describe("PoolTicksCounter", () => {
  const TICK_SPACINGS = [200, 60, 10];
  TICK_SPACINGS.forEach((TICK_SPACING) => {
    let PoolTicksCounter;
    let pool;
    const bitIdxToTick = (idx, page = 0) => {
      return idx * TICK_SPACING + page * 256 * TICK_SPACING;
    };
    before(async () => {
      const poolTicksHelperFactory = await import_hardhat.ethers.getContractFactory("PoolTicksCounterTest");
      PoolTicksCounter = asDeployedContract(await poolTicksHelperFactory.deploy());
      await PoolTicksCounter.waitForDeployment();
      const mockFactory = await import_hardhat.ethers.getContractFactory("MockIUniswapV3PoolTicks");
      pool = await mockFactory.deploy();
      await pool.waitForDeployment();
      await pool.setTickSpacing(TICK_SPACING);
    });
    describe(`[Tick Spacing: ${TICK_SPACING}]: tick after is bigger`, async () => {
      it("same tick initialized", async () => {
        await pool.setTickBitmap(0, 12);
        const result = await PoolTicksCounter.countInitializedTicksCrossed(
          await pool.getAddress(),
          bitIdxToTick(2),
          bitIdxToTick(2)
        );
        (0, import_chai.expect)(result).to.be.eq(1);
      });
      it("same tick not-initialized", async () => {
        await pool.setTickBitmap(0, 12);
        const result = await PoolTicksCounter.countInitializedTicksCrossed(
          await pool.getAddress(),
          bitIdxToTick(1),
          bitIdxToTick(1)
        );
        (0, import_chai.expect)(result).to.be.eq(0);
      });
      it("same page", async () => {
        await pool.setTickBitmap(0, 12);
        const result = await PoolTicksCounter.countInitializedTicksCrossed(
          await pool.getAddress(),
          bitIdxToTick(0),
          bitIdxToTick(255)
        );
        (0, import_chai.expect)(result).to.be.eq(2);
      });
      it("multiple pages", async () => {
        await pool.setTickBitmap(0, 12);
        await pool.setTickBitmap(1, 13);
        const result = await PoolTicksCounter.countInitializedTicksCrossed(
          await pool.getAddress(),
          bitIdxToTick(0),
          bitIdxToTick(255, 1)
        );
        (0, import_chai.expect)(result).to.be.eq(5);
      });
      it("counts all ticks in a page except ending tick", async () => {
        await pool.setTickBitmap(0, import_ethers.MaxUint256);
        await pool.setTickBitmap(1, 0n);
        const result = await PoolTicksCounter.countInitializedTicksCrossed(
          await pool.getAddress(),
          bitIdxToTick(0),
          bitIdxToTick(255, 1)
        );
        (0, import_chai.expect)(result).to.be.eq(255);
      });
      it("counts ticks to left of start and right of end on same page", async () => {
        await pool.setTickBitmap(0, 61711);
        const result = await PoolTicksCounter.countInitializedTicksCrossed(
          await pool.getAddress(),
          bitIdxToTick(8),
          bitIdxToTick(255)
        );
        (0, import_chai.expect)(result).to.be.eq(4);
      });
      it("counts ticks to left of start and right of end across on multiple pages", async () => {
        await pool.setTickBitmap(0, 61711);
        await pool.setTickBitmap(1, 61711);
        const result = await PoolTicksCounter.countInitializedTicksCrossed(
          await pool.getAddress(),
          bitIdxToTick(8),
          bitIdxToTick(8, 1)
        );
        (0, import_chai.expect)(result).to.be.eq(9);
      });
      it("counts ticks when before and after are initialized on same page", async () => {
        await pool.setTickBitmap(0, 252);
        const startingTickInit = await PoolTicksCounter.countInitializedTicksCrossed(
          await pool.getAddress(),
          bitIdxToTick(2),
          bitIdxToTick(255)
        );
        (0, import_chai.expect)(startingTickInit).to.be.eq(5);
        const endingTickInit = await PoolTicksCounter.countInitializedTicksCrossed(
          await pool.getAddress(),
          bitIdxToTick(0),
          bitIdxToTick(3)
        );
        (0, import_chai.expect)(endingTickInit).to.be.eq(2);
        const bothInit = await PoolTicksCounter.countInitializedTicksCrossed(
          await pool.getAddress(),
          bitIdxToTick(2),
          bitIdxToTick(5)
        );
        (0, import_chai.expect)(bothInit).to.be.eq(3);
      });
      it("counts ticks when before and after are initialized on multiple page", async () => {
        await pool.setTickBitmap(0, 252);
        await pool.setTickBitmap(1, 252);
        const startingTickInit = await PoolTicksCounter.countInitializedTicksCrossed(
          await pool.getAddress(),
          bitIdxToTick(2),
          bitIdxToTick(255)
        );
        (0, import_chai.expect)(startingTickInit).to.be.eq(5);
        const endingTickInit = await PoolTicksCounter.countInitializedTicksCrossed(
          await pool.getAddress(),
          bitIdxToTick(0),
          bitIdxToTick(3, 1)
        );
        (0, import_chai.expect)(endingTickInit).to.be.eq(8);
        const bothInit = await PoolTicksCounter.countInitializedTicksCrossed(
          await pool.getAddress(),
          bitIdxToTick(2),
          bitIdxToTick(5, 1)
        );
        (0, import_chai.expect)(bothInit).to.be.eq(9);
      });
      it("counts ticks with lots of pages", async () => {
        await pool.setTickBitmap(0, 252);
        await pool.setTickBitmap(1, 255);
        await pool.setTickBitmap(2, 0n);
        await pool.setTickBitmap(3, 0n);
        await pool.setTickBitmap(4, 252);
        const bothInit = await PoolTicksCounter.countInitializedTicksCrossed(
          await pool.getAddress(),
          bitIdxToTick(4),
          bitIdxToTick(5, 4)
        );
        (0, import_chai.expect)(bothInit).to.be.eq(15);
      });
    });
    describe(`[Tick Spacing: ${TICK_SPACING}]: tick after is smaller`, async () => {
      it("same page", async () => {
        await pool.setTickBitmap(0, 12);
        const result = await PoolTicksCounter.countInitializedTicksCrossed(
          await pool.getAddress(),
          bitIdxToTick(255),
          bitIdxToTick(0)
        );
        (0, import_chai.expect)(result).to.be.eq(2);
      });
      it("multiple pages", async () => {
        await pool.setTickBitmap(0, 12);
        await pool.setTickBitmap(-1, 12);
        const result = await PoolTicksCounter.countInitializedTicksCrossed(
          await pool.getAddress(),
          bitIdxToTick(255),
          bitIdxToTick(0, -1)
        );
        (0, import_chai.expect)(result).to.be.eq(4);
      });
      it("counts all ticks in a page", async () => {
        await pool.setTickBitmap(0, import_ethers.MaxUint256);
        await pool.setTickBitmap(-1, 0n);
        const result = await PoolTicksCounter.countInitializedTicksCrossed(
          await pool.getAddress(),
          bitIdxToTick(255),
          bitIdxToTick(0, -1)
        );
        (0, import_chai.expect)(result).to.be.eq(256);
      });
      it("counts ticks to right of start and left of end on same page", async () => {
        await pool.setTickBitmap(0, 61711);
        const result = await PoolTicksCounter.countInitializedTicksCrossed(
          await pool.getAddress(),
          bitIdxToTick(15),
          bitIdxToTick(2)
        );
        (0, import_chai.expect)(result).to.be.eq(6);
      });
      it("counts ticks to right of start and left of end on multiple pages", async () => {
        await pool.setTickBitmap(0, 61711);
        await pool.setTickBitmap(-1, 61711);
        const result = await PoolTicksCounter.countInitializedTicksCrossed(
          await pool.getAddress(),
          bitIdxToTick(8),
          bitIdxToTick(8, -1)
        );
        (0, import_chai.expect)(result).to.be.eq(9);
      });
      it("counts ticks when before and after are initialized on same page", async () => {
        await pool.setTickBitmap(0, 252);
        const startingTickInit = await PoolTicksCounter.countInitializedTicksCrossed(
          await pool.getAddress(),
          bitIdxToTick(3),
          bitIdxToTick(0)
        );
        (0, import_chai.expect)(startingTickInit).to.be.eq(2);
        const endingTickInit = await PoolTicksCounter.countInitializedTicksCrossed(
          await pool.getAddress(),
          bitIdxToTick(255),
          bitIdxToTick(2)
        );
        (0, import_chai.expect)(endingTickInit).to.be.eq(5);
        const bothInit = await PoolTicksCounter.countInitializedTicksCrossed(
          await pool.getAddress(),
          bitIdxToTick(5),
          bitIdxToTick(2)
        );
        (0, import_chai.expect)(bothInit).to.be.eq(3);
      });
      it("counts ticks when before and after are initialized on multiple page", async () => {
        await pool.setTickBitmap(0, 252);
        await pool.setTickBitmap(-1, 252);
        const startingTickInit = await PoolTicksCounter.countInitializedTicksCrossed(
          await pool.getAddress(),
          bitIdxToTick(2),
          bitIdxToTick(3, -1)
        );
        (0, import_chai.expect)(startingTickInit).to.be.eq(5);
        const endingTickInit = await PoolTicksCounter.countInitializedTicksCrossed(
          await pool.getAddress(),
          bitIdxToTick(5),
          bitIdxToTick(255, -1)
        );
        (0, import_chai.expect)(endingTickInit).to.be.eq(4);
        const bothInit = await PoolTicksCounter.countInitializedTicksCrossed(
          await pool.getAddress(),
          bitIdxToTick(2),
          bitIdxToTick(5, -1)
        );
        (0, import_chai.expect)(bothInit).to.be.eq(3);
      });
      it("counts ticks with lots of pages", async () => {
        await pool.setTickBitmap(0, 252);
        await pool.setTickBitmap(-1, 255);
        await pool.setTickBitmap(-2, 0n);
        await pool.setTickBitmap(-3, 0n);
        await pool.setTickBitmap(-4, 252);
        const bothInit = await PoolTicksCounter.countInitializedTicksCrossed(
          await pool.getAddress(),
          bitIdxToTick(3),
          bitIdxToTick(6, -4)
        );
        (0, import_chai.expect)(bothInit).to.be.eq(11);
      });
    });
  });
});
