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

// test/shared/path.ts
var path_exports = {};
__export(path_exports, {
  decodePath: () => decodePath,
  encodePath: () => encodePath
});
module.exports = __toCommonJS(path_exports);
var import_ethers = require("ethers");
var ADDR_SIZE = 20;
var FEE_SIZE = 3;
var OFFSET = ADDR_SIZE + FEE_SIZE;
var DATA_SIZE = OFFSET + ADDR_SIZE;
function encodePath(path, fees) {
  if (path.length != fees.length + 1) {
    throw new Error("path/fee lengths do not match");
  }
  let encoded = "0x";
  for (let i = 0; i < fees.length; i++) {
    encoded += path[i].slice(2);
    encoded += fees[i].toString(16).padStart(2 * FEE_SIZE, "0");
  }
  encoded += path[path.length - 1].slice(2);
  return encoded.toLowerCase();
}
function decodeOne(tokenFeeToken) {
  const tokenABuf = tokenFeeToken.slice(0, ADDR_SIZE);
  const tokenA = import_ethers.utils.getAddress("0x" + tokenABuf.toString("hex"));
  const feeBuf = tokenFeeToken.slice(ADDR_SIZE, OFFSET);
  const fee = feeBuf.readUIntBE(0, FEE_SIZE);
  const tokenBBuf = tokenFeeToken.slice(OFFSET, DATA_SIZE);
  const tokenB = import_ethers.utils.getAddress("0x" + tokenBBuf.toString("hex"));
  return [[tokenA, tokenB], fee];
}
function decodePath(path) {
  let data = Buffer.from(path.slice(2), "hex");
  let tokens = [];
  let fees = [];
  let i = 0;
  let finalToken = "";
  while (data.length >= DATA_SIZE) {
    const [[tokenA, tokenB], fee] = decodeOne(data);
    finalToken = tokenB;
    tokens = [...tokens, tokenA];
    fees = [...fees, fee];
    data = data.slice((i + 1) * OFFSET);
    i += 1;
  }
  tokens = [...tokens, finalToken];
  return [tokens, fees];
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  decodePath,
  encodePath
});
