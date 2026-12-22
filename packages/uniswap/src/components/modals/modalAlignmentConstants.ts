import type { ModalLayoutAlignment } from 'uniswap/src/components/modals/ModalProps'

/** Default for shared `Modal` call sites (web dialog; native sheet API parity). */
export const MODAL_DEFAULT_ALIGNMENT = 'center' as const satisfies ModalLayoutAlignment

/** Allowed literals — must stay in sync with `AdaptiveWebModalProps['alignment']` (MOB-2526). */
export const MODAL_LAYOUT_ALIGNMENTS = [
  'center',
  'top',
] as const satisfies readonly ModalLayoutAlignment[]

/**
 * MOB-2526: Native gorhom surfaces ignore `alignment`; callers may still pass it for cross-platform APIs.
 * Returns the value for telemetry/docs; does not affect layout on native.
 */
export function resolveNativeModalAlignment(
  alignment: ModalLayoutAlignment | undefined,
): ModalLayoutAlignment {
  return alignment ?? MODAL_DEFAULT_ALIGNMENT
}
