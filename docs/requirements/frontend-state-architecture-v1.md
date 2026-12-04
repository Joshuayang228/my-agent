# 施工合同：前端状态解耦与 App.tsx 架构治理（v1）

> 状态：已完成施工快照（冻结）  
> 生命周期：已完成施工快照（冻结）  
> 创建日期：2026-12-04  
> 完成日期：2026-12-04  
> 关联文档：[docs/architecture.md](../architecture.md)、[docs/quality.md](../quality.md)、[agent-skills/frontend-guidelines.md](../../agent-skills/frontend-guidelines.md)

---

## 1. Why（第一性原理与核心痛点）

当前后端已完成 Agent Host / Application / Domain 架构收敛并由 `npm run arch:check` 守护，但前端根组件 `src/App.tsx` 仍持续膨胀（已达 **3,097 行、87 处 `useState`、22 处 `useEffect`、74 处 `electronAPI` 调用**），形成典型的「上帝组件（God Component）」：

1. **流式吐字拖累整页重渲染**：对话消息、流式片段、工具状态、思考过程全挂在 `App.tsx` 根节点，AI 每吐一个 token 都会触发整个应用外壳重算。
2. **流式状态与并发竞态脆弱**：`handleEvent`（L1211–1382）与 `sendMessage`（L1383–1546）共 330+ 行，依赖多个散装布尔值与 Ref 协同处理流式、排队消息、手动取消、切会话与权限确认，缺少可独立单测的纯状态机。
3. **会话生命周期清理重复易漏**：`createNewSession` / `switchSession` / `deleteSession`（L855–950）三处各自手写状态重置，新增一个聊天态极易遗漏并导致跨会话残影。
4. **跨领域 IPC 订阅高度耦合**：启动水合与 10 余个 `companion:*` / `updater:*` 全局监听全部堆在 `App.tsx` 的单个 `useEffect` 中（L643–853），极易引入闭包过期（Stale Closure，如 2026-12-03 实测抓出的换角不刷头像与主动消息不刷对话）。
5. **缺少前端架构门禁**：当前前端仅有 Foundation UI 门禁，尚无限制 `App.tsx` 体积与阻止业务状态/IPC 回流的自动化架构守卫。

趁开发期尚未承载线上用户包袱，一次性把前端状态所有权与依赖边界立稳，成本最低、长期收益最高。

---

## 2. What（3 个独立可验收批次与明确不做）

### 核心设计原则
- **不动现有 `src/components/*` 目录骨架**：避免因纯路径搬家引发 134 项资产注册表与 50+ Playwright E2E 大面积无效扰动。
- **不造「上帝 Store」**：弹窗、Hover、草稿输入等纯局部 UI 态保留在各自组件的 `useState`；仅将跨组件/跨生命周期的领域状态按边界收进轻量分领域 `zustand` Store 与纯编排服务。
- **每批独立可交付、零半成品**：每批完成即通过 `npm run typecheck`、定向 + 回归单测、`npm run arch:check` 与 `npm run build`。

---

### Batch 1：引入 `zustand` + 抽离 Chat 回合流式状态机与 `sendMessage` 编排服务
1. **引入轻量 `zustand`**（唯一新增前端状态依赖）。
2. **新建 `src/stores/chat-turn-store.ts`**（Chat 回合状态机 + 纯 reducer）：
   - 集中管理按 `sessionId` 隔离的回合状态：`messages`、`streamingSessionId`、`bgStreamingSessionId`、`activeTools`、`toolCollapse`、`reasoning`、`usage`、`pendingConfirm`、`queuedMessages`、`contextNotice`、`goalState` 等；
   - 提供**纯函数** `reduceAgentStreamEvent(state, event)`（完整替代 `App.tsx` L1211–1382 的内联 `handleEvent`），明确流式回合状态迁移（`idle → streaming → waiting_confirm / done / aborted / error`）；
   - 提供唯一统一重置原语 `resetChatTurnState()`，消灭多处复制粘贴清理。
3. **新建 `src/services/chat-send-service.ts`**（`sendMessage` + 附件准备编排服务）：
   - 承载 Slash Command 分流、排队入队、懒创建会话、附件（图片/办公文档/纯文本）读取、乐观更新、流式事件监听与权限确认生命周期；
   - 依赖注入 IPC 能力，支持纯 Node 单测，不直接耦合 `App.tsx` 闭包。
4. **配套自动化验证**：
   - 新增 `__tests__/unit/chat-turn-state-machine.test.ts`（含 `fast-check` 乱序流式事件轰炸：随机组合 `text_delta / reasoning / tool_start / tool_end / confirm / switch_session / abort / done / error`，断言永不卡死在 `isStreaming: true`、永不串会话写入、永不残留思考/工具态）。

---

