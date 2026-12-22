import { describe, expect, it } from "vitest";
import {
  probeBrowserWalletCapabilities,
  type Eip1193Provider,
} from "../src/level3/phase0/browserWalletProbe.js";

function mockProvider(handlers: Record<string, () => unknown | Promise<unknown>>): Eip1193Provider {
  return {
    isMetaMask: true,
    async request({ method }) {
      const handler = handlers[method];
      if (!handler) {
        const err = new Error(`Unsupported method: ${method}`);
        throw err;
      }
      return handler();
    },
  };
}

describe("Phase 0 browser wallet probe", () => {
  it("should never invoke send methods and record unsupported capabilities", async () => {
    const called: string[] = [];
    const provider: Eip1193Provider = {
      isMetaMask: true,
      async request({ method }) {
        called.push(method);
        if (method === "web3_clientVersion") return "MetaMask/v12.0.0";
        if (method === "eth_chainId") return "0xaa36a7";
        if (method === "eth_requestAccounts") {
          return ["0x87F0961C6E4e40948B222d247d7cCB102629A059"];
        }
        if (method === "wallet_getCapabilities") {
          throw new Error("Unsupported method: wallet_getCapabilities");
        }
        throw new Error(`unexpected ${method}`);
      },
    };

    const report = await probeBrowserWalletCapabilities(provider, { expectedChainId: 11155111 });
    expect(report.formalLevel3RemainsUnsupported).toBe(true);
    expect(report.projectSponsorshipVerified).toBe(false);
    expect(report.walletVersion).toBe("MetaMask/v12.0.0");
    expect(report.chainId).toBe(11155111);
    expect(report.unsupportedMethods).toContain("wallet_getCapabilities");
    expect(report.blockingReasons.length).toBeGreaterThan(0);
    expect(report.evidenceGaps.length).toBeGreaterThan(0);
    expect(called).not.toContain("wallet_sendCalls");
    expect(called).not.toContain("eth_sendTransaction");
    expect(called).not.toContain("eth_sendRawTransaction");
  });

  it("should record atomicStatus unsupported without substituting sign paths", async () => {
    const owner = "0x87F0961C6E4e40948B222d247d7cCB102629A059";
    const provider = mockProvider({
      web3_clientVersion: () => "MetaMask/test",
      eth_chainId: () => "0xaa36a7",
      eth_requestAccounts: () => [owner],
      wallet_getCapabilities: () => ({
        [owner]: {
          "0xaa36a7": {
            atomicBatch: { status: "unsupported" },
          },
        },
      }),
    });
    const report = await probeBrowserWalletCapabilities(provider, { expectedChainId: 11155111 });
    expect(report.atomicStatus).toBe("unsupported");
    expect(report.atomicBatch).toBe("unsupported");
    expect(report.requiresUserApprovalForUpgrade).toBe(false);
    expect(report.unsupportedMethods).toContain("wallet_sendCalls");
    expect(report.signatureFormats).toEqual([]);
    expect(report.batchEncodingHint).toBeNull();
    expect(report.blockingReasons.some((r) => /atomicStatus=unsupported/i.test(r))).toBe(true);
  });

  it("should parse MetaMask atomic.status=ready with evidence gaps (not project sponsorship)", async () => {
    const owner = "0x87f0961c6e4e40948b222d247d7ccb102629a059";
    const provider = mockProvider({
      web3_clientVersion: () => "MetaMask/v13.52.0",
      eth_chainId: () => "0xaa36a7",
      eth_requestAccounts: () => [owner],
      wallet_getCapabilities: () => ({
        "0xaa36a7": {
          atomic: { status: "ready" },
        },
        "0x1": {
          atomic: { status: "ready" },
          paymasterService: { supported: true },
        },
      }),
    });
    const report = await probeBrowserWalletCapabilities(provider, { expectedChainId: 11155111 });
    expect(report.atomicStatus).toBe("ready");
    expect(report.atomicBatch).toBe("ready");
    expect(report.requiresUserApprovalForUpgrade).toBe(true);
    expect(report.paymasterServiceDeclaration).toBe("undeclared");
    expect(report.projectSponsorshipVerified).toBe(false);
    expect(report.formalLevel3RemainsUnsupported).toBe(true);
    expect(report.signatureFormats).toEqual([]);
    expect(report.unsupportedMethods).toEqual([]);
    expect(report.blockingReasons).toEqual([]);
    expect(report.evidenceGaps.some((g) => /delegate implementation/i.test(g))).toBe(true);
    expect(report.evidenceGaps.some((g) => /EntryPoint/i.test(g))).toBe(true);
    expect(report.evidenceGaps.some((g) => /Paymaster/i.test(g))).toBe(true);
    expect(report.evidenceGaps.some((g) => /paymasterService capability undeclared/i.test(g))).toBe(
      true,
    );
  });
});
