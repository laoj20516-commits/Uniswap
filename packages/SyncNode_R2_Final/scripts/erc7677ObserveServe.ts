/**
 * Observation-only ERC-7677 paymaster service. Records every JSON-RPC request a wallet sends
 * (`pm_getPaymasterStubData` / `pm_getPaymasterData`). No keys, no RPC, nothing is signed or broadcast.
 *
 *   npx tsx scripts/erc7677ObserveServe.ts                → refuse everything
 *   ERC7677_OBSERVE_MODE=stub npx tsx scripts/erc7677ObserveServe.ts
 *       → stub requests (EntryPoint v0.7, Sepolia) get well-formed stub data for the project paymaster
 *         carrying STUB_SIGNATURE, which the deployed paymaster rejects as SIG_VALIDATION_FAILED
 *         (scripts/level3StubSignatureCheck.ts); final requests are always refused, so no valid
 *         sponsorship can ever be built from this service.
 *
 * Log: work/level3-ambire-7677/<start>.jsonl (one line per request with the reply, raw params kept).
 */
import { appendFileSync, mkdirSync } from "node:fs";
import { createServer, type IncomingMessage } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getAddress, isAddress, toHex } from "viem";
import { STUB_SIGNATURE, encodeSponsorPaymasterData } from "../src/sponsored/userOperation.js";

const MODE = process.env.ERC7677_OBSERVE_MODE === "stub" ? "stub" : "refuse";
const ENTRY_POINT_V07 = "0x0000000071727De22E5E9d8BAf0edAc6f37da032";
const SEPOLIA_HEX = "0xaa36a7";
const PROJECT_PAYMASTER = getAddress("0x12071F2D32bBD1D9715af3D6A097FD538b9f68dC");
const PAYMASTER_VERIFICATION_GAS = 60_000n;
const PAYMASTER_POST_OP_GAS = 0n;
const STUB_VALIDITY_SECONDS = 600;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = path.join(root, "work", "level3-ambire-7677");
mkdirSync(dir, { recursive: true });
const logFile = path.join(dir, `${new Date().toISOString().replace(/[:.]/g, "-")}.jsonl`);
const host = "127.0.0.1";
const port = Number(process.env.ERC7677_OBSERVE_PORT ?? "8766");
const REFUSAL = { code: -32000, message: "OBSERVE_ONLY: this paymaster service never sponsors" };

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = "";
    req.setEncoding("utf8");
    req.on("data", (chunk: string) => {
      body += chunk;
      if (body.length > 1_000_000) reject(new Error("BODY_TOO_LARGE"));
    });
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

/** Shape-only summary for the console; the full params stay in the log file. */
function summarize(call: Json): Json {
  const params = Array.isArray(call.params) ? call.params : [];
  const op = isRecord(params[0]) ? params[0] : {};
  const callData = typeof op.callData === "string" ? op.callData : null;
  return {
    method: call.method ?? null,
    entryPoint: params[1] ?? null,
    chainId: params[2] ?? null,
    context: params[3] ?? null,
    sender: op.sender ?? null,
    nonce: op.nonce ?? null,
    hasFactory: op.factory !== undefined && op.factory !== null,
    factory: op.factory ?? null,
    hasInitCode: typeof op.initCode === "string" && op.initCode !== "0x",
    eip7702AuthKeys: isRecord(op.eip7702Auth) ? Object.keys(op.eip7702Auth) : null,
    authorizationAddress: isRecord(op.eip7702Auth) ? (op.eip7702Auth.address ?? op.eip7702Auth.contractAddress ?? null) : null,
    callDataSelector: callData ? callData.slice(0, 10) : null,
    callDataBytes: callData ? (callData.length - 2) / 2 : null,
    userOpKeys: Object.keys(op),
  };
}

function stubResult(): Json {
  return {
    sponsor: { name: "SyncNode observation (stub only, never final)" },
    paymaster: PROJECT_PAYMASTER,
    paymasterData: encodeSponsorPaymasterData({
      validUntil: Math.floor(Date.now() / 1000) + STUB_VALIDITY_SECONDS,
      validAfter: 0,
      signature: STUB_SIGNATURE,
    }),
    paymasterVerificationGasLimit: toHex(PAYMASTER_VERIFICATION_GAS),
    paymasterPostOpGasLimit: toHex(PAYMASTER_POST_OP_GAS),
    isFinal: false,
  };
}

function replyTo(call: Json): Json {
  const id = call.id ?? null;
  if (call.method !== "pm_getPaymasterStubData" && call.method !== "pm_getPaymasterData") {
    return { jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found" } };
  }
  const params = Array.isArray(call.params) ? call.params : [];
  const op = isRecord(params[0]) ? params[0] : {};
  const eligible =
    MODE === "stub" &&
    call.method === "pm_getPaymasterStubData" &&
    typeof params[1] === "string" &&
    params[1].toLowerCase() === ENTRY_POINT_V07.toLowerCase() &&
    params[2] === SEPOLIA_HEX &&
    typeof op.sender === "string" &&
    isAddress(op.sender);
  return eligible ? { jsonrpc: "2.0", id, result: stubResult() } : { jsonrpc: "2.0", id, error: REFUSAL };
}

const server = createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "content-type");
  const meta = { at: new Date().toISOString(), httpMethod: req.method, url: req.url, origin: req.headers.origin ?? null, userAgent: req.headers["user-agent"] ?? null };
  if (req.method === "OPTIONS") {
    appendFileSync(logFile, `${JSON.stringify({ ...meta, preflight: true })}\n`);
    res.writeHead(204).end();
    return;
  }
  if (req.method !== "POST") {
    res.writeHead(405).end();
    return;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(await readBody(req));
  } catch {
    appendFileSync(logFile, `${JSON.stringify({ ...meta, error: "UNPARSEABLE_BODY" })}\n`);
    res.writeHead(400, { "Content-Type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }));
    return;
  }
  const calls = (Array.isArray(parsed) ? parsed : [parsed]).filter(isRecord);
  const replies = calls.map((call) => {
    const reply = replyTo(call);
    appendFileSync(logFile, `${JSON.stringify({ ...meta, mode: MODE, request: call, reply })}\n`);
    console.log(JSON.stringify({ at: meta.at, origin: meta.origin, mode: MODE, replied: "result" in reply ? "STUB" : "REFUSED", ...summarize(call) }));
    return reply;
  });
  res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(Array.isArray(parsed) ? replies : replies[0]));
});

server.listen(port, host, () => {
  console.log(
    JSON.stringify({ observe: `http://${host}:${port}/`, mode: MODE, log: path.relative(root, logFile), finalSponsorship: false, broadcast: false }),
  );
});
