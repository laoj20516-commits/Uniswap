import type pg from "pg";
import { getAddress, type Address, type Hex } from "viem";
import type {
  ActivationPatch,
  ActivationRecordStatus,
  Erc2612DomainFields,
  Erc2612PlanPermit,
  PermitPlanMethod,
  PermitPlanRecord,
  PermitPlanStorePort,
  ReserveOutcome,
  SponsoredRecord,
} from "../onboarding/permitPlan.js";
import {
  SPONSORED_PLAN_VERSION,
  SPONSOR_STATES,
  parseSponsoredCalls,
  serializeSponsoredCalls,
  type AccountFamily,
} from "../sponsored/plan.js";
import { parsePackedUserOp, serializePackedUserOp } from "../sponsored/persistedUserOp.js";
import type { PackedUserOperation } from "../sponsored/executionEvidence.js";
import type { PermitSingle } from "../types.js";

/** `permit_nonce` is BIGINT; a token nonce past it cannot be stored (and never occurs in practice). */
const MAX_STORED_NONCE = 2n ** 63n - 1n;

type Row = Record<string, unknown>;

const ACTIVATION_STATUSES: readonly ActivationRecordStatus[] = [
  "NONE",
  "RESERVED",
  "SUBMITTED",
  "UNKNOWN",
  "CONFIRMED",
  "FAILED",
];

function rowActivationStatus(value: unknown): ActivationRecordStatus {
  const status = ACTIVATION_STATUSES.find((s) => s === value);
  if (!status) throw new Error(`Corrupt permit plan activation status: ${String(value)}`);
  return status;
}

function rowHex(value: unknown, pattern: RegExp, label: string): Hex | null {
  if (value === null || value === undefined) return null;
  const text = String(value);
  if (!pattern.test(text)) throw new Error(`Corrupt ${label}: ${text}`);
  return `0x${text.slice(2).toLowerCase()}`;
}

function rowBigInt(value: unknown): bigint | null {
  return value === null || value === undefined ? null : BigInt(String(value));
}

const PLAN_METHODS: readonly PermitPlanMethod[] = ["PERMIT2", "ERC2612", "ACCOUNT_BATCH"];

function rowMethod(value: unknown): PermitPlanMethod {
  const method = PLAN_METHODS.find((m) => m === value);
  if (!method) throw new Error(`Corrupt permit plan method: ${String(value)}`);
  return method;
}

function rowErc2612Domain(row: Row, method: PermitPlanMethod): Erc2612DomainFields | null {
  if (method !== "ERC2612") return null;
  if (typeof row.erc2612_domain_name !== "string" || typeof row.erc2612_domain_version !== "string") {
    throw new Error(`Corrupt ERC2612 plan ${String(row.plan_id)}: no EIP-2612 domain`);
  }
  return { name: row.erc2612_domain_name, version: row.erc2612_domain_version };
}

const ACCOUNT_FAMILIES: readonly AccountFamily[] = ["ERC4337"];

function rowAddress(value: unknown, label: string): `0x${string}` {
  if (typeof value !== "string") throw new Error(`Corrupt ${label}: missing`);
  return getAddress(value);
}

