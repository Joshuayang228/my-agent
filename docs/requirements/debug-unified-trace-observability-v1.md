# 施工合同：统一「调用链」可观测性、底层断链收口与信息层级重构

> 生命周期：已完成施工快照（冻结）

- **状态**：已完成（生命周期：已完成施工快照（冻结） · 2026-11-27 桌面实际运行验收通过）
- **依据**：`AGENTS.md`（Debug / Playground 边界、UI 中文规范）、`docs/modules/agent-runtime.md`、2026-11-27 全量埋点盘点与成熟开源框架对照（Langfuse / Arize Phoenix / Comet Opik）

---

## 1. Why（问题与目标）

基于全量 Span/LLM 埋点盘点及真实桌面运行截图审查，当前统一「调用链」存在 4 个系统性问题：

1. **详情头信息混排与内存/历史布局分裂**：选中某一步（如「对话共鸣」）时，标题以模型名 `deepseek-flash` 盖过业务动作名；输入/输出 Token、耗时、TTFT 与 `tok/s` 挤在副标题长句里折行；36 位会话 UUID 占满一整行；且「本次运行内存快照」缺少 4 列 KPI 卡片，「历史元数据」却有，造成同一个详情组件两套布局。
2. **瀑布流条件分裂且缺少类型语义**：当前仅在 `steps.length >= 2` 时切换为瀑布流，占日常 80% 的单轮主对话退化为横排标签；同名子步骤（如 4 条「生活事件发布」）无法区分彼此，灰条也没有 Span 类型着色和首字等待（TTFT）与流式生成两段区分。
3. **左侧时间线看不出同会话多轮对话**：同属于一个 `sessionId` 的多轮 `主对话` 在左侧平铺展示，缺少轮次序号（`第 N 轮`）、相邻会话成串视觉容器与独立会话筛选（当前借用文本搜索框塞 UUID）。
4. **底层存在两处真实断链与双芯片重复**：
   - `生活事件发布`（`moments.ts`）调用 `moment-polish` 等子模型时未传入 `parentSpanId`，且 `llm/index.ts` 的 `toTraceCaller` 把 `moment-polish`、`day-script`、`catchup-summary` 误映射成 `memory`，导致在 `生活推进` 外部漂出多条孤立的「模型调用 · 记忆处理」。
   - `taskQueue` 创建外层 `bg:profile-extract` 等后台 Span 时未向任务体传递 `parentSpanId`，导致同一后台动作在「异步后台」中拆成 `后台 · 提取用户画像` 和 `模型请求 · 用户画像` 两颗重复芯片。

**目标**：在不修改 SQLite 表结构、不引入新的一级页面或重型 DAG 画布、不改动 `llm_debug_logs` 不落盘正文安全边界的前提下，先补齐后端两处上下文断链，再将「调用链」工作台重构为符合 `Session → Trace → Span` 三层模型与 `P0 / P1 / P2` 阅读优先级的一体化可观测工作台。

---

## 2. 全量盘点与下游用途（事实基线）

### 2.1 四大业务域与六种执行形态

| 业务域 | 执行形态 | 典型链路结构 | 是否有 `sessionId` | 噪音与优先级特征 |
|---|---|---|---|---|
| **用户对话** | ① 单步主对话 / ② 多步主对话（工具、审批、压缩、子任务） | 根 `chat` → 子步骤（`compress`、`llm_request`、`tool_blocked`、`tool_*`、`subagent`）+ `links` 异步后台（`profile`、`title`、`vector-index-user`、`chat-resonance`、`persona-reflection`） | 有 | 核心排查对象；天然为多轮连续会话 |
| **伙伴自主生活** | ③ 生活推进周期（`life_tick`） / ④ 独立伙伴行为（18 类 companion caller） | 根 `生活推进` → 0~N 个 `生活事件发布` → 子模型润色/生图/评论等；另有 `nightly-reflection`、`host-care`、`proactive-greeting`、`spontaneous-impulse`、`gift-reaction`、`co-decision` 等 | 无（按 `roleId`） | 空转心跳占 90%+ 数量（默认静音），实质推进需完整下钻 |
| **记忆与维护** | ⑤ 独立维护任务 | `summary` / `compact`、`memory`、`profile`、`title`、`vector-index-user` | 部分有 | 多数应归属对应主对话异步后台，少数独立运行 |
| **开发与自测** | ⑥ 调试 / 评测 / 探针 | `playground`、`playground:model-smoke`、`playground:thinking-probe`、`debug:tool:*`、`connection-test`、`eval-agent`、`eval-judge` | 通常无 | 开发/配置期产生，不与日常对话混杂 |

