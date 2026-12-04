# My Agent 执行权限单源化与子 Agent 隔离治理施工合同 v1

> 状态：已完成施工快照（冻结）
> 生命周期：已完成施工快照（冻结）
> 范围：主进程 `electron/main/agent/`、`electron/main/sandbox/`、`electron/main/tools/` 与 `src/shared/types.ts`（`ToolContext`）。不碰前端 `src/App.tsx` 与 UI 组件，不碰人物世界业务，不替换数据库引擎。

## 1. 需求背景

2026-12-04 后端安全与架构源码审计发现 4 项 P0 执行边界缺陷，导致已建立的权限模型在关键运行路径上出现 Fail-Open 与事实源分裂：

1. **审批缺口（Fail-Open）**：`agent/loop.ts` 中 `if (needsConfirm && confirmTool)` 在无审批处理器时（例如 `runSubAgent` / `continueSubAgent` 均未传入 `confirmTool`）未拒绝执行，而是跳过审批直接进入工具执行队列。
2. **只读子 Agent 过滤过松**：`agent/subagent.ts` 的 `buildChildRegistry` 在 `effectiveReadOnly` 时仅过滤 `!t.metadata.isDestructive`，未强制 `t.metadata.isReadOnly === true`，导致非破坏性写入工具（记忆/状态写入等）可逃逸进只读子 Agent；且工具执行期未按动态元数据复验只读边界。
3. **子 Agent 续跑缺归属与权限重验**：`agent/subagent-registry.ts` 的 `continueSubAgent(agentId, message, signal)` 不接收调用方 `ToolContext` / `sessionId`，未校验调用会话是否为子 Agent 创建者，也未按父会话当前收紧后的执行模式重新收敛。
4. **权限双事实源**：Agent Loop 按会话级 `effectiveExecutionMode` 判权，但 `tools/registry.ts` 与 `tools/builtins/`（8 个内置文件/命令/生图工具）执行时调用 `loadEffectiveSandbox()` 直接读取全局 `settings.executionMode`。当子 Agent 或降级会话权限收紧、而全局配置为 `full-access` 时，底层工具按更宽松的全局权限执行。

## 2. 功能目标与不变量

- **不变量 I1（审批 Fail-Closed）**：任意需要审批（`needsConfirm === true`）的工具调用，若当前 Loop 未提供 `confirmTool`，必须立即拒绝（返回 `isError: true`、记入 `skippedCallIds`、推进拒绝计数并产生 `tool_end`），严禁静默放行。
- **不变量 I2（严格只读语义）**：当 `effectiveReadOnly === true` 时，`buildChildRegistry` 必须仅保留 `t.metadata.isReadOnly === true` 的工具；且当 `ToolContext.readOnly === true` 时，Agent Loop 在执行期须结合 `resolveEffectiveMetadata` 再次校验，拒绝任何动态判定为非只读的调用。
- **不变量 I3（续跑归属与只降不升）**：`continueSubAgent` 必须要求调用方上下文校验 `callerSessionId === inst.sessionId`（无归属或跨会话一律拒绝），并将本次运行模式与父会话当前 `executionMode` 取更严格交集（只降不升），同时刷新 `toolContext` 的 `signal` / `parentSpanId` / `executionMode` / `sandboxMode`。
- **不变量 I4（单源执行权限贯穿）**：`ToolContext` 承载 `executionMode`、`sandboxMode`、`readOnly`；Agent Loop 每次调用工具前统一装配本次有效 `executionMode` 与 `sandboxMode`（`resolveEffectiveSandbox(effectiveExecutionMode)`）；`resolveToolSandboxMode(ctx)` 作为工具层与 `ToolRegistry` 唯一沙箱来源（有 `ctx.sandboxMode` 用之，其次 `resolveEffectiveSandbox(ctx.executionMode)`，仅在脱离 Loop 的独立调用且无 `ctx` 时回退全局 Settings）。

## 3. 技术方案与边界

### 拟改文件

- `src/shared/types.ts`：`ToolContext` 补充只读透传字段 `sandboxMode?: 'read-only' | 'workspace-write' | 'full-access'` 与 `readOnly?: boolean`。
- `electron/main/sandbox/effective-sandbox.ts`：新增 `resolveToolSandboxMode(ctx?)` 统一解析函数（优先 `ctx.sandboxMode` → `ctx.executionMode` → 全局 Settings 回退）。
- `electron/main/agent/loop.ts`：
  - `needsConfirm && !confirmTool` 走 Fail-Closed 拒绝分支；
  - 若 `options.toolContext?.readOnly === true` 且 `!effectiveToolMetadata?.isReadOnly`，直接拒绝；
  - 调用工具前统一将当前 `effectiveExecutionMode` 与 `resolveEffectiveSandbox(effectiveExecutionMode)` 注入 `scopedToolContext`（含 `deny-and-continue` 降级后实时同步）。
- `electron/main/agent/subagent.ts`：`buildChildRegistry` 在 `effectiveReadOnly` 时改为 `t.metadata.isReadOnly === true`；向子 Loop 透传 `readOnly: effectiveReadOnly`、`executionMode`、`sandboxMode`。
- `electron/main/agent/subagent-registry.ts` & `electron/main/tools/subagent-executor.ts` & `electron/main/tools/builtins/continue-task.ts`：`continueSubAgent` 接收调用方 `callerContext`（含 `sessionId`、`executionMode`、`parentSpanId`），强校验归属并按只降不升原则重新收敛权限。
- `electron/main/tools/registry.ts` 与 `electron/main/tools/builtins/{apply-patch,code-search,file-delete,file-edit,file-read,file-write,image-generate,shell-exec}.ts`：全部改用 `resolveToolSandboxMode(ctx)`，消灭绕过 `ToolContext` 读全局 Settings 的调用。
- `.ast-grep/rules/no-global-sandbox-in-tools.yml`：新增 `error` 级 AST 门禁，禁止 `electron/main/tools/` 直接调用无参数的 `loadEffectiveSandbox()`。

### 明确不做

- 不改前端 `src/App.tsx` 与 UI 组件。
- 不改 `electron/main/ipc/terminal.ts`（交互式终端属于用户手动操作，不在 Agent Loop 内）。
- 不在本合同内合并 P1 工具错误协议全面改造、Runtime 去业务耦合或 SQLite 迁移（另立后续批次）。

## 4. 验收标准

1. **反例测试先红后绿**：新增 `__tests__/unit/agent-permission-isolation.test.ts`，覆盖全部 4 项 P0 漏洞的反例场景（含降级后 `sandboxMode` 同步与跨会话 `continueSubAgent` 越权）。
2. **静态门禁防复发**：`npm run audit:ast` 新增 `no-global-sandbox-in-tools`（`error` 级）0 报错通过。
3. **全量回归**：`audit:fuzz`、`audit:ast`、`arch:check`、`assets:check`、`docs:validate`、`npx tsc --noEmit`、`npx tsc -p tsconfig.node.json --noEmit` 与相关单元测试全绿。
