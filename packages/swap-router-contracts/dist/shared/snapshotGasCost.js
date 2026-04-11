"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// test/shared/snapshotGasCost.ts
var snapshotGasCost_exports = {};
__export(snapshotGasCost_exports, {
  default: () => snapshotGasCost
});
module.exports = __toCommonJS(snapshotGasCost_exports);

// test/shared/expect.ts
var import_chai = require("chai");
var import_mocha_chai_jest_snapshot = require("mocha-chai-jest-snapshot");
(0, import_chai.use)((0, import_mocha_chai_jest_snapshot.jestSnapshotPlugin)());

// test/shared/snapshotGasCost.ts
async function snapshotGasCost(x) {
  const resolved = await x;
  if (resolved && typeof resolved === "object" && "deploymentTransaction" in resolved) {
    const c = resolved;
    const tx = c.deploymentTransaction();
    if (tx) {
      const receipt = await tx.wait();
      if (receipt) {
        (0, import_chai.expect)(Number(receipt.gasUsed)).toMatchSnapshot();
      }
    }
  } else if (resolved && typeof resolved === "object" && "wait" in resolved && typeof resolved.wait === "function") {
    const waited = await resolved.wait();
    if (waited) {
      (0, import_chai.expect)(Number(waited.gasUsed)).toMatchSnapshot();
    }
  } else if (typeof resolved === "bigint") {
    (0, import_chai.expect)(Number(resolved)).toMatchSnapshot();
  }
}
