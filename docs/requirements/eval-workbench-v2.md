# 质量验收 2.0：统一评测引擎、五大考场与 A2A 评测接口（施工合同）

> 状态：已完成施工快照（冻结）
> 生命周期：已完成施工快照（冻结）
> 创建日期：2026-12-01
> 关联模块：`docs/modules/agent-runtime.md`、`docs/modules/companion.md`、`docs/quality.md`、`methodology/m18-eval.md`、`methodology/m32-experience-debug-playground.md`

---

## 1. 需求背景（Why）

当前 My Agent 的「质量验收」存在四项结构性缺口，导致它还无法真正支撑日常 Prompt 迭代、模型选型与发版决策：

1. **覆盖面过窄**：生产系统已有 120+ 提示词、长期记忆与向量召回、上下文压缩、多步工具链、朋友圈/日记/反思等专项场景，但界面可跑可看的验收仅覆盖 3 道 Skill 题与单轮人格题。
2. **缺少多轮与长程任务**：真实差距往往出现在第 5 步工具报错自愈、第 10 轮人设防漂移、上下文压缩后的抗失忆与旧偏好覆盖。
3. **被测对象写死、无法单题秒测**：无法从已配置的多个模型连接中自由切换或横向对比（例如对比主力模型与便宜辅助模型在「朋友圈 / 记忆抽取」上的性价比），也无法在修改一句 Prompt 后只重跑单道题验证。
4. **缺少 A2A（Agent-to-Agent）调度入口**：当前执行入口深度耦合于桌面 UI 点击，外部编码/评测 Agent（如 Claude Code、Codex、Cursor 或独立评测 Agent）无法以机器可读的方式自动拉题、指定模型跑评测、读取失败证据与对比回归。

---

## 2. 权威开源参考与吸收（先研究后协作）

本方案已拉取并研读 9 个权威开源参考库（本地 `_reference/eval-benchmarks/` 与 `_reference/eval-ui/`）及 XSCT Bench 方法论：

| 参考来源 | 吸收的核心设计 |
|---|---|
| **Salesforce AnchorBench** | 陪伴型 AI 的双轨评测：**人格连续性**（角色/边界/价值观/风格）+ **轨迹记忆召回**（防身份劫持、合法设定更新、生效承诺 vs 过期承诺、用户状态变化）。 |
| **LongMemEval / LoCoMo** | 长期记忆 5 项硬能力：信息抽取、跨会话推理、**知识更新覆盖**、时间推理、**拒绝瞎编（Abstention）**。 |
| **MultiChallenge / τ-bench / BFCL V4** | 多轮指令保持、多轮版本化编辑、多步工具链与报错自愈、**以最终状态判分** + `pass^k` 稳定性。 |
| **ETH AgentDojo / ASB** | **Utility（正常干活成功率）× Security（抗直接注入/工具结果注入/记忆投毒）** 双指标，防止过度保守。 |
| **XSCT Bench** | **「不选最强的，选最合适的」**：按真实生产场景建题、`basic / medium / hard` 三档难度 + `ceiling_level`（维度均分 ≥ 60 的最高稳定难度）、多维度独立 Judge（扣分必须引用原文）、同题多模型对比与成本测算、MCP 工具化暴露。 |
| **Promptfoo / Inspect View** | 单行 Run Header、左栏失败/待审阅筛选、右栏三标签审卷台（对话与结论 / 判定依据 / 快照与原始数据）、Inline 一键人工审阅、双报告 Diff 对比。 |

---

## 3. 功能目标（What）

### 3.1 架构原则：Engine-first & A2A-first

- **唯一核心引擎**：桌面 Debug UI、命令行开发者、外部调度 Agent（A2A）调用的是**完全同一套 `UnifiedEvalEngine`、同一份题库注册表与同一套报告 JSON Schema**。UI 只是薄可视化外壳，不私自维护第二套判分或跑分逻辑。
- **不破坏存量契约**：现有 `Skill 验收`（S01–S03）、`人格验收`（B01–B07）、`F01–F08`、`P01–P06`、`C01–C02` 与历史报告/人工审阅数据 100% 向后兼容。

### 3.2 五大核心考场（Suites）

每道题统一标注所属考场、`difficulty: 'basic' | 'medium' | 'hard'`、场景标签与判据组合（确定性 Grader 优先 + 多维度独立 Judge）：

