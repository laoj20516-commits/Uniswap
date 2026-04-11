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

// test/shared/constants.ts
var constants_exports = {};
__export(constants_exports, {
  FeeAmount: () => FeeAmount,
  MaxUint128: () => MaxUint128,
  TICK_SPACINGS: () => TICK_SPACINGS
});
module.exports = __toCommonJS(constants_exports);
var import_ethers = require("ethers");
var MaxUint128 = import_ethers.BigNumber.from(2).pow(128).sub(1);
var FeeAmount = /* @__PURE__ */ ((FeeAmount2) => {
  FeeAmount2[FeeAmount2["LOW"] = 500] = "LOW";
  FeeAmount2[FeeAmount2["MEDIUM"] = 3e3] = "MEDIUM";
  FeeAmount2[FeeAmount2["HIGH"] = 1e4] = "HIGH";
  return FeeAmount2;
})(FeeAmount || {});
var TICK_SPACINGS = {
  [500 /* LOW */]: 10,
  [3e3 /* MEDIUM */]: 60,
  [1e4 /* HIGH */]: 200
};
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  FeeAmount,
  MaxUint128,
  TICK_SPACINGS
});
