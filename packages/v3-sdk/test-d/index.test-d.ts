import { expectType } from 'tsd'

// 与 package.json `types`（dist/index.d.ts）对齐，从包入口校验公开类型
import { Pool, Route, Trade } from '..'

expectType<Pool>({} as Pool)
expectType<Route<any, any>>({} as Route<any, any>)
expectType<Trade<any, any, any>>({} as Trade<any, any, any>)
