import { expectType } from 'tsd';

// 测试 V2 SDK 类型导出
import { Pair, Route, Trade } from './src';

expectType<Pair>({} as Pair);
expectType<Route<any, any>>({} as Route<any, any>);
expectType<Trade<any, any, any>>({} as Trade<any, any, any>); 