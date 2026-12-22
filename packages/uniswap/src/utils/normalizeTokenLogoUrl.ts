/**
 * Re-export canonical logo normalization from `utilities` (placeholder strip + loopback `/web/` coercion).
 * All call sites should import from here or `utilities/src/tokens/tokenLogoUrl` — never duplicate logic.
 */
export {
  GENERIC_TOKEN_LOGO_PLACEHOLDER_PATHS,
  isGenericTokenLogoPlaceholder,
  isGenericTokenLogoPlaceholderPathname,
  normalizeTokenLogoUrl,
} from 'utilities/src/tokens/tokenLogoUrl'
