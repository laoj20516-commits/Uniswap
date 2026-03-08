export declare function isAddress(value?: string | null | undefined): `0x${string}` | false;
/** Prepend '0x' if the input does not start with '0x'/'0X'. */
export declare function ensureLeading0x(input: string): Address;
export declare enum AddressStringFormat {
    Lowercase = 0,
    Uppercase = 1,
    Shortened = 2
}
export declare function normalizeAddress(address: Address, format: AddressStringFormat): Address;
/**
 * Heuristic: is this string likely a Solana address (base58, 32-44 chars, no 0x)?
 * Used to avoid treating Solana addresses as invalid EVM addresses.
 */
export declare function isSolanaAddress(address: string): boolean;
/**
 * Validates and normalizes an EVM address. Single source of truth for string → Address.
 * @param address - Raw input (user, API, fixture).
 * @param withChecksum - If true, returns checksummed form (use for display/store).
 * @param log - Log warning on invalid input.
 * @param skipSolanaCheck - If true, do not treat Solana-style strings as invalid (multi-chain).
 * @returns Address or null if invalid.
 */
export declare function getValidAddress(address: Maybe<string>, withChecksum?: boolean, log?: boolean, skipSolanaCheck?: boolean): Nullable<Address>;
/**
 * Converts string to Address at boundary (fixtures, API mappers). Throws if invalid.
 */
export declare function asAddress(s: string): Address;
export declare function areAddressesEqual(a1: Maybe<Address>, a2: Maybe<Address>): boolean;
export declare function isSameAddress(a?: string, b?: string): boolean;
/**
 * Shortens an Ethereum address. If the address is not valid, it returns an empty string.
 *
 * @param address - The address to shorten
 * @param chars - The number of characters to show at the beginning after the 0x and end.
 * @param charsEnd - (Optional) The number of characters to show at the end if different from chars.
 */
export declare function shortenAddress(address?: string, chars?: number, charsEnd?: number): string;
/**
 * Shorten a string with "..." in the middle
 * @param target
 * @param charsStart amount of character to shorten (from both ends / in the beginning)
 * @param charsEnd amount of characters to shorten in the end
 * @returns formatted string
 */
export declare function ellipseMiddle(target: string, charsStart?: number, charsEnd?: number): string;
//# sourceMappingURL=index.d.ts.map