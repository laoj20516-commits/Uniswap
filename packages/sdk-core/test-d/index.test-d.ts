import { expectType } from 'tsd'

// 与 package.json `types`（dist/index.d.ts）对齐，从包入口校验公开类型
import { Currency, Token, Percent, Price, Fraction } from '..'

expectType<Currency>({} as Currency)
expectType<Token>({} as Token)
expectType<Percent>({} as Percent)
expectType<Price<Currency, Currency>>({} as Price<Currency, Currency>)
expectType<Fraction>({} as Fraction)
