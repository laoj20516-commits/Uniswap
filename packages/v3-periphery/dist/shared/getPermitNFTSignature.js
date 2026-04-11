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

// test/shared/getPermitNFTSignature.ts
var getPermitNFTSignature_exports = {};
__export(getPermitNFTSignature_exports, {
  default: () => getPermitNFTSignature
});
module.exports = __toCommonJS(getPermitNFTSignature_exports);
var import_ethers = require("ethers");
var import_utils = require("ethers/lib/utils");
async function getPermitNFTSignature(wallet, positionManager, spender, tokenId, deadline = import_ethers.constants.MaxUint256, permitConfig) {
  const [nonce, name, version, chainId] = await Promise.all([
    permitConfig?.nonce ?? positionManager.positions(tokenId).then((p) => p.nonce),
    permitConfig?.name ?? positionManager.name(),
    permitConfig?.version ?? "1",
    permitConfig?.chainId ?? wallet.getChainId()
  ]);
  return (0, import_utils.splitSignature)(
    await wallet._signTypedData(
      {
        name,
        version,
        chainId,
        verifyingContract: positionManager.address
      },
      {
        Permit: [
          {
            name: "spender",
            type: "address"
          },
          {
            name: "tokenId",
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
        tokenId,
        nonce,
        deadline
      }
    )
  );
}