### 2.2 四层数据源与下游消费去向

- **数据源**：实时内存 Tracer（500 条 Span 树与 `attributes.firstTokenMs`）、诊断历史 `diagnostic_history`（SQLite 7 天 / 20,000 条安全白名单骨架）、模型调用日志 `llm_debug_logs`（SQLite 3,000 条结构元数据 + 内存 Ring 50 条完整收发正文）、资产证据 `agent_asset_usage`。
- **下游消费**：① 即时排障（看瓶颈与异常报文）；② 多轮会话复盘（看上下文膨胀、缓存命中与后台共鸣/画像反哺）；③ 伙伴世界追因（`生活推进 → 生活事件 → 润色调用 → 关联动态`）；④ 编码 Agent 只读诊断（`debug-inspect`）；⑤ 未来 P2 闭环预留（Playground 复现 / 转 Eval Case）。

---

## 3. What（完整改造范围）

### 3.1 底层上下文传播收口（后端）

1. **`electron/main/utils/trace-context.ts`**：
   - `TraceIdentity` 增加可选 `parentSpanId?: string`（仅由明确的局部作用域容器设置；主对话循环保持 `interactionSpanId`）。
2. **`electron/main/companion/life/moments.ts`**：
   - `projectMomentFromEvent` 在 `runWithTraceContext({ parentSpanId: span.id }, ...)` 内运行，使 `moment-polish`、`image-director`、`moment-comment` 自动归入对应 `生活事件发布` 子树。
3. **`electron/main/services/task-queue.ts`**：
   - 执行 `task.fn()` 时在 `runWithTraceContext({ sessionId, userId, interactionSpanId: task.linkSpanId, parentSpanId: span.id }, ...)` 内运行，使后台任务内的 LLM 调用挂在对应 `bg:*` Span 下，消除同级双芯片重复。
4. **`electron/main/llm/index.ts`**：
   - `streamChat` 解析 `effectiveParentSpanId = options.parentSpanId ?? traceContext.parentSpanId`，当两者皆空且存在 `traceContext.interactionSpanId` 时才挂载异步 `links: [interactionSpanId]`。
   - 修正 `toTraceCaller`：`moment-polish`、`day-script`、`catchup-summary` 不再错误归类为 `memory`（改为 `system`，展示层优先使用 `llm_debug_logs.caller` 的精确中文标签「朋友圈润色」「每日日程」「离线补叙」）。

### 3.2 时间线引擎升级（`src/components/debug/unified-trace-timeline.ts`）

1. 新增 `formatShortSessionId(sessionId)`：返回前 6 位短码，全量 UUID 保留在 hover `title` 与点击筛选。
2. 计算同会话轮次号：对拥有 `root.sessionId` 的 `main` 主对话任务按发生时间正序编排 `turnIndex` 与 `sessionTurnCount`。
3. 新增 `groupTasksIntoTimelineClusters(tasks)`：左侧时间线中相邻且同属同一 `sessionId` 的连续多轮任务自动聚合成 `session-group`（汇总轮数、累计 Token 与耗时）。
4. 后台任务折叠兼容性：允许含子步骤的 `bg:*` linked 后台任务（`bg:profile-extract` → `llm_request`）继续吸收到主对话 `linkedTasks`，并在选中该后台芯片时优先展开其内部的 LLM 详情。
5. `computeWaterfallBars` 增加 `ttftPct?: number`：当节点 `attributes.firstTokenMs` 或 `llmSummary` 存在有效首字耗时时，计算首字等待在条形总宽中的百分比。

### 3.3 工作台与三段式信息层级（`UnifiedTraceWorkbench.tsx` + `LLMCallDetailView.tsx`）

