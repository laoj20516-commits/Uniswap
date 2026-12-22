import type { Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NumericBoundsError, UINT160_MAX } from "../src/amount.js";
import {
  erc2612PermitTypedData,
  readErc2612Context,
  verifyErc2612PermitSignature,
  type Erc2612Context,
} from "../src/onboarding/erc2612.js";
import {
  Erc2612RelayError,
  relayErc2612Permit,
  type Erc2612RelayDeps,
  type Erc2612RelayInput,
} from "../src/onboarding/erc2612Relay.js";
import { fakeUsdcChain, EIP7702_DELEGATED_CODE } from "./erc2612Chain.js";
import { SPENDER, TOKEN } from "./fixtures.js";

const PERMIT2 = "0x000000000022D473030F116dDEE9F6B43aC78BA3" as const;
const HASH = "0x4444444444444444444444444444444444444444444444444444444444444444" as const;
const NOW = 1_700_000_000n;
const VALUE = 20_000_000n;
const owner = privateKeyToAccount(generatePrivateKey());
const context: Erc2612Context = {
  owner: owner.address,
  domain: { name: "USDC", version: "2", chainId: 11155111, verifyingContract: TOKEN },
  nonce: 0n,
  deadline: NOW + 600n,
};

let signature: Hex;
beforeEach(async () => {
  signature = await owner.signTypedData(erc2612PermitTypedData(context, SPENDER, VALUE));
});

function makeDeps(overrides: Partial<Erc2612RelayDeps> = {}) {
  const deps = {
    spender: SPENDER,
    nowSeconds: () => NOW,
    isTokenSupported: vi.fn<Erc2612RelayDeps["isTokenSupported"]>().mockResolvedValue(true),
    readContext: vi.fn<Erc2612RelayDeps["readContext"]>().mockResolvedValue(context),
    submitActivation: vi
      .fn<Erc2612RelayDeps["submitActivation"]>()
      .mockResolvedValue({ kind: "submitted", hash: HASH, nonce: 7 }),
    waitForReceipt: vi.fn<Erc2612RelayDeps["waitForReceipt"]>().mockResolvedValue({ status: "success" }),
    ...overrides,
  } satisfies Erc2612RelayDeps;
  return deps;
}

function input(overrides: Partial<Erc2612RelayInput> = {}): Erc2612RelayInput {
  return { owner: owner.address, token: TOKEN, value: VALUE, deadline: context.deadline, signature, ...overrides };
}

async function rejection(promise: Promise<unknown>): Promise<Erc2612RelayError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof Erc2612RelayError) return error;
    throw error;
  }
  throw new Error("expected the relay to be rejected");
}

