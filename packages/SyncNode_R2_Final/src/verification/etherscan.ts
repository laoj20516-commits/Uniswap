import { getAddress, isAddress, type Address, type Hex } from "viem";
import { z } from "zod";

export const ETHERSCAN_V2_API = "https://api.etherscan.io/v2/api";

export interface VerificationSubmission {
  address: Address;
  /** `path/File.sol:Contract`, as in the standard JSON input. */
  contractName: string;
  /** Etherscan form, e.g. `v0.8.26+commit.8a97fa7a`. */
  compilerVersion: string;
  standardJsonInput: string;
  constructorArguments: Hex;
}

export type SubmitOutcome =
  | { kind: "submitted"; guid: string }
  | { kind: "alreadyVerified" }
  /** Transient: bytecode not indexed yet, rate limit, Etherscan busy. */
  | { kind: "retryLater"; reason: string }
  | { kind: "failed"; reason: string };

export type StatusOutcome = { kind: "verified" } | { kind: "pending" } | { kind: "failed"; reason: string };

/**
 * `similarMatch`: Etherscan shows source borrowed from another contract with the same bytecode
 * (`of`), without this contract's constructor arguments; the API refuses to verify it again.
 */
export type VerificationState = { kind: "unverified" } | { kind: "verified" } | { kind: "similarMatch"; of: Address };

export interface EtherscanVerifier {
  verificationState(address: Address): Promise<VerificationState>;
  submit(submission: VerificationSubmission): Promise<SubmitOutcome>;
  status(guid: string): Promise<StatusOutcome>;
}

const envelope = z.object({ status: z.string(), message: z.string(), result: z.unknown() });
const sourceCodeResult = z.array(z.object({ SourceCode: z.string(), SimilarMatch: z.string().optional() }));

const TRANSIENT = ["unable to locate contractcode", "rate limit", "try again", "pending in queue", "in progress", "busy"];
const isTransient = (text: string) => TRANSIENT.some((needle) => text.includes(needle));

/**
 * Etherscan v2 contract verification (`verifysourcecode` with a standard JSON input). The API key is
 * only sent to Etherscan and never appears in returned reasons.
 */
export function createEtherscanVerifier(args: { apiKey: string; chainId: number; apiUrl?: string }): EtherscanVerifier {
  const endpoint = `${args.apiUrl ?? ETHERSCAN_V2_API}?chainid=${args.chainId}`;

  async function request(params: Record<string, string>, method: "GET" | "POST"): Promise<z.infer<typeof envelope>> {
    const form = new URLSearchParams({ ...params, apikey: args.apiKey });
    const response =
      method === "GET"
        ? await fetch(`${endpoint}&${form.toString()}`)
        : await fetch(endpoint, {
            method: "POST",
            headers: { "content-type": "application/x-www-form-urlencoded" },
            body: form.toString(),
          });
    if (!response.ok) throw new Error(`Etherscan HTTP ${response.status} for ${params.action}`);
    return envelope.parse(await response.json());
  }

  return {
    async verificationState(address) {
      const reply = await request({ module: "contract", action: "getsourcecode", address: getAddress(address) }, "GET");
      if (reply.status !== "1") throw new Error(`Etherscan getsourcecode: ${String(reply.result)}`);
      const entry = sourceCodeResult.parse(reply.result)[0];
      if (entry === undefined || entry.SourceCode.length === 0) return { kind: "unverified" };
      const similar = entry.SimilarMatch ?? "";
      return isAddress(similar) ? { kind: "similarMatch", of: getAddress(similar) } : { kind: "verified" };
    },

    async submit(submission) {
      const reply = await request(
        {
          module: "contract",
          action: "verifysourcecode",
          contractaddress: getAddress(submission.address),
          sourceCode: submission.standardJsonInput,
          codeformat: "solidity-standard-json-input",
          contractname: submission.contractName,
          compilerversion: submission.compilerVersion,
          // Etherscan's field name is misspelled.
          constructorArguements: submission.constructorArguments.slice(2),
        },
        "POST",
      );
      const text = String(reply.result);
      if (reply.status === "1") return { kind: "submitted", guid: text };
      const lower = text.toLowerCase();
      if (lower.includes("already verified")) return { kind: "alreadyVerified" };
      if (isTransient(lower)) return { kind: "retryLater", reason: text };
      return { kind: "failed", reason: text };
    },

    async status(guid) {
      const reply = await request({ module: "contract", action: "checkverifystatus", guid }, "GET");
      const text = String(reply.result);
      const lower = text.toLowerCase();
      if (lower.includes("pass - verified") || lower.includes("already verified")) return { kind: "verified" };
      if (isTransient(lower)) return { kind: "pending" };
      return { kind: "failed", reason: text };
    },
  };
}
