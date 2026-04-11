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

// test/shared/permit.ts
var permit_exports = {};
__export(permit_exports, {
  getPermitSignature: () => getPermitSignature
});
module.exports = __toCommonJS(permit_exports);
var import_ethers = require("ethers");
var import_utils = require("ethers/lib/utils");
async function getPermitSignature(wallet, token, spender, value = import_ethers.constants.MaxUint256, deadline = import_ethers.constants.MaxUint256, permitConfig) {
  const [nonce, name, version, chainId] = await Promise.all([
    permitConfig?.nonce ?? token.nonces(wallet.address),
    permitConfig?.name ?? token.name(),
    permitConfig?.version ?? "1",
    permitConfig?.chainId ?? wallet.getChainId()
  ]);
  return (0, import_utils.splitSignature)(
    await wallet._signTypedData(
      {
        name,
        version,
        chainId,
        verifyingContract: token.address
      },
      {
        Permit: [
          {
            name: "owner",
            type: "address"
          },
          {
            name: "spender",
            type: "address"
          },
          {
            name: "value",
            type: "uint256"
          },
          {
            name: "nonce",
            type: "uint256"
          },
          {
            name: "deadline",
            type: "uint256"
          }
        ]
      },
      {
        owner: wallet.address,
        spender,
        value,
        nonce,
        deadline
      }
    )
  );
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  getPermitSignature
});
