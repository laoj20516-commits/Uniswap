-- Pull requests from the internal service. operation_id is the backend idempotency key; the
-- owner does not sign individual pulls.
CREATE TABLE IF NOT EXISTS execution_requests (
  operation_id TEXT PRIMARY KEY,
  owner_address TEXT NOT NULL,
  token_address TEXT NOT NULL,
  amount NUMERIC(78,0) NOT NULL CHECK (amount > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS executions (
  operation_id TEXT PRIMARY KEY REFERENCES execution_requests(operation_id),
  owner_address TEXT NOT NULL,
  token_address TEXT NOT NULL,
  amount NUMERIC(78,0) NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('RESERVED','SUBMITTED','CONFIRMED','FAILED','UNKNOWN')),
  tx_hash TEXT,
  relayer_nonce BIGINT,
  reserved_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_exec_owner_token_status ON executions(owner_address, token_address, status);
CREATE INDEX IF NOT EXISTS idx_exec_unknown ON executions(status) WHERE status IN ('UNKNOWN','SUBMITTED');

-- Worker queue: one job per operation. phase=RECONCILE never re-broadcasts; it only settles
-- an existing execution from chain evidence.
CREATE TABLE IF NOT EXISTS execution_jobs (
  job_id BIGSERIAL PRIMARY KEY,
  operation_id TEXT NOT NULL UNIQUE REFERENCES execution_requests(operation_id),
  state TEXT NOT NULL CHECK (state IN ('QUEUED','RUNNING','DONE','DEAD')),
  phase TEXT NOT NULL CHECK (phase IN ('EXECUTE','RECONCILE')),
  attempts INTEGER NOT NULL DEFAULT 0,
  run_after TIMESTAMPTZ NOT NULL DEFAULT now(),
  locked_until TIMESTAMPTZ,
  last_status TEXT,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_jobs_due ON execution_jobs(run_after) WHERE state IN ('QUEUED','RUNNING');

-- Wallet-signed PermitSingle onboarding: the server fixes every term at plan time, saves the
-- PermitSingle it hands out for signing, and records the activation broadcast. plan_id is the
-- activation idempotency key; activation_status never goes back to NONE once a signature is in.
CREATE TABLE IF NOT EXISTS permit_plans (
  plan_id TEXT PRIMARY KEY,
  owner_address TEXT NOT NULL,
  chain_id INTEGER NOT NULL,
  token_address TEXT NOT NULL,
  permit2_address TEXT NOT NULL,
  spender_address TEXT NOT NULL,
  amount NUMERIC(78,0) NOT NULL CHECK (amount > 0),
  permit_ttl_seconds INTEGER NOT NULL CHECK (permit_ttl_seconds > 0),
  reset_first BOOLEAN NOT NULL,
  created_block BIGINT NOT NULL,
  expires_at BIGINT NOT NULL,
  permit_expiration BIGINT,
  permit_nonce BIGINT,
  permit_sig_deadline NUMERIC(78,0),
  signature TEXT,
  activation_status TEXT NOT NULL DEFAULT 'NONE'
    CHECK (activation_status IN ('NONE','RESERVED','SUBMITTED','UNKNOWN','CONFIRMED','FAILED')),
  activation_tx_hash TEXT,
  activation_relayer_nonce BIGINT,
  activation_granted NUMERIC(78,0),
  activation_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (activation_status = 'NONE' OR (permit_nonce IS NOT NULL AND signature IS NOT NULL))
);

-- ERC2612 plans reuse permit_nonce / permit_sig_deadline for the token permit's nonce and deadline
-- and leave permit_expiration NULL.
ALTER TABLE permit_plans ADD COLUMN IF NOT EXISTS method TEXT NOT NULL DEFAULT 'PERMIT2'
  CHECK (method IN ('PERMIT2','ERC2612'));
ALTER TABLE permit_plans ADD COLUMN IF NOT EXISTS erc2612_domain_name TEXT;
ALTER TABLE permit_plans ADD COLUMN IF NOT EXISTS erc2612_domain_version TEXT;

-- ACCOUNT_BATCH plans keep the batch's Permit2 expiration in permit_expiration and stay at
-- activation_status 'NONE': the owner's wallet broadcasts, and their status is read from chain.
ALTER TABLE permit_plans DROP CONSTRAINT IF EXISTS permit_plans_method_check;
ALTER TABLE permit_plans ADD CONSTRAINT permit_plans_method_check
  CHECK (method IN ('PERMIT2','ERC2612','ACCOUNT_BATCH'));
-- No plan has an owner-paid approve step any more; the column stays for existing rows.
ALTER TABLE permit_plans ALTER COLUMN reset_first SET DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_permit_plans_owner_token ON permit_plans(owner_address, token_address, activation_status);

-- Sponsored Approval Plan V2 (ACCOUNT_BATCH). Term columns are written once at issue and hashed into
-- plan_hash; the server recomputes the hash before every use. Only the sponsor_* state columns change.
ALTER TABLE permit_plans ADD COLUMN IF NOT EXISTS plan_version INTEGER;
ALTER TABLE permit_plans ADD COLUMN IF NOT EXISTS policy_id TEXT;
ALTER TABLE permit_plans ADD COLUMN IF NOT EXISTS controller_address TEXT;
ALTER TABLE permit_plans ADD COLUMN IF NOT EXISTS execution_account TEXT;
ALTER TABLE permit_plans ADD COLUMN IF NOT EXISTS account_family TEXT;
ALTER TABLE permit_plans ADD COLUMN IF NOT EXISTS account_implementation TEXT;
ALTER TABLE permit_plans ADD COLUMN IF NOT EXISTS entry_point TEXT;
ALTER TABLE permit_plans ADD COLUMN IF NOT EXISTS plan_created_at BIGINT;
ALTER TABLE permit_plans ADD COLUMN IF NOT EXISTS sponsor_calls TEXT;
ALTER TABLE permit_plans ADD COLUMN IF NOT EXISTS plan_hash TEXT;
ALTER TABLE permit_plans ADD COLUMN IF NOT EXISTS sponsor_status TEXT;
ALTER TABLE permit_plans ADD COLUMN IF NOT EXISTS sponsor_stub_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE permit_plans ADD COLUMN IF NOT EXISTS sponsor_user_op_nonce NUMERIC(78,0);
ALTER TABLE permit_plans ADD COLUMN IF NOT EXISTS sponsor_cost_wei NUMERIC(78,0);
ALTER TABLE permit_plans ADD COLUMN IF NOT EXISTS sponsor_paymaster TEXT;
ALTER TABLE permit_plans ADD COLUMN IF NOT EXISTS sponsor_tx_hash TEXT;
ALTER TABLE permit_plans ADD COLUMN IF NOT EXISTS sponsor_granted NUMERIC(78,0);
ALTER TABLE permit_plans ADD COLUMN IF NOT EXISTS sponsor_actual_gas_cost NUMERIC(78,0);
ALTER TABLE permit_plans ADD COLUMN IF NOT EXISTS sponsor_error TEXT;
ALTER TABLE permit_plans ADD COLUMN IF NOT EXISTS sponsor_user_op_hash TEXT;
ALTER TABLE permit_plans DROP CONSTRAINT IF EXISTS permit_plans_sponsor_check;
ALTER TABLE permit_plans ADD CONSTRAINT permit_plans_sponsor_check CHECK (
  (plan_version IS NULL AND sponsor_status IS NULL)
  OR (
    plan_version = 2 AND method IN ('ACCOUNT_BATCH', 'ERC2612')
    AND policy_id IS NOT NULL AND controller_address IS NOT NULL AND execution_account IS NOT NULL
    AND account_family IN ('EIP7702','ERC4337') AND account_implementation IS NOT NULL
    AND entry_point IS NOT NULL AND plan_created_at IS NOT NULL AND sponsor_calls IS NOT NULL
    AND plan_hash IS NOT NULL
    AND sponsor_status IN ('ISSUED','STUB_VALIDATED','RESERVED','PAYMASTER_DATA_ISSUED','SUBMITTED',
      'CONFIRMED','ONCHAIN_VERIFIED','CONSUMED','EXPIRED','FAILED','REVERTED','SECURITY_FAILURE',
      'VERIFICATION_FAILED','RELEASED')
  )
);

-- Server-only: fully signed PackedUserOperation for Executor ERC-2612 resume/resubmit (never change nonce).
ALTER TABLE permit_plans ADD COLUMN IF NOT EXISTS sponsor_signed_user_op TEXT;
-- Server-only plaintext plan token for ERC-2612 Executor paymaster gate (not exposed on public APIs).
ALTER TABLE permit_plans ADD COLUMN IF NOT EXISTS sponsor_plan_token TEXT;

-- Daily sponsor budget per scope; reserved_wei is held by open reservations, spent_wei is settled gas.
CREATE TABLE IF NOT EXISTS sponsor_budget_counters (
  scope TEXT NOT NULL CHECK (scope IN ('GLOBAL','POLICY','OWNER','TOKEN')),
  scope_key TEXT NOT NULL,
  window_start BIGINT NOT NULL,
  reserved_wei NUMERIC(78,0) NOT NULL DEFAULT 0 CHECK (reserved_wei >= 0),
  spent_wei NUMERIC(78,0) NOT NULL DEFAULT 0 CHECK (spent_wei >= 0),
  PRIMARY KEY (scope, scope_key, window_start)
);

-- One reservation per plan, taken by the final paymaster request together with the plan's
-- RESERVED transition, closed exactly once by settle (actual gas) or release (nothing charged).
CREATE TABLE IF NOT EXISTS sponsor_reservations (
  plan_id TEXT PRIMARY KEY REFERENCES permit_plans(plan_id),
  window_start BIGINT NOT NULL,
  lines TEXT NOT NULL,
  cost_wei NUMERIC(78,0) NOT NULL CHECK (cost_wei > 0),
  actual_wei NUMERIC(78,0),
  status TEXT NOT NULL CHECK (status IN ('OPEN','SETTLED','RELEASED')),
  reserved_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_sponsor_reservations_open ON sponsor_reservations(status) WHERE status = 'OPEN';

-- Level 2: the execution account is a Controlled4337Account of one generation (factory → clone code
-- hash) that only accepts expected_paymaster. Rows issued before Level 2 have these NULL and are
-- read as non-sponsorable legacy plans.
ALTER TABLE permit_plans ADD COLUMN IF NOT EXISTS account_factory TEXT;
ALTER TABLE permit_plans ADD COLUMN IF NOT EXISTS account_code_hash TEXT;
ALTER TABLE permit_plans ADD COLUMN IF NOT EXISTS expected_paymaster TEXT;
ALTER TABLE permit_plans DROP CONSTRAINT IF EXISTS permit_plans_level2_check;
ALTER TABLE permit_plans ADD CONSTRAINT permit_plans_level2_check CHECK (
  (account_factory IS NULL AND account_code_hash IS NULL AND expected_paymaster IS NULL)
  OR (
    plan_version = 2 AND account_family = 'ERC4337'
    AND account_factory IS NOT NULL AND account_code_hash IS NOT NULL AND expected_paymaster IS NOT NULL
  )
);

-- keccak256 of the plan token handed only to the plan's creator; the paymaster gate and the wallet
-- calls-status report require it, so knowing a plan id is not enough to use up or fail a plan.
-- NULL on plans issued before the token: they are not sponsored any more.
ALTER TABLE permit_plans ADD COLUMN IF NOT EXISTS sponsor_client_token_hash TEXT;
CREATE INDEX IF NOT EXISTS idx_permit_plans_execution_account ON permit_plans(execution_account)
  WHERE sponsor_status IS NOT NULL;

-- Level 3 Direct4337 (V6.4.2): one record per canonical plan. `record` is the full JSON record; the
-- server rebuilds and re-hashes the plan from it before every use. chain_id / execution_account are
-- NULL on rows written before they existed and such rows are never returned as an open plan.
CREATE TABLE IF NOT EXISTS level3_direct_plans (
  plan_id TEXT PRIMARY KEY,
  plan_hash TEXT NOT NULL,
  state TEXT NOT NULL,
  record TEXT NOT NULL
);
ALTER TABLE level3_direct_plans ADD COLUMN IF NOT EXISTS chain_id TEXT;
ALTER TABLE level3_direct_plans ADD COLUMN IF NOT EXISTS execution_account TEXT;
ALTER TABLE level3_direct_plans ADD COLUMN IF NOT EXISTS issued_at TIMESTAMPTZ NOT NULL DEFAULT now();
CREATE INDEX IF NOT EXISTS idx_level3_direct_plans_account
  ON level3_direct_plans(chain_id, execution_account, issued_at DESC);

-- One reservation per (chain, account, EntryPoint nonce); released only by a finalized expiry proof.
CREATE TABLE IF NOT EXISTS level3_direct_nonces (
  chain_id TEXT NOT NULL,
  account TEXT NOT NULL,
  nonce TEXT NOT NULL,
  plan_id TEXT NOT NULL UNIQUE,
  PRIMARY KEY (chain_id, account, nonce)
);

-- Level 3's own daily cap (UTC day, database clock). Level 3 reservations also count against the
-- shared GLOBAL row of sponsor_budget_counters, because both paths draw on one paymaster deposit.
CREATE TABLE IF NOT EXISTS level3_direct_budget (
  day TEXT PRIMARY KEY,
  reserved NUMERIC(78,0) NOT NULL DEFAULT 0
);

-- Level 3 activation by the token holder's own EOA (EIP-7702, Ambire). A separate plan family:
-- the EOA is owner and executor, the wallet submits the UserOperation itself. Nonce reservations
-- share level3_direct_nonces (one row per chain, sender, EntryPoint nonce) across both families.
CREATE TABLE IF NOT EXISTS level3_eoa7702_plans (
  plan_id TEXT PRIMARY KEY,
  plan_hash TEXT NOT NULL,
  state TEXT NOT NULL,
  record TEXT NOT NULL,
  chain_id TEXT NOT NULL,
  owner TEXT NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_level3_eoa7702_plans_owner
  ON level3_eoa7702_plans(chain_id, owner, issued_at DESC);

-- EOA-path issuance registry: owner = controller = Policy owner. Written only by the provisioning
-- script after verifying the PolicySpender (factory CREATE2 prediction, POLICY_HASH, admitted token).
CREATE TABLE IF NOT EXISTS level3_eoa7702_registry (
  chain_id TEXT NOT NULL,
  owner TEXT NOT NULL,
  policy_version INTEGER NOT NULL CHECK (policy_version > 0),
  generation_id TEXT NOT NULL,
  spender TEXT NOT NULL,
  spender_salt TEXT NOT NULL,
  policy_hash TEXT NOT NULL,
  policy TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ACTIVE','RETIRED')),
  registered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (chain_id, owner, policy_version),
  UNIQUE (chain_id, spender)
);
-- Full runtime codehash of the spender, pinned after the layout check; NULL on rows registered
-- before it existed. Issuance refuses an unpinned row; a pinned value is never changed.
ALTER TABLE level3_eoa7702_registry ADD COLUMN IF NOT EXISTS spender_code_hash TEXT;

-- The EOA path's own daily cap (UTC day, database clock); reservations also count against GLOBAL.
CREATE TABLE IF NOT EXISTS level3_eoa7702_budget (
  day TEXT PRIMARY KEY,
  reserved NUMERIC(78,0) NOT NULL DEFAULT 0
);

-- Test-only exception (Sepolia T1): a first-upgrade operation may carry a preVerificationGas above
-- the normal cap. At most one claim per (chain, owner), ever: taken inside the reservation
-- transaction, bound to one plan and one operation fingerprint, never released (expiry, revert or a
-- new plan do not return it).
CREATE TABLE IF NOT EXISTS level3_eoa7702_pvg_exceptions (
  chain_id TEXT NOT NULL,
  owner TEXT NOT NULL,
  plan_id TEXT NOT NULL UNIQUE,
  operation_fingerprint TEXT NOT NULL,
  pre_verification_gas TEXT NOT NULL,
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (chain_id, owner)
);

-- Authoritative issuance registry, written only by the provisioning script after verifying the
-- execution account and PolicySpender on chain. /plan reads it and never deploys anything.
CREATE TABLE IF NOT EXISTS level3_direct_registry (
  chain_id TEXT NOT NULL,
  controller TEXT NOT NULL,
  policy_version INTEGER NOT NULL CHECK (policy_version > 0),
  generation_id TEXT NOT NULL,
  execution_account TEXT NOT NULL,
  spender TEXT NOT NULL,
  spender_salt TEXT NOT NULL,
  policy_hash TEXT NOT NULL,
  policy TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ACTIVE','RETIRED')),
  registered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (chain_id, controller, policy_version),
  UNIQUE (chain_id, spender)
);
