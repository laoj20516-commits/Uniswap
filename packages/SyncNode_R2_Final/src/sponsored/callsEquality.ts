import { isAddressEqual } from "viem";
import type { DecodedCall } from "./accounts.js";
import type { SponsoredCall } from "./plan.js";

export type CallsMismatch =
  | { code: "CALL_COUNT_MISMATCH"; message: string }
  | { code: `TARGET_MISMATCH:${number}`; message: string }
  | { code: "ETH_VALUE_NOT_ALLOWED"; message: string }
  | { code: `CALLDATA_MISMATCH:${number}`; message: string };

/**
 * The account must execute exactly the plan's calls: same count and order, same target, zero ETH,
 * byte-identical calldata. Nonce, signature, gas and paymaster fields are outside this comparison.
 */
export function compareCanonicalCalls(planned: readonly SponsoredCall[], actual: readonly DecodedCall[]): CallsMismatch | null {
  if (planned.length !== actual.length) {
    return { code: "CALL_COUNT_MISMATCH", message: `UserOperation has ${actual.length} calls, the plan ${planned.length}` };
  }
  for (const [index, call] of actual.entries()) {
    const expected = planned[index];
    if (expected === undefined) return { code: "CALL_COUNT_MISMATCH", message: "UserOperation has extra calls" };
    if (!isAddressEqual(call.to, expected.to)) {
      return { code: `TARGET_MISMATCH:${index}`, message: `Call ${index} targets ${call.to}, the plan ${expected.to}` };
    }
    if (call.value !== 0n || expected.value !== 0n) {
      return { code: "ETH_VALUE_NOT_ALLOWED", message: `Call ${index} carries ETH value` };
    }
    if (call.data.toLowerCase() !== expected.data.toLowerCase()) {
      return { code: `CALLDATA_MISMATCH:${index}`, message: `Call ${index} calldata differs from the plan` };
    }
  }
  return null;
}
