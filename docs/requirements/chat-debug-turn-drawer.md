# 施工合同：Chat 侧边 Turn 级 Debug 抽屉（一套引擎，两个视口）

> 状态：已完成施工快照（冻结）
> 生命周期：已完成施工快照（冻结）  
> 关联前序合同：[debug-unified-trace-observability-v1.md](./debug-unified-trace-observability-v1.md)

## 1. Why（第一性原理）

调试人格化 AI 伙伴 + Agent 的核心闭环是「发一句 → 看回答 → 立刻看输入/决策/后台副作用 → 再验证」。
此前 Chat 右侧挂载的老旧 `ConversationDebugAside` 是全局 Debug 2.0 之前遗留的平铺 HTTP 列表，存在五类结构性缺陷：
1. **入口作用域错位**：把会话级调试面板挂在单条 AI 消息底部，点开却展示整个会话 19 条记录且不定位。
2. **抽象层级错位**：平铺底层 HTTP 调用，而不是按人脑心智单位「一轮对话（Turn）」聚合主回复、工具链与后台副作用（画像 / 对话共鸣 / 人格反思）。
3. **排序反直觉**：最旧记录在顶，最新一轮被压在底部。
4. **只见元数据不见真相**：展开后仅展示字段摘要，缺少完整对话正文/工具/提示词查看，逼迫用户复制 JSON。
5. **缺少隐性反常提示**：只标红 `status === 'error'`，对上下文输入暴涨（如单句「你好」喂入 132.9k tokens）或单轮多次后台调用等隐性失真毫无预警。

## 2. What（完整边界与明确不做）

### 本次完整交付范围
1. **一套底座，两个视口（零重复建设）**：
   - 在 `src/components/debug/unified-trace-timeline.ts` 新增纯函数 `detectTurnAnomalies`（识别报错、高上下文输入 `>= 80k tokens`、低缓存命中率、单轮高后台调用等隐性反常），同时服务全局 Debug 与 Chat 侧边抽屉。
   - 升级 `src/components/chat/ConversationDebugAside.tsx` 消费 `buildUnifiedTraceTimeline`（按当前 `sessionId` 过滤，按 Turn **倒序最新置顶**），统一使用 `formatLLMCallerLabel` 全中文标签与 `tabular-nums` 无衬线数字。
   - 每轮 Turn 卡片直接呈现：轮次号与时间、主回复耗时/Token/缓存命中、反常告警胶囊（错误红标 / 高上下文黄标）、主步骤列表与本轮关联后台副作用芯片（画像 / 对话共鸣 / 反思）。
   - 点击任意主步骤或后台副作用，**原地复用 `LLMCallDetailView`** 展示完整请求/回复/工具/提示词/JSON，并保留一键跳转全局 Debug 调用链并定位到该条调用。
2. **入口与布局收口**：
   - 移除单条 AI 消息底部的「查看调用」按钮。
   - 在 Chat 右上角「打开工作区」按钮左侧新增开发者模式专属「对话调用链（`ListTree`）」开关图标（复用 Foundation `IconButton` + `Tooltip`）。
   - 与右侧工作区（`ChatRightDock`）**互斥展开**：打开侧边 Debug 时自动收起右侧工作区；打开文件预览或工作区时自动关闭侧边 Debug，避免双开挤扁 Chat。
3. **全局 Debug 同步增强**：
   - `DevPanel` 支持 `initialCallId` 透传，从 Chat 侧边抽屉点击「全页查看」可直接落到全局「调用链」并聚焦对应调用记录。

### 明确不做
- 不重构全局 Debug 左侧 4 组 12 项导航结构。
- 不新增独立数据库表或后台采集协议（完全复用现有 `llmLogsQuery` / `llmLogGet` / `traces` / `historyQuery` 事实源）。
- 不修改非开发者模式下的普通用户 Chat 界面。

## 3. 必测点与验收标准
- 单元测试：覆盖 `detectTurnAnomalies`（高上下文输入告警、报错标记、正常轮次零误报）与 `ConversationDebugAside` 按 Turn 倒序分组逻辑。
- 类型与门禁：`npx tsc --noEmit --pretty false` 退出码 0；`npm run arch:check` 通过；本次修改文件在 `foundation-enforcement-gate.test.ts` 中零违规。
- 交互验收：开发者模式下右上角开关可一键切换侧边 Turn 抽屉；与右侧工作区互斥；点击任意步骤原地展开 `LLMCallDetailView`；中文标签完整且无文字裁切。
