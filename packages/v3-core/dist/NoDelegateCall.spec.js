"use strict";

// test/NoDelegateCall.spec.ts
var import_hardhat = require("hardhat");

// test/shared/expect.ts
var import_chai = require("chai");
var import_chai2 = require("@ethereum-waffle/chai");
var import_mocha_chai_jest_snapshot = require("mocha-chai-jest-snapshot");
(0, import_chai.use)(import_chai2.waffleChai);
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

// test/NoDelegateCall.spec.ts
describe("NoDelegateCall", () => {
  let wallet, other;
  let loadFixture;
  before("create fixture loader", async () => {
    ;
    [wallet, other] = await import_hardhat.ethers.getSigners();
    loadFixture = import_hardhat.waffle.createFixtureLoader([wallet, other]);
  });
  const noDelegateCallFixture = async () => {
    const noDelegateCallTestFactory = await import_hardhat.ethers.getContractFactory("NoDelegateCallTest");
    const noDelegateCallTest = await noDelegateCallTestFactory.deploy();
    const minimalProxyFactory = new import_hardhat.ethers.ContractFactory(
      noDelegateCallTestFactory.interface,
      `3d602d80600a3d3981f3363d3d373d3d3d363d73${noDelegateCallTest.address.slice(2)}5af43d82803e903d91602b57fd5bf3`,
      wallet
    );
    const proxy2 = await minimalProxyFactory.deploy();
    return { noDelegateCallTest, proxy: proxy2 };
  };
  let base;
  let proxy;
  beforeEach("deploy test contracts", async () => {
    ;
    ({ noDelegateCallTest: base, proxy } = await loadFixture(noDelegateCallFixture));
  });
  it("runtime overhead", async () => {
    await snapshotGasCost(
      (await base.getGasCostOfCannotBeDelegateCalled()).sub(await base.getGasCostOfCanBeDelegateCalled())
    );
  });
  it("proxy can call the method without the modifier", async () => {
    await proxy.canBeDelegateCalled();
  });
  it("proxy cannot call the method with the modifier", async () => {
    await (0, import_chai.expect)(proxy.cannotBeDelegateCalled()).to.be.reverted;
  });
  it("can call the public method with the modifier that returns via a private helper", async () => {
    await base.callsIntoNoDelegateCallFunction();
  });
  it("proxy cannot call the public method with the modifier that returns via a private helper", async () => {
    await (0, import_chai.expect)(proxy.callsIntoNoDelegateCallFunction()).to.be.reverted;
  });
});
