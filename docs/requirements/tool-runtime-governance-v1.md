# My Agent Tool Runtime 治理施工合同 v1

> 状态：已完成施工快照（冻结）
> 生命周期：已完成施工快照（冻结）
> 范围：主进程 `electron/main/tools/`、`electron/main/utils/restricted-fetch.ts`、`src/shared/types.ts`（`ToolOutput` / `ToolErrorCode`）与对应单元测试。不碰前端 `src/`，不改数据库引擎，不改 `agent/runtime.ts` 业务耦合（留作 P1b）。

## 1. 需求背景

2026-12-04 后端架构审查指出两项 P1 Tool Runtime 边界缺陷：

1. **工具成功/失败语义不统一**：`ToolRegistry.rawExecute` 将工具返回的普通字符串直接包装为 `{ content: output }`（`isError` 未设置），而多数内置工具在参数非法、沙箱拦截或磁盘/网络失败时返回裸字符串（如 `'写入文件失败...'`、`'[SANDBOX BLOCKED]...'`、`'错误：...'`），导致 Agent Loop、Debug Trace 与 Eval 统计将失败工具误计为成功。
2. **网络安全边界分裂且缺少取消透传**：`tools/builtins/url-fetch.ts` 在 DNS 校验后仍调用普通 `fetch()`（存在 DNS rebinding TOCTOU 窗口），且自建超时 `AbortController` 未消费 `ToolContext.signal`，与基础设施层更严格的 `utils/restricted-fetch.ts`（DNS 固定 IP 连接、响应上限、重定向拒绝、取消控制）形成两套实现。

## 2. 功能目标与不变量

- **不变量 T1（统一结构化结果与错误码）**：`ToolOutput` / `ToolResult` 新增 `errorCode?: ToolErrorCode`（`invalid_args` / `permission_denied` / `sandbox_blocked` / `execution_failed` / `timeout` / `cancelled` / `unknown_outcome`）；提供 `electron/main/tools/result.ts`（`toolOk` / `toolError` / `normalizeToolOutput`）。
- **不变量 T2（全覆盖防漏报）**：`ToolRegistry.rawExecute` 与权限/参数/超时/取消拦截路径统一产出结构化 `isError` 与 `errorCode`；所有工具（内置、MCP、Capability、子 Agent）的失败返回不再被伪装为成功。
- **不变量 T3（网络安全单一事实源）**：`utils/restricted-fetch.ts` 支持受控 `allowPlainHttp?: boolean`（默认 `false` 保持既有调用方仅 HTTPS），`tools/builtins/url-fetch.ts` 彻底移除裸 `fetch()`，统一走 `createRestrictedFetch(..., { allowLocalOrigin: false, allowPlainHttp: true, maxBytes, timeoutMs })` 固定 DNS 连接 IP，并消费 `ToolContext.signal` 实时响应取消。

## 3. 拟改文件

- `src/shared/types.ts`：定义 `ToolErrorCode` 并扩展 `ToolOutput`。
- `electron/main/tools/result.ts`（新增）：`toolOk`、`toolError` 与 `normalizeToolOutput`。
- `electron/main/tools/registry.ts`：统一接入 `normalizeToolOutput` 并为取消、超时、权限拒绝、参数解析失败附加精确 `errorCode`。
- `electron/main/utils/restricted-fetch.ts`：为 `RestrictedFetchOptions` / `resolveRestrictedTarget` 增加 `allowPlainHttp?: boolean`（默认 `false`）及可注入 `lookupFn` 支持测试。
- `electron/main/tools/builtins/url-fetch.ts`：迁移至 `createRestrictedFetch`，透传 `ctx?.signal`，返回结构化 `toolError`。
- `electron/main/tools/builtins/file-write.ts`：关键写入工具直接返回结构化 `toolError`（区分 `invalid_args` / `sandbox_blocked` / `execution_failed`）。
- `__tests__/unit/tool-runtime-governance.test.ts`（新增）：覆盖全部 `ToolErrorCode` 分类、裸字符串失败归一化、`url_fetch` 经 `restricted-fetch` 固定连接与取消信号中断、`allowPlainHttp` 默认关闭边界。

## 4. 验收标准

1. `tool-runtime-governance.test.ts` 全绿通过。
2. 既有全部工具/安全/MCP/Eval 单元测试无回归。
3. 双进程 `tsc --noEmit`、`npm run build`、`audit:ast`、`audit:fuzz`、`arch:check`、`assets:check`、`docs:validate` 全绿。
