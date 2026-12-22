import { getAddress, type Address, type Hex } from "viem";

/** Code an EOA carries once an EIP-7702 delegation to `delegate` is in effect: `0xef0100 || delegate`. */
export function delegationDesignator(delegate: Address): Hex {
  return `0xef0100${getAddress(delegate).slice(2).toLowerCase()}`;
}

export function isDelegatedTo(code: Hex | undefined, delegate: Address): boolean {
  return code !== undefined && code.toLowerCase() === delegationDesignator(delegate);
}

/** The address an EOA currently delegates to, or `null` for no code or non-designator code. */
export function delegateFromCode(code: Hex | undefined): Address | null {
  if (code === undefined || !/^0xef0100[0-9a-fA-F]{40}$/.test(code)) return null;
  return getAddress(`0x${code.slice(8)}`);
}
