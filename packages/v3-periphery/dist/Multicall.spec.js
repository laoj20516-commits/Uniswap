"use strict";

// test/Multicall.spec.ts
var import_hardhat = require("hardhat");

// test/shared/expect.ts
var import_chai = require("chai");
var import_ethereum_waffle = require("ethereum-waffle");
var import_mocha_chai_jest_snapshot = require("mocha-chai-jest-snapshot");
(0, import_chai.use)(import_ethereum_waffle.solidity);
(0, import_chai.use)((0, import_mocha_chai_jest_snapshot.jestSnapshotPlugin)());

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

// test/Multicall.spec.ts
describe("Multicall", async () => {
  let wallets;
  let multicall;
  before("get wallets", async () => {
    wallets = await import_hardhat.ethers.getSigners();
  });
  beforeEach("create multicall", async () => {
    const multicallTestFactory = await import_hardhat.ethers.getContractFactory("TestMulticall");
    multicall = await multicallTestFactory.deploy();
  });
  it("revert messages are returned", async () => {
    await (0, import_chai.expect)(
      multicall.multicall([multicall.interface.encodeFunctionData("functionThatRevertsWithError", ["abcdef"])])
    ).to.be.revertedWith("abcdef");
  });
  it("return data is properly encoded", async () => {
    const [data] = await multicall.callStatic.multicall([
      multicall.interface.encodeFunctionData("functionThatReturnsTuple", ["1", "2"])
    ]);
    const {
      tuple: { a, b }
    } = multicall.interface.decodeFunctionResult("functionThatReturnsTuple", data);
    (0, import_chai.expect)(b).to.eq(1);
    (0, import_chai.expect)(a).to.eq(2);
  });
  describe("context is preserved", () => {
    it("msg.value", async () => {
      await multicall.multicall([multicall.interface.encodeFunctionData("pays")], { value: 3 });
      (0, import_chai.expect)(await multicall.paid()).to.eq(3);
    });
    it("msg.value used twice", async () => {
      await multicall.multicall(
        [multicall.interface.encodeFunctionData("pays"), multicall.interface.encodeFunctionData("pays")],
        { value: 3 }
      );
      (0, import_chai.expect)(await multicall.paid()).to.eq(6);
    });
    it("msg.sender", async () => {
      (0, import_chai.expect)(await multicall.returnSender()).to.eq(wallets[0].address);
    });
  });
  it("gas cost of pay w/o multicall", async () => {
    await snapshotGasCost(multicall.pays({ value: 3 }));
  });
  it("gas cost of pay w/ multicall", async () => {
    await snapshotGasCost(multicall.multicall([multicall.interface.encodeFunctionData("pays")], { value: 3 }));
  });
});
