import type { Hex } from "viem";
import type { config as appConfig } from "./config.js";
import { PostgresPermitPlanStore } from "./db/permitPlanStore.js";
import { PostgresSponsorLedger } from "./db/sponsorLedger.js";
import { PostgresExecutionStore } from "./db/store.js";
import { UnifiedExecutor } from "./executor.js";
import { PostgresJobQueue } from "./jobs/queue.js";
import { Delegate7702Relayer } from "./relayer/delegate7702Relayer.js";
import { Permit2Relayer } from "./relayer/permit2Relayer.js";

export type RuntimeConfig = Pick<
  typeof appConfig,
  | "databaseUrl"
  | "databasePoolMax"
  | "allowedTokens"
  | "rpc"
  | "chainId"
  | "spenderAddress"
  | "permit2Address"
  | "delegateFactoryAddress"
>;

/** Wires the store, relayer, executor and queue. API and worker each pass their own relayer key. */
export function createRuntime(config: RuntimeConfig, relayerPrivateKey: Hex) {
  const store = new PostgresExecutionStore(
    config.databaseUrl,
    { allowedTokens: config.allowedTokens },
    { poolMax: config.databasePoolMax },
  );
  const relayer = new Permit2Relayer({
    rpc: config.rpc,
    privateKey: relayerPrivateKey,
    chainId: config.chainId,
    spender: config.spenderAddress,
    permit2: config.permit2Address,
  });
  /** Same key as `relayer`: it is the policy relayer the delegate accepts `bootstrap()` from. */
  const delegateRelayer =
    config.delegateFactoryAddress === undefined
      ? undefined
      : new Delegate7702Relayer({
          rpc: config.rpc,
          privateKey: relayerPrivateKey,
          chainId: config.chainId,
          factory: config.delegateFactoryAddress,
          permit2: config.permit2Address,
          spender: config.spenderAddress,
        });
  const executor = new UnifiedExecutor(store, relayer);
  const queue = new PostgresJobQueue(store.pool);
  const permitPlans = new PostgresPermitPlanStore(store.pool);
  const sponsorLedger = new PostgresSponsorLedger(store.pool);
  return { store, relayer, delegateRelayer, executor, queue, permitPlans, sponsorLedger };
}

export type Runtime = ReturnType<typeof createRuntime>;