function rowSponsored(row: Row, method: PermitPlanMethod): SponsoredRecord | null {
  if (row.plan_version === null || row.plan_version === undefined) return null;
  // ACCOUNT_BATCH (Level 2) or ERC2612 with project-Executor sponsorship terms attached at activate.
  if (
    (method !== "ACCOUNT_BATCH" && method !== "ERC2612") ||
    Number(row.plan_version) !== SPONSORED_PLAN_VERSION
  ) {
    throw new Error(`Corrupt sponsored plan ${String(row.plan_id)}: version ${String(row.plan_version)}`);
  }
  // Issued before Level 2 (wallet-sent EIP-7702 / v0.6 batches): never sponsored again.
  if (row.account_code_hash === null || row.account_code_hash === undefined) return null;
  const state = SPONSOR_STATES.find((s) => s === row.sponsor_status);
  const family = ACCOUNT_FAMILIES.find((f) => f === row.account_family);
  const planHash = rowHex(row.plan_hash, /^0x[0-9a-fA-F]{64}$/, "plan hash");
  const accountCodeHash = rowHex(row.account_code_hash, /^0x[0-9a-fA-F]{64}$/, "account code hash");
  if (!state || !family || planHash === null || accountCodeHash === null || typeof row.policy_id !== "string") {
    throw new Error(`Corrupt sponsored plan ${String(row.plan_id)}`);
  }
  const paymaster = row.sponsor_paymaster === null || row.sponsor_paymaster === undefined ? null : rowAddress(row.sponsor_paymaster, "paymaster");
  return {
    version: SPONSORED_PLAN_VERSION,
    policyId: row.policy_id,
    controller: rowAddress(row.controller_address, "controller"),
    executionAccount: rowAddress(row.execution_account, "execution account"),
    accountFamily: family,
    accountImplementation: rowAddress(row.account_implementation, "account implementation"),
    accountFactory: rowAddress(row.account_factory, "account factory"),
    accountCodeHash,
    entryPoint: rowAddress(row.entry_point, "entry point"),
    expectedPaymaster: rowAddress(row.expected_paymaster, "expected paymaster"),
    createdAt: BigInt(String(row.plan_created_at)),
    calls: parseSponsoredCalls(row.sponsor_calls),
    planHash,
    clientTokenHash: rowHex(row.sponsor_client_token_hash, /^0x[0-9a-fA-F]{64}$/, "plan token hash"),
    state,
    stubCount: Number(row.sponsor_stub_count ?? 0),
    userOpNonce: rowBigInt(row.sponsor_user_op_nonce),
    costWei: rowBigInt(row.sponsor_cost_wei),
    paymaster,
    userOpHash: rowHex(row.sponsor_user_op_hash, /^0x[0-9a-fA-F]{64}$/, "sponsored userOpHash"),
    signedUserOp:
      row.sponsor_signed_user_op === null || row.sponsor_signed_user_op === undefined
        ? null
        : parsePackedUserOp(row.sponsor_signed_user_op),
    planToken: rowHex(row.sponsor_plan_token, /^0x[0-9a-fA-F]{64}$/, "sponsor plan token"),
    txHash: rowHex(row.sponsor_tx_hash, /^0x[0-9a-fA-F]{64}$/, "sponsored tx hash"),
    grantedAmount: rowBigInt(row.sponsor_granted),
    actualGasCost: rowBigInt(row.sponsor_actual_gas_cost),
    error: row.sponsor_error === null || row.sponsor_error === undefined ? null : String(row.sponsor_error),
  };
}

export function rowToPlan(row: Row): PermitPlanRecord {
  const token = getAddress(String(row.token_address));
  const spender = getAddress(String(row.spender_address));
  const amount = BigInt(String(row.amount));
  const method = rowMethod(row.method);
  const expiration = rowBigInt(row.permit_expiration);
  const nonce = rowBigInt(row.permit_nonce);
  const sigDeadline = rowBigInt(row.permit_sig_deadline);
  const permit: PermitSingle | null =
    method !== "PERMIT2" || expiration === null || nonce === null || sigDeadline === null
      ? null
      : { details: { token, amount, expiration, nonce }, spender, sigDeadline };
  const erc2612Permit: Erc2612PlanPermit | null =
    method !== "ERC2612" || nonce === null || sigDeadline === null ? null : { nonce, deadline: sigDeadline };
  if (method === "ACCOUNT_BATCH" && expiration === null) {
    throw new Error(`Corrupt ACCOUNT_BATCH plan ${String(row.plan_id)}: no Permit2 expiration`);
  }
  const relayerNonce = rowBigInt(row.activation_relayer_nonce);
  return {
    planId: String(row.plan_id),
    owner: getAddress(String(row.owner_address)),
    chainId: Number(row.chain_id),
    token,
    permit2: getAddress(String(row.permit2_address)),
    spender,
    amount,
    method,
    permitTtlSeconds: Number(row.permit_ttl_seconds),
    // ACCOUNT_BATCH: Permit2 allowance window. ERC2612 Executor: authorization expiry written by
    // attachErc2612Sponsorship (same column). PERMIT2 classical plans keep this null — the signed
    // PermitSingle carries details.expiration instead. Must not force null for ERC2612 after attach:
    // paymasterGate → sponsoredTermsOf requires permit2Expiration for planHash.
    permit2Expiration: method === "ACCOUNT_BATCH" || method === "ERC2612" ? expiration : null,
    createdBlock: BigInt(String(row.created_block)),
    expiresAt: BigInt(String(row.expires_at)),
    erc2612Domain: rowErc2612Domain(row, method),
    permit,
    erc2612Permit,
    signature: rowHex(row.signature, /^0x([0-9a-fA-F]{2})+$/, "permit plan signature"),
    activation: {
      status: rowActivationStatus(row.activation_status),
      txHash: rowHex(row.activation_tx_hash, /^0x[0-9a-fA-F]{64}$/, "activation tx hash"),
      relayerNonce: relayerNonce === null ? null : Number(relayerNonce),
      grantedAmount: rowBigInt(row.activation_granted),
      error: row.activation_error === null || row.activation_error === undefined ? null : String(row.activation_error),
    },
    sponsored: rowSponsored(row, method),
  };
}

