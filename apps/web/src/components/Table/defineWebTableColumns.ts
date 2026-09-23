import type { ColumnDef } from '@tanstack/react-table'
import type { WebTableColumnDef, WebTableRowData } from 'components/Table/types'

/**
 * Widens heterogeneous `createColumnHelper<TData>()` column defs for shared `Table`.
 *
 * TanStack infers a distinct `TValue` per accessor (`number`, `ReactElement`, full row, …).
 * `Table` only renders cells via `flexRender` and types runtime cells as `unknown` — this is the
 * single boundary where those defs are aligned with that contract.
 */
export function defineWebTableColumns<TData extends WebTableRowData>(
  // `createColumnHelper` columns are not assignable to `ColumnDef<TData, unknown>` without widening.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  columns: ReadonlyArray<ColumnDef<TData, any>>,
): WebTableColumnDef<TData>[] {
  return columns as WebTableColumnDef<TData>[]
}
