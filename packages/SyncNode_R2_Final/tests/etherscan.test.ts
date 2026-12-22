import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { createEtherscanVerifier, type VerificationSubmission } from "../src/verification/etherscan.js";

const API_KEY = "SECRET-KEY-123";
const DELEGATE = "0x39d88016A84dfa0CfFC5dDF3014140485FAFACc4" as const;
const submission: VerificationSubmission = {
  address: DELEGATE,
  contractName: "contracts/Bounded7702Delegate.sol:Bounded7702Delegate",
  compilerVersion: "v0.8.26+commit.8a97fa7a",
  standardJsonInput: '{"language":"Solidity"}',
  constructorArguments: "0xabcdef",
};
const reply = (status: string, result: unknown) => new Response(JSON.stringify({ status, message: status === "1" ? "OK" : "NOTOK", result }));

describe("createEtherscanVerifier", () => {
  let fetchSpy: MockInstance<typeof fetch>;
  const verifier = () => createEtherscanVerifier({ apiKey: API_KEY, chainId: 11155111 });

  beforeEach(() => {
    fetchSpy = vi.spyOn(globalThis, "fetch");
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  it("should POST a standard-json verification for the chain with the constructor arguments", async () => {
    fetchSpy.mockResolvedValue(reply("1", "guid-1"));

    await expect(verifier().submit(submission)).resolves.toEqual({ kind: "submitted", guid: "guid-1" });

    const [url, init] = fetchSpy.mock.calls[0] ?? [];
    expect(String(url)).toBe("https://api.etherscan.io/v2/api?chainid=11155111");
    expect(init?.method).toBe("POST");
    const form = new URLSearchParams(String(init?.body));
    expect(Object.fromEntries(form)).toEqual({
      module: "contract",
      action: "verifysourcecode",
      contractaddress: DELEGATE,
      sourceCode: submission.standardJsonInput,
      codeformat: "solidity-standard-json-input",
      contractname: submission.contractName,
      compilerversion: submission.compilerVersion,
      constructorArguements: "abcdef",
      apikey: API_KEY,
    });
  });

  it("should separate already-verified, transient and definitive submission refusals", async () => {
    fetchSpy.mockResolvedValueOnce(reply("0", "Contract source code already verified"));
    await expect(verifier().submit(submission)).resolves.toEqual({ kind: "alreadyVerified" });

    fetchSpy.mockResolvedValueOnce(reply("0", `Unable to locate ContractCode at ${DELEGATE}`));
    await expect(verifier().submit(submission)).resolves.toMatchObject({ kind: "retryLater" });

    fetchSpy.mockResolvedValueOnce(reply("0", "Max rate limit reached"));
    await expect(verifier().submit(submission)).resolves.toMatchObject({ kind: "retryLater" });

    fetchSpy.mockResolvedValueOnce(reply("0", "Fail - Unable to verify. Compiled contract deployment bytecode does NOT match"));
    await expect(verifier().submit(submission)).resolves.toEqual({
      kind: "failed",
      reason: "Fail - Unable to verify. Compiled contract deployment bytecode does NOT match",
    });
  });

  it("should map verification status replies", async () => {
    fetchSpy.mockResolvedValueOnce(reply("0", "Pending in queue"));
    await expect(verifier().status("guid-1")).resolves.toEqual({ kind: "pending" });
    fetchSpy.mockResolvedValueOnce(reply("1", "Pass - Verified"));
    await expect(verifier().status("guid-1")).resolves.toEqual({ kind: "verified" });
    fetchSpy.mockResolvedValueOnce(reply("0", "Already Verified"));
    await expect(verifier().status("guid-1")).resolves.toEqual({ kind: "verified" });
    fetchSpy.mockResolvedValueOnce(reply("0", "Fail - Unable to verify"));
    await expect(verifier().status("guid-1")).resolves.toEqual({ kind: "failed", reason: "Fail - Unable to verify" });

    const [url] = fetchSpy.mock.calls[0] ?? [];
    const query = new URL(String(url)).searchParams;
    expect(query.get("action")).toBe("checkverifystatus");
    expect(query.get("guid")).toBe("guid-1");
    expect(query.get("chainid")).toBe("11155111");
  });

  it("should tell the contract's own verification from a similar match and from no source", async () => {
    fetchSpy.mockResolvedValueOnce(reply("1", [{ SourceCode: "", SimilarMatch: "" }]));
    await expect(verifier().verificationState(DELEGATE)).resolves.toEqual({ kind: "unverified" });
    fetchSpy.mockResolvedValueOnce(reply("1", [{ SourceCode: "{{...}}", SimilarMatch: "" }]));
    await expect(verifier().verificationState(DELEGATE)).resolves.toEqual({ kind: "verified" });
    fetchSpy.mockResolvedValueOnce(reply("1", [{ SourceCode: "{{...}}" }]));
    await expect(verifier().verificationState(DELEGATE)).resolves.toEqual({ kind: "verified" });
    fetchSpy.mockResolvedValueOnce(reply("1", [{ SourceCode: "{{...}}", SimilarMatch: "0x39d88016a84dfa0cffc5ddf3014140485fafacc4" }]));
    await expect(verifier().verificationState(DELEGATE)).resolves.toEqual({
      kind: "similarMatch",
      of: "0x39d88016A84dfa0CfFC5dDF3014140485FAFACc4",
    });
  });

  it("should throw on HTTP or API errors without leaking the API key", async () => {
    fetchSpy.mockResolvedValueOnce(new Response("bad gateway", { status: 502 }));
    const httpError = await verifier().verificationState(DELEGATE).catch((error: unknown) => error);
    expect(String(httpError)).toContain("Etherscan HTTP 502");
    expect(String(httpError)).not.toContain(API_KEY);

    fetchSpy.mockResolvedValueOnce(reply("0", "Invalid API Key"));
    const apiError = await verifier().verificationState(DELEGATE).catch((error: unknown) => error);
    expect(String(apiError)).toContain("Invalid API Key");
    expect(String(apiError)).not.toContain(API_KEY);
  });
});