describe("relayErc2612Permit", () => {
  it("activates the owner's single permit on the spender and reports confirmation", async () => {
    const deps = makeDeps();
    expect(await relayErc2612Permit(deps, input())).toEqual({ status: "CONFIRMED", hash: HASH });
    expect(deps.submitActivation).toHaveBeenCalledWith({
      token: TOKEN,
      owner: owner.address,
      value: VALUE,
      deadline: context.deadline,
      signature,
    });
  });

  it("only accepts a permit whose spender is BoundedSpender, not Permit2", async () => {
    const forPermit2 = await owner.signTypedData(erc2612PermitTypedData(context, PERMIT2, VALUE));
    const deps = makeDeps();
    expect((await rejection(relayErc2612Permit(deps, input({ signature: forPermit2 })))).status).toBe(401);
    expect(deps.submitActivation).not.toHaveBeenCalled();
  });

  it("refuses to broadcast signatures the token or spender would reject", async () => {
    const forged = await privateKeyToAccount(generatePrivateKey()).signTypedData(
      erc2612PermitTypedData(context, SPENDER, VALUE),
    );
    const deps = makeDeps();
    expect((await rejection(relayErc2612Permit(deps, input({ signature: forged })))).status).toBe(401);
    expect((await rejection(relayErc2612Permit(deps, input({ value: VALUE + 1n })))).status).toBe(401);
    expect((await rejection(relayErc2612Permit(deps, input({ deadline: NOW })))).status).toBe(400);
    await expect(relayErc2612Permit(deps, input({ value: UINT160_MAX }))).rejects.toThrow(NumericBoundsError);
    await expect(relayErc2612Permit(deps, input({ value: 0n }))).rejects.toThrow(NumericBoundsError);

    const noPermit = makeDeps({ readContext: vi.fn<Erc2612RelayDeps["readContext"]>().mockResolvedValue(null) });
    expect((await rejection(relayErc2612Permit(noPermit, input()))).status).toBe(400);

    const unsupported = makeDeps({ isTokenSupported: vi.fn<Erc2612RelayDeps["isTokenSupported"]>().mockResolvedValue(false) });
    expect((await rejection(relayErc2612Permit(unsupported, input()))).status).toBe(400);

    expect(deps.submitActivation).not.toHaveBeenCalled();
    expect(noPermit.submitActivation).not.toHaveBeenCalled();
    expect(unsupported.submitActivation).not.toHaveBeenCalled();
  });

  it("rejects EIP-2612 relay if the owner became EIP-7702 delegated after planning", async () => {
    const chain = fakeUsdcChain();
    const readContext = vi.fn<Erc2612RelayDeps["readContext"]>((args) => readErc2612Context({ client: chain.client, ...args }));

    const planned = await readContext({ token: TOKEN, owner: owner.address, deadline: context.deadline });
    if (!planned) throw new Error("a code-less owner should get an EIP-2612 context");
    const signed = await owner.signTypedData(erc2612PermitTypedData(planned, SPENDER, VALUE));
    // The off-chain ECDSA check still passes after delegation; only the code check can stop it.
    expect(await verifyErc2612PermitSignature(planned, SPENDER, VALUE, signed)).toBe(true);

    chain.setOwnerCode(EIP7702_DELEGATED_CODE);
    const deps = makeDeps({ readContext });
    const error = await rejection(relayErc2612Permit(deps, input({ signature: signed })));

    expect(error.status).toBe(400);
    expect(error.message).toMatch(/does not accept EIP-2612 permits from this owner/);
    expect(readContext).toHaveBeenCalledTimes(2);
    expect(chain.getCodeCalls).toEqual([owner.address, owner.address]);
    expect(deps.submitActivation).not.toHaveBeenCalled();
    expect(deps.waitForReceipt).not.toHaveBeenCalled();
  });

  it("asks for a new owner signature when the activation is refused or reverts (front-run or replay)", async () => {
    const frontRun = makeDeps({
      submitActivation: vi
        .fn<Erc2612RelayDeps["submitActivation"]>()
        .mockResolvedValue({ kind: "rejected", error: "InvalidSignature()" }),
    });
    const refused = await rejection(relayErc2612Permit(frontRun, input()));
    expect(refused.status).toBe(400);
    expect(refused.message).toMatch(/InvalidSignature\(\).*new signature/);

    const reverted = makeDeps({
      waitForReceipt: vi.fn<Erc2612RelayDeps["waitForReceipt"]>().mockResolvedValue({ status: "reverted" }),
    });
    const inBlock = await rejection(relayErc2612Permit(reverted, input()));
    expect(inBlock.status).toBe(400);
    expect(inBlock.message).toMatch(new RegExp(`reverted in ${HASH}.*new signature`));
  });

  it("surfaces uncertain broadcasts without claiming success", async () => {
    const uncertain = makeDeps({
      submitActivation: vi
        .fn<Erc2612RelayDeps["submitActivation"]>()
        .mockResolvedValue({ kind: "uncertain", error: "timeout", hash: HASH, nonce: 7 }),
    });
    expect(await relayErc2612Permit(uncertain, input())).toEqual({ status: "UNKNOWN", error: "timeout", hash: HASH });

    const receiptTimeout = makeDeps({
      waitForReceipt: vi.fn<Erc2612RelayDeps["waitForReceipt"]>().mockRejectedValue(new Error("receipt timeout")),
    });
    expect(await relayErc2612Permit(receiptTimeout, input())).toEqual({
      status: "UNKNOWN",
      hash: HASH,
      error: "receipt timeout",
    });
  });
});