/** `permit_plans` (see schema.sql) on the shared SyncNode pool. */
export class PostgresPermitPlanStore implements PermitPlanStorePort {
  constructor(private readonly pool: pg.Pool) {}

  async insert(plan: PermitPlanRecord): Promise<void> {
    const s = plan.sponsored;
    await this.pool.query(
      `INSERT INTO permit_plans (plan_id, owner_address, chain_id, token_address, permit2_address, spender_address,
         amount, permit_ttl_seconds, reset_first, created_block, expires_at, method, erc2612_domain_name,
         erc2612_domain_version, permit_expiration, plan_version, policy_id, controller_address, execution_account,
         account_family, account_implementation, entry_point, plan_created_at, sponsor_calls, plan_hash, sponsor_status,
         account_factory, account_code_hash, expected_paymaster, sponsor_client_token_hash)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,false,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29)`,
      [
        plan.planId,
        plan.owner,
        plan.chainId,
        plan.token,
        plan.permit2,
        plan.spender,
        plan.amount.toString(),
        plan.permitTtlSeconds,
        plan.createdBlock.toString(),
        plan.expiresAt.toString(),
        plan.method,
        plan.erc2612Domain?.name ?? null,
        plan.erc2612Domain?.version ?? null,
        plan.permit2Expiration?.toString() ?? null,
        s?.version ?? null,
        s?.policyId ?? null,
        s?.controller ?? null,
        s?.executionAccount ?? null,
        s?.accountFamily ?? null,
        s?.accountImplementation ?? null,
        s?.entryPoint ?? null,
        s?.createdAt.toString() ?? null,
        s ? serializeSponsoredCalls(s.calls) : null,
        s?.planHash ?? null,
        s?.state ?? null,
        s?.accountFactory ?? null,
        s?.accountCodeHash ?? null,
        s?.expectedPaymaster ?? null,
        s?.clientTokenHash ?? null,
      ],
    );
  }

  async hasSponsorablePlan(executionAccount: Address, nowSeconds: bigint): Promise<boolean> {
    const result = await this.pool.query(
      `SELECT 1 FROM permit_plans
       WHERE execution_account=$1 AND sponsor_status IN ('ISSUED','STUB_VALIDATED','RESERVED','PAYMASTER_DATA_ISSUED')
         AND expires_at >= $2
       LIMIT 1`,
      [getAddress(executionAccount), nowSeconds.toString()],
    );
    return result.rows.length > 0;
  }

  async get(planId: string): Promise<PermitPlanRecord | null> {
    const result = await this.pool.query("SELECT * FROM permit_plans WHERE plan_id=$1", [planId]);
    const row: Row | undefined = result.rows[0];
    return row ? rowToPlan(row) : null;
  }

  async savePermit(planId: string, permit: PermitSingle, previousSigDeadline: bigint | null): Promise<boolean> {
    const result = await this.pool.query(
      `UPDATE permit_plans
       SET permit_expiration=$2, permit_nonce=$3, permit_sig_deadline=$4, updated_at=now()
       WHERE plan_id=$1 AND method='PERMIT2' AND activation_status='NONE'
         AND permit_sig_deadline IS NOT DISTINCT FROM $5::numeric`,
      [
        planId,
        permit.details.expiration.toString(),
        permit.details.nonce.toString(),
        permit.sigDeadline.toString(),
        previousSigDeadline === null ? null : previousSigDeadline.toString(),
      ],
    );
    return result.rowCount === 1;
  }

  async saveErc2612Permit(planId: string, permit: Erc2612PlanPermit, previousDeadline: bigint | null): Promise<boolean> {
    if (permit.nonce < 0n || permit.nonce > MAX_STORED_NONCE) {
      throw new Error(`EIP-2612 nonce ${permit.nonce} does not fit permit_plans.permit_nonce`);
    }
    const result = await this.pool.query(
      `UPDATE permit_plans
       SET permit_nonce=$2, permit_sig_deadline=$3, updated_at=now()
       WHERE plan_id=$1 AND method='ERC2612' AND activation_status='NONE'
         AND permit_sig_deadline IS NOT DISTINCT FROM $4::numeric`,
      [
        planId,
        permit.nonce.toString(),
        permit.deadline.toString(),
        previousDeadline === null ? null : previousDeadline.toString(),
      ],
    );
    return result.rowCount === 1;
  }

