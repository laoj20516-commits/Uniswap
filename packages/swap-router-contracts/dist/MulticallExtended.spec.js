"use strict";

// test/MulticallExtended.spec.ts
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

// test/MulticallExtended.spec.ts
describe("MulticallExtended", async () => {
  let multicall;
  beforeEach("create multicall", async () => {
    const multicallTestFactory = await import_hardhat.ethers.getContractFactory("TestMulticallExtended");
    multicall = asDeployedContract(await multicallTestFactory.deploy());
  });
  it("fails deadline check", async () => {
    await multicall.setTime(1);
    await (0, import_chai.expect)(
      multicall["multicall(uint256,bytes[])"](0, [
        multicall.interface.encodeFunctionData("functionThatReturnsTuple", ["1", "2"])
      ])
    ).to.be.revertedWith("Transaction too old");
  });
  it("passes deadline check", async () => {
    const [data] = await multicall["multicall(uint256,bytes[])"].staticCall(0, [
      multicall.interface.encodeFunctionData("functionThatReturnsTuple", ["1", "2"])
    ]);
    const {
      tuple: { a, b }
    } = multicall.interface.decodeFunctionResult("functionThatReturnsTuple", data);
    (0, import_chai.expect)(b).to.eq(1);
    (0, import_chai.expect)(a).to.eq(2);
  });
  it("fails previousBlockhash check", async () => {
    await (0, import_chai.expect)(
      multicall["multicall(bytes32,bytes[])"](import_ethers.ZeroHash, [
        multicall.interface.encodeFunctionData("functionThatReturnsTuple", ["1", "2"])
      ])
    ).to.be.revertedWith("Blockhash");
  });
  it("passes previousBlockhash check", async () => {
    const block = await import_hardhat.ethers.provider.getBlock("latest");
    if (!block?.hash) {
      throw new Error("missing block hash");
    }
    await (0, import_chai.expect)(
      multicall["multicall(bytes32,bytes[])"](block.hash, [
        multicall.interface.encodeFunctionData("functionThatReturnsTuple", ["1", "2"])
      ])
    ).to.not.be.reverted;
  });
});