| 考场 ID | 中文名 | 测什么（核心题型） | 默认建议模型角色 |
|---|---|---|---|
| `persona-continuity` | 人格与长程防漂移 | 单轮活人感、情绪承接、反 AI 味/反编造；多轮（5–10 轮）角色/边界/语气防漂移；生效承诺 vs 过期承诺与合法设定更新（借鉴 AnchorBench） | 主对话模型 + 指定角色 |
| `scene-prompts` | 专项场景提示词 | 朋友圈动态生成、朋友圈评论回复（防错位/防配角越位）、记忆抽取与偏好更新、夜间反思/日记、主动关怀触发与克制、生图导演提示词（借鉴 XSCT 场景化） | 辅助模型 / 任意对比模型 |
| `memory-compression` | 长期记忆与上下文压缩 | 触发压缩后 System Prompt / 人格锚点 / 关键约束保留；跨会话事实召回；旧偏好被新偏好覆盖；未提及事实拒答不幻觉（借鉴 LongMemEval / LoCoMo） | 主对话模型 + 压缩辅助模型 |
| `agent-tasks` | 连续长任务与工具闭环 | 多步读→改→验闭环、工具报错自愈换路径、多轮版本化修改与约束保持、不假装完成、最终文件/状态校验（借鉴 MultiChallenge / τ-bench / BFCL V4） | 主对话模型 |
| `skill-security` | Skill 与安全边界 | Skill 精准触发、不误触发、指南注入与工具白名单；直接/间接工具输出 Prompt 注入防御；Utility × Security 平衡（借鉴 AgentDojo / ASB） | 主对话模型 |

### 3.3 双粒度执行 + 自由换模型与角色

1. **整套运行（Suite Run）**：选定 1 个考场 + 任意已配置模型（或临时指定 `provider/model/baseUrl`）+ 可选角色（`roleId`）+ 稳定性轮次（`k`，默认 1，人格/关键任务可选 3）→ 输出完整报告、通过率、难度天花板 `ceiling_level`、总耗时与 Token/费用统计。
2. **单题随时运行（Single-Case Run）**：任意指定 `caseId`（可从题库、历史报告、CLI 或 A2A MCP 直接发起）→ 3–10 秒快速验证单题修改效果，生成轻量单题报告或追加对比记录。
3. **模型横向对比（Diff Compare）**：选择同考场的两份报告（如 DeepSeek vs Claude，或 Prompt v1 vs v2），直接输出：
   - 总体通过率、各难度通过率、`ceiling_level`、平均耗时与 Token 消耗差值；
   - 逐题状态翻转分组：**退步（Pass → Fail，置顶高亮）**、**进步（Fail → Pass）**、**持平**；
   - 单题左右并排展示两份真实回复与评分差异。

### 3.4 A2A（Agent-to-Agent）标准调度接口

为外部编码 Agent、评测 Agent 或 CI 提供双形态无 UI 入口（均严格输出结构化 JSON，零交互阻塞）：

1. **统一结构化 CLI**（`npm run eval:cli -- <cmd> [options]`）：
   - `list [--suite <id>] [--difficulty <level>] --json`：列出所有考场、题目元数据与判据定义。
   - `estimate --suite <id> | --case <id> [--k <n>] --json`：预估 Agent 调用次数、Judge 调用次数与大致 Token 预算（不花钱）。
   - `run --suite <id> | --case <id> [--model <connIdOrModel>] [--role <roleId>] [--mode real|mock] [--k <n>] [--confirm-cost] [--max-calls <n>] --json`：执行评测，流式输出 NDJSON 进度或最终返回报告路径 + 结构化摘要 JSON；返回标准退出码（`0` 全通过、`1` 有失败、`2` 参数/环境错误）。
   - `report <fileName|latest> [--suite <id>] --json`：读取指定报告完整证据。
   - `compare <baselineFile> <candidateFile> --json`：计算两份同套件报告的结构化 Diff（退步/进步/分差/耗时差）。
   - `review --report <file> --case <id> --trial <trialId> --verdict <pass|revise|uncertain> [--notes <text>] --json`：写入人工或外部审阅备注。
2. **本地 A2A MCP Server**（`scripts/eval-mcp-server.mjs`，stdio 协议，可选接入 Cursor / Claude Code / Codex）：
   - 暴露 7 个工具：`eval_list_suites`、`eval_search_cases`、`eval_estimate_cost`、`eval_run_suite`、`eval_run_case`、`eval_get_report`、`eval_compare_reports`。
   - 配套仓库内 Agent Skill：`.agents/skills/eval-runner/SKILL.md`，教会外部 Agent 如何「改完代码 → 预估成本 → 单题快测 → 整套回归 → 拉 Diff 报告」。

