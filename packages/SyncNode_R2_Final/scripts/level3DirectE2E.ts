/**
 * Level 3 Direct4337 scripted end-to-end run against the LOCAL stack only (scripts/level3-local-stack.sh):
 * Anvil 1.8.5 fork of Sepolia + Alto 0.0.21 safe mode WITH the SyncNode decoding patch (tools/alto).
 *
 *   npx tsx scripts/level3DirectE2E.ts
 *
 * Every request goes over HTTP through the real mount (internal key) and the same assembly app.ts uses.
 *   S1 three-call activation, then a STANDING operator pull
 *   S2 reset-first four-call activation after an abandoned signature (same sponsorship reused)
 *   S3 sponsor refusal (Level 3 budget) before any nonce reservation
 *   S4 reserved but never signed -> released only by a real finalized-block expiry proof -> fresh plan
 * Evidence (scoped as local, patched-Alto evidence) is written to work/level3-e2e/.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { createWalletClient, http, parseEther } from "viem";
import {
  ALTO_LOG,
  ANVIL_URL,
  BUNDLER_URL,
  CHAIN_ID,
  EVIDENCE_SCOPE,
  LIFETIME,
  PERMIT2,
  altoLogText,
  check,
  erc20Abi,
  freshAccount,
  jsonText,
  log,
  setupLocalLevel3,
  sleep,
  spenderAbi,
  str,
  type Json,
} from "./level3DirectLocalSetup.js";

// Fresh controllers per run (they only sign; the paymaster pays). See freshAccount() for why not Anvil's keys.
const controllers = { A: freshAccount(), B: freshAccount(), C: freshAccount() };
const PAYMASTER_VALIDITY_SECONDS = 90;

const scenarios: Record<string, Json> = {};
const evidence: Json = { scope: EVIDENCE_SCOPE, startedAt: new Date().toISOString(), anvilUrl: ANVIL_URL, bundlerUrl: BUNDLER_URL, scenarios };
const traceCount = () => (altoLogText()?.match(/debug_traceCall/g) ?? []).length;
const tracesBefore = traceCount();

const ctx = await setupLocalLevel3({ runName: "level3-e2e", controllers, paymasterValiditySeconds: PAYMASTER_VALIDITY_SECONDS });
const { publicClient, testClient, entries, post, planFor, binding, submitSigned, readback } = ctx;
evidence.node = { clientVersion: ctx.clientVersion };
const main = await ctx.serve(ctx.settingsWith(parseEther("0.5")));
const unauthenticated = await post(main.url, "plan", {}, "wrong-key-wrong-key");
check(unauthenticated.status === 401, "routes require the internal key");

try {
  // ---- S1: three-call activation, then a STANDING operator pull ----
  {
    const c = controllers.A;
    const p = await planFor(main.url, c);
    check(Array.isArray(p.plan.calls) && p.plan.calls.length === 3, "S1 plan has three calls");
    const prepared = await post(main.url, "prepare", binding(c, p));
    check(prepared.status === 200, `S1 prepare ${prepared.status} ${JSON.stringify(prepared.body)}`);
    const final = await submitSigned(main.url, c, p, prepared.body);
    check(final.state === "CONFIRMED", `S1 confirmed (${String(final.state)})`);
    const after = await readback("A");
    check(after.activated && after.erc20Allowance === LIFETIME.toString() && after.permit2Amount === LIFETIME.toString(), "S1 readback");
    const e = entries.A;
    check(e !== undefined, "entry A");
    await ctx.send(
      await ctx.deployerWallet.writeContract({ address: ctx.token, abi: erc20Abi, functionName: "mint", args: [e.executionAccount, LIFETIME], chain: null }),
      "S1 mint",
    );
    const opWallet = createWalletClient({ account: ctx.operator, transport: http(ANVIL_URL) });
    const pullHash = await opWallet.writeContract({ address: e.spender, abi: spenderAbi, functionName: "pull", args: [LIFETIME / 10n], chain: null });
    await ctx.send(pullHash, "S1 operator pull");
    const treasuryBalance = await publicClient.readContract({ address: ctx.token, abi: erc20Abi, functionName: "balanceOf", args: [ctx.treasury] });
    check(treasuryBalance === LIFETIME / 10n, "S1 treasury received the pull");
    scenarios.S1 = { planId: p.planId, calls: 3, userOpHash: prepared.body.userOpHash, txHash: final.txHash, readback: after, pullTx: pullHash };
    log({ event: "e2e-scenario-passed", scenario: "S1" });
  }

  // ---- S2: existing non-zero allowance -> reset-first four calls; abandoned signature, then retry ----
  {
    const c = controllers.B;
    const e = entries.B;
    check(e !== undefined, "entry B");
    await testClient.impersonateAccount({ address: e.executionAccount });
    await testClient.setBalance({ address: e.executionAccount, value: parseEther("0.01") });
    const impersonated = createWalletClient({ account: e.executionAccount, transport: http(ANVIL_URL) });
    await ctx.send(
      await impersonated.writeContract({ address: ctx.token, abi: erc20Abi, functionName: "approve", args: [PERMIT2, 7n], chain: null }),
      "S2 pre-existing allowance",
    );
    await testClient.stopImpersonatingAccount({ address: e.executionAccount });
    await testClient.setBalance({ address: e.executionAccount, value: 0n });

    const p = await planFor(main.url, c);
    check(Array.isArray(p.plan.calls) && p.plan.calls.length === 4, "S2 plan has four calls (reset first)");
    const first = await post(main.url, "prepare", binding(c, p));
    check(first.status === 200, `S2 first prepare ${first.status}`);
    // The user closes the wallet prompt: nothing is submitted. Preparing again reuses the same sponsorship.
    const retry = await post(main.url, "prepare", binding(c, p));
    check(retry.status === 200 && retry.body.userOpHash === first.body.userOpHash, "S2 retry reuses the same userOpHash");
    const final = await submitSigned(main.url, c, p, retry.body);
    check(final.state === "CONFIRMED", `S2 confirmed (${String(final.state)})`);
    const after = await readback("B");
    check(after.activated && after.erc20Allowance === LIFETIME.toString() && after.permit2Amount === LIFETIME.toString(), "S2 readback");
    scenarios.S2 = { planId: p.planId, calls: 4, userOpHash: retry.body.userOpHash, txHash: final.txHash, readback: after };
    log({ event: "e2e-scenario-passed", scenario: "S2" });
  }

  // ---- S3: sponsor refuses (Level 3 budget) before any nonce is reserved ----
  const c = controllers.C;
  const eC = entries.C;
  check(eC !== undefined, "entry C");
  const nonceRows = async () =>
    Number((await ctx.pool.query("SELECT COUNT(*) AS n FROM level3_direct_nonces WHERE account=$1", [eC.executionAccount.toLowerCase()])).rows[0].n);
  {
    const tight = await ctx.serve(ctx.settingsWith(1n));
    const p = await planFor(tight.url, c);
    const refused = await post(tight.url, "prepare", binding(c, p));
    check(refused.status === 409, `S3 prepare refused with 409 (got ${refused.status})`);
    check(ctx.serviceLog.some((event) => event.code === "BUDGET_EXCEEDED"), "S3 refusal logged as BUDGET_EXCEEDED");
    check((await nonceRows()) === 0, "S3 no nonce reserved");
    check((await post(main.url, "plan", { controller: c.address, chainId: CHAIN_ID })).body.state === "ISSUED", "S3 plan stays ISSUED");
    scenarios.S3 = { planId: p.planId, status: refused.status, code: "BUDGET_EXCEEDED", nonceRows: 0 };
    log({ event: "e2e-scenario-passed", scenario: "S3" });
  }

  // ---- S4: reserved but never signed -> released only by a real finalized-block expiry proof ----
  {
    const p = await planFor(main.url, c);
    const prepared = await post(main.url, "prepare", binding(c, p));
    check(prepared.status === 200, `S4 prepare ${prepared.status}`);
    check((await nonceRows()) === 1, "S4 nonce reserved");
    const validUntil = BigInt(str(prepared.body.validUntil, "validUntil"));
    const early = await post(main.url, "status", binding(c, p));
    check(early.body.state === "SPONSORED", `S4 not released before expiry (${String(early.body.state)})`);

    // No time travel: Alto checks validity against its wall clock. Wait for real finality past validUntil.
    let finalized = await publicClient.getBlock({ blockTag: "finalized" });
    for (let i = 0; i < 90 && finalized.timestamp <= validUntil; i++) {
      await sleep(2_000);
      finalized = await publicClient.getBlock({ blockTag: "finalized" });
    }
    check(finalized.timestamp > validUntil, "S4 finalized block is past validUntil");
    const released = await post(main.url, "status", binding(c, p));
    check(released.body.state === "EXPIRED", `S4 expired by finalized proof (${String(released.body.state)})`);
    check((await nonceRows()) === 0, "S4 nonce reservation released");

    const fresh = await planFor(main.url, c);
    check(fresh.planId !== p.planId, "S4 a new plan is issued after expiry");
    const freshPrepared = await post(main.url, "prepare", binding(c, fresh));
    check(freshPrepared.status === 200, `S4 fresh prepare ${freshPrepared.status}`);
    const final = await submitSigned(main.url, c, fresh, freshPrepared.body);
    check(final.state === "CONFIRMED", `S4 fresh plan confirmed (${String(final.state)})`);
    const after = await readback("C");
    check(after.activated, "S4 readback activated");
    scenarios.S4 = {
      expiredPlanId: p.planId,
      validUntil: validUntil.toString(),
      finalizedBlock: finalized.number?.toString(),
      finalizedTimestamp: finalized.timestamp.toString(),
      freshPlanId: fresh.planId,
      userOpHash: freshPrepared.body.userOpHash,
      txHash: final.txHash,
      readback: after,
    };
    log({ event: "e2e-scenario-passed", scenario: "S4" });
  }

  const tracesAfter = traceCount();
  evidence.altoSafeModeTraces = { before: tracesBefore, after: tracesAfter };
  check(tracesAfter > tracesBefore, `patched Alto ran debug_traceCall (safe-mode validation) during the run (${ALTO_LOG})`);
  evidence.result = "PASSED";
} catch (error) {
  evidence.result = "FAILED";
  evidence.error = error instanceof Error ? error.message : String(error);
  throw error;
} finally {
  evidence.finishedAt = new Date().toISOString();
  evidence.generation = { id: ctx.config.generation.id, factory: ctx.config.generation.factory, policyFactory: ctx.config.generation.policyFactory, paymaster: ctx.paymaster };
  writeFileSync(join(ctx.runDir, "evidence.json"), `${jsonText(evidence)}\n`);
  log({ event: "e2e-finished", result: evidence.result, evidence: join(ctx.runDir, "evidence.json") });
  await ctx.close();
}