1. **顶部业务域筛选**：
   - 快捷筛选：`全部` | `对话` | `伙伴生活` | `仅错误` | `含工具`；
   - 新增独立可清除的 `会话 xxxxxx ×` 筛选芯片（不再把 UUID 写入文本搜索框）；保留右侧 `隐藏空转生活推进`。
2. **左侧时间线（Session → Trace 成串）**：
   - 连续同会话多轮展示轻量会话头（`会话 20f23a · 3 轮 · 53,890t` + `[仅看此会话]`），轮次卡片左侧以细竖线串接并标注 `第 N 轮`；
   - 跨心跳穿插的同会话单条同样保留短会话与轮次标签；非会话任务保持单条卡片。
3. **右侧上区（统一瀑布流）**：
   - 取消 `steps.length >= 2` 门槛：`selectedTask.steps.length >= 1` 统一渲染紧凑瀑布流（含「总览」芯片、`0ms → 总耗时` 刻度、类型着色与 `浅色 首字等待 · 深色 生成` 图例）；
   - 同名子步骤自动编号（如 `生活事件发布 #1`、`#2`、`#3`、`#4`）；
   - `异步后台（不计入主耗时）` 独立分栏在下方，保持主耗时轴清晰不被后台长耗时挤压。
4. **右侧下区（`LLMCallDetailView.tsx` 严格三段式，内存与历史布局一致）**：
   - **P0 身份行**：以中文业务动作名（`formatLLMCallerLabel(detail.caller)`，如「对话共鸣」「主对话」）为主标题 + 等宽模型标签（如 `deepseek-flash`）+ `本次运行内存快照` / `历史元数据 · 未存报文` Badge（保留现有 E2E 断言文本）；右侧放 `[导出单条]` `[复制 JSON]`。
   - **P1 紧凑上下文行**：Provider + 时间（非紧凑头时）+ 工具调用次数 + 短 `会话 20f23a · 筛选`（hover 看全量 UUID）。
   - **P0 固定 4 列 KPI 指标条（内存与历史统一展示在 TabStrip 上方）**：
     `输入 Token` | `输出 Token（附 tok/s）` | `缓存读 / 建` | `耗时（附 首字 TTFT）`。
   - **P2 下钻区域**：`请求与响应 / 消息 / 会话 / 工具 / 参数 / 资产 / 原始数据` Tab；非 LLM 步骤（`NonLlmStepDetail`）修正 `life_tick` / `life_projection` 误标为「对话任务」的类型文本，并将内部 `spanId` 降至次要位置。

### 3.4 Foundation 2.0 表面语言与可读性收口

1. **公理 1 合规与单层白卡**：移除左栏会话列表 `border-l-2` 色条与内联 `borderColor`（改用缩进与轻底色会话头），彻底消除选中行底部深色边线串色；右栏去掉 4 层灰白套框，改为与设置 2.0 一致的「单层白卡（`card-bg`）+ 轻分割线（`border-subtle`）」节奏；去除页头复述型副标题。
2. **瀑布流可读性与高度约束**：`TraceReading.tsx` 将 `blocked_*` / `tool_*` / `tool_batch_exec` 转为可读中文（`等待确认 · ...` / `工具 · ...` / `工具批处理`）；瀑布流设置 `max-h-[220px]` 有界滚动，避免 22 步将详情挤出首屏；左栏元信息消除行首孤立圆点 `·`。
3. **持久化瀑布流 TTFT 支持**：`LLMCallSummary` 增加可选 `firstTokenMs`（由 `llm-debug-store.ts` `rowToSummary` 从 `request_extra` 提取，零 Schema 迁移），使历史持久化调用在瀑布流中同样渲染「首字等待 + 生成」双色条。

### 3.5 基础层抽象（`MetricStrip`）与交互减法收口

