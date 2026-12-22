/**
 * Z-index scale aligned with Bootstrap 5’s layering model (high, specific values to avoid clashes).
 * @see https://getbootstrap.com/docs/5.0/layout/z-index/
 *
 * Bootstrap documents:
 * - **Global stack** (dropdown → tooltip): 1000, 1020, 1030, 1040, 1050, 1060, 1070, 1080.
 * - **Within components** (e.g. input groups): single-digit `default` / `hover` / `active` so borders
 *   stack over siblings on hover/focus/active.
 *
 * Prefer importing `zIndexes` from `ui/src/theme` (or `ui/src/theme/zIndexes`). Do not tweak one
 * layer in isolation without checking overlays (Bootstrap: change one, likely change them all).
 *
 * Extra keys beyond the Bootstrap doc (`mask`, `popoverBackdrop`, `overlay`) are product-specific.
 */
export const zIndexes = {
  negative: -1,
  background: 0,
  /** Bootstrap: default stacking for siblings (e.g. controls in a group). */
  default: 1,
  /** Bootstrap: hover state brings element above siblings. */
  hover: 2,
  /** Bootstrap: active/focus state above hover. */
  active: 3,
  mask: 10,
  /** $zindex-dropdown */
  dropdown: 1000,
  /** $zindex-sticky */
  sticky: 1020,
  /** $zindex-fixed */
  fixed: 1030,
  /** $zindex-modal-backdrop */
  modalBackdrop: 1040,
  /** $zindex-offcanvas */
  offcanvas: 1050,
  /** $zindex-modal */
  modal: 1060,
  /** Between modal and popover when both exist (not in the short Bootstrap 5.0 list). */
  popoverBackdrop: 1065,
  /** $zindex-popover */
  popover: 1070,
  /** $zindex-tooltip */
  tooltip: 1080,
  /** Custom: above modals (e.g. extension shell). */
  overlay: 100001,
} as const
