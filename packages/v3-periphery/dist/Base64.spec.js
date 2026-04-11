"use strict";

// test/Base64.spec.ts
var import_hardhat = require("hardhat");

// test/shared/base64.ts
function base64Encode(str) {
  return Buffer.from(str, "utf8").toString("base64");
}

// test/shared/expect.ts
var import_chai = require("chai");
var import_ethereum_waffle = require("ethereum-waffle");
var import_mocha_chai_jest_snapshot = require("mocha-chai-jest-snapshot");
(0, import_chai.use)(import_ethereum_waffle.solidity);
(0, import_chai.use)((0, import_mocha_chai_jest_snapshot.jestSnapshotPlugin)());

// test/Base64.spec.ts
var import_crypto = require("crypto");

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

// test/Base64.spec.ts
function stringToHex(str) {
  return `0x${Buffer.from(str, "utf8").toString("hex")}`;
}
describe("Base64", () => {
  let base64;
  before("deploy test contract", async () => {
    base64 = await (await import_hardhat.ethers.getContractFactory("Base64Test")).deploy();
  });
  describe("#encode", () => {
    it("is correct for empty bytes", async () => {
      (0, import_chai.expect)(await base64.encode(stringToHex(""))).to.eq("");
    });
    for (const example of [
      "test string",
      "this is a test",
      "alphabet soup",
      "aLpHaBeT",
      "includes\nnewlines",
      "<some html>",
      "\u{1F600}",
      "f",
      "fo",
      "foo",
      "foob",
      "fooba",
      "foobar",
      "this is a very long string that should cost a lot of gas to encode :)"
    ]) {
      it(`works for "${example}"`, async () => {
        (0, import_chai.expect)(await base64.encode(stringToHex(example))).to.eq(base64Encode(example));
      });
      it(`gas cost of encode(${example})`, async () => {
        await snapshotGasCost(base64.getGasCostOfEncode(stringToHex(example)));
      });
    }
    describe("max size string (24kB)", () => {
      let str;
      before(() => {
        str = Array(24 * 1024).fill(null).map((_, i) => String.fromCharCode(i % 1024)).join("");
      });
      it("correctness", async () => {
        (0, import_chai.expect)(await base64.encode(stringToHex(str))).to.eq(base64Encode(str));
      });
      it("gas cost", async () => {
        await snapshotGasCost(base64.getGasCostOfEncode(stringToHex(str)));
      });
    });
    it("tiny fuzzing", async () => {
      const inputs = [];
      for (let i = 0; i < 100; i++) {
        inputs.push((0, import_crypto.randomBytes)(Math.random() * 100));
      }
      const promises = inputs.map((input) => {
        return base64.encode(`0x${input.toString("hex")}`);
      });
      const results = await Promise.all(promises);
      for (let i = 0; i < inputs.length; i++) {
        (0, import_chai.expect)(inputs[i].toString("base64")).to.eq(results[i]);
      }
    }).timeout(3e5);
  });
});
