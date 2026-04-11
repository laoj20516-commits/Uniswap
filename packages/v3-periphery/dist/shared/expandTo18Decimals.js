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

// test/shared/expandTo18Decimals.ts
var expandTo18Decimals_exports = {};
__export(expandTo18Decimals_exports, {
  expandTo18Decimals: () => expandTo18Decimals
});
module.exports = __toCommonJS(expandTo18Decimals_exports);
var import_ethers = require("ethers");
function expandTo18Decimals(n) {
  return import_ethers.BigNumber.from(n).mul(import_ethers.BigNumber.from(10).pow(18));
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  expandTo18Decimals
});
