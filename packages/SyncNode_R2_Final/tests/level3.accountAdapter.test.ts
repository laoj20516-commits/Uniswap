import { describe, expect, it } from "vitest";
import {
  assertOwnerIsExecutionAccount,
  createLevel3AccountAdapter,
  inspectLevel3Account,
  Level3UnsupportedError,
} from "../src/level3/accountAdapter.js";

const OWNER = "0x87F0961C6E4e40948B222d247d7cCB102629A059" as const;

describe("Level3 accountAdapter Phase 0 gate", () => {
  it("should report unsupported when the MetaMask allowlist is empty", async () => {
    const binding = await inspectLevel3Account(OWNER, 11155111, {
      getCode: async () => "0x",
    });
    expect(binding.support).toBe("unsupported");
    expect(binding.executionAccount).toBe(OWNER);
    expect(binding.delegateImplementation).toBeNull();
    expect(binding.needsDelegationSetup).toBe(true);
  });

  it("should refuse encodeCalls until an allowlisted adapter exists", () => {
    const adapter = createLevel3AccountAdapter({ getCode: async () => "0x" });
    expect(() => adapter.encodeCalls([])).toThrow(Level3UnsupportedError);
  });

  it("should enforce owner == executionAccount", () => {
    expect(() =>
      assertOwnerIsExecutionAccount(OWNER, "0x0000000000000000000000000000000000000001"),
    ).toThrow(/owner == executionAccount/);
  });
});
