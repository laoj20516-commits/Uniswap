// src/helpers.ts
import { BigNumber } from "ethers";
import bn from "bignumber.js";
function expandTo18DecimalsBN(n) {
  return BigNumber.from(new bn(n).times(new bn(10).pow(18)).toFixed());
}
function expandTo6DecimalsBN(n) {
  return BigNumber.from(new bn(n).times(new bn(10).pow(6)).toFixed());
}
export {
  expandTo18DecimalsBN,
  expandTo6DecimalsBN
};