1. **新增 Foundation 原语 `MetricStrip` 并入 Playground 展厅**：抽象 [MetricStrip.tsx](../../src/components/foundation/MetricStrip.tsx)（单层纸白 + `divide-[var(--border-subtle)]` + 按有效项数自动 2/3/4 列），登记至 `ui-component-registry.ts`、`foundation-story-registry.ts` 与 `FoundationAdvancedStories.tsx`；左/右主容器统一复用 `SurfaceCard`。
2. **左栏可折叠会话与严格轮次口径**：仅对 `spanType === 'interaction' && caller === 'main'` 计入用户轮次（孤儿 `tool` / `llm_request` 碎片不标轮次且不计入会话头 `turnCount`）；会话分组头支持点击折叠/展开，默认仅展开最新会话。
3. **右栏去重与 7 Tab 精简为 5 Tab**：主对话默认步骤隐藏重复标题；合并原「请求与响应 + 消息 + 会话」为默认「本轮对话」（历史态仅对 `caller === 'main'` 从会话表定位本轮问答正文，完整会话历史按需展开，工具调用展示真实工具名与可展开 JSON 参数）。

### 3.6 最终桌面视觉、滚动、并排排查与缓存解析收口

1. **左栏薄白卡流与纯净用户轮次**：去掉左栏外层大盒，统一为青灰画布上的 44px 独立薄白卡流；所有主对话会话（含单轮）统一以 `> 会话 xxxxxx  N 轮` 薄白卡分组，连续同类无会话后台调用（如连续「朋友圈润色」）自动折叠为可展开薄白卡；7 天保留期内带 `parentId` 或未归组 `links` 的跨分页碎片默认隐藏（统一复用 `DIAGNOSTIC_HISTORY_LIMITS` 常量，首屏游标翻 3 页 = 300 条）。
2. **单一滚动容器与一键「并排排查」**：`DevPanel` 对调用链页开启 `panelOwnsScroll` 并放宽至 `max-w-[1440px]`，修复 `.debug-runtime-workbench` 高度链断裂并移除步骤区 `max-h-[240px]` 内嵌滚动；新增一键「并排排查 / 展开列表」切换，收起左栏时切换为「左：完整执行步骤 | 右：当前步骤详情」两栏独立滚动。
3. **步骤对齐、KPI 重排与去工程黑话**：右侧步骤列固定宽度并改为 `首字 Xs  Ys` 右对齐；白卡 1 副标题新增一键复制完整会话 UUID，按钮更名为「本轮概览」；白卡 2 标题展示当前步骤名，4 列 KPI 调整为 `模型 | 输入 Token（含 N 条消息） | 输出 Token | 缓存命中 / 写入（常驻第 4 列）`；去除「工具调用 / 参数 / 资产」内层灰框与 `报文` 等工程黑话；`DateField` 统一透明底色。
4. **OpenAI 兼容协议缓存解析补齐**：`electron/main/llm/index.ts` 新增 `extractOpenAICacheTokens()`，兼容提取 `prompt_tokens_details.cached_tokens`、`prompt_cache_hit_tokens` 及透传的 `cache_read_input_tokens` / `cache_creation_input_tokens`。

---

## 4. 不做什么（明确边界）

- 不新增独立的 Sessions / Datasets / Annotations 一级页面。
- 不引入节点流程图（LangGraph DAG）画布。
- 不实现美元费用估算。
- 不在本合同中实现「载入 Playground 复现」或「一键转 Eval Case」（保留至 P2）。
- 不修改 SQLite 表结构，不放宽 `llm_debug_logs` 不落盘 Prompt 与响应正文的隐私边界。

---

## 5. 验收标准

1. **单元测试全部通过**：`unified-trace-timeline.test.ts`、`trace-observability-p1.test.ts`、`llm-debug-store.test.ts`、`llm-failover.test.ts`（覆盖 `parentSpanId` 上下文透传、`bg:*` 与 `生活事件发布` 子模型归组、同会话轮次与成串、`ttftPct` 计算）。
2. **架构与样式门禁通过**：`npm run arch:check` 与 `foundation-enforcement-gate.test.ts`（`type="date"` 与 `divide-` 约束）全部通过。
3. **构建与类型检查通过**：`npx vite build` 通过，`npx tsc --noEmit` 对本次涉及文件零报错。
4. **实际运行界面核验**：打开 Debug「调用链」，确认单轮主对话即展示带 TTFT/生成双色段的瀑布流、同会话多轮自然成串、内存与历史详情使用同一套三段式 4 列 KPI、生活推进下的润色模型调用不再漂成孤立的「记忆处理」。
