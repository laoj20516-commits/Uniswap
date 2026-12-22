"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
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
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// test/shared/formatSqrtRatioX96.ts
var formatSqrtRatioX96_exports = {};
__export(formatSqrtRatioX96_exports, {
  formatSqrtRatioX96: () => formatSqrtRatioX96
});
module.exports = __toCommonJS(formatSqrtRatioX96_exports);
var import_ethers = require("ethers");
var import_decimal = __toESM(require("decimal.js"));
var TWO = import_ethers.BigNumber.from(2);
var TEN = import_ethers.BigNumber.from(10);
var FIVE_SIG_FIGS_POW = new import_decimal.default(10).pow(5);
function formatSqrtRatioX96(sqrtRatioX96, decimalsToken0 = 18, decimalsToken1 = 18) {
  import_decimal.default.set({ toExpPos: 9999999, toExpNeg: -9999999 });
  let ratioNum = ((parseInt(sqrtRatioX96.toString()) / 2 ** 96) ** 2).toPrecision(5);
  let ratio = new import_decimal.default(ratioNum.toString());
  if (decimalsToken1 < decimalsToken0) {
    ratio = ratio.mul(TEN.pow(decimalsToken0 - decimalsToken1).toString());
  } else if (decimalsToken0 < decimalsToken1) {
    ratio = ratio.div(TEN.pow(decimalsToken1 - decimalsToken0).toString());
  }
  if (ratio.lessThan(FIVE_SIG_FIGS_POW)) {
    return ratio.toPrecision(5);
  }
  return ratio.toString();
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  formatSqrtRatioX96
});
