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

// test/shared/format.ts
var format_exports = {};
__export(format_exports, {
  formatPrice: () => formatPrice,
  formatTokenAmount: () => formatTokenAmount
});
module.exports = __toCommonJS(format_exports);
var import_decimal = require("decimal.js");
function formatTokenAmount(num) {
  return new import_decimal.Decimal(num.toString()).dividedBy(new import_decimal.Decimal(10).pow(18)).toPrecision(5);
}
function formatPrice(price) {
  return new import_decimal.Decimal(price.toString()).dividedBy(new import_decimal.Decimal(2).pow(96)).pow(2).toPrecision(5);
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  formatPrice,
  formatTokenAmount
});
