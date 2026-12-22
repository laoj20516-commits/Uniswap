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

// test/shared/ticks.ts
var ticks_exports = {};
__export(ticks_exports, {
  getMaxLiquidityPerTick: () => getMaxLiquidityPerTick,
  getMaxTick: () => getMaxTick,
  getMinTick: () => getMinTick
});
module.exports = __toCommonJS(ticks_exports);
var import_ethers = require("ethers");
var getMinTick = (tickSpacing) => Math.ceil(-887272 / tickSpacing) * tickSpacing;
var getMaxTick = (tickSpacing) => Math.floor(887272 / tickSpacing) * tickSpacing;
var getMaxLiquidityPerTick = (tickSpacing) => import_ethers.BigNumber.from(2).pow(128).sub(1).div((getMaxTick(tickSpacing) - getMinTick(tickSpacing)) / tickSpacing + 1);
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  getMaxLiquidityPerTick,
  getMaxTick,
  getMinTick
});
