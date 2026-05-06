import styled, { css } from 'lib/styled-components'
import { Box } from 'rebass/styled-components'
import { Gap } from 'theme'

/**
 * WEB-1983: 不在基础 `Row` 上默认 `width: 100%`，避免作为 flex 子项时被强行拉满、破坏嵌套布局。
 * 需要整行撑满时请显式传 `width="100%"`，或使用默认自带 `width: 100%` 的 {@link RowBetween}。
 *
 * `AutoRow` / `RowFixed` 使用原生 `gap`（由 {@link Row} 处理），不再用负 margin + 子项 margin 模拟间距。
 */
/** @deprecated Please use `Flex` from `ui/src` going forward */
const Row = styled(Box)<{
  width?: string
  align?: string
  justify?: string
  padding?: string
  border?: string
  borderRadius?: string
  gap?: Gap | string
}>`
  ${({ width }) => width !== undefined && css`width: ${width};`}
  display: flex;
  align-items: ${({ align }) => align ?? 'center'};
  justify-content: ${({ justify }) => justify ?? 'flex-start'};
  padding: ${({ padding }) => padding ?? '0'};
  border: ${({ border }) => border};
  border-radius: ${({ borderRadius }) => borderRadius};
  gap: ${({ gap, theme }) => gap && (theme?.grids?.[gap as Gap] || gap)};
`

/** @deprecated Please use `Flex` from `ui/src` going forward */
export const RowBetween = styled(Row)`
  justify-content: space-between;
  width: ${({ width }) => width ?? '100%'};
`

/** @deprecated Please use `Flex` from `ui/src` going forward */
export const AutoRow = styled(Row)<{ gap?: Gap | string; justify?: string }>`
  flex-wrap: wrap;
  justify-content: ${({ justify }) => justify ?? 'flex-start'};
`

/** @deprecated Please use `Flex` from `ui/src` going forward */
export const RowFixed = styled(Row)<{ gap?: Gap | string; justify?: string }>`
  position: relative;
  width: fit-content;
  justify-content: ${({ justify }) => justify ?? 'flex-start'};
`

export default Row
