import { createColumnHelper } from '@tanstack/react-table'
import { createElement } from 'react'
import { defineWebTableColumns } from 'components/Table/defineWebTableColumns'
import type { PoolDetailsTransactionTableRow, WebTableColumnDef } from 'components/Table/types'

describe('defineWebTableColumns', () => {
  it('should accept heterogeneous createColumnHelper columns and return WebTableColumnDef[]', () => {
    const columnHelper = createColumnHelper<PoolDetailsTransactionTableRow>()
    const rawColumns = [
      columnHelper.accessor((row) => row.timestamp, {
        id: 'timestamp',
        cell: (info) => createElement('span', null, String(info.getValue())),
      }),
      columnHelper.accessor((row) => row.type, {
        id: 'type',
        cell: (info) => createElement('span', null, info.getValue()),
      }),
    ]

    const columns: WebTableColumnDef<PoolDetailsTransactionTableRow>[] =
      defineWebTableColumns(rawColumns)

    expect(columns).toHaveLength(2)
    expect(columns[0]?.id).toBe('timestamp')
    expect(columns[1]?.id).toBe('type')
  })

  it('should preserve column ids and defs after widening for useReactTable', () => {
    const columnHelper = createColumnHelper<PoolDetailsTransactionTableRow>()
    const source = columnHelper.accessor((r) => r.amountUSD, { id: 'usd' })
    const [column] = defineWebTableColumns([source])
    expect(column.id).toBe('usd')
    expect(column).toBe(source)
  })
})