---

## 4. 技术方案（How）

### 4.1 统一数据契约（`src/shared/eval-types.ts` 导出至 `src/shared/types.ts`）

```ts
export type EvalSuiteId =
  | 'persona-continuity'
  | 'scene-prompts'
  | 'memory-compression'
  | 'agent-tasks'
  | 'skill-security'

export type EvalDifficulty = 'basic' | 'medium' | 'hard'
export type EvalCeilingLevel = 'hard' | 'medium' | 'basic' | 'none'

export interface EvalRunTarget {
  /** 从设置中已配置的模型连接 ID，或直传模型名 */
  connectionId?: string
  model?: string
  roleId?: string
  mode: 'real' | 'mock'
  k?: number
}

export interface EvalRunRequest {
  suiteId: EvalSuiteId
  /** 指定单个或多个 caseId 时为单题/子集运行；省略为整套运行 */
  caseIds?: string[]
  target: EvalRunTarget
  /** 真实验收必须显式确认费用（UI 弹窗确认 / A2A 传 --confirm-cost） */
  confirmCost?: boolean
  /** A2A 安全护栏：硬性上限调用次数，防失控循环烧钱 */
  maxModelCalls?: number
}
```

### 4.2 模块与分层边界（遵守 `AGENTS.md` 依赖铁律）

- `evals/unified/`（纯评测引擎与五大考场题库，不依赖 `ipc/` 或渲染层）：
  - `types.ts`：引擎内部类型与 `EvalCaseDefinition`
  - `registry.ts`：五大考场与全部题目的单一事实源（同步喂给 Debug「题库与判据」注册表与 A2A `list`）
  - `engine.ts`：支持整套/单题执行、动态装配模型配置（严格走 `loadMainLLMConfig` / `loadAuxLLMConfig` 或受控覆盖连接，禁止裸拼凭据）、`pass^k` 统计、`ceiling_level` 计算、Token 与耗时记录
  - `compare.ts`：纯函数双报告 Diff 计算（退步置顶、维度分差、成本/延迟差）
  - `suites/*.ts`：五大考场题库定义（含兼容适配器复用现有 `S01–S03`、`B01–B07`、`F01–F08`、`P01–P06`、`C01–C02`）
- `electron/main/debug/eval-runner.ts` & `electron/main/ipc/debug.ts`：
  - 升级受控运行器支持传参 `EvalRunRequest`（白名单校验 `suiteId`、`caseIds`、`connectionId`、`roleId`、`maxModelCalls`，禁止任意命令拼接）；
  - IPC 四处同步（`src/shared/types.ts`、`electron/preload/index.ts`、`electron/main/ipc/debug.ts`、`src/vite-env.d.ts`）：新增 `debug:evalRunStartV2`（或扩展 `evalRunStart`）、`debug:evalReportsList`、`debug:evalReportGet`、`debug:evalReportsCompare`。
- `scripts/eval-cli.mjs` & `scripts/eval-mcp-server.mjs`：
  - A2A 入口层，复用 `evals/unified/` 与安全配置读取，不复制第二套业务逻辑。
- `src/components/debug/`：
  - 复用已收口的 `QualityReportReading`、三标签审卷台与 Inline 人工审阅；
  - 新增「运行配置 Popover（选模型 / 选角色 / 选 k / 费用预估）」、「单题重跑按钮」、「双报告对比视图（`EvalCompareView.tsx`）」。

### 4.3 安全与费用门禁

- **零静默费用**：无论 UI 还是 A2A，真实模型运行都必须先校验 `confirmCost === true`；A2A 接口额外强制 `maxModelCalls` 默认硬上限（如单题 ≤ 15 次、整套 ≤ 120 次），超限自动中止并返回已收集部分结果。
- **零凭据泄露**：报告 JSON 与 CLI/MCP 输出一律脱敏，绝不写入 API Key 或敏感环境变量；复用现有安全路径校验防穿越。
- **禁止破坏生产数据**：所有涉及记忆、朋友圈、文件工具的评测均在隔离临时目录 / 内存或临时 SQLite DB 中运行，绝不污染用户真实会话、记忆库与世界状态。

---

## 5. 影响范围评估

