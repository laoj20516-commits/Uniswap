import { describe, expect, it, vi } from "vitest";
import { decodeFunctionData, getAddress, type Address, type Hex } from "viem";
import { AccountRefusal, controlled4337AccountAbi } from "../src/sponsored/accounts.js";
import {
  readExecutionAccountStatus,
  type ExecutionAccountReads,
} from "../src/sponsored/executionAccountStatus.js";
import type { SpenderPullState } from "../src/permit2/ownerControls.js";
import { OWNER, SPENDER, TOKEN } from "./fixtures.js";
import {
  ACCOUNT_CODE,
  ACCOUNT_FACTORY,
  ACCOUNT_IMPLEMENTATION,
  LEVEL2_BINDING,
  executionAccountOf,
} from "./permitPlanFakes.js";

const ACCOUNT = executionAccountOf(OWNER);
const NOW = 1_800_000_000n;

function pullState(overrides: Partial<SpenderPullState> = {}): SpenderPullState {
  return {
    source: "PERMIT2",
    permit2Amount: 1_000_000n,
    permit2Expiration: NOW + 30n * 86_400n,
    permit2Nonce: 0n,
    erc20Allowance: 0n,
    erc20Expiration: 0n,
    remainingLifetime: 1_000_000n,
    spentToday: 0n,
    maxPerPull: 10_000_000n,
    maxPerDay: 10_000_000n,
    tokenDisabled: false,
    chainTimestamp: NOW,
    ...overrides,
  };
}

function reads(overrides: Partial<ExecutionAccountReads> = {}): ExecutionAccountReads {
  return {
    getCode: vi.fn(async () => ACCOUNT_CODE),
    accountController: vi.fn(async () => getAddress(OWNER)),
    erc20Allowance: vi.fn(async () => 1_000_000n),
    erc20Balance: vi.fn(async () => 20_000_000n),
    pullState: vi.fn(async () => pullState()),
    ...overrides,
  };
}

function read(chain: ExecutionAccountReads, controller: Address = OWNER) {
  return readExecutionAccountStatus({ binding: LEVEL2_BINDING, controller, token: TOKEN, spender: SPENDER, reads: chain });
}

describe("readExecutionAccountStatus", () => {
  it("should report an undeployed account at the factory's address without reading token state", async () => {
    const chain = reads({ getCode: vi.fn(async () => undefined) });

    const status = await read(chain);

    expect(status).toEqual({
      controller: getAddress(OWNER),
      executionAccount: ACCOUNT,
      accountFactory: ACCOUNT_FACTORY,
      accountImplementation: ACCOUNT_IMPLEMENTATION,
      deployed: false,
    });
    expect(chain.getCode).toHaveBeenCalledWith(ACCOUNT);
    expect(chain.pullState).not.toHaveBeenCalled();
    expect(chain.erc20Balance).not.toHaveBeenCalled();
  });

  it("should treat empty code (0x) as not deployed", async () => {
    const status = await read(reads({ getCode: vi.fn(async (): Promise<Hex> => "0x") }));

    expect(status.deployed).toBe(false);
  });

  it("should report balance, Permit2 exposure and capacity, and the emergencyExit call for the token and spender", async () => {
    const chain = reads();

    const status = await read(chain);

    if (!status.deployed) throw new Error("expected a deployed account");
    expect(status).toMatchObject({
      executionAccount: ACCOUNT,
      token: getAddress(TOKEN),
      spender: getAddress(SPENDER),
      permit2: LEVEL2_BINDING.permit2,
      balance: 20_000_000n,
      permit2TokenAllowance: 1_000_000n,
      authorization: { source: "PERMIT2", permit2Amount: 1_000_000n, remainingLifetime: 1_000_000n, pullableNow: 1_000_000n },
    });
    expect(chain.pullState).toHaveBeenCalledWith(ACCOUNT, getAddress(TOKEN));
    expect(status.emergencyExit.to).toBe(ACCOUNT);
    expect(status.emergencyExit.value).toBe("0");
    const decoded = decodeFunctionData({ abi: controlled4337AccountAbi, data: status.emergencyExit.data });
    expect(decoded.functionName).toBe("emergencyExit");
    expect(decoded.args).toEqual([[getAddress(TOKEN)], [getAddress(SPENDER)]]);
  });

  it("should report nothing pullable after the exit's lockdown, while the spender's lifetime budget stays", async () => {
    const status = await read(
      reads({
        erc20Allowance: vi.fn(async () => 0n),
        erc20Balance: vi.fn(async () => 0n),
        pullState: vi.fn(async () => pullState({ permit2Amount: 0n, permit2Expiration: 0n })),
      }),
    );

    if (!status.deployed) throw new Error("expected a deployed account");
    expect(status.authorization).toMatchObject({ pullableNow: 0n, limitedBy: "permit2Expired", remainingLifetime: 1_000_000n });
    expect(status.balance).toBe(0n);
    expect(status.permit2TokenAllowance).toBe(0n);
  });

  it("should give the same account for checksummed and lowercase controller addresses", async () => {
    const upper = await read(reads(), getAddress(OWNER));
    const lower = await read(reads(), OWNER.toLowerCase() as Address);

    expect(lower.executionAccount).toBe(upper.executionAccount);
    expect(lower.controller).toBe(getAddress(OWNER));
  });

  it("should refuse a deployed account whose code is not the generation's clone", async () => {
    const promise = read(reads({ getCode: vi.fn(async (): Promise<Hex> => "0x6080604052") }));

    await expect(promise).rejects.toBeInstanceOf(AccountRefusal);
    await expect(promise).rejects.toMatchObject({ code: "ACCOUNT_IMPLEMENTATION_MISMATCH" });
  });

  it("should refuse an account controlled by someone else and never build an exit call for it", async () => {
    const chain = reads({ accountController: vi.fn(async () => getAddress(SPENDER)) });

    await expect(read(chain)).rejects.toMatchObject({ code: "CONTROLLER_MISMATCH" });
    expect(chain.pullState).not.toHaveBeenCalled();
  });
});
