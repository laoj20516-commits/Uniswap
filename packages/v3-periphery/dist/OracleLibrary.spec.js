"use strict";

// test/OracleLibrary.spec.ts
var import_chai2 = require("chai");
var import_hardhat = require("hardhat");
var import_ethers3 = require("ethers");

// test/shared/expandTo18Decimals.ts
var import_ethers = require("ethers");
function expandTo18Decimals(n) {
  return import_ethers.BigNumber.from(n).mul(import_ethers.BigNumber.from(10).pow(18));
}

// test/shared/expect.ts
var import_chai = require("chai");
var import_ethereum_waffle = require("ethereum-waffle");
var import_mocha_chai_jest_snapshot = require("mocha-chai-jest-snapshot");
(0, import_chai.use)(import_ethereum_waffle.solidity);
(0, import_chai.use)((0, import_mocha_chai_jest_snapshot.jestSnapshotPlugin)());

// test/shared/snapshotGasCost.ts
var import_ethers2 = require("ethers");
async function snapshotGasCost(x) {
  const resolved = await x;
  if ("deployTransaction" in resolved) {
    const receipt = await resolved.deployTransaction.wait();
    (0, import_chai.expect)(receipt.gasUsed.toNumber()).toMatchSnapshot();
  } else if ("wait" in resolved) {
    const waited = await resolved.wait();
    (0, import_chai.expect)(waited.gasUsed.toNumber()).toMatchSnapshot();
  } else if (import_ethers2.BigNumber.isBigNumber(resolved)) {
    (0, import_chai.expect)(resolved.toNumber()).toMatchSnapshot();
  }
}

