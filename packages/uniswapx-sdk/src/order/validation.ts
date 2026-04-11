import { ethers } from "ethers";

import { EXCLUSIVE_FILLER_VALIDATION_MAPPING } from "../constants.js";

import { OrderInfo } from "./types.js";

export enum ValidationType {
  None,
  ExclusiveFiller,
}

type ExclusiveFillerData = {
  filler: string;
  lastExclusiveTimestamp: number;
};

export type ValidationInfo = {
  additionalValidationContract: string;
  additionalValidationData: string;
};

export type CustomOrderValidation =
  | {
      type: ValidationType.None;
      data: null;
    }
  | {
      type: ValidationType.ExclusiveFiller;
      data: ExclusiveFillerData;
    };

/**
 * Optional parsers registered via {@link registerValidationParser}.
 * Return `undefined` to defer to the next parser; otherwise the return value
 * is used (including `ValidationType.None` if your parser explicitly matched “no validation”).
 */
export type RegisteredValidationParser = (
  data: string
) => CustomOrderValidation | undefined;

const NONE_VALIDATION: CustomOrderValidation = {
  type: ValidationType.None,
  data: null,
};

const ZERO_ADDR = ethers.constants.AddressZero.toLowerCase();

const registeredParsers: RegisteredValidationParser[] = [];

/** @internal Clears {@link registerValidationParser} hooks (for tests). */
export function clearRegisteredValidationParsersForTest(): void {
  registeredParsers.length = 0;
}

export function registerValidationParser(parser: RegisteredValidationParser): void {
  registeredParsers.push(parser);
}

function normalizeAddress(addr: string): string {
  try {
    return ethers.utils.getAddress(addr).toLowerCase();
  } catch {
    return addr.toLowerCase();
  }
}

function isEmptyValidationData(data: string): boolean {
  if (!data || data === "0x") {
    return true;
  }
  try {
    return ethers.utils.arrayify(data).length === 0;
  } catch {
    return true;
  }
}

/** Static ABI encoding length for `(address,uint256)` used by exclusive-filler validation. */
const EXCLUSIVE_FILLER_ENCODED_BYTE_LENGTH = 64;

/**
 * All non-zero ExclusiveFiller validation contract addresses from
 * {@link EXCLUSIVE_FILLER_VALIDATION_MAPPING} (normalized lowercase).
 */
export function getExclusiveFillerValidationAddresses(): ReadonlySet<string> {
  const set = new Set<string>();
  for (const v of Object.values(EXCLUSIVE_FILLER_VALIDATION_MAPPING)) {
    const n = normalizeAddress(v);
    if (n !== ZERO_ADDR) {
      set.add(n);
    }
  }
  return set;
}

const EXCLUSIVE_FILLER_VALIDATION_ADDRESSES = getExclusiveFillerValidationAddresses();

/**
 * Decode `additionalValidationData` as ExclusiveFiller `(address,uint256)`.
 * Requires exactly 64 bytes of ABI payload to avoid accepting arbitrary short calldata.
 */
export function parseExclusiveFillerData(
  encoded: string
): CustomOrderValidation {
  try {
    const bytes = ethers.utils.arrayify(encoded);
    if (bytes.length !== EXCLUSIVE_FILLER_ENCODED_BYTE_LENGTH) {
      return NONE_VALIDATION;
    }
    const [address, timestamp] = new ethers.utils.AbiCoder().decode(
      ["address", "uint256"],
      encoded
    );
    return {
      type: ValidationType.ExclusiveFiller,
      data: {
        filler: address,
        lastExclusiveTimestamp: timestamp.toNumber(),
      },
    };
  } catch {
    return NONE_VALIDATION;
  }
}

function tryRegisteredThenExclusiveFiller(data: string): CustomOrderValidation {
  for (const parse of registeredParsers) {
    const result = parse(data);
    if (result !== undefined) {
      return result;
    }
  }
  return parseExclusiveFillerData(data);
}

/**
 * Parse `OrderInfo` additional validation: route by `additionalValidationContract` when known,
 * otherwise try registered parsers then built-in ExclusiveFiller ABI decode.
 */
export function parseValidation(info: OrderInfo): CustomOrderValidation {
  const data = info.additionalValidationData ?? "0x";
  if (isEmptyValidationData(data)) {
    return NONE_VALIDATION;
  }

  const contractRaw = info.additionalValidationContract ?? ethers.constants.AddressZero;
  const contract = normalizeAddress(contractRaw);

  if (contract === ZERO_ADDR) {
    return tryRegisteredThenExclusiveFiller(data);
  }

  if (EXCLUSIVE_FILLER_VALIDATION_ADDRESSES.has(contract)) {
    const result = parseExclusiveFillerData(data);
    return result.type === ValidationType.ExclusiveFiller ? result : NONE_VALIDATION;
  }

  return tryRegisteredThenExclusiveFiller(data);
}

export function encodeExclusiveFillerData(
  fillerAddress: string,
  lastExclusiveTimestamp: number,
  chainId?: number,
  additionalValidationContractAddress?: string
): ValidationInfo {
  let additionalValidationContract = "";
  if (additionalValidationContractAddress) {
    additionalValidationContract = additionalValidationContractAddress;
  } else if (chainId) {
    additionalValidationContract = EXCLUSIVE_FILLER_VALIDATION_MAPPING[chainId];
  } else {
    throw new Error("No validation contract provided");
  }

  const encoded = new ethers.utils.AbiCoder().encode(
    ["address", "uint256"],
    [fillerAddress, lastExclusiveTimestamp]
  );
  return {
    additionalValidationContract,
    additionalValidationData: encoded,
  };
}
