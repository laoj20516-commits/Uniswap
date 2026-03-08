# WEB-3839: 将 Token Lists 从 Redux 迁移出去

## 一、当前架构总览

### 1. 后端 (backend)

| 文件 | 职责 |
| `backend/src/services/listsStore.ts` | 从 `backend/src/web/tokenlist.json` 读取 TokenList，提供 `getList('default')` |
| `backend/src/routes/lists.ts` | 暴露 `GET /api/lists/default`，返回 TokenList JSON |
| `constants/lists.ts` | 前端配置：当有 `BACKEND_BASE_URL` 时，列表 URL = `/api/lists/default`，否则 `/web/tokenlist.json` |

### 2. 前端 Redux 链路

constants/lists.ts (DEFAULT_INACTIVE_LIST_URLS)
        ↓
state/lists/reducer.ts (ListsState: byUrl, lastInitializedDefaultListOfLists)
        ↓
state/lists/actions.ts (fetchTokenList async, addList, removeList, acceptListUpdate)
        ↓
state/lists/hooks.ts (useAllLists → state.lists.byUrl)
        ↓
state/lists/updater.ts (ListsUpdater)
        ├── useFetchListCallback → dispatch(fetchTokenList)
        ├── useAllLists → 读取 Redux
        ├── useInterval 每 10 分钟拉取
        └── useEffect 自动 acceptListUpdate 版本升级

### 3. 数据流

1. **拉取**：`useFetchListCallback` 调用 `getTokenList(url)` (lib/hooks/useTokenList/fetchTokenList.ts)，直接 `fetch(url)`
2. **存储**：结果 dispatch 到 Redux `fetchTokenList.fulfilled`，写入 `state.lists.byUrl[url]`
3. **持久化**：`lists` 在 `interfacePersistedStateList` 中，redux-persist 写入 IndexedDB
4. **消费**：`useAllLists()` 被 ListsUpdater 使用；其他消费者需进一步 grep 确认

### 4. 关键类型

```ts
// state/lists/types.ts
interface ListsState {
  byUrl: {
    [url: string]: {
      current: TokenList | null      // 当前生效的列表
      pendingUpdate: TokenList | null // 有待确认的版本升级
      loadingRequestId: string | null
      error: string | null
    }
  }
  lastInitializedDefaultListOfLists?: string[]
}
```

---

## 二、迁移方案

### 推荐：TanStack Query (React Query)

原因：

- 自带缓存、后台重拉、stale-while-revalidate
- 支持持久化 (persistQueryClient)
- 与 Redux 解耦，减少 store 体积
- 类型友好，易于维护

### 实现步骤

#### Phase 1: 新增 Query 层（与 Redux 并存）

1. **创建 lists API**
   - 文件：`apps/web/src/state/lists/api.ts`
   - 封装 `fetchTokenList(url)`，返回 `Promise<TokenList>`

2. **创建 Query hooks**
   - 文件：`apps/web/src/state/lists/queryHooks.ts`
   - `useTokenListQuery(url)`：单个 URL 的 useQuery
   - `useDefaultTokenListQuery()`：对 DEFAULT_INACTIVE_LIST_URLS[0] 的包装
   - 配置：staleTime 5min，refetchInterval 10min，与现有 ListsUpdater 行为对齐

3. **处理版本升级 (pendingUpdate)**
   - 可选：在 Query 层不实现 pending 确认，直接替换（简化逻辑）
   - 或：自定义 cache 逻辑，在 onSuccess 中比对 version，决定是否直接更新或标记 pending

#### Phase 2: 替换消费者

1. **找出所有 lists 消费者**
   - `useAllLists` 的调用处
   - 直接读 `state.lists` 的 selector
   - `useFetchListCallback` 的调用处（仅 ListsUpdater）

2. **逐个替换为 Query hooks**
   - ListsUpdater：改为使用 `useDefaultTokenListQuery()`，移除对 useAllLists / useFetchListCallback 的依赖
   - 其他消费者：改为 `useTokenListQuery(url)` 或衍生 hook

3. **持久化**
   - 使用 `@tanstack/react-query-persist-client` + `createSyncStoragePersister` (localStorage/IndexedDB)
   - 或保持简化：不持久化，每次进入页面重新拉取（列表体积小，可接受）

#### Phase 3: 移除 Redux lists

1. **从 webReducer 移除 lists**
   - `state/webReducer.ts`：删除 lists reducer
   - `interfacePersistedStateList`：删除 `'lists'`
   - `state/index.ts`：确认无其他引用

2. **删除旧文件**
   - `state/lists/reducer.ts`
   - `state/lists/actions.ts`
   - `state/lists/updater.ts`（逻辑已迁移到 Query）
   - `state/lists/hooks.ts`（替换为 queryHooks）
   - 保留 `state/lists/types.ts` 中仍需的类型

3. **migration 9**
   - `state/migrations/9.ts` 中 lists 相关逻辑可删除或改为 no-op
   - 新增 migration 清理旧 persist 中的 lists（可选）

4. **index.tsx**
    - 从 Updaters 中移除 `<ListsUpdater />`

---

## 三、备选方案

### 方案 B：Jotai + atomWithStorage

- 用 `atomWithStorage` 存 TokenList
- 用普通 `atom` + `useEffect` 做定时拉取
- 实现简单，但缓存、重试、版本管理需手写

### 方案 C：SWR

- `useSWR(url, fetcher, { refreshInterval: 600000 })`
- 比 React Query 轻量，但持久化需额外配置

---

## 四、需要确认的消费者

运行以下命令定位所有 lists 相关引用：

```bash
rg "useAllLists|useFetchListCallback|state\.lists|lists\.byUrl" apps/web packages/uniswap --type-add 'web:*.{ts,tsx}' -t web
```

以及检查 `hooks/useTokenList`、`hooks/useToken`、Token 选择器相关实现，确保迁移后 token 数据源正确。

---

## 五、测试要点

- [ ] 配置 `REACT_APP_BACKEND_BASE_URL` 时，列表从 `/api/lists/default` 拉取
- [ ] 未配置时，从 `/web/tokenlist.json` 拉取
- [ ] Swap / Token 选择器能正确展示列表内代币
- [ ] 刷新页面后列表能恢复（若使用持久化）
- [ ] 版本升级时行为符合预期（直接更新或保留 pending 逻辑）
