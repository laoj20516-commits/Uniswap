import { areAddressesEqual, getValidAddress } from 'uniswap/src/utils/addresses'

/** Canonical hook address for Redux / comparisons (validated form; ambient Address). */
export function normalizeHookAddress(value: string | undefined): Address | undefined {
  return getValidAddress(value) ?? undefined
}

/** Address passed into `HookModal` (validated ambient Address). */
export function toHookModalAddress(value: string | undefined): Address | undefined {
  return normalizeHookAddress(value)
}

export function isHookUserApproved(
  hook: string | undefined,
  userApprovedHook: string | undefined,
): boolean {
  const normalizedHook = normalizeHookAddress(hook)
  const normalizedApproval = normalizeHookAddress(userApprovedHook)
  return (
    !!normalizedHook &&
    !!normalizedApproval &&
    areAddressesEqual(normalizedHook, normalizedApproval)
  )
}

/** True when a pending hook exists and still requires modal approval before step continue. */
export function needsHookApprovalBeforeContinue(
  hook: string | undefined,
  userApprovedHook: string | undefined,
): boolean {
  return !!normalizeHookAddress(hook) && !isHookUserApproved(hook, userApprovedHook)
}
