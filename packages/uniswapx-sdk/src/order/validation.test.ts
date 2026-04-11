import { BigNumber, ethers } from "ethers";

import { EXCLUSIVE_FILLER_VALIDATION_MAPPING } from "../constants.js";

import { OrderInfo } from "./types.js";
import {
  clearRegisteredValidationParsersForTest,
  encodeExclusiveFillerData,
  parseValidation,
  registerValidationParser,
  ValidationType,
} from "./validation.js";

const VALID_EXCLUSIVE_FILLER_HEX =
  "0x0000000000000000000000007fa9385be102ac3eac297483dd6233d62b3e14960000000000000000000000000000000000000000000000000000000000000033";

describe("OrderValidation", () => {
  afterEach(() => {
    clearRegisteredValidationParsersForTest();
  });

  it("parses an ExclusiveFiller validation", () => {
    const validation = parseValidation(makeOrderInfo(VALID_EXCLUSIVE_FILLER_HEX));
    expect(validation).toEqual({
      type: ValidationType.ExclusiveFiller,
      data: {
        filler: "0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496",
        lastExclusiveTimestamp: 51,
      },
    });
  });

  it("parses empty validation data", async () => {
    const validation = parseValidation(makeOrderInfo("0x"));
    expect(validation).toEqual({
      type: ValidationType.None,
      data: null,
    });
  });

  it("parses invalid validation data", async () => {
    const validation = parseValidation(
      makeOrderInfo(
        "0x0000000000000000000000007fa9385be102ac3eac297483dd6233d62b3e1496000000000000000000000000000000000000000000000000000000000000033"
      )
    );
    expect(validation).toEqual({
      type: ValidationType.None,
      data: null,
    });
  });

  it("requires 64-byte ABI payload for ExclusiveFiller decode in fallback", () => {
    const tooShort =
      "0x0000000000000000000000007fa9385be102ac3eac297483dd6233d62b3e149600";
    expect(parseValidation(makeOrderInfo(tooShort))).toEqual({
      type: ValidationType.None,
      data: null,
    });
  });

  it("parses ExclusiveFiller when additionalValidationContract is a known mapping address", () => {
    const contract = EXCLUSIVE_FILLER_VALIDATION_MAPPING[1];
    const validation = parseValidation(
      makeOrderInfo(VALID_EXCLUSIVE_FILLER_HEX, contract)
    );
    expect(validation).toEqual({
      type: ValidationType.ExclusiveFiller,
      data: {
        filler: "0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496",
        lastExclusiveTimestamp: 51,
      },
    });
  });

  it("returns None for known ExclusiveFiller contract with non-64-byte payload", () => {
    const contract = EXCLUSIVE_FILLER_VALIDATION_MAPPING[1];
    const tooShort =
      "0x0000000000000000000000007fa9385be102ac3eac297483dd6233d62b3e149600";
    expect(parseValidation(makeOrderInfo(tooShort, contract))).toEqual({
      type: ValidationType.None,
      data: null,
    });
  });

  it("falls back to ExclusiveFiller decode for unknown non-zero validation contract", () => {
    const unknownContract = "0x3333333333333333333333333333333333333333";
    const validation = parseValidation(
      makeOrderInfo(VALID_EXCLUSIVE_FILLER_HEX, unknownContract)
    );
    expect(validation).toEqual({
      type: ValidationType.ExclusiveFiller,
      data: {
        filler: "0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496",
        lastExclusiveTimestamp: 51,
      },
    });
  });

  it("runs registerValidationParser before built-in ExclusiveFiller decode", () => {
    registerValidationParser((data) => {
      if (data.toLowerCase() === VALID_EXCLUSIVE_FILLER_HEX.toLowerCase()) {
        return { type: ValidationType.None, data: null };
      }
      return undefined;
    });
    expect(parseValidation(makeOrderInfo(VALID_EXCLUSIVE_FILLER_HEX))).toEqual({
      type: ValidationType.None,
      data: null,
    });
  });

  it("encodes exclusive filler data", () => {
    const fillerAddress = "0x1111111111111111111111111111111111111111";
    const additionalValidationContract =
      "0x2222222222222222222222222222222222222222";
    const timestamp = Math.floor(new Date().getTime() / 1000) + 100;
    const validationInfo = encodeExclusiveFillerData(
      fillerAddress,
      timestamp,
      1,
      additionalValidationContract
    );

    const orderInfo: OrderInfo = {
      ...makeOrderInfo(validationInfo.additionalValidationData),
      additionalValidationContract,
    };
    const validation = parseValidation(orderInfo);
    expect(validation).toEqual({
      type: ValidationType.ExclusiveFiller,
      data: {
        filler: fillerAddress,
        lastExclusiveTimestamp: timestamp,
      },
    });
  });
});

function makeOrderInfo(data: string, additionalValidationContract?: string): OrderInfo {
  return {
    reactor: ethers.constants.AddressZero,
    swapper: ethers.constants.AddressZero,
    nonce: BigNumber.from(0),
    deadline: 5,
    additionalValidationContract:
      additionalValidationContract ?? ethers.constants.AddressZero,
    additionalValidationData: data,
  };
}
