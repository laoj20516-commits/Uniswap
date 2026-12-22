/**
 * Hybrid path V3 structure check (pre-password). Delegates to in-memory inspect.
 * Never logs keystore or password.
 */
export {validateV3InMemory as validateClipboardV3Structure} from './v3-memory-validator.mjs';