### Batch 2：抽离 Session 生命周期 Store + Companion 全局状态与 IPC 事件桥
1. **新建 `src/stores/session-store.ts`**：
   - 集中管理 `sessions`、`activeSessionId`、`pinnedIds`、`sessionFilter`、`renamingId` 等会话目录状态；
   - 统一封装 `loadSessions`、`createNewSession`、`switchSession`、`deleteSession`、`togglePin`、`regenerateTitle`，切换/新建/删除会话时统一调用 `chat-turn-store.resetChatTurnState()`，根治跨会话状态残影。
2. **新建 `src/stores/companion-store.ts` + `src/services/companion-ipc-bridge.ts`**：
   - 集中管理 `activeRoleId`、`currentPersonaName`、`companionBlurb`、`companionAvatar`、`companionBanner`、`companionStatusSummary`、`companionStatusMetrics`、`companionFirstContact`、`protagonistNames`、`protagonistList`、`roleAvatars`、`roleBanners`、`unreadMomentsCount`；
   - 独立封装启动水合（`hydrateCompanionState`）与全部 10+ 条 `window.electronAPI.companion.on*` 全局监听订阅（`mountCompanionIpcBridge`），通过 Store `getState()` 读取最新 `activeRoleId` / `activeSessionId`，从机制上永久消灭闭包过期（Stale Closure）。
3. **配套自动化验证**：
   - 新增 `__tests__/unit/frontend-stores-lifecycle.test.ts`，覆盖会话切换/删除零残影、切角后实时头像/封面更新与当前会话主动问候刷新。

---

### Batch 3：`App.tsx` 瘦身与前端架构门禁固化
1. **`App.tsx` 移除领域业务状态、流式 reducer 与全局 IPC 订阅**：
   - 将全部 Chat 回合状态与流式 reducer 迁入 `src/stores/chat-turn-store.ts`，将 `sendMessage` / 附件准备迁入 `src/services/chat-send-service.ts`，将会话生命周期迁入 `src/stores/session-store.ts`，将伙伴全局状态与 10+ 条 `companion.on*` 监听迁入 `src/stores/companion-store.ts` 与 `src/services/companion-ipc-bridge.ts`；
   - 实际收口指标：`src/App.tsx` 从 **3,097 行 → 2,636 行**（-461 行）、`useState` 从 **87 → 58**（-29 处）、`electronAPI` 直接引用从 **74 → 49**（-25 处）、内联流式 reducer 与 `companion.on*` 全局订阅清零；剩余行数主要为顶层 JSX 布局与局部 UI 弹窗态（遵循 v1 不强搬 `src/components/*` 的边界约束）。
2. **补齐前端架构门禁（纳入 `npm run arch:check`）**：
   - 在 `__tests__/unit/architecture-boundaries.test.ts` 固化：
     - `src/App.tsx` 硬棘轮上限（`<= 2,700` 行、`electronAPI` 直接引用 `<= 52` 处）、禁止出现 `electronAPI.companion.on[A-Z]` 直连订阅与内联 `applyReasoningEvent` / `applyContentEvent` / `applyToolEvent` 调用；
     - `src/stores/*` 与 `src/services/*` 禁止反向 import `src/App.tsx` 或页面级 UI 组件；
     - 保持 `ipc-contract-integrity`、`foundation-enforcement-gate`、`ui-concurrency-and-layout-sweep` 全绿。

---

### 明确不做（Scope Boundaries）
- **不做全仓目录大搬家**：不把现有 `src/components/*` 重命名或迁移到 `src/features/*`，保护 134 项资产注册表与 50+ Playwright E2E 稳定性。
- **不改动任何产品视觉样式、交互布局或 IPC 频道协议**：本合同是纯内部架构解耦，用户侧体验只允许更流畅（减少整页重渲染）与更稳（消灭竞态/残影），不得改变现有功能与外观。
- **不顺手重构 `UnifiedEvalWorkbench.tsx` 或 `SettingsPanel.tsx`**：这两个面板各自独立且边界清晰，不混入本合同扩大爆炸半径（需要时另立小任务）。

---

## 3. 必测点与总验收标准

- **类型与构建**：`npm run typecheck`（双端 0 错）与 `npm run build`（前端 + Electron 主进程 + Preload）全绿。
- **属性测试与单测**：新增 `chat-turn-state-machine.test.ts`（含 `fast-check` 模糊轰炸）与 `frontend-stores-lifecycle.test.ts` 全绿；全仓 `vitest run` 0 失败。
- **架构与资产门禁**：`npm run arch:check`、`npm run assets:check`、`npm run docs:validate`、`npx eslint src`（修改文件 0 新告警）全绿。
- **浏览器 E2E 回归**：`npx playwright test --project=ui __tests__/e2e/ui-concurrency-and-layout-sweep.test.ts` 与核心 `chat` UI E2E 全绿。
