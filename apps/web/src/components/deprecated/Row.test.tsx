/**
 * WEB-1983：样式断言走 `jest-styled-components` 的 `toHaveStyleRule`（全局见 `setupTests.core.ts` 的
 * `import 'jest-styled-components'`），直接匹配 styled-components 注入的规则，不依赖 jsdom 的
 * `getComputedStyle` 对样式表的完整计算。
 */
import '@testing-library/jest-dom'
import 'jest-styled-components'
import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import Row, { AutoRow, RowBetween, RowFixed } from 'components/deprecated/Row'
import { ThemeProvider } from 'lib/styled-components'
import { getTheme } from 'theme'

function WithTheme({ children }: { children: ReactNode }) {
  return <ThemeProvider theme={getTheme(false)}>{children}</ThemeProvider>
}

describe('deprecated Row (WEB-1983)', () => {
  it('should not apply default width 100% on base Row', () => {
    render(
      <WithTheme>
        <Row data-testid="plain">
          <span>x</span>
        </Row>
      </WithTheme>,
    )
    const el = screen.getByTestId('plain')
    expect(el.style.width).toBe('')
    expect(el).not.toHaveStyleRule('width', '100%')
  })

  it('should apply explicit width on Row', () => {
    render(
      <WithTheme>
        <Row width="50%" data-testid="sized">
          <span>x</span>
        </Row>
      </WithTheme>,
    )
    expect(screen.getByTestId('sized')).toHaveStyleRule('width', '50%')
  })

  it('should default RowBetween to full width and space-between', () => {
    render(
      <WithTheme>
        <RowBetween data-testid="between">
          <span>l</span>
          <span>r</span>
        </RowBetween>
      </WithTheme>,
    )
    const el = screen.getByTestId('between')
    expect(el).toHaveStyleRule('width', '100%')
    expect(el).toHaveStyleRule('justify-content', 'space-between')
  })

  it('should set RowFixed width to fit-content', () => {
    render(
      <WithTheme>
        <RowFixed data-testid="fixed">
          <span>x</span>
        </RowFixed>
      </WithTheme>,
    )
    expect(screen.getByTestId('fixed')).toHaveStyleRule('width', 'fit-content')
  })

  it('should set flex-wrap on AutoRow and resolve literal gap', () => {
    render(
      <WithTheme>
        <AutoRow gap="4px" data-testid="auto">
          <span>a</span>
          <span>b</span>
        </AutoRow>
      </WithTheme>,
    )
    const el = screen.getByTestId('auto')
    expect(el).toHaveStyleRule('flex-wrap', 'wrap')
    expect(el).toHaveStyleRule('gap', '4px')
  })
})
