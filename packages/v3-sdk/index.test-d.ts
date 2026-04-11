import { expectType } from 'tsd';

// 测试 V3 SDK 类型导出
import { Pool, Route, Trade } from './src';

expectType<Pool>({} as Pool);
expectType<Route<any, any>>({} as Route<any, any>);
expectType<Trade<any, any, any>>({} as Trade<any, any, any>); 