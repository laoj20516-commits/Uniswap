import type { ReactNode } from 'react'

/**
 * WALL-5146 branch selector for `AdaptiveWebModal`'s `bottomAttachment`.
 *
 * Why this exists: `bottomAttachment` is typed as `ReactNode`, which legally includes
 * `boolean | null | undefined`. Callers in this repo routinely use short-circuit conditionals
 * (e.g. `bottomAttachment={canClaimUnitag ? unitagClaimCard : undefined}` in `EditLabelModal`,
 * but `cond && <Card/>` is just as common in React). When the conditional resolves to `false`
 * (or `true`/`null`/`undefined`), the value is a valid `ReactNode` that renders nothing — but a
 * naive `value != null` check still routes us into the "shadow card + node below" branch and we
 * end up rendering the shadow-card chrome around an **empty** `<Flex/>` below the main content,
 * which visually disagrees with the default (`bordered` + `elevate`) styling.
 *
 * Treat non-renderable `ReactNode`s the same as "attachment absent": `null`, `undefined`, and
 * `boolean` all route to the default branch. Numbers (including `0`) and strings (including `''`)
 * remain in the attachment branch because they are valid renderable nodes — keeping the behavior
 * predictable and consistent with how React itself treats them downstream.
 *
 * Invariants locked in `hasBottomAttachment.test.ts`; branch-routing locked in
 * `AdaptiveWebModalDialogBranch.test.tsx`.
 */
export function hasBottomAttachment(value: ReactNode): boolean {
  if (value === null || value === undefined) {
    return false
  }
  if (typeof value === 'boolean') {
    return false
  }
  return true
}
