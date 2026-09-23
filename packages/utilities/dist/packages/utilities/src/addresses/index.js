import { getAddress } from '@ethersproject/address';
import { getLogger } from 'utilities/src/logger/logger';
// Address, Maybe, Nullable are global from root index.d.ts. Use Address for all EVM addresses.
// returns the checksummed address if the address is valid, otherwise returns false
export function isAddress(value) {
    if (!value) {
        return false;
    }
    try {
        // Alphabetical letters must be made lowercase for getAddress to work.
        // See documentation here: https://docs.ethers.io/v5/api/utils/address/
        return getAddress(value.toLowerCase());
    }
    catch {
        return false;
    }
}
/** Prepend '0x' if the input does not start with '0x'/'0X'. */
export function ensureLeading0x(input) {
    return (input.startsWith('0x') || input.startsWith('0X') ? input : `0x${input}`);
}
/** Accept `0x` or `0X` prefix before normalizing to lowercase. */
const HEX_ADDRESS_REGEX = /^0[xX][0-9a-fA-F]{40}$/;
export var AddressStringFormat;
(function (AddressStringFormat) {
    AddressStringFormat[AddressStringFormat["Lowercase"] = 0] = "Lowercase";
    AddressStringFormat[AddressStringFormat["Uppercase"] = 1] = "Uppercase";
    AddressStringFormat[AddressStringFormat["Shortened"] = 2] = "Shortened";
})(AddressStringFormat || (AddressStringFormat = {}));
export function normalizeAddress(address, format) {
    switch (format) {
        case AddressStringFormat.Lowercase:
            return address.toLowerCase();
        case AddressStringFormat.Uppercase:
            return address.toUpperCase();
        case AddressStringFormat.Shortened:
            return address.substr(0, 8);
        default:
            throw new Error(`Invalid AddressStringFormat: ${format}`);
    }
}
/**
 * Heuristic: is this string likely a Solana address (base58, 32-44 chars, no 0x)?
 * Used to avoid treating Solana addresses as invalid EVM addresses.
 */
export function isSolanaAddress(address) {
    const trimmed = address.trim();
    if (trimmed.startsWith('0x') || trimmed.startsWith('0X')) {
        return false;
    }
    if (trimmed.length >= 32 && trimmed.length <= 44) {
        const base58Pattern = /^[1-9A-HJ-NP-Za-km-z]+$/;
        if (base58Pattern.test(trimmed)) {
            return true;
        }
    }
    return false;
}
/**
 * Validates and normalizes an EVM address. Single source of truth for string → Address.
 * @param address - Raw input (user, API, fixture).
 * @param withChecksum - If true, returns checksummed form (use for display/store).
 * @param log - Log warning on invalid input.
 * @param skipSolanaCheck - If true, do not treat Solana-style strings as invalid (multi-chain).
 * @returns Address or null if invalid.
 */
export function getValidAddress(address, withChecksum = false, log = true, skipSolanaCheck = false) {
    try {
        if (!address) {
            return null;
        }
        const trimmed = address.trim();
        if (!skipSolanaCheck && isSolanaAddress(trimmed)) {
            return null;
        }
        const with0x = ensureLeading0x(trimmed);
        if (withChecksum) {
            return getAddress(with0x);
        }
        if (!HEX_ADDRESS_REGEX.test(with0x)) {
            throw new Error('Address has an invalid format');
        }
        return normalizeAddress(with0x, AddressStringFormat.Lowercase);
    }
    catch (error) {
        if (log) {
            getLogger().warn('utilities/src/addresses', 'getValidAddress', error?.message, {
                data: address,
                stacktrace: new Error().stack,
            });
        }
        return null;
    }
}
/**
 * Converts string to Address at boundary (fixtures, API mappers). Throws if invalid.
 */
export function asAddress(s) {
    const a = getValidAddress(s, true, false);
    if (!a) {
        throw new Error(`Invalid address: ${s}`);
    }
    return a;
}
export function areAddressesEqual(a1, a2) {
    const v1 = getValidAddress(a1, false, false);
    const v2 = getValidAddress(a2, false, false);
    return v1 !== null && v2 !== null && v1 === v2;
}
export function isSameAddress(a, b) {
    return a === b || a?.toLowerCase() === b?.toLowerCase(); // Lazy-lowercases the addresses
}
/**
 * Shortens an Ethereum address. If the address is not valid, it returns an empty string.
 *
 * @param address - The address to shorten
 * @param chars - The number of characters to show at the beginning after the 0x and end.
 * @param charsEnd - (Optional) The number of characters to show at the end if different from chars.
 */
export function shortenAddress(address = '', chars = 4, charsEnd) {
    const parsed = isAddress(address);
    if (!parsed) {
        return '';
    }
    if (charsEnd === undefined) {
        charsEnd = chars;
    }
    if (chars <= 0 && charsEnd <= 0) {
        getLogger().warn('utilities/src/addresses/index.ts', 'shortenAddress', 'chars and charsEnd must be positive integers');
        chars = 4;
        charsEnd = 4;
    }
    return ellipseAddressAdd0x(parsed, chars, charsEnd);
}
/**
 * Shorten an address and add 0x to the start if missing
 * @param targetAddress
 * @param charsStart amount of character to shorten (from both ends / in the beginning)
 * @param charsEnd amount of characters to shorten in the end
 * @returns formatted string
 */
function ellipseAddressAdd0x(targetAddress, charsStart = 4, charsEnd = 4) {
    const hasPrefix = targetAddress.startsWith('0x');
    const prefix = hasPrefix ? '' : '0x';
    const wholeAddress = prefix + targetAddress;
    if (charsStart + charsEnd >= wholeAddress.length) {
        return wholeAddress;
    }
    return ellipseMiddle(prefix + targetAddress, charsStart + 2, charsEnd);
}
/**
 * Shorten a string with "..." in the middle
 * @param target
 * @param charsStart amount of character to shorten (from both ends / in the beginning)
 * @param charsEnd amount of characters to shorten in the end
 * @returns formatted string
 */
export function ellipseMiddle(target, charsStart = 4, charsEnd = 4) {
    return `${target.slice(0, charsStart)}...${target.slice(target.length - charsEnd)}`;
}
//# sourceMappingURL=index.js.map