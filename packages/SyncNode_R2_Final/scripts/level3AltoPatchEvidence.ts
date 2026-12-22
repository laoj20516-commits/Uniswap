/**
 * Before/after evidence for the SyncNode Alto 0.0.21 safe-mode decoding patch (tools/alto), on the LOCAL stack:
 *   L3_BASELINE_ALTO=1 bash scripts/level3-local-stack.sh   (patched :4337, unpatched baseline :4338)
 *   npx tsx scripts/level3AltoPatchEvidence.ts
 *
 * P0  one legitimate, signed UserOperation; byte-identical eth_sendUserOperation params:
 *     unpatched baseline refuses it (decoding failure), patched Alto accepts it, the chain confirms it.
 * N1  wrong controller signature                  -> patched Alto must refuse (InvalidSignature)
 * N2  expired sponsorship (validUntil in the past) -> patched Alto must refuse
 * N3  ERC-7562: paymaster reads its storage without stake -> patched Alto must refuse (rule check)
 * N4  paymaster without deposit (inner AA31 revert)       -> patched Alto must refuse
 * Also writes the real tracer result of P0 as the decoder unit-test fixture.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { encodeFunctionData, getAddress, parseEther, type Address, type Hex, type PrivateKeyAccount } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { encodeDirect4337Calls } from "../src/level3/direct4337Plan.js";
import { direct4337RawSendUserOperationParams, direct4337SendUserOperationParams } from "../src/level3/direct4337Rpc.js";
import { controlled4337FactoryAbi, controlledUserOperationTypedData } from "../src/sponsored/accounts.js";
import { sponsoredUserOperationHash } from "../src/sponsored/executionEvidence.js";
import { ENTRY_POINT_V07 } from "../src/sponsored/plan.js";
import { encodeSponsorPaymasterData, sponsorPaymasterHash, type SignableUserOperation } from "../src/sponsored/userOperation.js";
import {
  BASELINE_BUNDLER_URL,
  BUNDLER_URL,
  CHAIN_ID,
  EVIDENCE_SCOPE,
  PACKAGE_ROOT,
  PERMIT2,
  altoLogText,
  bundlerRpc,
  check,
  erc20Abi,
  jsonText,
  log,
  setupLocalLevel3,
  sha256,
  sleep,
  type Json,
} from "./level3DirectLocalSetup.js";

const controllers = { D: privateKeyToAccount(generatePrivateKey()), E: privateKeyToAccount(generatePrivateKey()) };
const results: Record<string, Json> = {};
const evidence: Json = { scope: EVIDENCE_SCOPE, startedAt: new Date().toISOString(), bundler: BUNDLER_URL, baselineBundler: BASELINE_BUNDLER_URL, results };

const baseline = await bundlerRpc(BASELINE_BUNDLER_URL, "eth_supportedEntryPoints", []);
check(JSON.stringify(baseline.result ?? "").toLowerCase().includes(ENTRY_POINT_V07.toLowerCase()), "baseline (unpatched) Alto is running on :4338");

const ctx = await setupLocalLevel3({ runName: "level3-alto-patch-evidence", controllers, paymasterValiditySeconds: 600 });
const { publicClient, post, planFor, binding } = ctx;
const { url, service } = await ctx.serve(ctx.settingsWith(parseEther("0.5")));
const nonceOf = (account: Address) =>
  publicClient.readContract({
    address: ENTRY_POINT_V07,
    abi: [{ type: "function", name: "getNonce", stateMutability: "view", inputs: [{ type: "address" }, { type: "uint192" }], outputs: [{ type: "uint256" }] }],
    functionName: "getNonce",
    args: [account, 0n],
  });
const refusal = (res: Awaited<ReturnType<typeof bundlerRpc>>) => ({ code: res.error?.code, message: String(res.error?.message ?? "").slice(0, 400) });

try {
  // ---- P0: the same legitimate operation, unpatched vs patched ----
  {
    const c = controllers.D;
    const p = await planFor(url, c);
    const prepared = await post(url, "prepare", binding(c, p));
    check(prepared.status === 200, `P0 prepare ${prepared.status}`);
    const typed = ctx.checkedTypedData(prepared.body, p.plan);
    const signature = await c.signTypedData(typed);
    const record = await service.store.get(p.planId);
    check(record.operation !== undefined && record.paymasterData !== undefined && record.userOpHash !== undefined, "P0 sponsored record");
    const params = direct4337SendUserOperationParams({
      plan: record.plan,
      operation: record.operation,
      paymasterData: record.paymasterData,
      userOpHash: record.userOpHash,
      signature,
    });
    const paramsSha = sha256(jsonText(params));
    const account = record.plan.executionAccount;
    const nonceBefore = await nonceOf(account);

    const before = await bundlerRpc(BASELINE_BUNDLER_URL, "eth_sendUserOperation", params);
    check(before.error !== undefined && before.result === undefined, "P0 unpatched Alto refuses the legitimate operation");
    await sleep(6_000);
    check((await nonceOf(account)) === nonceBefore, "P0 nothing was included after the unpatched refusal");

    // The production path submits the identical params through the patched bundler.
    const submitted = await post(url, "submit", { ...binding(c, p), signature });
    check(submitted.status === 200 && submitted.body.state === "SUBMITTING", `P0 patched Alto accepts (state ${String(submitted.body.state)})`);
    const submittedRecord = await service.store.get(p.planId);
    check(
      submittedRecord.signature === signature &&
        submittedRecord.operation !== undefined &&
        submittedRecord.paymasterData !== undefined &&
        submittedRecord.userOpHash !== undefined &&
        sha256(
          jsonText(
            direct4337SendUserOperationParams({
              plan: submittedRecord.plan,
              operation: submittedRecord.operation,
              paymasterData: submittedRecord.paymasterData,
              userOpHash: submittedRecord.userOpHash,
              signature: submittedRecord.signature,
            }),
          ),
        ) === paramsSha,
      "P0 the patched submission used byte-identical params",
    );
    const final = await ctx.untilFinal(url, c, p);
    check(final.state === "CONFIRMED", `P0 confirmed on chain (${String(final.state)})`);
    check((await nonceOf(account)) === nonceBefore + 1n, "P0 nonce advanced exactly once");
    results.P0 = {
      userOpHash: record.userOpHash,
      paramsSha256: paramsSha,
      unpatched: refusal(before),
      patched: { accepted: true, txHash: final.txHash, state: final.state },
    };

    // Real tracer result of P0 from the patched log, as the decoder unit-test fixture.
    const text = altoLogText() ?? "";
    const line = text.split("\n").filter((l) => l.includes("tracerResult: ") && l.includes(account.toLowerCase())).pop();
    const sim = /entrypointSimulationContractV7: "(0x[0-9a-fA-F]{40})"/.exec(text)?.[1];
    const pim = /pimlicoSimulationContract: "(0x[0-9a-fA-F]{40})"/.exec(text)?.[1];
    check(line !== undefined && sim !== undefined && pim !== undefined, "P0 tracer result found in the patched Alto log");
    const traced: Json = JSON.parse(line.slice(line.indexOf("tracerResult: ") + "tracerResult: ".length));
    traced.__capture = { source: "Anvil 1.8.5 fork + patched Alto 0.0.21 safe mode", entryPoint: ENTRY_POINT_V07, entryPointSimulationsAddress: sim, pimlicoSimulationsAddress: pim, userOpHash: record.userOpHash };
    writeFileSync(join(PACKAGE_ROOT, "tools", "alto", "test", "fixtures", "tracer-result-valid-anvil.json"), `${jsonText(traced)}\n`);
    log({ event: "evidence-passed", case: "P0" });
  }

  // ---- Negative cases on the patched bundler: each must be refused ----
  const c = controllers.E;
  const p = await planFor(url, c);
  check((await post(url, "prepare", binding(c, p))).status === 200, "E prepare");
  const e = await service.store.get(p.planId);
  check(e.operation !== undefined && e.paymasterData !== undefined && e.userOpHash !== undefined, "E sponsored record");
  const eAccount = e.plan.executionAccount;
  const eOperation: SignableUserOperation = e.operation;

  async function signedRaw(args: { op: SignableUserOperation; paymaster: Address; validUntil: number; signer: PrivateKeyAccount }) {
    const paymasterHash = sponsorPaymasterHash({ op: args.op, chainId: CHAIN_ID, paymaster: args.paymaster, validUntil: args.validUntil, validAfter: 0 });
    const paymasterData = encodeSponsorPaymasterData({
      validUntil: args.validUntil,
      validAfter: 0,
      signature: await ctx.paymasterSigner.signMessage({ message: { raw: paymasterHash } }),
    });
    const userOpHash = sponsoredUserOperationHash({ op: args.op, paymaster: args.paymaster, paymasterData, entryPoint: ENTRY_POINT_V07, chainId: CHAIN_ID });
    const signature = await args.signer.signTypedData(controlledUserOperationTypedData({ account: args.op.sender, chainId: CHAIN_ID, userOpHash }));
    return direct4337RawSendUserOperationParams({ operation: args.op, paymaster: args.paymaster, paymasterData, signature, entryPoint: ENTRY_POINT_V07 });
  }

  // N1: wrong controller signature over the genuine sponsored operation.
  {
    const wrong = privateKeyToAccount(generatePrivateKey());
    const signature = await wrong.signTypedData(controlledUserOperationTypedData({ account: eAccount, chainId: CHAIN_ID, userOpHash: e.userOpHash }));
    const res = await bundlerRpc(BUNDLER_URL, "eth_sendUserOperation", direct4337SendUserOperationParams({
      plan: e.plan,
      operation: e.operation,
      paymasterData: e.paymasterData,
      userOpHash: e.userOpHash,
      signature,
    }));
    check(res.error !== undefined && /signature/i.test(String(res.error.message)), `N1 refused for the signature (${JSON.stringify(res.error)})`);
    results.N1 = refusal(res);
  }

  // N2: properly signed sponsorship whose validUntil is already in the past.
  {
    const now = Number((await publicClient.getBlock()).timestamp);
    const res = await bundlerRpc(BUNDLER_URL, "eth_sendUserOperation", await signedRaw({ op: e.operation, paymaster: ctx.paymaster, validUntil: now - 60, signer: c }));
    check(res.error !== undefined && /expire|AA32|valid/i.test(String(res.error.message)), `N2 refused as expired (${JSON.stringify(res.error)})`);
    results.N2 = refusal(res);
  }

  // A second account generation pinned to a given paymaster, with one account for a fresh controller.
  async function accountOn(paymaster: Address): Promise<{ account: Address; controller: PrivateKeyAccount }> {
    const factory = await ctx.deploy("Controlled4337AccountFactory", [ENTRY_POINT_V07, paymaster, PERMIT2]);
    const controller = privateKeyToAccount(generatePrivateKey());
    await ctx.send(
      await ctx.deployerWallet.writeContract({ address: factory, abi: controlled4337FactoryAbi, functionName: "createAccount", args: [controller.address, 0n], chain: null }),
      "createAccount",
    );
    const account = getAddress(await publicClient.readContract({ address: factory, abi: controlled4337FactoryAbi, functionName: "getAddress", args: [controller.address, 0n] }));
    return { account, controller };
  }
  const harmless = encodeDirect4337Calls([
    { to: ctx.token, value: 0n, data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [PERMIT2, 0n] }) },
  ]);
  const opFor = (sender: Address): SignableUserOperation => ({ ...eOperation, sender, nonce: 0n, callData: harmless });
  const validUntil = Number((await publicClient.getBlock()).timestamp) + 600;

  // N3: ERC-7562 storage rule - the paymaster reads its own storage (verifyingSigner) but has no stake.
  {
    const unstaked = await ctx.deployPaymaster({ depositEth: "1", stakeEth: null });
    const { account, controller } = await accountOn(unstaked);
    const res = await bundlerRpc(BUNDLER_URL, "eth_sendUserOperation", await signedRaw({ op: opFor(account), paymaster: unstaked, validUntil, signer: controller }));
    check(res.error !== undefined && !/AA[0-9]{2}/.test(String(res.error.message)), `N3 refused by an ERC-7562 rule, not an EntryPoint failure (${JSON.stringify(res.error)})`);
    check(/stake|storage|unstaked|STO|slot/i.test(String(res.error.message)), `N3 refusal names the storage/stake rule (${JSON.stringify(res.error)})`);
    results.N3 = { paymaster: unstaked, ...refusal(res) };
  }

  // N4: staked paymaster with no deposit - the simulation itself reverts (AA31), the decoder's failure branch.
  {
    const empty = await ctx.deployPaymaster({ depositEth: null, stakeEth: "1" });
    const { account, controller } = await accountOn(empty);
    const res = await bundlerRpc(BUNDLER_URL, "eth_sendUserOperation", await signedRaw({ op: opFor(account), paymaster: empty, validUntil, signer: controller }));
    check(res.error !== undefined && /AA31|deposit/i.test(String(res.error.message)), `N4 refused for the missing deposit (${JSON.stringify(res.error)})`);
    results.N4 = { paymaster: empty, ...refusal(res) };
  }

  check((await nonceOf(eAccount)) === 0n, "no negative case was included");
  evidence.result = "PASSED";
} catch (error) {
  evidence.result = "FAILED";
  evidence.error = error instanceof Error ? error.message : String(error);
  throw error;
} finally {
  evidence.finishedAt = new Date().toISOString();
  writeFileSync(join(ctx.runDir, "evidence.json"), `${jsonText(evidence)}\n`);
  log({ event: "alto-patch-evidence-finished", result: evidence.result, evidence: join(ctx.runDir, "evidence.json") });
  await ctx.close();
}
