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

// src/helpers.ts
var helpers_exports = {};
__export(helpers_exports, {
  expandTo18DecimalsBN: () => expandTo18DecimalsBN,
  expandTo6DecimalsBN: () => expandTo6DecimalsBN
});
module.exports = __toCommonJS(helpers_exports);
var import_ethers = require("ethers");
var import_bignumber = __toESM(require("bignumber.js"), 1);
function expandTo18DecimalsBN(n) {
  return import_ethers.BigNumber.from(new import_bignumber.default(n).times(new import_bignumber.default(10).pow(18)).toFixed());
}
function expandTo6DecimalsBN(n) {
  return import_ethers.BigNumber.from(new import_bignumber.default(n).times(new import_bignumber.default(10).pow(6)).toFixed());
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  expandTo18DecimalsBN,
  expandTo6DecimalsBN
});
