/** Trim; return `undefined` for null, empty, or whitespace-only (runtime-hardening entry boundary). */
export declare function trimmedNonEmptyOrUndefined(value: string | null | undefined): string | undefined;
/** Remove trailing slashes; empty result becomes `/`. */
export declare function trimTrailingSlash(path: string): string;
export declare function trimToLength(value: string, maxLength: number): string;
export declare function normalizeTextInput(input: string, toLowerCase?: boolean): string;
export declare function escapeRegExp(string: string): string;
export declare function normalizeTwitterUsername(input: string): string;
export declare function concatStrings(list: string[], endAdornmentText: string): string;
export declare function containsNonPrintableChars(msg: string): boolean;
//# sourceMappingURL=string.d.ts.map