// test/OracleLibrary.spec.ts
describe("OracleLibrary", () => {
  let loadFixture;
  let tokens;
  let oracle;
  const BN0 = import_ethers3.BigNumber.from(0);
  const oracleTestFixture = async () => {
    const tokenFactory = await import_hardhat.ethers.getContractFactory("TestERC20");
    const tokens2 = [
      await tokenFactory.deploy(import_ethers3.constants.MaxUint256.div(2)),
      // do not use maxu256 to avoid overflowing
      await tokenFactory.deploy(import_ethers3.constants.MaxUint256.div(2)),
      await tokenFactory.deploy(import_ethers3.constants.MaxUint256.div(2))
    ];
    tokens2.sort((a, b) => a.address.toLowerCase() < b.address.toLowerCase() ? -1 : 1);
    const oracleFactory = await import_hardhat.ethers.getContractFactory("OracleTest");
    const oracle2 = await oracleFactory.deploy();
    return {
      tokens: tokens2,
      oracle: oracle2
    };
  };
  before("create fixture loader", async () => {
    loadFixture = import_hardhat.waffle.createFixtureLoader(await import_hardhat.ethers.getSigners());
  });
  beforeEach("deploy fixture", async () => {
    const fixtures = await loadFixture(oracleTestFixture);
    tokens = fixtures["tokens"];
    oracle = fixtures["oracle"];
  });
  describe("#consult", () => {
    let mockObservableFactory;
    before("create mockObservableFactory", async () => {
      mockObservableFactory = await import_hardhat.ethers.getContractFactory("MockObservable");
    });
    it("reverts when period is 0", async () => {
      await (0, import_chai2.expect)(oracle.consult(oracle.address, 0)).to.be.revertedWith("BP");
    });
    it("correct output when tick is 0", async () => {
      const period = 3;
      const secondsPerLiqCumulatives = [10, 20];
      const mockObservable = await observableWith({
        period,
        tickCumulatives: [12, 12],
        secondsPerLiqCumulatives
      });
      const { arithmeticMeanTick, harmonicMeanLiquidity } = await oracle.consult(mockObservable.address, period);
      (0, import_chai2.expect)(arithmeticMeanTick).to.equal(0);
      (0, import_chai2.expect)(harmonicMeanLiquidity).to.equal(calculateHarmonicAvgLiq(period, secondsPerLiqCumulatives));
    });
    it("correct rounding for .5 negative tick", async () => {
      const period = 4;
      const secondsPerLiqCumulatives = [10, 15];
      const mockObservable = await observableWith({
        period,
        tickCumulatives: [-10, -12],
        secondsPerLiqCumulatives
      });
      const { arithmeticMeanTick, harmonicMeanLiquidity } = await oracle.consult(mockObservable.address, period);
      (0, import_chai2.expect)(arithmeticMeanTick).to.equal(-1);
      (0, import_chai2.expect)(harmonicMeanLiquidity).to.equal(calculateHarmonicAvgLiq(period, secondsPerLiqCumulatives));
    });
    it("correct output for liquidity overflow", async () => {
      const period = 1;
      const secondsPerLiqCumulatives = [10, 11];
      const mockObservable = await observableWith({
        period,
        tickCumulatives: [12, 12],
        secondsPerLiqCumulatives
      });
      const { arithmeticMeanTick, harmonicMeanLiquidity } = await oracle.consult(mockObservable.address, period);
      (0, import_chai2.expect)(arithmeticMeanTick).to.equal(0);
      (0, import_chai2.expect)(harmonicMeanLiquidity).to.equal(import_ethers3.BigNumber.from(2).pow(128).sub(1));
    });
    function calculateHarmonicAvgLiq(period, secondsPerLiqCumulatives) {
      const [secondsPerLiq0, secondsPerLiq1] = secondsPerLiqCumulatives.map(import_ethers3.BigNumber.from);
      const delta = secondsPerLiq1.sub(secondsPerLiq0);
      const maxUint160 = import_ethers3.BigNumber.from(2).pow(160).sub(1);
      return maxUint160.mul(period).div(delta.shl(32));
    }
    function observableWith({
      period,
      tickCumulatives,
      secondsPerLiqCumulatives
    }) {
      return mockObservableFactory.deploy(
        [period, 0],
        tickCumulatives.map(import_ethers3.BigNumber.from),
        secondsPerLiqCumulatives.map(import_ethers3.BigNumber.from)
      );
    }
  });
  describe("#getQuoteAtTick", () => {
    it("token0: returns correct value when tick = 0", async () => {
      const quoteAmount = await oracle.getQuoteAtTick(BN0, expandTo18Decimals(1), tokens[0].address, tokens[1].address);
      (0, import_chai2.expect)(quoteAmount).to.equal(expandTo18Decimals(1));
    });
    it("token1: returns correct value when tick = 0", async () => {
      const quoteAmount = await oracle.getQuoteAtTick(BN0, expandTo18Decimals(1), tokens[1].address, tokens[0].address);
      (0, import_chai2.expect)(quoteAmount).to.equal(expandTo18Decimals(1));
    });
    it("token0: returns correct value when at min tick | 0 < sqrtRatioX96 <= type(uint128).max", async () => {
      const quoteAmount = await oracle.getQuoteAtTick(
        import_ethers3.BigNumber.from(-887272),
        import_ethers3.BigNumber.from(2).pow(128).sub(1),
        tokens[0].address,
        tokens[1].address
      );
      (0, import_chai2.expect)(quoteAmount).to.equal(import_ethers3.BigNumber.from("1"));
    });
    it("token1: returns correct value when at min tick | 0 < sqrtRatioX96 <= type(uint128).max", async () => {
      const quoteAmount = await oracle.getQuoteAtTick(
        import_ethers3.BigNumber.from(-887272),
        import_ethers3.BigNumber.from(2).pow(128).sub(1),
        tokens[1].address,
        tokens[0].address
      );
      (0, import_chai2.expect)(quoteAmount).to.equal(
        import_ethers3.BigNumber.from("115783384738768196242144082653949453838306988932806144552194799290216044976282")
      );
    });
    it("token0: returns correct value when at max tick | sqrtRatioX96 > type(uint128).max", async () => {
      const quoteAmount = await oracle.getQuoteAtTick(
        import_ethers3.BigNumber.from(887272),
        import_ethers3.BigNumber.from(2).pow(128).sub(1),
        tokens[0].address,
        tokens[1].address
      );
      (0, import_chai2.expect)(quoteAmount).to.equal(
        import_ethers3.BigNumber.from("115783384785599357996676985412062652720342362943929506828539444553934033845703")
      );
    });
    it("token1: returns correct value when at max tick | sqrtRatioX96 > type(uint128).max", async () => {
      const quoteAmount = await oracle.getQuoteAtTick(
        import_ethers3.BigNumber.from(887272),
        import_ethers3.BigNumber.from(2).pow(128).sub(1),
        tokens[1].address,
        tokens[0].address
      );
      (0, import_chai2.expect)(quoteAmount).to.equal(import_ethers3.BigNumber.from("1"));
    });
    it("gas test", async () => {
      await snapshotGasCost(
        oracle.getGasCostOfGetQuoteAtTick(
          import_ethers3.BigNumber.from(10),
          expandTo18Decimals(1),
          tokens[0].address,
          tokens[1].address
        )
      );
    });
  });
  describe("#getOldestObservationSecondsAgo", () => {
    let mockObservationsFactory;
    const emptySPL = [0, 0, 0, 0];
    const emptyTickCumulatives = [0, 0, 0, 0];
    const emptyTick = 0;
    const emptyLiquidity = 0;
    const runOldestObservationsTest = async (blockTimestamps, initializeds, observationCardinality, observationIndex) => {
      const mockObservations = await mockObservationsFactory.deploy(
        blockTimestamps,
        emptyTickCumulatives,
        emptySPL,
        initializeds,
        emptyTick,
        observationCardinality,
        observationIndex,
        false,
        emptyLiquidity
      );
      var result = await oracle.getOldestObservationSecondsAgo(mockObservations.address);
      var secondsAgo;
      if (initializeds[(observationIndex + 1) % observationCardinality]) {
        secondsAgo = result["currentTimestamp"] - blockTimestamps[(observationIndex + 1) % observationCardinality];
      } else {
        secondsAgo = result["currentTimestamp"] - blockTimestamps[0];
      }
      if (secondsAgo < 0) {
        secondsAgo += 2 ** 32;
      }
      (0, import_chai2.expect)(result["secondsAgo"]).to.equal(secondsAgo);
    };
    before("create mockObservationsFactory", async () => {
      mockObservationsFactory = await import_hardhat.ethers.getContractFactory("MockObservations");
    });
    it("fetches the oldest timestamp from the slot after observationIndex", async () => {
      const blockTimestamps = [2, 3, 1, 0];
      const initializeds = [true, true, true, false];
      const observationCardinality = 3;
      const observationIndex = 1;
      await runOldestObservationsTest(blockTimestamps, initializeds, observationCardinality, observationIndex);
    });
    it("loops to fetches the oldest timestamp from index 0", async () => {
      const blockTimestamps = [1, 2, 3, 0];
      const initializeds = [true, true, true, false];
      const observationCardinality = 3;
      const observationIndex = 2;
      await runOldestObservationsTest(blockTimestamps, initializeds, observationCardinality, observationIndex);
    });
    it("fetches from index 0 if the next index is uninitialized", async () => {
      const blockTimestamps = [1, 2, 0, 0];
      const initializeds = [true, true, false, false];
      const observationCardinality = 4;
      const observationIndex = 1;
      await runOldestObservationsTest(blockTimestamps, initializeds, observationCardinality, observationIndex);
    });
    it("reverts if the pool is not initialized", async () => {
      const blockTimestamps = [0, 0, 0, 0];
      const initializeds = [false, false, false, false];
      const observationCardinality = 0;
      const observationIndex = 0;
      const mockObservations = await mockObservationsFactory.deploy(
        blockTimestamps,
        emptyTickCumulatives,
        emptySPL,
        initializeds,
        emptyTick,
        observationCardinality,
        observationIndex,
        false,
        emptyLiquidity
      );
      await (0, import_chai2.expect)(oracle.getOldestObservationSecondsAgo(mockObservations.address)).to.be.revertedWith("NI");
    });
    it("fetches the correct timestamp when the timestamps overflow", async () => {
      const maxUint32 = 2 ** 32 - 1;
      const blockTimestamps = [maxUint32, 3, maxUint32 - 2, 0];
      const initializeds = [true, true, true, false];
      const observationCardinality = 3;
      const observationIndex = 1;
      await runOldestObservationsTest(blockTimestamps, initializeds, observationCardinality, observationIndex);
    });
  });
  describe("#getBlockStartingTickAndLiquidity", () => {
    let mockObservationsFactory;
    let mockObservations;
    let blockTimestamps;
    let tickCumulatives;
    let liquidityValues;
    let initializeds;
    let slot0Tick;
    let observationCardinality;
    let observationIndex;
    let lastObservationCurrentTimestamp;
    let liquidity;
    before("create mockObservationsFactory", async () => {
      mockObservationsFactory = await import_hardhat.ethers.getContractFactory("MockObservations");
    });
    const deployMockObservationsContract = async () => {
      mockObservations = await mockObservationsFactory.deploy(
        blockTimestamps,
        tickCumulatives,
        liquidityValues,
        initializeds,
        slot0Tick,
        observationCardinality,
        observationIndex,
        lastObservationCurrentTimestamp,
        liquidity
      );
    };
    it("reverts if the pool is not initialized", async () => {
      blockTimestamps = [0, 0, 0, 0];
      tickCumulatives = [0, 0, 0, 0];
      liquidityValues = [BN0, BN0, BN0, BN0];
      initializeds = [false, false, false, false];
      slot0Tick = 0;
      observationCardinality = 0;
      observationIndex = 0;
      lastObservationCurrentTimestamp = false;
      liquidity = 0;
      await deployMockObservationsContract();
      await (0, import_chai2.expect)(oracle.getBlockStartingTickAndLiquidity(mockObservations.address)).to.be.revertedWith("NEO");
    });
    it("returns the tick and liquidity in storage if the latest observation was in a previous block", async () => {
      blockTimestamps = [1, 3, 4, 0];
      tickCumulatives = [0, 8, 13, 0];
      liquidityValues = [
        BN0,
        import_ethers3.BigNumber.from("136112946768375385385349842972707284"),
        import_ethers3.BigNumber.from("184724713471366594451546215462959885"),
        BN0
      ];
      initializeds = [true, true, true, false];
      observationCardinality = 3;
      observationIndex = 2;
      slot0Tick = 6;
      lastObservationCurrentTimestamp = false;
      liquidity = 1e4;
      await deployMockObservationsContract();
      var result = await oracle.getBlockStartingTickAndLiquidity(mockObservations.address);
      (0, import_chai2.expect)(result[0]).to.equal(slot0Tick);
      (0, import_chai2.expect)(result[1]).to.equal(liquidity);
    });
    it("reverts if it needs 2 observations and doesnt have them", async () => {
      blockTimestamps = [1, 0, 0, 0];
      tickCumulatives = [8, 0, 0, 0];
      liquidityValues = [import_ethers3.BigNumber.from("136112946768375385385349842972707284"), BN0, BN0, BN0];
      initializeds = [true, false, false, false];
      observationCardinality = 1;
      observationIndex = 0;
      slot0Tick = 4;
      lastObservationCurrentTimestamp = true;
      liquidity = 1e4;
      await deployMockObservationsContract();
      await (0, import_chai2.expect)(oracle.getBlockStartingTickAndLiquidity(mockObservations.address)).to.be.revertedWith("NEO");
    });
    it("reverts if the prior observation needed is not initialized", async () => {
      blockTimestamps = [1, 0, 0, 0];
      observationCardinality = 2;
      observationIndex = 0;
      liquidityValues = [import_ethers3.BigNumber.from("136112946768375385385349842972707284"), BN0, BN0, BN0];
      initializeds = [true, false, false, false];
      tickCumulatives = [8, 0, 0, 0];
      slot0Tick = 4;
      lastObservationCurrentTimestamp = true;
      await deployMockObservationsContract();
      await (0, import_chai2.expect)(oracle.getBlockStartingTickAndLiquidity(mockObservations.address)).to.be.revertedWith("ONI");
    });
    it("calculates the prior tick and liquidity from the prior observations", async () => {
      blockTimestamps = [9, 5, 8, 0];
      observationCardinality = 3;
      observationIndex = 0;
      initializeds = [true, true, true, false];
      tickCumulatives = [99, 80, 95, 0];
      liquidityValues = [
        import_ethers3.BigNumber.from("965320616647837491242414421221086683"),
        import_ethers3.BigNumber.from("839853488995212437053956034406948254"),
        import_ethers3.BigNumber.from("939565063595995342933046073701273770"),
        BN0
      ];
      slot0Tick = 3;
      lastObservationCurrentTimestamp = true;
      await deployMockObservationsContract();
      var result = await oracle.getBlockStartingTickAndLiquidity(mockObservations.address);
      var actualStartingTick = (tickCumulatives[0] - tickCumulatives[2]) / (blockTimestamps[0] - blockTimestamps[2]);
      (0, import_chai2.expect)(result[0]).to.equal(actualStartingTick);
      var actualStartingLiquidity = 13212;
      (0, import_chai2.expect)(result[1]).to.equal(actualStartingLiquidity);
    });
  });
  describe("#getWeightedArithmeticMeanTick", () => {
    it("single observation returns average tick", async () => {
      const observation = { tick: 10, weight: 10 };
      const oracleTick = await oracle.getWeightedArithmeticMeanTick([observation]);
      (0, import_chai2.expect)(oracleTick).to.equal(10);
    });
    it("multiple observations with same weight result in average across tiers", async () => {
      const observation1 = { tick: 10, weight: 10 };
      const observation2 = { tick: 20, weight: 10 };
      const oracleTick = await oracle.getWeightedArithmeticMeanTick([observation1, observation2]);
      (0, import_chai2.expect)(oracleTick).to.equal(15);
    });
    it("multiple observations with different weights are weighted correctly", async () => {
      const observation2 = { tick: 20, weight: 15 };
      const observation1 = { tick: 10, weight: 10 };
      const oracleTick = await oracle.getWeightedArithmeticMeanTick([observation1, observation2]);
      (0, import_chai2.expect)(oracleTick).to.equal(16);
    });
    it("correct rounding for .5 negative tick", async () => {
      const observation1 = { tick: -10, weight: 10 };
      const observation2 = { tick: -11, weight: 10 };
      const oracleTick = await oracle.getWeightedArithmeticMeanTick([observation1, observation2]);
      (0, import_chai2.expect)(oracleTick).to.equal(-11);
    });
  });
  describe("#getChainedPrice", () => {
    let ticks;
    it("fails with discrepant length", async () => {
      const tokenAddresses = [tokens[0].address, tokens[2].address];
      ticks = [5, 5];
      (0, import_chai2.expect)(oracle.getChainedPrice(tokenAddresses, ticks)).to.be.revertedWith("DL");
    });
    it("add two positive ticks, sorted order", async () => {
      const tokenAddresses = [tokens[0].address, tokens[1].address, tokens[2].address];
      ticks = [5, 5];
      const oracleTick = await oracle.getChainedPrice(tokenAddresses, ticks);
      (0, import_chai2.expect)(oracleTick).to.equal(10);
    });
    it("add one positive and one negative tick, sorted order", async () => {
      const tokenAddresses = [tokens[0].address, tokens[1].address, tokens[2].address];
      ticks = [5, -5];
      const oracleTick = await oracle.getChainedPrice(tokenAddresses, ticks);
      (0, import_chai2.expect)(oracleTick).to.equal(0);
    });
    it("add one negative and one positive tick, sorted order", async () => {
      const tokenAddresses = [tokens[0].address, tokens[1].address, tokens[2].address];
      ticks = [-5, 5];
      const oracleTick = await oracle.getChainedPrice(tokenAddresses, ticks);
      (0, import_chai2.expect)(oracleTick).to.equal(0);
    });
    it("add two negative ticks, sorted order", async () => {
      const tokenAddresses = [tokens[0].address, tokens[1].address, tokens[2].address];
      ticks = [-5, -5];
      const oracleTick = await oracle.getChainedPrice(tokenAddresses, ticks);
      (0, import_chai2.expect)(oracleTick).to.equal(-10);
    });
    it("add two positive ticks, token0/token1 + token1/token0", async () => {
      const tokenAddresses = [tokens[0].address, tokens[2].address, tokens[1].address];
      ticks = [5, 5];
      const oracleTick = await oracle.getChainedPrice(tokenAddresses, ticks);
      (0, import_chai2.expect)(oracleTick).to.equal(0);
    });
    it("add one positive tick and one negative tick, token0/token1 + token1/token0", async () => {
      const tokenAddresses = [tokens[0].address, tokens[2].address, tokens[1].address];
      ticks = [5, -5];
      const oracleTick = await oracle.getChainedPrice(tokenAddresses, ticks);
      (0, import_chai2.expect)(oracleTick).to.equal(10);
    });
    it("add one negative tick and one positive tick, token0/token1 + token1/token0", async () => {
      const tokenAddresses = [tokens[0].address, tokens[2].address, tokens[1].address];
      ticks = [-5, 5];
      const oracleTick = await oracle.getChainedPrice(tokenAddresses, ticks);
      (0, import_chai2.expect)(oracleTick).to.equal(-10);
    });
    it("add two negative ticks, token0/token1 + token1/token0", async () => {
      const tokenAddresses = [tokens[0].address, tokens[2].address, tokens[1].address];
      ticks = [-5, -5];
      const oracleTick = await oracle.getChainedPrice(tokenAddresses, ticks);
      (0, import_chai2.expect)(oracleTick).to.equal(0);
    });
    it("add two positive ticks, token1/token0 + token0/token1", async () => {
      const tokenAddresses = [tokens[1].address, tokens[0].address, tokens[2].address];
      ticks = [5, 5];
      const oracleTick = await oracle.getChainedPrice(tokenAddresses, ticks);
      (0, import_chai2.expect)(oracleTick).to.equal(0);
    });
    it("add one positive tick and one negative tick, token1/token0 + token0/token1", async () => {
      const tokenAddresses = [tokens[1].address, tokens[0].address, tokens[2].address];
      ticks = [5, -5];
      const oracleTick = await oracle.getChainedPrice(tokenAddresses, ticks);
      (0, import_chai2.expect)(oracleTick).to.equal(-10);
    });
    it("add one negative tick and one positive tick, token1/token0 + token0/token1", async () => {
      const tokenAddresses = [tokens[1].address, tokens[0].address, tokens[2].address];
      ticks = [-5, 5];
      const oracleTick = await oracle.getChainedPrice(tokenAddresses, ticks);
      (0, import_chai2.expect)(oracleTick).to.equal(10);
    });
    it("add two negative ticks, token1/token0 + token0/token1", async () => {
      const tokenAddresses = [tokens[1].address, tokens[0].address, tokens[2].address];
      ticks = [-5, -5];
      const oracleTick = await oracle.getChainedPrice(tokenAddresses, ticks);
      (0, import_chai2.expect)(oracleTick).to.equal(0);
    });
    it("add two positive ticks, token0/token1 + token1/token0", async () => {
      const tokenAddresses = [tokens[1].address, tokens[2].address, tokens[0].address];
      ticks = [5, 5];
      const oracleTick = await oracle.getChainedPrice(tokenAddresses, ticks);
      (0, import_chai2.expect)(oracleTick).to.equal(0);
    });
    it("add one positive tick and one negative tick, token0/token1 + token1/token0", async () => {
      const tokenAddresses = [tokens[1].address, tokens[2].address, tokens[0].address];
      ticks = [5, -5];
      const oracleTick = await oracle.getChainedPrice(tokenAddresses, ticks);
      (0, import_chai2.expect)(oracleTick).to.equal(10);
    });
    it("add one negative tick and one positive tick, token0/token1 + token1/token0", async () => {
      const tokenAddresses = [tokens[1].address, tokens[2].address, tokens[0].address];
      ticks = [-5, 5];
      const oracleTick = await oracle.getChainedPrice(tokenAddresses, ticks);
      (0, import_chai2.expect)(oracleTick).to.equal(-10);
    });
    it("add two negative ticks, token0/token1 + token1/token0", async () => {
      const tokenAddresses = [tokens[1].address, tokens[2].address, tokens[0].address];
      ticks = [-5, -5];
      const oracleTick = await oracle.getChainedPrice(tokenAddresses, ticks);
      (0, import_chai2.expect)(oracleTick).to.equal(0);
    });
    it("add two positive ticks, token1/token0 + token0/token1", async () => {
      const tokenAddresses = [tokens[2].address, tokens[0].address, tokens[1].address];
      ticks = [5, 5];
      const oracleTick = await oracle.getChainedPrice(tokenAddresses, ticks);
      (0, import_chai2.expect)(oracleTick).to.equal(0);
    });
    it("add one positive tick and one negative tick, token1/token0 + token0/token1", async () => {
      const tokenAddresses = [tokens[2].address, tokens[0].address, tokens[1].address];
      ticks = [5, -5];
      const oracleTick = await oracle.getChainedPrice(tokenAddresses, ticks);
      (0, import_chai2.expect)(oracleTick).to.equal(-10);
    });
    it("add one negative tick and one positive tick, token1/token0 + token0/token1", async () => {
      const tokenAddresses = [tokens[2].address, tokens[0].address, tokens[1].address];
      ticks = [-5, 5];
      const oracleTick = await oracle.getChainedPrice(tokenAddresses, ticks);
      (0, import_chai2.expect)(oracleTick).to.equal(10);
    });
    it("add two negative ticks, token1/token0 + token0/token1", async () => {
      const tokenAddresses = [tokens[2].address, tokens[0].address, tokens[1].address];
      ticks = [-5, -5];
      const oracleTick = await oracle.getChainedPrice(tokenAddresses, ticks);
      (0, import_chai2.expect)(oracleTick).to.equal(0);
    });
    it("add two positive ticks, token1/token0 + token1/token0", async () => {
      const tokenAddresses = [tokens[2].address, tokens[1].address, tokens[0].address];
      ticks = [5, 5];
      const oracleTick = await oracle.getChainedPrice(tokenAddresses, ticks);
      (0, import_chai2.expect)(oracleTick).to.equal(-10);
    });
    it("add one positive tick and one negative tick, token1/token0 + token1/token0", async () => {
      const tokenAddresses = [tokens[2].address, tokens[1].address, tokens[0].address];
      ticks = [5, -5];
      const oracleTick = await oracle.getChainedPrice(tokenAddresses, ticks);
      (0, import_chai2.expect)(oracleTick).to.equal(0);
    });
    it("add one negative tick and one positive tick, token1/token0 + token1/token0", async () => {
      const tokenAddresses = [tokens[2].address, tokens[1].address, tokens[0].address];
      ticks = [-5, 5];
      const oracleTick = await oracle.getChainedPrice(tokenAddresses, ticks);
      (0, import_chai2.expect)(oracleTick).to.equal(0);
    });
    it("add two negative ticks, token1/token0 + token1/token0", async () => {
      const tokenAddresses = [tokens[2].address, tokens[1].address, tokens[0].address];
      ticks = [-5, -5];
      const oracleTick = await oracle.getChainedPrice(tokenAddresses, ticks);
      (0, import_chai2.expect)(oracleTick).to.equal(10);
    });
  });
});
