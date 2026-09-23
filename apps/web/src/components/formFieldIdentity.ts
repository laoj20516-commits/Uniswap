/**
 * Web re-export of shared form-field identity helpers (Chrome Issues closed-loop).
 * Prefer importing from here in apps/web; shared packages use `uniswap/src/utils/formFieldIdentity`.
 */
export {
  DEFAULT_PERCENT_FIELD_ID,
  DEFAULT_TOKEN_AMOUNT_FIELD_ID,
  LIMIT_PRICE_FIELD_ID,
  SEND_RECIPIENT_FIELD_ID,
  SWAP_DEADLINE_FIELD_ID,
  resolveFormFieldIdentity,
} from 'uniswap/src/utils/formFieldIdentity'
