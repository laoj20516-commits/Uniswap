import { expectType } from 'tsd';

// 测试核心类型导出
import { Currency, Token, Percent, Price, Fraction } from './src';

// 测试类型定义
expectType<Currency>({} as Currency);
expectType<Token>({} as Token);
expectType<Percent>({} as Percent);
expectType<Price<Currency, Currency>>({} as Price<Currency, Currency>);
expectType<Fraction>({} as Fraction); 