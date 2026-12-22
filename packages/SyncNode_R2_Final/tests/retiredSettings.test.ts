import { describe, expect, it } from "vitest";
import { retiredSettingWarnings } from "../src/retiredSettings.js";

describe("retiredSettingWarnings", () => {
  it("should name a retired variable that is still set, pointing at its replacement", () => {
    const warnings = retiredSettingWarnings({ EIP7702_DELEGATE_ADDRESS: "0x4337084D9E255Ff0702461CF8895CE9E3b5Ff108" });
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/^EIP7702_DELEGATE_ADDRESS is set but ignored/);
    expect(warnings[0]).toContain("DELEGATE_FACTORY_ADDRESS");
  });

  it("should stay silent when the variable is absent or blank", () => {
    expect(retiredSettingWarnings({})).toEqual([]);
    expect(retiredSettingWarnings({ EIP7702_DELEGATE_ADDRESS: "  " })).toEqual([]);
  });
});