  async attachErc2612Sponsorship(
    planId: string,
    sponsored: SponsoredRecord,
    authorizationExpiration: bigint,
    planToken: Hex,
  ): Promise<boolean> {
    const s = sponsored;
    const result = await this.pool.query(
      `UPDATE permit_plans
       SET permit_expiration=$2, plan_version=$3, policy_id=$4, controller_address=$5, execution_account=$6,
           account_family=$7, account_implementation=$8, entry_point=$9, plan_created_at=$10, sponsor_calls=$11,
           plan_hash=$12, sponsor_status=$13, account_factory=$14, account_code_hash=$15, expected_paymaster=$16,
           sponsor_client_token_hash=$17, sponsor_plan_token=$18, updated_at=now()
       WHERE plan_id=$1 AND method='ERC2612' AND activation_status='NONE'`,
      [
        planId,
        authorizationExpiration.toString(),
        s.version,
        s.policyId,
        s.controller,
        s.executionAccount,
        s.accountFamily,
        s.accountImplementation,
        s.entryPoint,
        s.createdAt.toString(),
        serializeSponsoredCalls(s.calls),
        s.planHash,
        s.state,
        s.accountFactory,
        s.accountCodeHash,
        s.expectedPaymaster,
        s.clientTokenHash,
        planToken,
      ],
    );
    return result.rowCount === 1;
  }

  async saveSponsoredSignedUserOp(planId: string, userOp: PackedUserOperation, userOpHash: Hex): Promise<boolean> {
    const result = await this.pool.query(
      `UPDATE permit_plans
       SET sponsor_signed_user_op=$2, sponsor_user_op_hash=COALESCE(sponsor_user_op_hash, $3), updated_at=now()
       WHERE plan_id=$1 AND method='ERC2612' AND plan_version=2`,
      [planId, serializePackedUserOp(userOp), userOpHash],
    );
    return result.rowCount === 1;
  }

  async reserveActivation(planId: string, signature: Hex): Promise<ReserveOutcome> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const current = await client.query(
        "SELECT owner_address, token_address, activation_status FROM permit_plans WHERE plan_id=$1 FOR UPDATE",
        [planId],
      );
      const row: Row | undefined = current.rows[0];
      if (!row || row.activation_status !== "NONE") {
        await client.query("ROLLBACK");
        return "ALREADY_STARTED";
      }
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 1))", [
        `${String(row.owner_address)}:${String(row.token_address)}`.toLowerCase(),
      ]);
      const busy = await client.query(
        `SELECT 1 FROM permit_plans
         WHERE owner_address=$1 AND token_address=$2 AND plan_id<>$3
           AND activation_status IN ('RESERVED','SUBMITTED','UNKNOWN')
         LIMIT 1`,
        [row.owner_address, row.token_address, planId],
      );
      if (busy.rowCount !== 0) {
        await client.query("ROLLBACK");
        return "OWNER_BUSY";
      }
      const updated = await client.query(
        `UPDATE permit_plans SET activation_status='RESERVED', signature=$2, updated_at=now()
         WHERE plan_id=$1 AND activation_status='NONE' AND permit_nonce IS NOT NULL`,
        [planId, signature.toLowerCase()],
      );
      if (updated.rowCount !== 1) {
        await client.query("ROLLBACK");
        return "ALREADY_STARTED";
      }
      await client.query("COMMIT");
      return "RESERVED";
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async updateActivation(planId: string, patch: ActivationPatch): Promise<void> {
    // FAILED is terminal except an explicit heal to CONFIRMED (sponsored ERC-2612 used to
    // mis-classify EntryPoint bundles as "not sent to the spender").
    await this.pool.query(
      `UPDATE permit_plans
       SET activation_status=$2,
           activation_tx_hash=COALESCE($3, activation_tx_hash),
           activation_relayer_nonce=COALESCE($4, activation_relayer_nonce),
           activation_granted=COALESCE($5, activation_granted),
           activation_error=$6,
           updated_at=now()
       WHERE plan_id=$1 AND (
         activation_status NOT IN ('NONE','CONFIRMED','FAILED')
         OR (activation_status = 'FAILED' AND $2::text = 'CONFIRMED')
       )`,
      [
        planId,
        patch.status,
        patch.txHash ?? null,
        patch.relayerNonce ?? null,
        patch.grantedAmount === undefined ? null : patch.grantedAmount.toString(),
        patch.error ?? null,
      ],
    );
  }
}