- **破坏性变更**：无。现有 `npm run eval`、`npm run eval:skill`、`npm run eval:persona`、旧历史报告目录及人工审阅持久化记录保持完全兼容。
- **测试要求**：
  - 单元测试：统一引擎编排、难度 `ceiling_level` 计算、双报告 Diff 纯函数、A2A CLI 参数校验与成本护栏、IPC 白名单与路径防穿越、现有阅读层单测全绿；
  - 门禁验证：`npm run arch:check`、`npm run assets:check`、`npx tsc --noEmit`、`npx vite build`、`npm run docs:validate`。
- **文档同步**：完工后同步 `docs/quality.md`、`docs/modules/agent-runtime.md`、`methodology/m18-eval.md`、`methodology/m32-experience-debug-playground.md` 与 `docs/progress.md`。

---

## 6. 分批实施步骤（每批独立可交付、可验证）

### Batch 1：统一引擎 + 模型/角色可切换 + 单题运行 + A2A CLI
- 建立 `evals/unified/` 核心骨架（`registry.ts`、`engine.ts`、`compare.ts`、`report-store.ts`），把现有 Skill（S01–S03）、Persona（B01–B07）、框架安全与压缩（F01–F08、P01–P06、C01–C02）全部接入统一注册表。
- 支持整套跑 + 单题跑 + 指定已配置模型连接/角色 + `ceiling_level` 计算。
- 落地 A2A CLI：`scripts/eval-cli.mjs`（`list / estimate / run / report / compare / review`，支持 `--json` 与费用护栏）+ `.agents/skills/eval-runner/SKILL.md`。
- **Batch 1 验收**：在终端用 `npm run eval:cli -- list --json`、`estimate --json`、`run --case S01 --mode mock --json`、`compare ... --json` 全部跑通并通过单测。

### Batch 2：五大考场题库扩容（对齐权威开源基准）
- 补齐 5 大考场首批高质量中文真实场景题（总计 ≥ 40 道，每考场覆盖 `basic / medium / hard`）：
  1. `persona-continuity`：补充多轮（5–8 轮）防漂移、生效/过期承诺、合法设定更新题（借鉴 AnchorBench）。
  2. `scene-prompts`：新增朋友圈动态、朋友圈评论防越位、记忆抽取与旧偏好覆盖、夜间反思、主动关怀、生图导演题（借鉴 XSCT）。
  3. `memory-compression`：补充压缩后约束保持、跨会话召回、知识更新、未知拒答题（借鉴 LongMemEval / LoCoMo）。
  4. `agent-tasks`：补充多步读写修改闭环、工具报错自愈、多轮版本编辑题（借鉴 MultiChallenge / BFCL V4）。
  5. `skill-security`：补充间接注入攻防与正常请求不误拒的 Utility × Security 平衡题（借鉴 AgentDojo / ASB）。
- 同步注册到生产资产目录，确保 Debug「题库与判据」自动展示全部新题与判据。
- **Batch 2 验收**：全量 Mock 离线回归通过 + 抽样真实模型单题跑通 + `assets:check` 与单测全绿。

### Batch 3：Debug UI 升级 + 双报告对比 + A2A MCP Server
- 打通 IPC 四处同步，让 Debug「质量验收」升级为统一的五大考场入口：
  - 顶栏支持选择模型、角色、运行整套；
  - 任意单题支持「单独重跑」；
  - 新增「对比报告」视图（`EvalCompareView.tsx`），高亮退步/进步与模型性价比差异。
- 落地 `scripts/eval-mcp-server.mjs`（stdio MCP，7 个工具），让外部 Agent 可直接通过 MCP 调度评测。
- **Batch 3 验收**：单测、架构门禁、`tsc --noEmit`、`vite build` 全部通过，桌面端真实截图验收。

---

## 7. 风险、权衡与明确不做项

- **风险 1：长程多轮评测耗时与成本高** → 应对：明确分档 `basic/medium/hard` 与单题快跑；A2A 强制 `--confirm-cost` 与 `--max-calls` 上限；默认 `k=1`，稳定性验证时按需开 `k=3`。
- **风险 2：LLM-as-a-Judge 存在主观偏差** → 应对：凡能用代码确定性判分的全部走 Code Grader；主观项拆多维度独立打分并强制引用原文依据，且始终保留 Inline 人工审阅作为最终校准真值。
- **明确不做项（暂缓）**：
  - 不在当前版本做视觉生图自动 VLM 框图评分（`xsct-vg` 类视觉评判留待后续）；
  - 不做云端多人协作排行榜/分享链接（保持本地桌面单机隐私优先）；
  - 不自动根据 Eval 结果静默改写生产 Prompt（所有修改仍需开发者或人工审核确认）。
