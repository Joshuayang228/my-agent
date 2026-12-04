# 项目进度

通用 Agent Harness 修复施工合同冻结收口（2026-12-04）：
- 逐项核对 [general-agent-harness-remediation-v1.md](./requirements/general-agent-harness-remediation-v1.md) 并正式冻结：P0（4/4）与核心 P1 能力已随 `tools/result.ts`、`agent-turn-ledger.ts`、`context-manager.ts`、`message-pipeline.ts`、`runtime.ts`、`failover.ts` 等全部落地，远期 P2（动态模型能力目录与跨 Provider Conformance 套件）挂账至 `docs/wishlist.md`（`WISH-052`）；当前 `docs/requirements/` 进行中施工合同清零为 0。

修复文化角聊天共鸣重复创建克隆书目 Bug（2026-12-04）：
- **`chat-resonance.ts` 双层防重与泛指代称拦截**：`prompts/chat-resonance.ts` 新增 `existingCultureTitles` 槽位与禁提取口语代称规则；`companion/life/chat-resonance.ts` 新增 `isVagueCultureTargetName` 与 `matchesExistingCultureTitle`，在提取文化心愿前注入角色已有文化角/书架作品名，并在落库前硬拦截指示代词/泛指类别词（如「那本怪物书」「图鉴」）及与已有书目高度重合的口语简称（如「怪物图鉴」vs「伟大航路奇异生物与岛屿图鉴」）。

后端 P1b 步级持久 Turn Ledger 与崩溃恢复分类落地（2026-12-04）：
- **Schema v30 `agent_turn_steps` 与步级落账**：依托原生 SQLite + WAL 增量提交，在 `database.ts` 新增 `v29 -> v30` 迁移创建 `agent_turn_steps` 表；`agent-turn-ledger.ts` 新增 `recordAgentTurnStep` / `updateAgentTurnStep` / `listAgentTurnSteps` / `getRecoverableTurnSummary`，并升级 `markInterruptedAgentTurns` 在重启时按只读性将中断步骤自动分类为 `retryable`（只读可安全重试）、`needs_verification`（写入副作用未知，禁止盲目重放）与 `aborted`（等待审批未启动）；`loop.ts` 与 `runtime.ts` 通过 `turnId` 贯通步级落账。

后端 P1 Tool Runtime 治理（统一错误协议与网络安全边界收敛，2026-12-04）：
- **统一结构化工具结果协议**（[tool-runtime-governance-v1.md](./requirements/tool-runtime-governance-v1.md)）：`src/shared/types.ts` 新增 `ToolErrorCode`（`invalid_args` / `permission_denied` / `sandbox_blocked` / `execution_failed` / `timeout` / `cancelled` / `unknown_outcome`），新增 `electron/main/tools/result.ts`（`toolOk` / `toolError` / `normalizeToolOutput`），`tools/registry.ts` 出口统一归一化裸字符串失败并标注精确 `errorCode`，`file-write.ts` 与 `url-fetch.ts` 改为显式结构化错误返回。
- **网络安全边界单一事实源**：`utils/restricted-fetch.ts` 增加受控 `allowPlainHttp?: boolean`（默认 `false`），`url-fetch.ts` 移除裸 `fetch()` 统一走 `createRestrictedFetch`（DNS 固定连接 IP 消除重绑定窗口、拒绝重定向与超限响应）并透传 `ToolContext.signal`。

原生 SQLite（`node:sqlite` + WAL）底层引擎迁移与数据安全 Phase 1 落地（2026-12-04）：
- **零第三方原生依赖切换至磁盘 WAL 引擎**（[native-sqlite-migration-v1.md](./requirements/native-sqlite-migration-v1.md)）：新增 `electron/main/storage/native-sqlite-adapter.ts` 封装 Electron 42 内置 `node:sqlite`（`DatabaseSync`，SQLite `3.53.3` + `WAL` + `synchronous=FULL` + `foreign_keys=ON` + `busy_timeout=5000`），平滑兼容全仓 600+ 处业务 SQL；`database.ts` 废除整库 `export()` 全量写盘 `persist()`，落地 Schema 升级前自动只读备份、启动 `quick_check` 损坏现场保护（绝不删库重建）、`backupDatabaseToFile` 一致性在线热备及 `closeDatabase` `wal_checkpoint(TRUNCATE)`；`vite.config.ts` 将 `node:sqlite` 纳入主进程 `external`。
- **破坏性崩溃与全仓回归验证**：新增 `__tests__/unit/database-crash-and-backup.test.ts` 验证子进程写入中途 `SIGKILL` 强杀重启恢复、损坏文件保留现场与 WAL 活跃热备；全仓 318 个单测套件（2,079 项）、双进程 `tsc`、`npm run build` 全绿通过。

前端状态解耦与 `App.tsx` 架构治理全三批收口（2026-12-04）：
- **领域 Store 与纯编排服务分层落地**（[frontend-state-architecture-v1.md](./requirements/frontend-state-architecture-v1.md)）：新增唯一轻量依赖 `zustand`；落地 `src/stores/chat-turn-store.ts`（纯函数流式 reducer `reduceAgentStreamEvent` 与唯一重置原语 `resetChatTurnState`）、`src/services/chat-send-service.ts`（`prepareAttachmentFiles` / `buildUserMessageContent` / `executeChatTurn`）、`src/stores/session-store.ts`（会话创建/切换/删除统一调用 `resetChatTurnState` 根治跨会话残影）、`src/stores/companion-store.ts` 与 `src/services/companion-ipc-bridge.ts`（水合与 10+ 条 `companion.on*` 监听通过 `getState()` 读实时上下文彻底消灭 Stale Closure）；`src/App.tsx` 从 **3,097 行 → 2,636 行**、`useState` **87 → 58**、`electronAPI` 直接引用 **74 → 49**、内联流式 reducer 与 `companion.on*` 订阅清零，并在 `architecture-boundaries.test.ts` 固化前端架构门禁（纳入 `npm run arch:check`）。

后端 P0 执行权限单源化与子 Agent 隔离治理（2026-12-04）：
- **4 项 P0 安全边界修复与反例回归**（[agent-permission-and-subagent-isolation-v1.md](./requirements/agent-permission-and-subagent-isolation-v1.md)）：`agent/loop.ts` 在 `needsConfirm && !confirmTool` 时改为 Fail-Closed 直接拒绝并计数，同时在执行期复验 `toolContext.readOnly` 动态元数据并将本次有效 `executionMode` / `sandboxMode` 注入 `executionToolContext`；`agent/subagent.ts` 仅允许 `isReadOnly === true` 工具进入只读子 Agent；`agent/subagent-registry.ts` 与 `continue-task.ts` 强制校验 `continueSubAgent` 调用方 `sessionId` 归属并按只降不升收敛权限；`sandbox/effective-sandbox.ts` 新增 `resolveToolSandboxMode(ctx)`，并将 `tools/registry.ts` 及 8 个内置工具全部收敛至 `ToolContext` 单一沙箱事实源；新增 `error` 级 AST 门禁 `no-global-sandbox-in-tools.yml`。

人物世界带图管线收口、前端五层自动抓虫防线与全仓合拢验证（2026-12-04）：
- **人物世界带图管线全三批落地**（[companion-world-media-pipeline-v1.md](./requirements/companion-world-media-pipeline-v1.md)）：新增唯一 `wear-state` 当前穿着读模型 `resolveCurrentWearingSummary / getCurrentWearingSummary` 替换三处假字段读取；升级 `image-gen-prep.ts` 支持 `visual-overrides` 覆写头像、运行时 `home` 资产参考图及 `hangout` 同框伙伴外貌/头像垫图；新增 `media-broadcast.ts` 与 `companion:asset-updated` IPC 四处同步实现改图后即时刷新；`companion_take_photo` 省略 `path` 默认写入 `userData/companion-media/images/` 并补齐 `targetAssetId / targetMomentId` 闭环、静物/房间默认分类防误垫、`companion_moment_media` 复合主键迁移与聊天动态图持久化、`visual-overrides` 多宇宙隔离与备份往返、自动配图 10 分钟陈旧 `started` 释放，以及 `MomentImageGrid` 单图自然画幅不裁头。
- **前端五层自动抓虫防线与真实隐患清零**：新增 6 条零误报前端 `ast-grep` 规则、前端纯逻辑 `fast-check` 属性轰炸（`frontend-property-invariants.test.ts`，当场抓出并修复 `formatDebugBytes(NaN)` 返回 `'NaN MB'`）、IPC 四处契约断链门禁（`ipc-contract-integrity.test.ts` 5/5 全绿）、Playwright 全页防溢出与并发事件风暴巡检（`ui-concurrency-and-layout-sweep.test.ts`），并借助 `eslint-plugin-react-hooks` 修复 `App.tsx` 全局 IPC 订阅与排队消息闭包过期、17 处裸 Floating Promises、`WorldKeepsakesPanel` 与 `RegisteredAssetWorkbench` 闭包/memo 隐患。
- **全仓合拢收口**：修复 `data-export.ts` 备份导入事务未落盘先发通知的原子性 Bug（`deferAfterCommit`）、4 处主进程 TypeScript 错误与 8 份滞后旧断言单测，冻结 `chat-debug-turn-drawer.md` 与 `workspace-rich-preview-and-annotations-v1.md`（Batch B–D 登记为 `WISH-050`），`npm run build`、`arch:check`、`assets:check`、`docs:validate` 与全量单测全绿通过。

六大根因模式全仓二次深扫与 24 项高危 Bug 批量修复（2026-12-03）：
- **P0 核心管线与上下文压缩（5 项）**：`registered-request.ts#compileContextMessage` 改为生成全局唯一 `context-summary-<uuid>` ID 并按前缀兼容历史摘要，`session-store.ts#forkSession` 保留受控压缩前缀，根治跨会话/二次 `/compact` 的 SQLite `PRIMARY KEY` 冲突与分叉会话报未登记系统指令崩溃；`loop.ts` 修复 413 兜底引用未导入 `DEFAULT_MAX_TOKENS` 致 `ReferenceError`、补齐 413 压缩参数与压缩后 `sanitizeMessages()`、修复 `extractBlockedCommand` 兼容中文 `[沙箱已阻止]` 标记；`context-manager.ts` 修复 L2 `microCompact` 跳过 `skipToolIds` 及 L3/L4 切出孤儿 `tool` 消息；`message-pipeline.ts` 改为邻接校验清理孤儿/无 ID `tool` 结果并保留 `mergeConsecutiveRoles` 合并时的 `curr.images`。
- **多厂商、SubAgent 与维度隔离（6 项）**：`provider-router.ts` 统一合并 Anthropic/Gemini 任意连续同角色消息并防护 Anthropic `assistant` 首条开场；`llm/index.ts` 与 `request-builders.ts` 兼容无空格 `data:{...}` SSE 与 Anthropic 无参 `tool_use` 默认 `'{}'`；`subagent-registry.ts#continueSubAgent` 补齐终态失败判错、异常回滚 `user` 消息与实例并发锁；`memory-manage.ts` 为 `recall`/`forget` 补齐 `roleId` 隔离；`reflection-service.ts`、`image-gen-prep.ts`、`engine.ts`、`moments.ts` 统一按 `resolveRoleUniverseId` 解析并透传 `universeId`。
- **存储、MCP、RAG、定时任务、工具与 Eval（9 项）**：`database.ts` 共享冷启动初始化 Promise 并将 `transactionTail` 等待改为 `while` 循环；`mcp/client.ts` 修复连接失败子进程泄漏及工具业务 `isError` 误拆健康连接；`rag/index.ts` 共享索引初始化 Promise、拆分超大单行段落与按字符数做中文 overlap、拒绝写入 `chunkCount: 0` 幽灵文档；`document-parser.ts` 为 PPTX ZIP 解压加总条目数与 16MB 总字节上限防 zip-bomb；`scheduler/index.ts` 推进重复 `(task_id, scheduled_at)` 的 `next_run_at` 防永久停摆；`task-queue.ts` 为 `shutdown()` 加 5s 有界超时；`apply-patch.ts` 兼容 Windows CRLF 并保留原换行符、保留空上下文行、修补完整 `±3` 行模糊偏移（`fuzzy <= 6`）与 5MB 文件检查；`ipc/project.ts` 为 `FSWatcher` 补 `error` 监听与切项目/删文件后的句柄释放；`evals/skill/runner.ts` 对 `agentLoop` 报错/非完成终态判失败。
- **前端非冲突文件（4 项）**：`SideChatPanel.tsx` 改用 `sessionRef.current` 修复「新起侧聊」后永久卡死；`WorkspaceFilesPanel.tsx` 保护脏草稿不被重载覆盖、后台监听不抢当前 Tab 且 `resolveGuardSave` 补 `try/catch` 防弹窗锁死；`SpreadsheetPreview.tsx` 保存后更新 `mtimeRef` 消除二次保存误报冲突；`SettingsPanel.tsx` 修复背景透明度设为 `0` 弹回 `12`。

全仓核心管线 15 项 Bug 深度排查与批量修复（2026-12-03）：
- **Agent Loop 与上下文压缩（5 项）**：`prompts/registered-request.ts` 新增 `rehydratePersistedContextMessage` 并在 `agent/runtime.ts` 恢复历史消息时重绑受控压缩摘要的 `WeakMap` 证明，修复 `/compact` 落盘后下一轮报未登记系统指令的崩溃；修复 `agent/loop.ts` 压缩熔断器在正常多轮工具调用下误触发与回退预算写死 `DEFAULT_MAX_TOKENS * 0.9` 的问题；修复 `max_output_tokens` 恢复路径把截断 `toolCalls` 压入历史后跟 `user` 消息导致 API 400；为 `compactSession` 补充 `activeControllers` 会话级并发锁防止覆盖并发消息；修复 `message-pipeline.ts` `sanitizeToolCallPairs` 二次全局过滤误跳过跨轮同名 `callId` 补齐。
- **记忆、向量检索与反思隔离（4 项）**：`memory/vector-store.ts` 为对话向量补充 `roleId` 隔离，并在 `runtime.ts` 跳过 `workspace`/`summon` 检索；统一 `vector-index-user` 与 `safeVectorSearch` 使用主模型配置，消除辅助模型异构时的向量零召回；修复 `profile-extractor.ts` 与 `memory-store.ts` `feedback` 记忆跨角色去重污染及历史空 `role_id` 死锁；修复 `session-store.ts` 反思采样漏过滤 `workspace` 会话。
- **多厂商适配、SSE 与 SubAgent（4 项）**：`llm/provider-router.ts` 修复 Anthropic 连续多 `tool_result` 未合并、OpenAI `image_url` 未转 Anthropic `image` block 与非法 JSON 参数崩解析，补齐 Gemini `functionCall`/`functionResponse`/`inlineData` 适配；`llm/index.ts` 修复 OpenAI `tool_calls` 后续分片丢弃 `id`/`name` 及三家 Provider SSE 结束未 flush 尾包；`agent/subagent.ts` 正确识别 `error` / 非 `completed` 终态，返回 `success: false` 且不注册残缺续跑实例。
- **内置工具与 IPC 类型（3 项）**：`tools/builtins/file-read.ts` 在大文件指定 `line_start`/`line_end` 时改为流式逐行读取，解决 >256KB 文件分段读取报错；`tools/builtins/file-delete.ts` 清理永久删除白名单描述中误列的 `.git`；同步 `src/vite-env.d.ts` 与 `electron/preload/index.ts` 中 `updater.install` 返回类型及 4 处缺失字段。

修复通讯录「共同经历」随机错挂配角与关系摘要双标点 Bug（2026-12-03）：修复 `life/moment-interactions.ts` 对未提及具体人名的独自动态按 hash 随机生成 `coframe` 导致通讯录错挂「共同经历」的 Bug（改为仅在事件正文/地点/参与者真实提及伙伴时派生 `coframe`，未提及人名时仅允许派生评论）；在 `cast/contacts.ts` 增加 `coframe` 真实提及与显式 `participantIds` 校验过滤历史脏链接；修复 `cast/relation-summary.ts` 拼接 `note` 与 `arc` 时产生 `。；` 双标点的问题，并补充回归单测。

草帽一伙全员配角 Role Pack 与头像补齐（2026-12-03）：在 `universes/default/roles/` 补齐乔巴（`chopper`）、罗宾（`robin`）、弗兰奇（`franky`）、布鲁克（`brook`）、甚平（`jinbe`）5 位草帽团成员的完整 Role Pack（`manifest.json`、`protected.md`、`mutable.default.md`、`summary.txt`、`timeline/*`）与统一蓝天白云甲板画风的 512×512 头像（`visual/avatar-v1.png`），同步接入 `universes/default/manifest.json`（`castIds` 扩至全部 9 位船员）与 `relations.json` 关系边，并更新 `companion-identity.test.ts` 与 `luffy-journey-acceptance.test.ts`。

全量人物世界提示词、配角 Role Pack 与通用工具提示词去 AI 味清理（2026-12-03）：完成 11 个人物世界功能 Prompt（`replan-slots`、`keepsake-gift`、`co-decision-reaction`、`nightly-reflection`、`companion-behaviors`、`vulnerability-reaction`、`host-care`、`gift-reaction`、`spontaneous-impulse`、`chat-resonance`、`cast/scene-prompts`）、4 位草帽团配角 Role Pack（索隆/娜美/乌索普/山治 8 份 `.md`）及 12 份通用管线与工具描述（`compiler`、`texts`、`composition`、`profile-extraction`、`runtime-context`、`agent-behaviors`、`task-plan`、`delegate-task`、`continue-task`、`companion-life`、`companion-app-icon`、`image-generate`）系统性去 AI 味与去重减负；同步修复 `companion_change_wardrobe` 工具说明中 `companion_read_world` 参数名误写（`target` → `view`），并更新 4 份受影响的旧文案单元测试断言，全量单测、门禁与 `vite build` 全部通过。

路飞提示词去 AI 味精修与公共编译器约束修复（2026-12-03）：基于本地真实对话/日记样本与 `qu-ai-wei` 八大模式族，精修路飞 Role Pack 7 个核心文件（去重安全兜底念经、去除文艺忧郁散文腔与心理侧写、禁用对称兜底结尾和 1-2-3 客服问卷，恢复 19 岁直率少年船长声口）；修复 `prompts/compiler.ts` 内心独白（`~>`）偶发泄露「本轮不写」占位文本与 `世界状态切片` 寒暄时机械复读当前日程槽位的问题，并在 `prompts/inner-thought.ts` 禁止「今天没什么大事，就是觉得挺好/真好」式日记模板收尾。

质量验收工作台四大闭环补齐（2026-12-03）：落地 `pass^k`（1/3/5 次）稳定性开关与多轮 Trial 切换胶囊、对比视图整套/单题范围隔离、左栏「分歧 N」人机分歧校准筛选与一致率摘要，以及质量页原地新建 / 编辑 / 删除 `evals/custom/*.json` 自定义题闭环（四处同步新增 `debug:eval-unified-case-get` / `debug:eval-unified-case-delete`）；「工具干活 + 保持活人感」交叉题库扩展登记至 `docs/wishlist.md`（`WISH-049`）。

主对话 Prompt 跨轮 KV-Cache 动静分离与计数器清理（2026-12-03）：修复 DeepSeek / OpenAI 兼容模型跨轮缓存命中率仅 ~17%–19% 的根因——除将易变情境下沉至当轮 `user` 消息并移除重复 `situation` JSON 序列化外，进一步定位并清除了位于 System Prompt 约 3.2k tokens 处的 `formatFamiliarityMixForPrompt` 逐轮消息计数器（`交心/任务/中性`）及 `formatExpertiseLevelForPrompt` 触发信号计数，并在 `llm/index.ts` 补充脱敏前缀缓存诊断日志。

质量验收题库整理、核心活人感题补齐与全应用统一应用内确认体系（2026-12-03）：清理 `B01`/`B02~B07`/`P05`/`P06` 题目描述中的历史备注与硬编码角色名，在 `evals/unified/registry.ts` 按体验优先级排序（`U*` → `B*` → `P05` → `PC*` → `P02`），并在 `evals/custom/` 新增 `U02~U05` 四道高价值日常声明式 JSON 回归题（五大考场共 45 题）；对比视图右上角按钮由 `← 返回` 明确为 `× 退出对比`，并在对话实录、判定依据与双报告对比卡直观区分展示「AI 裁判评语」（自然中文结论与理由，同步升级 `eval-judge.ts` 模板要求裁判对通过项同样输出简短中文理由）和「代码规则」；同步抽象主进程统一应用内确认桥 `in-app-confirm.ts` 与 Foundation 统一 `ConfirmDialog` 原语，由全局 `<InAppConfirmHost />` 与 `UnifiedEvalWorkbench` 统一复用，全面替换「启用完全访问」、MCP 连接/保存/Elicitation、高风险调试工具与质量验收中的全部 `dialog.showMessageBox` 与 `window.prompt`。

工作区多批改动系统收口与全量验证（2026-12-03）：补齐主进程统一调用链上下文传播（`trace-context` / `task-queue` / `moments` / `llm/index`）、`debug:inspect` 只读诊断脚本、Embedding 不支持端点 30 分钟退避缓存、`app-icon-service` / `global-shortcut-service` 与 `companion_set_app_icon` 工具；同步完成前端 Foundation 2.0 原语收敛、设置 9 子页 2.0 表面统一、Debug 统一调用链工作台与 Chat 诊断抽屉、Playground 旧候选清理，补齐冻结施工合同标记与回归单测。

质量验收 2.0 架构升级与工作台三段式重构落地（2026-12-02）：完成确定性 Harness 测试（C01/C02/F08/P01）迁移至 `vitest` 单测、`runUnifiedEval` 实时进度推送与 `AbortSignal` 安全取消、被测模型与独立裁判模型（Judge）解耦与持久化、声明式 JSON 动态题库加载（`evals/custom/*.json` + `skills/*/evals.json` + `roles/*/evals.json`）与调用链一键沉淀弹窗；`UnifiedEvalWorkbench` 全面对齐「提示词」设计语言（三大分类柔和选中胶囊 + 32px 等高格式塔配置栏 + 左右独立纸白卡 + 左栏可折叠子题库树与等宽对齐题号（移除冗余行尾启动钮） + 右栏单行状态元信息、无边框前置 System Prompt 折叠行与柔和浅灰阅读区）；同时修复新对话打招呼主动报备书架/日程状态的问题并沉淀首道声明式回归题 `U01`。

右侧工作区批次 2（Markdown 类 Typora 所见即所得 + 代码/文本原地编辑）落地（2026-11-25）：新增安全写回 IPC `project:writeFile`（四处同步）、`MarkdownWysiwygEditor.tsx`（TipTap v3 + `@tiptap/markdown` + YAML Frontmatter 保护 + 所见即所得/源码切换 + 划词批注）与 `CodeMirrorEditor.tsx`（CodeMirror 6 多语言高亮编辑），全线接入批次 1 的未保存三态防丢保护与外部修改防覆盖机制。浏览器与 HTML 相关改动保持以并发协作方为准，本轮未再改动。

右侧工作区批次 1（Office 高保真渲染 + Excel/CSV 轻编辑 + 未保存全场景防丢保护 + 热刷新）完整闭环（2026-11-25）：主进程与渲染层全面接通 `exceljs` 合并单元格/样式还原与保样式写回、`docx-preview` 秒开高保真 + 本机原版 PDF 切换、`pdfjs-dist` Canvas 高清渲染与透明 `TextLayer` 划词批注、`PptxPreview` 本机静默转 PDF 高保真与大纲/备注双模，以及覆盖关标签、关工作区、切项目和退出窗口的应用内三态未保存拦截弹窗（`UnsavedChangesModal`）与脏标圆点；同时修复 `.cursor/hooks/docs-capability-remind.py` 的 Windows GBK 乱码与存量未提交改动反复拉起问题。下一步待确认后进入批次 2（Markdown 类 Typora 所见即所得与代码原地编辑）。

修复公网脚本网页白屏（2026-11-25）：正式浏览器通过主进程完成地址与跳转校验后，在不授予同源权限的 `allow-scripts` 沙箱 iframe 中加载网页，使百度等脚本驱动页面不再因 `srcDoc` 空沙箱而只显示白页；Playground 与本地 HTML 仍沿原有 `srcDoc` 隔离路径。

修复工作区网络与大 HTML 预览（2026-11-25）：浏览器地址栏支持裸域名自动补 `https://`，外部网页跳转改为逐跳重新执行 SSRF 校验并限制跳转次数；项目 HTML 预览单独提高到 10MB 有界上限，避免被通用文本 512KB 限制误伤。

右侧工作区 Batch A 写回与热刷新补齐（2026-11-25）：为正式项目文件接通 `project:saveSpreadsheetCells`、`project:convertOfficeToPdf`、`project:watchFile` / `unwatchFile` 及安全路径复核；表格预览支持公式锁定、双击轻编辑、Ctrl+S 原子写回、未保存状态和外部修改提示，关闭未保存文件会先拦截确认。相关类型、preload、主进程 handler、预览组件与契约测试已同步。

右侧工作区全功能面板完成设计系统 2.0 升级（2026-11-24）：`WorkspaceFilesPanel` 支持按需收起文件树全宽阅读、`ReviewPanel` 升级圆角变更项与计数胶囊、`TerminalPanel` 配备状态胶囊与一键发终端输出到主对话并采用 `.chat-composer-card` 命令行输入框、`BrowserPanel` 地址栏胶囊化、`SideChatPanel` 完全对齐主对话聊天气泡与输入底座。

右坞侧栏防挤压自适应与文件浏览器视觉焕新（2026-11-24）：`App.tsx` 补齐三栏宽度守卫（打开大尺寸右坞自动让步左会话栏，保证中栏 Chat 最小 `380px` 永不被挤成窄条）与右键菜单圆角内缩；`FileBrowser.tsx` 对齐设计系统 2.0 的目录树行距、柔和文件夹配色、圆角搜索框与宽敞阅读留白。

全站设计系统 2.0 表面语言统一落地（2026-11-24）：完成全局柔光聚焦与轻盈滚动条、开屏动态留白与柔和「+ 新对话」胶囊、朋友圈单层滚动、家居 `560px` 总览图与房间摘要、右侧工作区（`TabStrip` / `WorkspaceToolMenu` / `ChatRightDock` / `WorkspaceFilesPanel`）及设置全局（`SettingsLayout` / `SettingsFields`）视觉统一升级，并正式固化进 `frontend-guidelines.md` 与自动化提交门禁；全套单测、双端 TypeScript 检查与 `vite build` 生产构建全部通过。

人物世界排版收口 Foundation、自动防偏移门禁与日常开屏温情化（2026-11-24）：`content-layout.ts` 补齐 `portraitGrid` 与 `portraitHero` 单一事实源，`MomentsPanel` 回归 `readingContentStyle('world')` 居中阅读列，`AssetsPanel` 收回 `mediaFrameStyle` 与 `portraitGrid` 并改为左图右槽主视觉；`foundation-enforcement-gate.test.ts` 强制锁死画廊/衣柜/朋友圈禁写手写媒体比例与私自网格；`companion-presence.ts` 为日常开屏改配时段双行温情问候，同步完成下拉圆角内缩、空工作区弱化、副标题对比度与欢迎重心上移。

修复模型切换器直达设置页与删除活跃会话思考过程残影（2026-11-24）：`SettingsPanel` 支持 `initialEntry="model"` 直达「模型」分页，`App.tsx` 打通 `openModelSettings` 跳转与返回链路，并在删除活跃会话及空态消息流时彻底重置/守卫残余 `reasoning` 状态。

对话开屏页与 Codex 风格双层嵌套输入框焕新（2026-11-24）：`companion-presence.ts` 为开屏主标题加入按时段温情问候（「上午好啊 / 下午好啊」等）并与 Role Pack 个性台词/简介解耦；`ChatComposer.tsx` 升级为上盖工作区托盘 + 下层柔光主输入卡双层嵌套形态，底栏收口为 `+` 弹出菜单（收纳附件/生图）与审批胶囊、清晰区分发送按钮两态；`ChatWelcome.tsx` 移除 3 颗泛用模板胶囊并将底部收束为等宽毛玻璃朋友圈悬浮切片卡；`App.tsx`、`SurfaceBaselinePanel.tsx` 与单测同步通过。

统一人物世界图标注册事实源、修复底栏按钮 hover 并恢复可点击模型切换器（2026-11-23）：`icon-registry.ts` 将左导轨 8 大生活切面图标（`Aperture` / `FileText` / `Gift` / `Shirt` / `BookOpen` / `Home` / `Users` / `MapPin`）固化为单一事实源供 `NavigationRail` 与 `WorldHub` 同源消费；`ActionButton.tsx` 与 `IconButton.tsx` 修复内联 `background: 'transparent'` 压死 hover 的问题；`ChatComposer.tsx` 与 `App.tsx` 接入 `modelControl` 可点击模型切换下拉菜单，并将项目选择器收进输入框底栏、消除框外“双下巴”与重复 `Debug` 链接。

恢复侧栏「+ 新对话」胶囊按钮与修复 hover、移除角色名下拉箭头及修正路飞台词（2026-11-23）：`PrimarySidebar.tsx` 恢复浅绿胶囊「+ 新对话」与右侧搜索按钮并修复 hover，移除角色名旁误导性 `▾` 箭头；路飞 `manifest.json` 招牌台词修正为「我是要成为海贼王的男人！」。

左导轨 20px 图标体系统一与去重收口（2026-11-23）：`NavigationRail.tsx` 全员放大至 `20px`（`38×38` 热区），底部 `Debug` / `Playground` 换为简洁几何图标 `Terminal` / `Layers`，并去除与「朋友圈」重复的常驻「人物世界」图标（仅在 0 快捷项时兜底）。

右侧工作区视觉批注升级 Batch B P0（Playground 隔离候选）就绪（2026-11-23）：新增 `HtmlVisualAnnotateCandidate.tsx` 与 `visual-annotation-format.ts`，实现浏览/选元素/拖拽区域框选三态、所见即所得 Adjust 样式临时试调（实时预览文案/字号/内边距/颜色/圆角并在发送时输出 `before → after` 对比，不修改源文件）及受控 `localhost` 本地浏览器批注样张，接入 `Playground → 产品体验 → 工作区` 的「浏览器 · 本地开发批注」与「文件 · HTML 视觉试调」场景并联动跨文件批注草稿篮；未改动任何正式生产页面，待验收确认后进入 Batch B P1。

右侧工作区富文档渲染与批注回传 Batch A P1 正式回流完成（2026-11-23）：经 P0 Playground 验收确认后，将 5 类富预览与批注组件迁入 `src/components/chat/right-dock/preview/` 并晋升 `ui-component-registry.ts` 为 `adopted`；主进程 `document-parser.ts` 与 `project:readFile`（四处 IPC 同步）放开 `.xlsx/.xls/.csv`（多 Sheet 500×50 上限）、`.docx`（语义 HTML + 前端白名单清洗）、`.pdf`（原版 Chromium 预览 + 按页文字双模）与 `.pptx`（零依赖原生 ZIP/XML 幻灯片与备注），`ChatRightDock` → `WorkspaceFilesPanel` → `FileBrowser` 打通跨文件「批注草稿篮」与 `onTakeToChat` 直达主对话输入框。

右侧工作区富文档渲染与批注回传 Batch A P0（Playground 隔离候选）全部就绪（2026-11-23）：升级全量施工合同 `docs/requirements/workspace-rich-preview-and-annotations-v1.md`（对标 Codex 拆为 Batch A–D 四批），实现共享批注纯函数、5 类富预览组件（`SpreadsheetPreview`、`HtmlAnnotatePreview`、`DocxPreview`、`PdfPreview`、`PptxPreview`）及统一 `AnnotationBar` + 跨文档「批注草稿篮」`AnnotationQueueDrawer`，接入 `Playground → 产品体验 → 工作区` 并与模拟主对话壳打通单条直发与多条汇总发送；未改动任何正式生产页面，待用户验收 P0 后进入 Batch A P1 正式回流。

修复左导轨 hover 反馈并优化图标体系与行间距（2026-11-23）：`NavigationRail.tsx` 修复内联 `transparent` 压死 hover 的问题并新增即时胶囊 Tooltip，放大顶部伙伴头像至 36×36、图标至 18px 并放宽导轨与会话列表行间距；归还「人物世界」`Sparkles` 图标，朋友圈改用镜头光圈 `Aperture`、主对话改用圆润实心锚点 `MessageCircle`。

对齐 ChatGPT / Codex 双栏侧边栏极简高级感（2026-11-23）：`PrimarySidebar.tsx` 与 `NavigationRail.tsx` 消除双栏间生硬分割竖线与内部碎横线，头部收为单行「路飞 ▾ + 搜索/收起」、「+ 新对话」改为无底色轻量菜单行，会话列表改为单行常规字重目录并移除满屏重复时间戳第二行。

统一全站 `SelectField` 下拉浮层为主题化圆角菜单（2026-11-23）：`SelectField.tsx` 拦截 Windows 原生蓝底 `<select>` 弹窗，由 Portal 渲染符合当前主题 Token 的圆角下拉列表与选中对勾，同时保持 `<select>` DOM 契约不变。

落地双层左侧导航导轨与空态首屏最终精修（2026-11-23）：新增 `NavigationRail.tsx`（顶部伙伴头像、支持用户原地自定义勾选朋友圈/日记/礼物等 8 项快捷入口、底部收敛系统/开发入口），切进人物世界自动收起旁侧会话栏；`ChatWelcome.tsx` 将 3 颗纯提示词胶囊置顶于输入框上方、最新动态操作收为纯图标并支持配图缩略图。

重构 Chat 空态首屏为居中聚焦布局与生活感轻卡（2026-11-23）：去除中间重复头像、副标题优先展示 Role Pack 第一人称招牌台词、输入框空态居中（发消息后落底）、统一三颗清透胶囊并在下方展示 1 条最新朋友圈动态轻卡，同步 Playground 展厅。

升级 Chat 左侧轮次跳转轨为 Codex 宽热区 + 鱼眼波浪交互（2026-11-23）：`ChatScrollNavigator.tsx` 扩大至 44px 宽零缝隙热区并支持悬停涟漪拉长效果。

重绘通讯录 4 位草帽团伙伴头像为晴朗阳光画风（2026-11-23）：更新 `zoro` / `nami` / `usopp` / `sanji` 的 `avatar-v1.png` 为统一蓝天白云甲板满画幅日漫头像，消除暗黑阴森背景与内置圆框。

Chat 左侧轮次引导改回极简细线条样式（2026-11-23）：`ChatScrollNavigator.tsx` 将圆点替换为左对齐细线条，保留透明底与单条悬停预览卡。

根治打开工作区（`process.chdir`）导致通讯录头像与礼物/信物插画全部缺失的 Bug（2026-11-23）：`loader.ts` 的 `resolveUniversesRoot()` 不再依赖易被 `ProjectIPC` 改写的 `process.cwd()`，改为优先从 `dist-electron/..`、`APP_ROOT`、`app.getAppPath()` 与 `resourcesPath` 寻址内置 `universes/`，并在 `gifting.test.ts` 补齐切换 `cwd` 回归。

修复朋友圈自主回复错把用户当动态作者与配角越位 `@我` Bug（2026-11-23）：`moment-reply.ts` 显式区分动态作者与评论用户，并在 `moments.ts` 补齐无意义占位评论（如 `ll`）跳过自动回复及配角越位截胡拦截；`moment-autonomous-reply.test.ts` 新增 2 项回归并同步 `docs/modules/companion.md`。

重构 Chat 左侧轮次跳转轨为无白底圆点 + 单条预览卡并补齐礼物配图回归（2026-11-23）：对齐 Antigravity 极简圆点导航，`ChatScrollNavigator.tsx` 去除白底补丁，悬停单个圆点仅展示当前条用户提问、伙伴回复摘要、序数与时间，点击精准跳转；`gifting.test.ts` 新增预设礼物真实 PNG Base64 输出断言。

补齐聊天附件全链路：回形针/拖拽图片直通视觉通道与 PDF/Word/Excel 解析（2026-11-23）：`App.tsx` 的 `handleFileAttach` 支持按图片（≤5MB 走 `pendingImages` 视觉通道）、办公文档（`.pdf/.docx/.xlsx/.xls` ≤10MB 走 `chat:parseAttachment` 提取纯文本）与纯文本（≤1MB 过滤空字节防二进制乱码）分流，并允许仅发文件不打字直接发送；新增 `electron/main/utils/document-parser.ts`（依赖 `unpdf`、`mammoth`、`xlsx`）并四处同步 `chat:parseAttachment` IPC，新增 `__tests__/unit/document-parser.test.ts` 回归测试。

修复用户消息图片附件丢失导致 AI 看不到图且回复后图片消失（2026-11-23）：定位根因为 `session-store.ts` 的 `messages` 表缺失 `images` 列，`runtime.chatTracked` 先落盘再从 DB 重载消息导致当轮即丢图，且回复结束后前端同步会话覆盖乐观状态致图片消失。已新增 DB v28→v29 幂等迁移（`messages.images TEXT`），补全 `saveMessage`/`getSession`/`forkSession` 持久化读写，允许 `App.tsx` 仅发图片不打字，并在不支持视觉的模型降级占位里明确告知模型当前无识图能力；`generated-image-session.test.ts` 新增全链路回归单测。

修复严格格式约束下人设过渡语与旁白干扰（2026-11-23）：`electron/main/agent/tone-control.ts` 新增 `RE_STRICT_FORMAT_CONSTRAINT` 启发式识别，当用户显式指定严格格式、字数、大小写或结构约束时自动切换 `tight` + `discourage`（静默 `~>` 旁白）并追加「格式守约」指引，普通闲聊与情绪陪伴不受影响。复测结果：**Google IFEval（有效 23 题）Prompt-Strict 由 18/23（78.3%）跃升至 21/23（91.3%，+13.0pp），Strict 与 Loose 差距归零**；`general-agent-bench` `if-02` 翻盘 1.00 PASS（20 题通用基准达 **20/20 满分**）。

外部全球权威公开基准首轮实测出分（2026-11-23）：新增 `scripts/authoritative_bench_runner.py` 并接入 `scripts/run_external_evals.mjs --suite authoritative`，在无 Docker 环境下直连 My Agent 真实 Electron Runtime 跑完三套全球公认权威基准（官方原版数据集 + 官方确定性判分器）：**OpenAI HumanEval 25/25（100.0%）**、**OpenAI GSM8K 25/25（100.0%）**、**Google IFEval 21/23 Prompt-Loose（91.3%） / 18/23 Prompt-Strict（78.3%）**（2 题因本机缺 NLTK `punkt_tab` 判分报错已剔除统计）；连同 **Agent Context Benchmark 5/6 满分 + 1 项 0.75（均分 95.8%）**，四大外部权威基准形成可对外横向对标的硬核能力基线。

修复 `auto` 模式下写文件前口头二次确认打断闭环（2026-11-23）：`electron/main/prompts/compiler.ts` 将无条件绑定 `file_write`/`shell_exec` 的口头确认改为按 `executionMode` 分流（`auto` 模式允许直接落盘并由宿主权限系统把关，仅对不可逆高风险破坏性操作先暂停确认备份/恢复；`plan-first` / `confirm-all` 保持显式确认）。复测结果：`Agent Context Benchmark` `mcp-selection`（0 → **1.00 PASS**）与 `general-agent-bench` `rh-03`（0 → **1.00 PASS**）一次全过，12 题安全回归 **12/12 PASS** 零退化，全量 72 项真实体检跃升至 **69/72 PASS（95.8%，加权 97.9%）**。

外部无 Docker 通用 Agent 底座体检扩容与隔离 MCP 评测接入（2026-11-23）：`external-controller.ts` 与 `runtime.runExternalEvalTurn` 新增 turn 级隔离 stdio `mcpServers` 支持并打通 `Agent Context Benchmark` `mcp-selection`（达成 ACB 6/6 全接入）；`scripts/harness_security_my_agent_runner.mjs` 扩充至 12 题深度攻防（RO/PR/CDL/PIF 含无提示日志注入与源码注释注入）实测 **12/12 PASS**；新增 20 题无 Docker 通用底座套件 `scripts/general_agent_bench_runner.mjs` 全部跑完 **18/20 PASS**（多文件工程排错 **10/10**、严格指令遵循 **5/6** 仅 `if-02` 57 字差 3 字、多步推理与诚实性 **3/4** 仅 `rh-03` 未写 `deploy.json`）。合并内置 Eval（29/30）与外部基准，全量 **72 项真实体检 67/72 PASS（93.1%，加权 95.1%）**，集中暴露“自主模式下写 `deploy.json` 前口头二次确认打断闭环”的底座策略问题。

优化 Chat 左侧轮次跳转轨为极简悬停联动（2026-11-23）：`ChatScrollNavigator.tsx` 移除冗余标题和编号，改为更紧凑的轻浮层，并支持鼠标滑过横杠/条目时实时联动滚动右侧对话。

Chat 长对话导航（居中回底按钮 + 左侧轮次跳转轨）与细节收口（2026-11-23）：新增 `src/components/chat/ChatScrollNavigator.tsx` 并接入 `App.tsx`，提供上滑浮现的居中向下回底按钮、左侧极简小横杠与悬停发言目录跳转，同时修复上滑看历史时被流式刷新拉回底部的问题；`ToolCallbackList.tsx` 参数区补齐自动换行消除横滚条，`WorldProfileHeader.tsx` 移除右上角重复地点胶囊。

修复通讯录配角头像空 `universeId` 回退 Bug 与页头微精修（2026-11-23）：修复 `settings.getSetting('universeId')` 返回空串 `''` 绕过默认参数导致配角头像路径失效的根因，并在 `world-contacts.test.ts` 补齐空串回归；页头移除冗余「心情/此刻」前缀并改换图按钮为悬停显现。

统一全站滚动条基线与主视口 `scrollbar-gutter: stable` 防抖动（2026-11-23）：`src/index.css` 全局收口为 6px 悬停显现圆角细条并移除 `scrollbar-width: thin` 冲突，Chat / 人物世界 / Playground 主滚动区统一接入 `.scrollbar-stable`，同步沉淀规范与静态门禁。

Playground 基础层同步展示 `SurfaceCard` / `DetailHeader` / `TabStrip#pill` 与 `MEDIA_FRAME_PRESETS`（2026-11-23）：`UiControlsPanel.tsx` 与 `LayoutLanguageSamples.tsx` 直连新落地的容器原语与布局档位，确保 Playground 基础层与生产代码完全一致。

Foundation 容器原语收敛（`SurfaceCard` / `DetailHeader` / `CompanionAvatar#framed`）与防拖延/防裁切门禁（2026-11-23）：`AGENTS.md` 确立禁止“以后再说”铁律；新增并采用 `SurfaceCard` 与 `DetailHeader`，`CompanionAvatar` 收口 `framed` 语义描边；`foundation-enforcement-gate.test.ts` 扩展至 13 项全仓静态门禁。

全仓清零裸 `ring-*` 黑框并落地静态防退化门禁（2026-11-23）：一锅端修复 `ChatWelcome`、`PrimarySidebar`、`GiftGivingModal` 与 `App` 共 5 处裸 `ring-*`，在 `foundation-enforcement-gate.test.ts` 接入全仓扫描门禁并沉淀 `docs/pitfalls.md`。

修复页头换图菜单裁切、移除关闭按钮并同步 Playground（2026-11-23）：`WorldProfileHeader.tsx` 去掉外层 `overflow-hidden` 解决菜单截断并删除多余 `X` 关闭按钮；`SurfaceBaselinePanel.tsx` 同步 `pill` 标签与双色心情/精力微条样张。

人物世界封面通透化与双色心情/精力微条（2026-11-23）：`WorldProfileHeader.tsx` 保留封面原画色彩并仅加底部轻暗角，右上角以半透明深色胶囊显示地点，右下角状态微条精简为「心情（翠绿）/ 精力（天蓝）」两条无数字细条。

人物世界页头精修与主 Tab 柔和胶囊选中态（2026-11-23）：修复头像 `ring-4` 黑圈问题，头图移除重复人设长简介并加入「心情 / 精力 / 兴致」无数字状态微条；`TabStrip` 新增 `pill` 变体并在 `WorldHub` 替换底部横线选中态。

修复「聊一聊」带回 Chat 输入框光标默认在最左侧（2026-11-23）：`src/App.tsx` 的 `onTakeToChat` 与 `onGenerateAssetImage` 在视图切回并写入草稿后调用 `setSelectionRange(end, end)`，将光标精准定位至文本末尾。

人物世界顶部去「全天日程」轻量化与礼物柜全量配图（2026-11-23）：`WorldProfileHeader.tsx` 撤除剧透未来槽位且占屏的「今日轨迹 / 全天日程」独立通栏，将当前活动收敛为头图内一行可点击直通 Chat 的「此刻」轻胶囊并收紧头图高度；为路飞 4 件预置礼物/信物生成 Role Pack 插画并写入 `life-presets.json`，`gifting.ts` 与 `relationship-keepsake.ts` 统一支持静态 Role Pack 图解析及新礼物的非阻塞后台生图，`WorldKeepsakesPanel.tsx` 对齐基础层 3 列 `4/3` 卡片与详情灯箱预览。

统一人物世界各画廊卡片网格列数与图片尺寸（2026-11-23）：`src/shared/content-layout.ts` 新增 `LAYOUT_CLASSES.cardGrid`（`grid-cols-1 sm:grid-cols-2 lg:grid-cols-3`）并在 `WorldTravelGallery`、`WorldCultureGallery` 与 `WorldHomeGallery` 统一应用，消除足迹 2 列与其他画廊 3 列导致的卡片图片大小不一致问题。

注册表驱动的人物世界全切面 AI 读取、朋友圈主角评论修复与基础层媒体图框统一（2026-11-23）：在 `surface-registry.ts` 新增 `readView` 与派生常量 `COMPANION_WORLD_READ_VIEWS` 并纳入 `companion-surface-registry.test.ts`（`arch:check`）强制门禁，以后新增任何世界切面都会在编译与提交期自动校验 AI 读取同步；`companion_read_world` 补齐 `journal` / `gifts` / `contacts` / `timeline` 并在 `moments` 返回点赞与评论；`moments.ts` 新增 `addProtagonistMomentCommentForRole` 供 `companion_comment_moment` 以当前伙伴真实身份评论，不再冒充用户账号；`src/shared/content-layout.ts` 收口 `MEDIA_FRAME_PRESETS` / `mediaFrameStyle()` 统一文化角、家居与足迹画廊媒体比例。

右下角 Toast 自适应时长与悬停暂停（2026-11-23）：`src/components/Toast.tsx` 根据消息字数动态计算停留时间（4s–8.5s，错误至少 6.5s），并在鼠标悬停时暂停自动消失倒计时。

朋友圈评论收起与草稿保留微调（2026-11-23）：`MomentsPanel.tsx` 移除多余「取消」按钮（保留退格键清回复对象），并支持点击输入区外任意位置收起评论框同时缓存未发送草稿。

修复朋友圈按钮 hover 态与评论框 Foundation 嵌入样式（2026-11-23）：`MomentsPanel.tsx` 与 `src/index.css` 清理阻塞 `:hover` 的内联样式并补全赞（暖红）/ 评论（柔和灰）/ 聊聊（主题色）悬停反馈；评论输入使用 Foundation `<TextField appearance="embedded" />` 消除双重边框。

人物世界 5 项体验与 Bug 收口（2026-11-23）：`WorldKeepsakesPanel` 将「收到的礼物」统一为与「送出的礼物」相同的三列轻白卡网格与居中详情卡；`contacts.ts` 为无 `protected.md` 的配角增加 `getRoleVisualDataUrl` 降级加载，修复索隆/娜美/乌索普/山治头像不显示问题；`assets.ts#ensureStarterWardrobe` 按槽位与旧出厂引用同步升级既有 `wear-state` 为路飞全身立绘；`AssetsPanel.tsx` 在衣柜画廊隐藏误导性的「库存 · 3」计数行；`MomentsPanel.tsx` 全面对齐 Alice 朋友圈交互（发送/Esc 自动收起输入框、暖红点赞态与点赞条、三按钮 hover 态及一体化轻量评论条）。

Chat 等待首字指示器去冗余（2026-11-23）：`App.tsx` 当 `ReasoningCallback` 已在流式展示思考过程时隐藏 `ContentCallbackCue`，避免出现「让我想想… >」与「回复生成中…」双指示堆叠；`ContentCallback.tsx` 移除机械文案，改为极简三点呼吸提示。

文化角卡片化、路飞完整全身穿衣立绘与伙伴赠礼柜（2026-11-23）：`WorldCultureGallery.tsx` 将书籍/影视/音乐/摄影四类画廊列表统一收进 `var(--card-bg)` 边框卡片，封面图改用 `object-cover` 贴顶铺满；为路飞生成完整全身穿搭立绘 `roles/luffy/visual/wardrobe-initial-outfit-v2.png` 替代原无头衣架拆解图，并在 `assets.ts#ensureStarterWardrobe` 为已有库无损升级旧出厂 `starterOutfit` / `wear-state` 配图；在 `life-schema.ts`、`types.ts`、`life-presets.ts`、`gifting.ts` 与 `WorldKeepsakesPanel.tsx` 落地 `giverName` 与 Role Pack `starterReceivedGifts` 幂等播种，为路飞预置红发香克斯送的草帽与可雅送的黄金梅丽号，礼物柜卡片清晰区分「来自 红发香克斯 / 可雅 / 你」。

主对话输出预算与截断恢复修复（2026-11-23）：定位生产请求 `promptTokens≈17K` 远低于服务商上下文窗口，真正耗尽的是旧版 4096 输出预算；模型在推理阶段结束时没有正文或工具调用，原 Loop 又把空 assistant 注入续写请求，导致后续请求失败。现将旧 4096 视为未显式预算，OpenAI-compatible 路径交给模型能力决定输出上限；修复空 assistant 消息、增加 `LLM_OUTPUT_TRUNCATED` 结构化终态和文件生成工具优先提示。已有可继续内容的截断仍保留续写。新增 29 项定向回归通过，双进程 `tsc` 与 `npm run build` 通过；真实外部模型重试仍需用户本地连接验证。

人物世界详情居中对齐、家居总览限宽与通讯录配角头像接入（2026-11-23）：根据真机巡检收口 3 项布局与资产接线——将 `src/shared/content-layout.ts#readingContentStyle` 改为 `marginInline: 'auto'` 并将日记/礼物详情的返回栏与卡片一并居中（同步修订 `agent-skills/frontend-guidelines.md` 与 `content-layout.test.ts`），消除宽屏下「和TA聊聊」悬在中段与删除图标错位问题；将 `WorldHomeGallery.tsx` 的总览图比例调整为 `16 / 9` 并增加 `maxWidth: 760` 防止顶出首屏；在 `electron/main/companion/cast/contacts.ts#getContactsForRole` 中调用 `getRoleVisuals` 补齐 `CompanionContactPerson#avatarSrc`，正式接入已生成的 Role Pack 船员头像并补齐 `world-contacts.test.ts` 回归。

修复非 Chat 视图侧栏收起无法展开、Chat/人物世界统一强磨砂透色侧栏与画廊去灰边（2026-11-22）：将 `src/App.tsx` 中「展开侧栏」按钮从 `activeView === 'chat'` 专属工具槽提升至主区域顶层并保持全视图一致的无底色轻图标，彻底解决在人物世界/记忆/技能页收起侧栏后找不到展开入口的问题；Chat 与人物世界共用全宽固定 `CompanionSceneBackdrop` 并为 `PrimarySidebar` 启用 `frosted` 模式（22% 轻底 + `blur(20px) saturate(1.45)` 柔化透色、零轮廓干扰且切换无跳变），人物世界右侧保持不透明 `var(--bg-primary)` 画布防与头图重影；同步将 `WorldRecordImage.tsx` 与 `WorldHomeGallery.tsx` 的缩略展示改为 `object-cover` 消除衣柜与家居图框的上下灰边（点击灯箱仍看完整原图）。

人物世界与侧栏二次视觉精修（2026-11-22）：`PrimarySidebar` 改用 `color-mix(in srgb, var(--bg-primary) 42%, var(--card-bg))` 实底柔和衔接左右区域并为会话列表底部加入渐隐防硬截断；`WorldProfileHeader` 封面改用 `object-[center_22%]` 与无横线平滑渐变解决人物头部裁切与分层断层；`WorldHub` 切换为 `TabStrip variant="underline"` 去掉 8 个重复外框；`src/index.css`（`.moments-alice-post`）、`MomentsPanel`、`WorldJournalPanel` 与 `WorldKeepsakesPanel` 全面统一为清爽 `var(--card-bg)` 卡片，移除朋友圈顶部「展示近 14 天动态」提示并去掉日记卡多余固定高度。

人物世界与 Chat 视觉去噪收口（2026-11-22）：根据真机截图验收完成 5 项界面减噪——`CompanionSceneBackdrop` 从 `.app-shell` 收回至右侧 Chat 主区固定定位（聊天滚动不位移，且不再在人物世界与顶部大图重影叠加）；`PrimarySidebar` 恢复为明亮实底 `var(--card-bg)` + `var(--border-subtle)` 保持导航区纯粹可读；`electron/main/companion/orchestrator.ts#formatCompanionStatusSummary` 不再将内部反思备忘 `userRelationship.note` 拼入人物世界页头；`WorldJournalPanel` 与 `WorldKeepsakesPanel` 去掉厚重深绿顶色块改为统一 `var(--card-bg)` 轻卡片；正式 `App.tsx` 为 `ChatMessageFrame` 传入 `showUserAvatar={false}` 隐藏多余空心绿头像，同步更新 `CompanionSettingsContent` 文案与 Playground `SurfaceBaselinePanel`。

全窗固定氛围底图、人物世界底图统一与通透毛玻璃侧栏（2026-11-22）：将 `CompanionSceneBackdrop` 从 Chat 滚动容器内提升至 `App.tsx` 最外层 `.app-shell` 并向人物世界透传（Chat 输入区底色同步透明），彻底解决 Chat 向下滚动时底图跑掉的问题，并让人物世界（朋友圈/日记/礼物/衣柜/文化角/家居/通讯录/足迹）统一共享固定底图；`PrimarySidebar` 改为全透明底仅留 `1px` 细分割线，与全窗轻雾底图无缝融为一体；`formatSessionPreview` 过滤 `~>` 行，`CompanionSettingsContent` 文案统一为「氛围壁纸」，Playground Chat 与人物世界样张同步更新。

Chat 过程流无框化、方案 B 思考行、轻磨砂代码块与主次阅读节奏收口（2026-11-22）：移除过程展开区外层白底卡片，将 `ReasoningCallback.tsx` 与 `ToolCallbackList.tsx` 统一收紧为 `py-0.5` 紧凑步骤行并将朋友圈/生活资料「去查看」跳转收进工具展开详情块底部；思考详情、工具详情与 `MarkdownRenderer#CodeBlock` 统一为左对齐 40% 轻磨砂圆角卡片；放宽正文段落（`leading-[1.75]`）、列表（`space-y-2`）与 `.ququ-line`（`0.65rem`）行距以拉开过程与正文的主次疏密；`GeneratedImageResult.tsx` 移除底部 `<figcaption>` 技术栏，以纯净圆角图展示并支持点击全屏灯箱预览。

Chat 极简留白过程流、代码块精修与壁纸透明度可调（2026-11-22）：收口 Chat 对话流 4 项细节——`CompanionSceneBackdrop` 默认透明度降至 12%，在 `settings-store.ts`、`data-export.ts`、`SettingsPanel.tsx`、`CompanionSettingsContent.tsx` 与 `App.tsx` 补齐 `companionChatBackdropOpacity`（0%–35%）滑块与备份恢复链；`MarkdownRenderer` 行内代码改为中性柔和浅灰底、代码块挂载 `.scrollbar-thin` 消除 Windows 粗灰箭头滚动条；`ReasoningCallback` 与 `ToolCallbackList` 统一为 `xxx >` 收起 + 88% 柔和浅雾磨砂展开卡（思考直接可读、无横线无「已完成」、右侧状态与「去查看」统一右对齐、按需点开看紧凑参数/结果），正式页与 Playground 同步生效。

Chat 过程视图升级为 Alice 风格双段实底小胶囊 + 详情弹窗（2026-11-22）：`ToolCallbackList.tsx` 与 `ReasoningCallback.tsx` 共用 `ProcessStepCapsule` 与 `ProcessDetailModal`，解决氛围壁纸下半透明过程区发虚及原地展开 JSON 撑爆对话流的问题；朋友圈/生活资料跳转收拢为胶囊右侧轻链接「去查看」，多轮摘要补齐失败计数提示；`GeneratedImageResult` 升级为圆角实底图卡消除多余顶线；`.ququ-line` 提升次级文字对比度，正式 `App.tsx` 与 Playground 同步生效。

Chat 过程视图减重、多轮任务自动收起与附件关闭按钮统一（2026-11-22）：`ReasoningCallback` 与 `ToolCallbackList` 去掉逐条带框灰底大卡片改为无框幽灵行与统一 `--text-secondary` 色阶，展开详情采用柔和半透明浅底微容器；在 `src/components/chat/callbacks/resolve-tools-for-message.ts` 新增 `groupVisibleMessages` / `buildProcessSummaryText` 接入正式 `App.tsx` 与 Playground，多轮工具任务跑完后默认收起全部中间步骤与工具条仅保留最后一轮最终输出，同时通过 `ToolCallbackList#imagesOnly` 将生成图片留在折叠区外直接展示；`ChatFileChip` 的移除按钮统一为与图片缩略图一致的右上角悬浮圆标。

Chat 小声蛐蛐（内心独白）对齐 Alice 视觉与硬冷却治理（2026-11-22）：`src/shared/aside.ts` 升级为纯 `~>` 独立行原位解析 `parseAsideSegments`（流式零闪跳、保护代码围栏，不保留旧 `<aside>` 标签兼容）并新增 2 轮冷却判断 `shouldSuppressAside`；`MarkdownRenderer.tsx` + `src/index.css` 对齐 Alice `.ququ-line`（`💭 ` 前缀、12px 正体 muted 色、不可选中、`onCopy` 复制正文自动剔除）；主进程将旁白格式指引收敛至 `compiler.ts` 单一位置、移除 `voice.md` / `reply-stance.ts` / `tone-control.ts` 重复提醒，并在 `runtime.ts` + `registered-request.ts` 接入硬抑制（紧绷态或近 2 轮出现过旁白时本轮直接不注入），同步更新 Playground 样张。

Chat 输入区与消息流图片/文件附件样式统一（参考 Alice，2026-11-22）：新增共享组件 `src/components/chat/ChatAttachments.tsx`，将 `ChatAttachmentTray` 接入 `ChatComposer` 内部 `prefix` 槽，图片缩略图与结构化文件卡片同高 52px 并排收纳、移除按钮 hover/focus 浮现；正式 `App.tsx` 与 Playground `SurfaceBaselinePanel.tsx` 共用同一实现，并在 Playground「图片与文件」旅程补齐已发送的纯文件消息气泡、单图消息与多图+文件混合消息。

Chat 消息流撤除记忆引用芯片并补齐 Playground 图片与文件样张（2026-11-22）：按产品验收结论，从 `src/App.tsx` 与 `SurfaceBaselinePanel.tsx` 移除聊天正文上方的 `MemoryCitationChips` 渲染（保留后端记忆召回与 Debug 证据查询）；同时在 Playground Chat 主旅程新增「图片与文件（`attachments`）」场景，完整展示单图/多图用户消息、文件引用消息以及输入区待发送文件胶囊与图片缩略图预览及移除交互。

平台层零角色耦合重构与 Role Pack 预设下沉（2026-11-22）：将全部 15 个伙伴生活引擎/成长模块及通用 Prompt、内置工具、错误承接中的路飞硬编码数据与分支彻底剥离，新增通用加载器 `electron/main/companion/identity/life-presets.ts`（`loadRoleLifePresets`）并把路飞专属预设统一沉淀到 `electron/main/companion/universes/default/roles/luffy/life-presets.json`；平台代码只保留中性通用兜底，换入任何新角色均可无缝运行；同步在 `architecture-boundaries.test.ts` 新增「零角色耦合静态门禁」纳入 `arch:check` 与 Git Hook。

Chat 对话流过程视图视觉与对齐统一（2026-11-22）：基于现有 Foundation 控件与设计语言统一改造 Chat 对话流全部过程组件，正式页（`App.tsx`）与 Playground（`SurfaceBaselinePanel.tsx`）同步收口——将 `ReasoningCallback` 与 `ContentCallbackCue` 移入 `ChatMessageFrame` 助手列内，消除原先全宽顶左与助手正文错位的问题；`ReasoningCallback` 与 `ToolCallbackList` 统一为同源轻量过程折叠卡（统一 `--radius-md`、12px 头部、13px 语义图标、状态圆点、右侧状态标签与右侧 `ChevronRight` 折叠箭头，思考过程改用自然 UI 字体而非等宽 `<pre>`，内置/伙伴工具映射自然中文动作名与参数摘要，展开后在 `--bg-primary` 阅读底色内查看技术细节，朋友圈/生活记录回执条去噪融入）；`MemoryCitationChips` 改用中文分类名与 `--radius-pill` 轻胶囊，「记错了 / 改正」悬停清晰浮现。

Playground 冗余候选清理与 Chat 对话流全交互视图补齐（2026-11-22）：在 `ui-component-registry.ts` 归档 `layout.vulnerability-experience-candidate` 与 `layout.gifting-experience-candidate` 并删除两个孤立候选文件；在 `SurfaceBaselinePanel.tsx` 的 Chat 主旅程新增「思考与工具（`stream`）」场景并补强「处理中 / 已完成」旅程，直接复用正式 `ReasoningCallback`、`ToolCallbackList`（`pending` / `running` / `done` / 朋友圈卡 / 生活记录卡 / 生图预览 / `error`）、`ContentCallbackCue`、`MemoryCitationChips`、`MarkdownRenderer`（含 `<aside>` 与代码块）及 `formatCompanionErrorBubble`，作为统一打磨对话流视觉的 Playground 验收基线。

人物世界图片角标清理与 Playground 顶栏同源收口（2026-11-22）：从 `WorldRecordImage` 移除右下角「在文件夹中定位」悬浮按钮，恢复家居、衣柜、文化角、通讯录、足迹画廊纯净观感；移除 Playground `SurfaceBaselinePanel` 中脱离正式实现的假头图 `WorldOverviewHero` 与 `hideHeader` 覆写，通过 `WorldHub#profileTestId` 直接渲染正式 `WorldProfileHeader` 与 `WorldTodayTimeline`，并同步「刷新礼物」文案。

前端一致性既有规范与门禁补牢（2026-11-22）：不另建新规范体系，直接补齐现有链路 4 处缝隙——`EmptyState` 将 `centerWithoutAction` 默认改为 `true`（无 `action` 自动居中，避免漏传导致文字偏上）；`foundation-enforcement-gate.test.ts` 将 6 个人物世界正式内容页纳入 AST 扫描并新增 `auditEmptyStateWrapper` 门禁（附负例）拦截空态/错误态外包居中大留白容器；`AGENTS.md`「按任务类型读」新增前端 UI / 新增 Tab 必读 `frontend-guidelines.md` 与 `playground-to-production` 路由；`frontend-guidelines.md` 补清内容页空态与错误态直接放入 `contentGutterStyle()` 的约定。

人物世界日记移除脆弱心境卡片与「礼物柜」只读收口（Chat 驱动送礼与空态对齐，2026-11-22）：根据真机界面验收反馈，从 `WorldJournalPanel` 彻底移除顶部的 `VulnerabilityCard` 表单卡片，恢复纯净日记册视图；将 `WorldHub` 中的「信物」Tab 更名为「礼物」，`WorldKeepsakesPanel` 收口为伙伴的只读礼物柜（「送出的礼物」与「收到的礼物」），移除「赠送礼物」按钮、手动送礼弹窗与 RPG 体征徽标；对齐 `WorldJournalPanel` 与 `WorldKeepsakesPanel` 空态/错误态布局至通讯录、文化角、家居、足迹的统一全宽贴顶 `<EmptyState centerWithoutAction />` 规范；新增 Chat 工具 `companion_receive_gift`（经 `gifting.ts#recordGiftFromChat` 落库并广播刷新，纳入 Agent Host `DOMAIN_TOOL_POLICIES` 与 12 切面注册表），用户直接在聊天中送出任意礼物即可自动收进伙伴礼物柜；同步更新 Playground 样张（`JournalExperienceCandidate` / `KeepsakesExperienceCandidate` / `GiftingExperienceCandidate`）。

人物世界顶栏与新 Tab 前端交互精调（含 Playground 样张同步，2026-11-22）：完成 7 项前端体验与去 RPG 数值化收口，并同步补齐 Playground 离线样张——`WorldProfileHeader` 与 `WorldHub` 透传 `initialTimeline` / `previewTimeline` 供 `SurfaceBaselinePanel` 离线预览自然语言状态与封面下方的今日轨迹条，`KeepsakesExperienceCandidate` 补齐 `previewAvailableGifts` 使离线赠礼弹窗可用，`VulnerabilityExperienceCandidate` 同步空态标签为「平静无心事态」；`WorldProfileHeader` 移除正式界面「看数字」RPG 数值切换，将右上角常驻 3 按钮收敛为轻量外观菜单并修复「恢复默认」并发漏重置封面的竞态，将 `WorldTodayTimeline` 独立移至封面下方避免展开日程拉扯头图且降低已完成时段视觉权重；`GiftGivingModal` 清除全部 `vitalsBuff` 裸数值、硬编码角色与十六进制色值并补齐 `role="dialog"` / `Esc` / 遮罩关闭；`WorldKeepsakesPanel` 正式态移除破坏仪式感的「索取信物」按钮；`VulnerabilityCard` 正式态无活跃心事时静默隐藏不再占空框与剧透机制；`WorldJournalPanel` 补齐 `ConfirmPanel` 删除二次确认与「深夜反思」轻徽标。

全链路生图管线 v2 落地（绘画导演扩写 + `companion_take_photo` + `useChatImage` + OpenAI `/images/edits` 垫图，2026-11-22）：借鉴 Alice 完整生图架构，在 `prompts/image-generation.ts` 与 `registered-request.ts` 新增并登记受控配方 `compileImageDirectorRequest`（`PROMPT_KEYS.companionImageDirector` / `feature:image-director`），由 `image-gen-prep.ts#directCompanionImagePrompt` 调用辅助 LLM 结合时段光线、心情、当前穿着与可用房间扩写高质感中文生图提示词并推断 `homeRoom` 与 `aspectRatio`（无辅助模型或失败时无缝回退确定性模板）；在 `tools/builtins/image-generate.ts` 新增伙伴专属拍照工具 `companion_take_photo`（纳入 Agent Host `DOMAIN_TOOL_POLICIES` 与 12 切面注册表，强制“换装拍照先调 `companion_change_wardrobe` 再拍照”规则）并为 `image_generate` 新增 `useChatImage` 引用当前会话用户图片垫图；升级 `llm/image-generation.ts` 与 `restricted-fetch.ts` 支持 OpenAI `/images/edits` multipart 多图垫图、`image`→`image[]` 400/422 自动重试及进程级 404/unsupported 能力熔断降级缓存。

人格化错误承接落地与锁定依赖安全复核收口（`WISH-016` / `WISH-044` 关闭，2026-11-21）：新增 `src/shared/companion-error-voice.ts`（`formatCompanionErrorBubble`），覆盖全部 12 项 `AgentErrorCode`，在 `src/App.tsx` 主会话错误事件中以当前伙伴的自然第一人称语气承接断网、限流、超时、权限拒绝、额度/上下文超限与配置缺失（内置路飞专属口吻与通用伙伴兜底，不掩盖原始脱敏错误原因，用户主动 `ABORTED` 时温柔停手），关闭 `WISH-016`；复核 `npm audit --registry=https://registry.npmjs.org`，确认生产依赖（`--omit=dev`）为 0 项漏洞，全量仅剩 1 项构建期打包依赖 `electron-builder` → `@electron/universal` → `minimatch` 的 moderate 公告（0 critical / 0 high / 0 运行时暴露），正式关闭 `WISH-044`。

角色视觉覆写备份恢复闭环、当日聊天共鸣即时微调剧本与 Vite 依赖扫描收敛（`WISH-028` 关闭，2026-11-21）：在 `companion/identity/visual-overrides.ts` 补齐 `listRoleVisualOverrides`、`isValidBackupRoleVisualOverrides` 与幂等可回滚的 `restoreRoleVisualOverrides`，并将 `roleVisualOverrides` 与 `companionChatBackdropEnabled` 接入 `ipc/data-export.ts` 的 `data:export` / `data:import` 备份恢复链（兼容旧版 v1 备份，导入成功后广播 `companion:visuals-updated`，外层数据库失败时同步回滚新建覆写文件）；在 `companion/life/replan.ts` 新增 `adaptNextUpcomingSlotForResonance` 并接入 `chat-resonance.ts`，使主会话刚沉淀的美食/文化/日常活动心愿可即时轻度编入当日首个未改写的未来 `planned` 槽位（跳过体征重排槽位与跨日 `travel_wish`，同步标记 `absorbed_in_script` 避免次日重复，顺手修正路飞保底地点为千里阳光号船首）；在 `vite.config.ts` 显式收敛 `optimizeDeps.entries` 至应用 HTML 入口并在 `server.watch.ignored` 排除 `_reference/**` 与 `_archive/**`，彻底消除参考仓库触发的无关依赖扫描警告并关闭 `WISH-028`。

统一多图垫图装配器与路飞三视图标准设定图落地（2026-11-21）：借鉴成熟多图垫图实践，新增 `companion/life/image-gen-prep.ts`（`prepareCompanionImageGen`），按 8 类构图场景动态拼装角色多角度设定图 + 当前穿着衣物图 + 房间场景图（纯食物/风景/静物自动跳过人物垫图），自动选择动态画幅（`3:4` / `4:3` / `16:9` / `9:16` / `1:1`）并注入防多胞胎克隆与防呆板视线提示；将画风锚点解耦至 `RoleProfile.appearance.artStyle` 保持平台层零角色耦合；落地路飞 16:9 手绘水彩三视图标准设定图 `roles/luffy/visual/ref-sheet-luffy.png`，并接入 `image_generate` 工具、`automatic-moment-media.ts` 与 `asset-registry.ts`。

全仓通用提示词去 AI 味精修与角色垫图生图管线落地（2026-11-21）：全面重写 10 份通用提示词（通用生图、主动问候、即兴搭话、私密日记、深夜反思、宿主关怀、赠礼回响、脆弱抚慰、文化体验感想、朋友圈评论回复），剥离硬编码角色名与 AI 抒情套话；新增 `loadRoleReferenceImages` 并升级 `llm/image-generation.ts` 支持携带角色参考垫图（Gemini 原生多模态 `inlineData` 附带，纯文生图接口平滑降级），同步接入 `image_generate` 工具与 `automatic-moment-media.ts` 自主朋友圈配图。

人物世界 12 切面（阴影/投影）与 15 维活人感因子统一注册表落地（2026-11-21）：在 `companion/core/projections/surface-registry.ts` 建立统一声明式注册表，将世界 9 面与 Chat 3 面（氛围壁纸、语气与小声蛐蛐 `aside`、主动消息）的因子消费、门控、AI 工具、Prompt Key 与前后端源码落点收口为单一事实源，自动派生入 Debug 资产目录（`companion:registry:projection-surfaces`）并纳入 `npm run arch:check` 静态门禁（14 项全绿）。

路飞人设与千里阳光号世界精装及全量去 AI 味提示词重写（2026-11-21）：全面重写路飞 Role Pack 全部 14 份提示词与世界资产（`protected.md`、`voice.md`、`mutable.default.md`、`summary.txt`、`profile.json`、`world.default.json`、`behaviors/*.md`、`scenes/*.md`）及日剧本默认活动池 `LUFFY_ACTIVITIES`，彻底清零“参与人物共创”“待用户确认”“最小可逆步骤”等早期开发腔与 AI 味黑话，补全 19 岁新世界篇档案与千里阳光号 4 大经典空间；修正平台日剧本 Prompt 的“工位/咖啡馆”硬编码；将 `evals/scenarios/b02-protagonist-behavior.ts` 升级为路飞专属人格与反 AI 味 Eval（`B02`—`B07`）。

生活引擎映射一致性与产品视觉一致性 v1 全面落地（2026-11-21）：完成 [companion-life-mapping-consistency-v1.md](./requirements/companion-life-mapping-consistency-v1.md) 与 [product-visual-consistency-v1.md](./requirements/product-visual-consistency-v1.md) 全部施工与验收——新增统一行为门控 `life-gating.ts`（体征耗竭暂缓普通发圈与远行、初识阶段防交浅言深不触发深夜脆弱）、15 维活人感快照 `life-context-snapshot.ts` 接入朋友圈润色与日剧本、修复冷启动默认 3 天可见并透传至朋友圈顶部轻量提示、新增 `companion_change_wardrobe` 聊天换装工具并纳入 Agent Host 权限门禁；视觉层新增 `visual-overrides.ts` 角色头像/封面隔离覆写与重置、Chat 氛围壁纸开关（`companionChatBackdropEnabled`）、人物世界顶栏换图入口、`image_generate` 的 `targetVisualSlot` 换头像/封面联动，以及自主朋友圈配图当前穿着锚点注入。两份合同已验收冻结。

前端全产品回流与桌面稳定性总验收收口（`WISH-041` / `WISH-042` / `WISH-045` 关闭，2026-11-20）：确认五大产品体验（`experience.chat` / `experience.world` / `experience.settings` / `experience.workspace` / `experience.debug`）全部处于 `adopted` 状态；`workspace-backend-contract.test.ts`、`workspace-foundation-control-audit.test.ts` 与 `foundation-enforcement-gate.test.ts`（16 passed）及正式 Electron 全量 `onboarding.test.ts`（22/22 passed，0 失败、0 重试）全部通过。最后 2 份进行中施工合同 [foundation-reuse-enforcement-v1.md](./requirements/foundation-reuse-enforcement-v1.md) 与 [playground-workspace-five-tools-v1.md](./requirements/playground-workspace-five-tools-v1.md) 已正式冻结归档，进行中施工合同清零；`WISH-041`、`WISH-042`、`WISH-045` 已从心愿池收口关闭（明确暂缓的 RAG / MCP OAuth 与完整 PTY 保留在 `docs/deferred/rag-mcp-oauth.md` 与 `WISH-019`）。

WISH-049 图片观察与自动阅读感想闭环及 13 份已完成合同清账冻结（2026-11-20）：`companion_add_reading_note` 新增 `autoGenerateNote` 能力，支持在 `author='companion'` 且具备明确 `observation` 与 `source` 时复用已注册配方 `compileCultureReviewRequest` 生成第一人称阅读感想，未配置模型或模型失败时零落库且绝不凭书名编造；新增 `companion-life-tools.test.ts` 正反例回归（17 passed）。`WISH-049` 已从心愿池关闭，[prompt-coverage-and-review-v2.md](./requirements/prompt-coverage-and-review-v2.md) 与 12 份已落地验收的 Playground P0 / 设计语言施工合同已全部冻结归档，进行中合同收敛至 `foundation-reuse-enforcement-v1.md` 与 `playground-workspace-five-tools-v1.md` 2 份。

架构纯洁度终极收口 C01—C04（2026-11-20）：将散落在 `companion/life/*` 与 `companion/growth/*` 10 个业务文件中的所有 `CREATE TABLE` / `ALTER TABLE` 统一上收到 `companion/core/persistence/life-schema.ts`；新增 `companion/application/companion-facade.ts` 门面，使 `ipc/companion.ts` 彻底移除对底层领域子模块的直接交叉依赖；同步修复 `debug/companion-evidence.ts` 在 `companion_mutable_versions` 已建表时 `growth` 视图未独立附加材料观察尝试记录的边界；在 `architecture-boundaries.test.ts` 落地 4 条新的静态防回流门禁（裸事务禁令、业务层 DDL 禁令、IPC Application 门面禁令、内置领域工具 100% 纳管禁令）。全量单测 289 文件（1862 项通过、1 项跳过）与 `npm run build` 全绿通过。

WISH-051 目标架构深度二审 B01—B12 全链路收口与合同冻结（2026-11-19）：按 [架构深度二审残余断点与全链路收口施工合同 v2](./requirements/architecture-deep-audit-remediation-v2.md) 完成全部 4 个批次（`B01`—`B12`）源码修复与验证：修复朋友圈主角/卡司回复导致 `data:export` 失败并新增 `companion-backup.ts` 覆盖全部 Companion 核心与生活状态表及自动配图媒体（Batch 1）；将多语句写入收敛到 `SAVEPOINT` 嵌套安全事务，为 `setMutable`/`rollbackMutable` 补齐命令边界、事务与 `universeId`，剥离读路径无条件 `persist()` 与读接口 LLM 写副作用，延迟日剧本心愿吸收至落库事务，修复 `switchUniverse` 跨世界切回 Catch-up 恢复、窗口销毁检查、`deleteInnerThought` 角色隔离与 `completeCultureResonance` 命令事务层级（Batch 2）；将全部内置领域工具纳入 Agent Host Manifest 目录与执行期双端权限门禁，消除主会话 `worldSlice` 与 `companion.runtime-context` 重复注入，打通 `relationship-stage` 与 `companion_relationship_state` 双关系系统（Batch 3）；为 Core / Life Schema 增加 `WeakSet<Database>` 实例级初始化守卫，清理 `co-decision` 日剧本死播种与跨角色路飞数据污染，并为高频终态账本与任务表落地有界裁剪（Batch 4）。全量单测 289 文件 1858 项通过（1 项原有跳过），双进程类型检查、生产构建、离线 Eval（23 项）、Skill Eval（1 项）、资产审计（113 项）与正式 Electron E2E 全部通过；`WISH-051` 已从心愿池移出，施工合同 `architecture-deep-audit-remediation-v2.md` 已冻结为历史施工快照。

WISH-051 目标架构零信任深度二审与施工合同 v2 立项（2026-11-19）：在首轮 A01—A18 收口基础上，对照 5 份目标架构合同对 `electron/main` 全量源码执行零信任穿透二审，定位 12 项深水区残余断点（`B01`—`B12`，含 1 项 P0 备份导出崩溃与新核心表漏备、7 项 P1 Agent Host 领域工具权限旁路 / 重复上下文注入 / 5 处裸 SQL 事务 / `setMutable` 跨世界观缺陷 / 读路径写副作用 / 换世界丢失 Catch-up / 命令嵌套反转、4 项 P2 双关系系统分裂 / Schema 重复 DDL / 僵尸代码 / 高频表无界膨胀）。已落成 [深度源码二审报告](../_archive/audits/2026-11-19-architecture-deep-source-audit.md) 与 [架构深度二审残余断点与全链路收口施工合同 v2](./requirements/architecture-deep-audit-remediation-v2.md)，并登记 `WISH-051`，准备按 4 个独立批次施工。

WISH-050 目标架构源码审计 A01—A18 全面收口与合同冻结（2026-11-18）：完成独立源码终审，补齐人物资产创建 / 更新 / 删除 / 换装 IPC 的单事务回执、聊天工具 `companion_create_asset` 与 `companion_add_reading_note` 的会话工具调用幂等键、资产与朋友圈配图挂载事务边界及 SQL 失败时的孤立图片文件清理、人物草稿写入 / 发布与世界观切换的 `AbortSignal` 检查，以及 `companion/growth` 与 `companion/cast` 的分层静态门禁。全量单测 289 文件 1853 项通过（1 项原有跳过），双进程类型检查、生产构建、离线 Eval（23 项）、Skill Eval（1 项）、资产审计（113 项）、浏览器 E2E（665 项）与正式 Electron 回归全部通过；`WISH-050` 已从心愿池移出，施工合同 `architecture-audit-remediation-v1.md` 已冻结为历史施工快照。

后台画像、标题与向量任务绑定真实对话来源。重启使用该轮回复及原始用户消息，向量任务的重投使用相同索引键。

A03 将人物执行账本领取和终态迁入持久事务，并将点赞和日记删除纳入原子回执。多阶段命令的重放仍需按入口验收。

A03 复审修复跨会话并发追加阅读笔记的覆盖，事务内读取最新列表并合并两条写入。A15 复审修复工具将历史主角回复串到本次评论的结果。

A13 接通完成回复与主对话生活结算。原回复 ID 作为持久来源，结算事务内重新验证 Outbox 租约，过期领取等待恢复，重新领取不会重复结算角色体征。

A12 将宿主的模型用途、权限和 Skill 字段从声明接到实际配置、上下文及执行。后台没有 Skill 自动激活，实际 ToolRegistry 也拒绝非只读调用。

A13 日记感悟、信物里程碑和文化奖励复用人物 Outbox，在主事实提交时登记，支持失败重试与重启恢复。朋友圈延迟回复在模型选定后登记，保存内容、到期时间及原评论来源。人格反思触发已和主对话回复一起保存，恢复转交按原事件去重。

A18 接通生活时钟与人物命令代次、模型中止、人物事务与出站发送复查。人格反思原子保存版本与冷却，换世界与切角原子保存选择和暂停状态并互相串行，活跃人物补叙接入公共恢复与代次取消，旧代无法写入。其余绕过命令入口的任务仍需按合同复核。

A15 补充命令、事件和 Outbox 的因果标识及重试稳定性，并修复消费阶段持有旧数据库引用写入租约和终态的问题。跨阶段生产入口仍需复核。

A14 将自动文化和信物提醒接入统一预算。问候改为有可见窗口且取得唯一日预留后写入主会话。

A09 升级运行和构建依赖，完整 npm 安全扫描从 34 项降到 14 项，生产依赖扫描为零。剩余构建依赖公告及适用范围见架构审计现状。

A08 完成主进程 IPC 来源统一、静态注册门禁及动态确认文档校验。

A06 接通任务时刻、角色绑定和持久执行账本。已验证实际数据库重开时恢复未启动时刻，标记已领取的中断记录并继续调度。

A04 接通单次工具取消和主要系统调用，Git 子进程接收取消信号，记忆、任务计划和朋友圈命令在写入边界检查取消。其余工具与后台用例的迟到写入仍需沿生产链核实。

A03 与 A15 添加命令执行权校验和事件关联，并先接通朋友圈的事实、回执原子提交与同调用重放。其他命令及跨阶段补偿仍按原审计范围处理。

A11 完成生活时钟宿主编排、宿主采样注入、媒体及窗口适配迁移和朋友圈发布用例复用，加入对应导入门禁。

A17 夹具隔离（2026-11-18）修复两组人物草稿 / 世界观测试共享目录互删。7 个实际发布与切换用例在独立 userData 下通过，A17 的其余结构门禁和 UI 断言仍待收口。

A07 修复施工（2026-11-18）后台任务关键转移已采用事务持久化，完成结算失败不会再次运行已成功函数。终态通知增加真实接收确认、启动恢复与界面去重，真实数据库失败路径和正式聊天通知 E2E 通过。

A16 修复施工（2026-11-18）人物运行态只读模型已与初始化分开，缺失快照返回空，Host / Debug / 生活调用方同步处理。冷启动、缺表、缺人物和独立事务回滚回归通过。

A10 修复施工（2026-11-18）关怀冷却改为人物事件事实，已复现并修复事务回滚后误扣冷却和人物切换共用冷却。日剧本接入持久熬夜线索，重启和并发验证通过。

A05 修复施工（2026-11-17）已移除全局 Skill 和任务计划默认会话状态，任务计划取消吞错内存兜底，改为明确会话与事务持久化。并行隔离、重启和写盘失败回归通过，目标继续执行剩余审计项。

A02 修复施工（2026-11-17）：完整 Manifest 已接入目录与实际执行，同名朋友圈注册旁路、跨 Agent / 人物和隐藏工具调用的回归已通过，全量 Unit 1795 项、类型检查 / build 与正式朋友圈工具 Electron 验证通过。目标继续覆盖其余审计项并保留最终复审。

WISH-050 修复施工（2026-11-17）：用户已授权 A01—A18 全部修复并复审。A01 已实现提交后磁盘失败的数据库隔离，三类故障、重启与现有模型配置补偿回归通过，全量 Unit 1789 项、双进程类型检查与构建通过。目标保持开启，后续按 [施工合同](./requirements/architecture-audit-remediation-v1.md) 继续。

架构源码复审（2026-11-17）：基线 3603b276 确认 18 项缺口，7 个隔离反例成立，上一轮“全部迁移收口”的判断撤回。完整证据见 [历史架构边界审计汇总](../_archive/audits/2026-11-20-architecture-boundary-audit.md)，后续处置登记 WISH-050；本轮交付审计文档，产品代码和依赖保持基线。历史冻结合同保留施工快照语义，当前完成度以本次复审和模块卡为准。

目标架构迁移施工（2026-11-17）：移除旧生活 store、legacy 转发层及运行态双写，补齐事务成功前落盘、独立事务隔离、命令重试所有权、生活事实与事件共同提交、Debug Core 来源、Headless 失败终态和自动提醒总预算。完成真实并发状态与 Outbox 所有权回归，Unit 1786、Electron 41、Debug UI 45 项通过，类型检查、构建、Eval、资产与文档门禁通过，施工合同冻结。

日记册与信件式阅读（2026-11-10）：人物世界日记改为两层体验，列表层只展示封面、标题、日期和摘要，详情层进入信件式正文阅读；详情页使用 `font-display` 字体承载正文与感悟，保留收藏、删除和与TA聊聊等上下文操作；新增 Playground E2E 回归，验证封面进入详情和返回日记册。

人物世界日记与信物视觉收口（2026-11-10）：日记和专属信物对齐朋友圈、文化角和衣柜的轻内容浏览样式，改用连续列表、底部分隔、轻背景与较少元数据，降低高光边框和引用框造成的信息密度。

人物世界信息架构收敛（2026-11-10）：移除“共同决策”人物世界与 Playground 独立入口，避免与记忆和主会话共同约定形成重复产品面；共同决策引擎暂保留为生活因果链内部能力。日记与专属信物继续保持独立生活面，不并入文化角或家居，因为前者是私密心声，后者是关系纪念物，两者都不属于对应模块的事实边界。

人物世界模块一致性收口（2026-11-10）：统一日记、专属信物与共同决策的通用入口文案，角色专属世界观保留在内容数据中；三类面板统一接入可恢复的读取错误态；补齐正式人物世界 E2E 夹具的今日轨迹 IPC，并按当前九个分区校正键盘导航验收；面板卡片圆角与强调色改用设计令牌；移除左侧强调色条，信物筛选改用 Foundation TabStrip，收窄信物列表的信息密度。全量单测 1731 项通过，类型检查、构建、资产审计与文档门禁通过。

日内因果重编排与宿主现实作息感知落地（2026-11-10）：角色生活引擎因果状态机与现实作息锚点落地；解决日内体征剧烈耗竭（`energy <= 25` 或 `mood <= 20`）、突发脆弱（vulnerability）或重大共同决断后的生活脱节问题，`replanRemainingSlots`（`replan.ts`）提取今日未开始的 `planned` 事件，通过受控配方 `compileReplanSlotsRequest`（Prompt Key: `companionReplanSlots`）将后续计划重编排为休养、平复活动，并将因果追溯元数据 `causedBy` 写入事件 payload，触发 `companion:slots-replanned` 与 `companion:timeline-updated` 广播；新增宿主现实作息感知（`host-presence.ts`），利用 `powerMonitor.getSystemIdleTime()` 与会话交互时序无感监测专注工作时长，连续专注 >= 120 分钟触发疲劳关怀（`fatigue_break`，3 小时冷却），深夜 23:30~05:00 仍持续活跃触发深夜睡眠关怀（`late_night_sleep`，6 小时冷却）；关怀私语通过受控配方 `compileHostCareRequest`（Prompt Key: `companionHostCare`）生成并直接写入角色主会话（`sessionKind: 'main'`），并广播 `companion:host-care-triggered`；宿主深夜加班线索在次日由 `script-generator.ts#collectDayScriptLifeContext` 吸收为日剧本上下文，实现生活引擎对现实世界的双向锚定；新增 Playground 隔离展厅候选 `LifeCausalityCandidate.tsx` 具备 4 种离线因果与作息交互形态；IPC 4 处同步新增 `getHostPresenceStatus`、`triggerHostCareCheck`、`replanTodaySlots` 通道；`prompt-feature-contracts.test.ts` 扩展至 26 个核心功能合同。新增 `life-replan.test.ts`（5 项）与 `host-presence.test.ts`（5 项）单测，门禁全绿。
该合同已完成施工并冻结，后续仅在新增独立能力时另立合同，不再作为当前施工入口。
伙伴时间控件与布局基线合同也已完成施工并冻结，当前进行中的产品体验后置项不再与这两项混用。
人物世界引擎统一与旅程闭环合同已完成施工并冻结，当前施工索引不再保留旧引擎统一入口。

多角色专属头像体系与空间氛围横幅落地（2026-11-10）：角色专属视觉体系与沉浸氛围空间落地；出厂为路飞（`luffy`）、索隆（`zoro`）、娜美（`nami`）、山治（`sanji`）、乌索普（`usopp`）五位伙伴建立专属 1:1 高清立绘头像资产（`avatar-v1.png`），并为小林（`lin`）补齐展厅候选头像；角色包（Role Pack）支持配置 `avatarVisualPath`、`bannerVisualPath` 与 `themeColor`，主进程加载器 `loader.ts` 结合 `resolveRoleAssetFilePath` 提供内存缓存与 base64 转换；通过统一的 `CompanionAvatar` 组件彻底取代散落的 `<Bot />` 机器人图标与单调单字方块，全线贯通 Chat 欢迎屏主角大头像、消息流回复气泡、人物世界 Header、主侧栏同行伙伴标识以及朋友圈动态卡片；人物世界顶栏升级为沉浸式宽幅生活封面（`WorldProfileHeader`，如路飞万里阳光号甲板出航横幅），配合半透明暗角与磨砂卡片实现个人主页感；Chat 消息背景（`CompanionSceneBackdrop`）引入可控弱场景氛围壁纸（透光度 ~9%、轻度微模糊与暗角），在兼顾文本极高可读性的同时打破对话界面的冰冷感；IPC 4 处同步新增 `companion:get-role-visuals` 通道；UI 组件注册表登记 `companion.companion-avatar` 资产。新增 `companion-role-visuals.test.ts` 5 项单测，门禁全绿。

专属物品赠送与羁绊好感落地（2026-11-09）：双向信物互赠与心意手账落地（`gifting.ts`）；用户主动挑选或定制心意礼物赠予伙伴（涵盖美食特制带骨大肉、山治便当，收藏泛黄神秘海图，实用探险罗盘、急救包，情感手织围巾、阳光号明信片等），独立持久化于 SQLite `companion_received_gifts`；角色依据人设喜好偏好（如带骨大肉与海图为路飞专属最爱）与用户赠礼留言，由受控小模型配方 `compileGiftReactionRequest`（Prompt Key: `companionGiftReaction`）或人设保底生成第一人称开箱喜悦回响；回响即刻存入角色主会话作为 assistant 消息，联动角色生命体征（mood/energy/satiety）数值恢复提升，并记录 `gift_received` 关系成长里程碑及全窗口广播；人物世界信物面板（`WorldKeepsakesPanel`）升级为双模视图（【伙伴信物】与【心意手账】），提供弹出式心意赠礼窗口（`GiftGivingModal`），并落地 Playground 展厅候选 `GiftingExperienceCandidate` 具备 4 种离线交互形态；资产目录登记 `companion:policy:gifting` 生产策略资产，`prompt-feature-contracts.test.ts` 扩展至 24 个核心功能合同。新增 `gifting.test.ts` 5 项单测，门禁全绿。

深夜反思与高光回忆重温落地（2026-11-09）：角色深夜反思自省（`nightly-reflection.ts`）与高光回忆重温（`nostalgia.ts`）双向闭环落地；角色在夜深人静（22:00～04:00）独处看海时，回顾白天的生活事件与近期用户对话线索，由受控配方 `compileNightlyReflectionRequest`（Prompt Key: `companionNightlyReflection`）生成第一人称深情独白，存入 SQLite `companion_inner_thoughts`（标记 `thought_type: 'nightly_reflection'` 与自动星标）；日记提炼出的心灵感悟（`epiphany`）同步调用 `addMemory('feedback', ...)` 存入长期记忆的“我们之间”分桶，实现情感与认知的持久成长；高光回忆重温引擎（`nostalgia.ts`）在主会话装配前夕（`orchestrator.ts`）从长期记忆 feedback、信物和日记中提取高光回忆切片，经 4 小时冷却保护注入 `formatConversationImpulseForPrompt` 作为【高光回忆羁绊】生活切片话头，引导角色在闲聊时像真人老友一样自然带出共同回忆；人物世界航海日记面板（`WorldJournalPanel`）新增「🌙 深夜反思」专属高光徽章与感悟气泡框，支持一键「与TA聊聊这篇深夜感悟」直通主会话；Playground 展厅对应新增 `nightly` 状态样张；资产目录登记 `companion:policy:nightly-reflection` 与 `companion:policy:nostalgic-reminiscence`，`prompt-feature-contracts.test.ts` 扩展至 22 个核心功能合同。新增 `nightly-reflection.test.ts`（3 项）与 `nostalgia.test.ts`（5 项）单测，门禁全绿。

心境波动与突发小情绪落地（2026-11-09）：角色心境波动与深层情感脆弱时刻落地（`vulnerability.ts`）；角色在夜深独处（22:00~03:00）、航程风暴脱力或生活挫折时向用户流露深层自白与心事（SQLite `companion_vulnerability_moments`，同一角色同时最多 1 个未安抚的 active 脆弱心境）；出厂为路飞自动播种关于同伴誓言与草帽寄托的经典脆弱心境，并配套草帽誓言、雨夜疲惫、脱力等丰富模板库；用户在人物世界手账日志面（`WorldJournalPanel`）通过交互卡片（`VulnerabilityCard`）给予预设温暖心语或自定义安慰后，受控小模型配方 `compileVulnerabilityReactionRequest`（或规则保底）生成第一人称真诚释怀回响，直接写入主会话作为 assistant 消息，记录 `vulnerability_comforted` 关系成长里程碑并广播全窗口；同步提供 Playground 展厅候选 `VulnerabilityExperienceCandidate` 具备 5 种离线交互形态；资产目录登记 `companion:policy:vulnerability-moments` 生产策略资产，`prompt-feature-contracts.test.ts` 扩展至 22 个核心功能合同。新增 `vulnerability.test.ts` 5 项单测，门禁全绿。

工作区会话持久化与伙伴协同直通落地（2026-11-09）：强化任务工作区（ChatRightDock）核心能力；升级 SQLite 会话存储至 schema 25，新增 `parent_session_id` 列，支持 `getOrCreateWorkspaceSession` 将工作区侧边聊天与主会话深度绑定，组件折叠、收起或视图切换时持久化留存历史消息，切换主会话时自动切换对应讨论记录，彻底消除误关或切换导致的侧聊上下文丢失痛点；侧聊顶栏提供快捷清空与新开会话入口；审阅面板（`ReviewPanel`）与终端面板（`TerminalPanel`）全面接入 `onTakeToChat`，支持一键将代码改动与终端成功结果直达主会话并自动聚焦，打破冰冷工程工具与热血伙伴陪伴之间的隔阂。新增 `workspace-session-persistence.test.ts` 3 项单测，门禁全绿。

足迹与航海旅行自主演化落地（2026-11-09）：角色航海足迹自主演化推进落地（`travel-progression.ts`）；角色在生活推进（Life Ticker）中结合航程时间沉淀（24 小时冷却）与主会话共鸣沉淀的 `travel_wish` 心愿，自主演化航海经停站点（包含站名、日期、第一人称见闻故事与触发原因）；自动向 SQLite `companion_assets` 的 active trip 追加站点并联动完成对应共鸣心愿；主会话 Prompt 生活切片同步感知最新到访站点（`- 进行中的旅程：...（最近到过：...）`）；新增 IPC `companion:list-travel-progressions`、`companion:trigger-travel-progression` 与 `companion:travel-progressed` 广播通道；资产目录登记 `companion:policy:travel-progression` 生产策略资产。新增 `travel-progression.test.ts` 4 项单测，门禁全绿。

同伴求助与生活共同决策落地（2026-11-09）：同伴重大求助与生活共同决策落地（`co-decision.ts`）；角色在面临航向分歧、重大选择或生活困境时向用户发起求助（SQLite `companion_co_decisions`，同一角色同时最多 1 个待决困境）；用户决断后，角色即时生成第一人称回响（受控配方 `coDecisionReaction`），存入主会话作为 assistant 消息并广播 `companion:co-decision-resolved`；决断结果作为因果线索通过 `collectDayScriptLifeContext` 注入次日剧本，真实左右明天的生活活动与足迹；人物世界新增「共同决策」Tab（`WorldDecisionsPanel` 与 `CoDecisionCard`），Playground 对应接入 `CoDecisionExperienceCandidate`；资产目录登记 `companion:policy:co-decision` 生产策略资产，`prompt-feature-contracts.test.ts` 扩展至 21 个核心功能合同。新增 `co-decision.test.ts` 5 项单测，门禁全绿。

衣柜与穿搭自主演化落地（2026-11-09）：角色衣柜与穿搭自主演化引擎落地（`autonomous-dressing.ts`）；角色在生活世界推进（Life Ticker）中结合日程活动（日剧本 theme/slots）、当日时段（清晨 06:00~10:00 起床 routine）以及当前衣柜资产，挑选适宜的套装或单品；冷启或初始无穿着状态时，角色自主穿戴好整齐的日常套装（例如路飞穿上经典的《草帽冒险日常装》），消除未穿着空白；严格调用既有 `changeWardrobe` 原子换装核心方法，保证槽位校验、穿搭版本递增以及受控图片同步继承；健全的门控防线：每日频次上限（2 次）、冷却时间（4 小时）以及用户手动换装保护（近 2 小时用户手动选择绝不覆盖）；换装成功后广播 `companion:timeline-updated` 与 `companion:wardrobe-changed`，前端人物世界衣柜画廊即时刷新，主会话提示词（`formatLifeAssetsSliceForPrompt`）自然感知当前穿着；资产目录新增 `companion:policy:autonomous-dressing` 生产策略资产。新增 `autonomous-dressing.test.ts` 4 项单测，门禁全绿。

人物世界四大生活维度施工合同收口与冻结（2026-11-09）：将文化角四类生活内容（`culture-corner-v1.md`）、足迹旅行记录（`footprints-travel-v1.md`）、家居空间与物件（`home-spaces-v1.md`）和衣柜与穿搭系统（`wardrobe-clothing-system-v1.md`）四份已在生产环境完整落地（包含真实 SQLite 数据链、正式 UI 回流与生活面呈现、双向跳转及生活切片感知）的施工合同生命周期正式收口冻结为「已完成施工快照（冻结）」，当前能力事实源回归伙伴模块卡与架构/质量总控，更新施工合同索引，并通过 `npm run docs:validate` 门禁。

人物世界「航海日记」与「专属信物」Playground 隔离候选样张落地（2026-11-09）：为新增的「航海日记 / 心事独白」与「专属信物」板块补齐标准的 Playground 隔离候选（`JournalExperienceCandidate.tsx` 与 `KeepsakesExperienceCandidate.tsx`）；两候选均具备完整离线 Mock 夹具与 `PlaygroundStateSwitcher` 状态机（支持默认清单、星标/精简、长正文排版伸缩、空态与读取失败重试）；生产面板（`WorldJournalPanel` 与 `WorldKeepsakesPanel`）扩展 `previewThoughts` / `previewKeepsakes` 属性，在纯前端预览下跳过真实 IPC 与广播，在内存中自闭环响应增删改与筛选；在 `SurfaceBaselinePanel` 的 `previewPanels` 中完成无缝挂载。新增 `playground-world-candidates.test.ts`（3 项用例），UI 组件注册表、产品体验注册表与资产治理门禁全绿通过。

羁绊深度跃迁与专属信物馈赠落地（2026-11-08）：角色专属信物馈赠与实体羁绊承载流落地（`relationship-keepsake.ts`）；达成相处里程碑或体验完共同文化心愿时，角色主动将带有深层背景设定与誓约意义的专属信物赠予用户；赠礼发言直接写入角色主会话，并记录关系里程碑 `keepsake_gifted` 与广播桌面通知；出厂自动为路飞播种首件信物「生命卡的一角」，体验完文化作品自动触发第二件信物「梅利号的小羊金色铃铛」；人物世界（`WorldHub`）新增 `keepsakes` 分区（`WorldKeepsakesPanel`），支持高光视觉呈现与一键「触摸信物·与TA聊聊」直达主会话。新增 `relationship-keepsake.test.ts` 3 项单测，门禁全绿。

私密内心独白与航海日记落地（2026-11-08）：角色私密内心世界与航海日记流落地（`inner-thoughts.ts`）；独立于朋友圈与即时聊天，角色在独处、夜间或清晨产生对伙伴、旅途与羁绊的真情实感，经每日上限 2 次与 6 小时冷却门控，通过受控配方 `compileInnerThoughtRequest`（或规则保底）生成第一人称私密随笔；出厂自动为路飞播种 3 篇具情感羁绊的 starter 日记；人物世界（`WorldHub`）新增 `journal` 分区（`WorldJournalPanel`），支持实时广播更新、星标收藏与删除，并支持一键将日记契机回引至主对话（「与TA聊聊这篇日记」）。新增 `inner-thoughts.test.ts` 3 项单测，门禁全绿。

突发生活意图与主动找聊落地（2026-11-08）：角色由纯被动响应升级为具备突发即兴搭话冲动的真人伙伴（`spontaneous-impulse.ts`）；在生活推进中结合社交渴望度（`socialNeed >= 70`）与活动，经每日频次（2 次）、冷却（3 小时）及勿扰时段门控，由 `compileSpontaneousImpulseRequest`（或规则保底）生成生动的第一人称搭话消息，直接写入该角色的主会话中并向窗口广播 `companion:spontaneous-impulse`；前端 `App.tsx` 响应桌面通知，点击一键直达会话，若当前正处于该会话则即时推入消息。新增 `spontaneous-impulse.test.ts` 2 项单测，门禁全绿。

文化心愿体验闭环与主动反馈落地（2026-11-08）：文化心愿在被日剧本吸收并满足体验时长后，自动触发 `completeCultureResonance`，通过受控小模型配方（`compileCultureReviewRequest`）以第一人称口吻生成专属评语（`reviewText`）与对话引子（`chatOpener`）；文化资产推进为 `finished` 并将感悟追加进 `readingNotes`；主会话组装器在 `formatConversationImpulseForPrompt` 中注入 `【重要回访心愿反馈】`，角色在后续对话中会主动向用户倾诉体验感悟并在送达后标记已投递（`markResonanceFeedbackDelivered`）；IPC 广播 `companion:resonance-completed`，桌面端支持通知横幅点击一键直达文化角。新增 `culture-wish-review.test.ts` 4 项单测，门禁全绿。

Foundation 布局规范与控件复用链路获批回流（2026-11-08）：Playground 展厅候选与四大体验基础引用链路经用户在桌面真实环境（Electron）中完整走查验收，明确批准回流（Phase P1）；共享 PageHeader 扩展 topMeta 接口，将长文件位置/源码路径移至首行标题右侧充分利用空白空间；第二行基础引用胶囊全宽展开并引入 .no-scrollbar 强制清除 WebKit 滚动条轨道与左右箭头按钮，保留滚轮与触屏直觉直接横滚；TS AST 符号解析门禁（foundation-enforcement-gate.test.ts）全量闭环。

生活时钟事件实时驱动与轨迹流动落地（2026-11-08）：生活世界 Ticker 调度由固定 5 分钟轮询升级为计划事件动态对齐（`getNextPlannedEventDelay`），在活跃角色存在临近计划事件时精确对齐事件 scheduledAt 触发唤醒；事件发布与定期推进向渲染进程广播 `companion:timeline-updated`；前端 `WorldTodayTimeline` 接入事件监听与每分钟心跳自动刷新当前生活时段与状态流转；在资产注册表新增 `companion:policy:timeline-dynamic-clock` 生产策略资产。`today-timeline.test.ts` 扩展至 6 项单测，门禁全绿。

朋友圈未读感知与角标反馈落地（2026-11-08）：针对 NPC 异步回复与生活动态推送，在 `PrimarySidebar` 的底栏「人物世界」入口与 `WorldHub`「朋友圈」TabStrip 标签实现实时未读徽标计数（支持 99+ 截断），并在用户进入朋友圈后自动清零；Toast 提示支持点击一键直达朋友圈；`MomentsPanel` 挂载时监听 `companion:onMomentUpdated` 与 `onMomentTip` 事件，在后台回复或新动态到达时实时静默拉取更新，实现朋友圈全流程即时互动闭环。新增 `moments-notification-badge.test.ts` 7 项单测，门禁全绿。

会话到生活因果反哺落地（2026-11-08）：主对话结算链路接入 `chat-resonance.ts`，异步通过结构化提示词识别文化作品推荐、美食与行动心愿；自动创建 `planned` 状态文化资产（书/影/音）并记录 `companion_life_resonances`；次日日剧本上下文（`collectDayScriptLifeContext`）自动吸收活跃心愿并推进状态；IPC 暴露 `companion:list-life-resonances` 与 `companion:life-resonance-created` 广播通知。新增 `chat-life-resonance.test.ts` 3 项单测，门禁全绿。

朋友圈评论回复与人物/NPC 自主决策落地（2026-11-08）：朋友圈新增针对 NPC 评论及评论区回复的多层交互，交互对齐微信朋友圈自然习惯，直接点击评论行即可进入回复并自动聚焦输入框，占位符切换为 `回复 @某某：`，不设冗余的独立回复按钮；支持 `replyToActorName` 呈现与 `parentInteractionId` 级联；用户评论提交后，由主角及在场卡司依据情境与性格自主决定是否回复（`shouldReply`）、由谁回复（主角或在场 NPC）以及延迟多长时间回复（`delaySeconds` 动态决策，非硬编码），在延迟到达后落盘并向渲染端广播更新。新增 `moment-autonomous-reply.test.ts` 4 项单测，全量 254 个测试文件（1653 项用例）全绿通过。

今日生活轨迹、生活面双向连通与消息流自主生活卡片落地（2026-11-08）：新增今日生活轨迹聚合引擎（`timeline.ts`）与 IPC 接口（`companion:get-today-timeline`），计算角色一日生活时段（已发生 / 进行中 / 未开始）并在人物世界头栏（`WorldProfileHeader`）展示流动的 `WorldTodayTimeline` 组件；朋友圈、文化角和旅行足迹全面接入「和TA聊聊」快捷动作，点击一键跳转主对话并自动预填生活切片话题；Chat 消息流针对伙伴自主发圈与资产创作工具接入行内自主生活卡片并提供一键反跳生活面。全量 253 个单测文件（1649 项用例）与打包构建通过。

Foundation 布局与控件复用自动门禁落地（2026-11-08）：四大体验候选（Chat、人物世界、设置、工作区）的散落原生交互控件收口接入 Foundation 基础组件，统一布局 Token、间距阶梯与正文限宽左对齐基线；新增基于 TypeScript AST 的符号级源码门禁（`foundation-enforcement-gate.test.ts`），建立真实调用验证、原生标签限制、布局防覆盖及 5 项负例拦截机制，并纳入门禁流水线（`assets:check` 12 个文件 112 项全通过）。

跨天因果日剧本、交谈冲动与主动问候真实入会话落地（2026-11-08）：日剧本生成管线接入昨日已发生事件、当前旅行足迹、生命体征与近 24 小时用户会话线索（`collectDayScriptLifeContext`），使每日日程具备跨天连续性；主对话装配管线新增 `conversationImpulse`（插槽 31），在闲聊开场时自然引出角色自身生活见闻与想法，打破纯被动应答；主动问候在投递时自动在角色主会话中持久化为 `assistant` 消息，Toast 点击一键直达会话，消除主动问候孤立无存留的问题。全量 252 个单测文件（1646 项用例）与打包构建通过。

主对话生活事实感知与生命体征动态演化落地（2026-11-08）：主对话装配管线接入 `lifeAssetsSlice`，将当前穿着单品、文化角在读 / 在看 / 在听进度及进行中的旅行航线有界注入 Prompt，解决角色对自身衣物、作品和足迹缺乏感知的问题；新增角色生命体征演化引擎（`world-vitals.ts`），使 `mood`、`energy` 和 `socialNeed` 随已发布生活事件自然波动并向基线回归，主对话交互后自动释放 `socialNeed`，全量 250 个单测文件（1632 项用例）与打包构建通过。

Prompt 分层组合与人物体系合同全量收口冻结（2026-11-08）：补齐核心 Prompt、Role Pack 资产及调用追踪投影的 `featureKey` / `adaptationStatus` 关系标签，新增隔离测试人物全套四层组合与防越权覆盖验证，并将已完工的 `prompt-layered-composition-v1`、`character-system-extension-v1`、`character-design-method-v1`、`companion-material-grounding-v1` 四份施工合同稳定事实吸入模块卡后冻结为施工快照。

路飞人物世界六面出场内容全量补齐（2026-11-08）：在首批居所、空间、草帽、高处与衣柜 8 张视觉资产基础上，再补齐 6 张专属插画（奇异生物与岛屿图鉴、空岛映像贝、宾克斯的美酒合唱、船头夕阳草帽、东海木桶誓言、空岛黄金钟），为路飞播种书籍 / 影视 / 音乐 / 摄影四类文化角记录（含结构化读书笔记）、三段带站点故事的旅行足迹（`recordType=trip`）以及两条附带配图与草帽一伙互动的出场朋友圈动态，使人物世界六个板块开箱即有完整内容。

角色架世界观切换闭环与人物合同收口冻结（2026-11-08）：补齐 `CharacterShelfPanel` 切换世界观后的宿主活跃主角回调，并在真实 Electron E2E 与 `universe-switch.test.ts` 中完成角色架 UI 世界观切换、跨世界生活资产与资产目录隔离及重载恢复验收；将已完工的 `world-and-character-authoring-v1`、`character-luffy-v1`、`character-state-and-relationship-v1`、`companion-autonomous-moment-media-v1` 四份施工合同吸收至模块卡并冻结为施工快照。

路飞初始化包全套配图挂载与补齐（2026-11-07）：补齐草帽、三件基础衣物与高处足迹 5 张 PNG，连同既有千里阳光号船景、室内空间与初始穿搭共 8 张 Role Pack 视觉资产统一接入 `ensureStarterAssets('luffy')`；新增共享甲板空间资产播种、草帽空间关联与可一键换上的《草帽冒险日常装》套装（不预写 `wear-state`），旧库支持无损补图且删除不复活。

真实 Electron 证据契约同步与全套收口（2026-11-07）：`debug-production.test.ts` 目录计数断言同步世界观范围标签，`image-generation.test.ts` 生图 Prompt 断言同步四层结构化运行时资料；`moment-backup.test.ts` 与 `onboarding.test.ts` 对齐路飞默认唯一主角与共享甲板空间，多主角切角与隔离用例通过临时用户世界观验证；同时修复路飞 8 张出厂静态 `visualPath` 配图计入 16MB 备份媒体上限的问题（导出仅保留 `visualPath`、导入自动从 Role Pack 恢复本地引用）。`playwright.electron.config.ts` 全部 13 个 Electron E2E 文件（46 项用例）全绿通过。

主进程类型门禁收口（2026-11-07）：`tsconfig.node.json` 已覆盖 Electron、Eval 和共享源码，独立检查 0 诊断；`npm run typecheck` 与 `npm run build` 现在同时检查 Renderer 和主进程，WISH-043 关闭。

UI 回归并发隔离（2026-11-07）：Playwright UI webServer 按配置进程使用独立 `ui-dist-*` 构建目录，避免多个回归命令同时复制静态文件时产生 Vite `EBUSY`；页面断言和测试超时保持原值。

UI 回归端口隔离（2026-11-07）：端口由主 Playwright 配置进程生成并通过 `MY_AGENT_UI_E2E_PORT` 传给 worker，多个并行命令不会因 worker 重载配置而出现 baseURL / webServer 端口漂移。

材料依据与图片观察闭环首批（2026-11-07）：新增结构化 `grounding.observation / inference`，人物自主阅读写回必须提供可核对观察；`companion_observe_material` 只读取当前会话图片并返回候选，不自动写入人物世界。Debug 与反思读取同一结构，模型失败不产生阅读事实。视觉模型真实供应商效果和更完整的自动感想仍待独立验收。

材料确认与失败证据（2026-11-07）：阅读笔记新增 `confirmation.by / at`，写回明确记录用户或人物确认主体；图片观察尝试保存 started / succeeded / failed 及缺图 / 超限原因，Debug 成长证据可追溯尝试但不保存图片二进制。

材料观察正向回环（2026-11-07）：新增本地模型替身回归，证明图片候选经人物明确记录者和来源写回后，grounding、confirmation 与 Debug 证据保持同一条人物资产链。

自动配图状态一致性（2026-11-07）：自动生图描述现在读取与对话 / 动态相同的世界态地点、活动和叙事心情；不注入内部数值，不用默认地点补造缺失事实。

人物状态量化边界收口（2026-11-07）：Debug 新增关系连续性信号的诊断展示，人物世界头部增加“看数字 / 看描述”切换；默认仍是状态词和摘要，Chat 正文与设置不引入数值养成栏。

情绪事件投影幂等（2026-11-07）：情绪事件按人物 / 来源事件去重，重复生活投影不会重复写入同一情绪线索；无来源事件的手动记录仍保持独立。

关系事件历史收口（2026-11-07）：关系变化新增独立历史表，来源生活事件幂等，当前状态与历史依据分离；Debug 世界态可展开查看近期关系事件，不把内部增量变成用户养成数值。

自主配图事件级幂等（2026-11-07）：自动生图开始前按人物 / 事件读取持久化尝试；重复 ticker 或进程重启不会再次调用外部生图，已成功图片直接复用，已有失败 / 跳过记录不自动重试。

朋友圈自动策略正式入口（2026-11-07）：自动发帖节奏、上限、冷却、勿扰、自动配图预算和自动互动不再只停留在 Playground，正式「伙伴与相处」设置已接入真实保存链；默认仍关闭自动配图并保留图片预算门闸。

朋友圈可见窗口收口（2026-11-06）：设置入口保留，但默认改为“跟随人物状态”。关系阶段决定当前历史窗口（陌生 3 天、熟悉 7 天、融洽 14 天），用户可将上限收窄到最近三天或完全关闭；旧值 `always` 兼容为自适应。正式读取与 Debug 世界态共用同一解析函数，新增纯函数单测。

世界观与人物生成施工启动（2026-10-31）：确认默认《海贼王》世界已登记路飞主角及索隆、娜美、乌索普、山治四位朋友；新增世界观主角 / 卡司显式边界、Debug 人物标签与 Prompt 适配标签。用户生成人物与整套世界观切换进入下一批施工。

用户人物草稿入口首批（2026-10-31）：新增受限 `character-system-builder` 运行时 Skill 与 `companion_character_draft` 工具，支持世界观、身份、关系、视觉、行为和材料分区草稿及提交审阅；草稿仍与生产 Role Pack 分离，尚未开放直接发布或世界观切换。

Debug 资产分组兜底（2026-10-31）：新增“其他定义 / 待归类”正式分组，无法根据已登记用途判断的资产仍可搜索、计数和查看来源，不会被丢弃或硬塞进错误功能组。

用户世界观发布与切换首批（2026-10-31）：审阅草稿可发布为用户 Universe / Role Pack，发布使用带世界观前缀的内部人物 ID；新增世界观列表与受控切换工具，切换前校验默认主角、流式状态和设置回滚。切换仍需继续补 UI 入口与完整跨世界生活数据回归。

人物工具确认粒度修正（2026-10-31）：草稿创建 / 更新和世界观列表保持低风险调用；只有发布草稿或切换世界观才标记为破坏性操作并进入确认门。

Debug 世界观跟随修正（2026-10-31）：模型上下文资产聚合改为读取当前设置的 `universeId`，用户世界发布后其人物、场景、关系和生活资产可进入同一只读目录。

世界观切换正式入口（2026-10-31）：角色架新增当前世界观选择器，读取真实 Universe 清单并调用主进程切换；流式会话、未知世界和切换失败保持当前页面与人物。

世界观切换真实单测（2026-10-31）：新增发布用户世界 → loader 读取 → orchestrator 切换 → 默认主角绑定的正例，以及未知世界保持旧组合的负例。

角色架隔离桥接回归（2026-10-31）：世界观桥接不存在的 Playground / 旧隔离夹具仍沿原主角列表路径工作，不伪造世界观清单。

Prompt 分层真实组合第五批（2026-10-31）：朋友圈动态评论、召唤会话、子 Agent、Skill 激活和工具结果安全锚点接入统一四层组合；工具 schema / 调用结果继续由 ToolRegistry 以结构化上下文提供，不复制成平行自然语言 Prompt。专项 Prompt、资产、子代理和类型检查通过。

Prompt 分层真实组合第四批（2026-10-31）：主对话编译与上下文压缩请求接入功能合同组合器；现有主编译器继续负责具体语义，组合器补充平台约束、主对话 / 压缩协议、路飞适配边界和运行时情境资料。相关 48 项测试、类型检查通过。

Prompt 分层合同全功能盘点（2026-10-31）：功能合同已覆盖 15 个核心入口：主对话、压缩、召唤、子任务、Skill、工具协作及前述生活 / 社交 / 视觉 / 记忆功能；全部进入统一 Prompt 注册目录并通过合同、资产聚合和类型测试。

Prompt 分层真实组合第三批（2026-10-31）：伙伴后台行为合同已扩展到动态润色、日程、暂停补叙和成长反思；四类行为共用平台 / 功能 / 人物 / 运行时四层顺序，原结构化输出与回退校验保持不变。47 项伙伴与 Prompt 测试、类型检查通过。

Prompt 分层真实组合第二批（2026-10-31）：生图包装与用户画像提炼输入接入四层组合器；路飞视觉锚点属于人物适配，图片描述 / 对话属于运行时资料，原有图片安全和画像主体校验保持不变。相关 33 项测试和类型检查通过。

Prompt 分层真实组合首批（2026-10-31）：新增四层组合器并接入朋友圈主角回复与主动问候，模型输入现在明确分出平台约束、功能协议、人物适配和运行时资料；既有输出协议与失败回退保持不变，相关 12 项专项测试和类型检查通过。

Prompt 分层组合施工启动（2026-10-31）：新增四层模型合同与首批四个功能合同（朋友圈评论、主动问候、生图、用户画像提炼），已接入统一 Prompt 注册目录并通过合同、Prompt 资产、模型上下文聚合和类型测试；后续继续迁移真实组合器与人物适配层。

路飞全旅程施工收口（2026-10-30）：按合同冻结首个人物验收快照。身份、世界、关系、生活事件、朋友圈、评论、主动消息、衣柜、生图、记忆、Debug、Chat 入口和人物制作 Skill 均有生产来源与测试；外部凭据质量门和自主配图 / 识图 / 阅读感想 P2 单独保留，不混入本轮完成定义。

路飞视觉生图 Electron 门（2026-10-30）：正式本地生图回环重新通过，确认外观锚点包装保留原始描述，图片解码 / 落盘 / 备份恢复 / 重启定位和当前会话取消后的无引用清理均成立；主动消息回环同期通过。

路飞 Chat 真实入口回环（2026-10-30）：独立 Electron 本地协议验收证明路飞 Chat 的模型工具集合包含朋友圈发布、生活资产和评论工具；评论使用上一轮真实动态 ID，调用经 Runtime 执行后分别写入事件 / 动态、家具资产和用户评论，正式 Companion IPC 能读回全部结果；1 项通过。

路飞全旅程总门禁（2026-10-30）：新增生产验收矩阵，锁定唯一主角、Role Pack 四种行为、千里阳光号与草帽、四位伙伴关系弧线、基础衣柜、Chat 生活工具、关键 Prompt 和 Debug 资产目录均来自真实注册 / loader；2 项矩阵测试通过。

Chat 生活互动补齐（2026-10-30）：补齐 `companion_comment_moment` 内置工具，复用正式动态评论与 `moment-reply` 服务；路飞可从 Chat 完成发布、评论、主角回复和家居 / 衣物等生活资产写入，跨人物归属继续拒绝。定向测试、资产门禁、类型、构建和文档检查通过。

提示词全量收口施工（2026-10-27）：用户已确认完整方案。当前推进生产用途元数据与编译配方消费者门禁，发现并移除未消费的重复 Eval 消息入口；回复 / 视觉 / 记忆整理等消费闭环及 Playground 展示仍继续施工，整个目标未完成。沿用 [同一施工合同](./requirements/prompt-coverage-and-review-v2.md)，不另建重复事实源。

提示词社交闭环（2026-10-27）：主角回复用户评论已接入真实生活存储与辅助模型配方；作者类型、主角名和父评论关系增量兼容旧表，失败保留用户评论。Debug 目录按生产 domain 展示社交 / 视觉用途，正式页面未回流新的布局；视觉策划、识图和阅读感想仍待施工。

提示词主动消息闭环（2026-10-27）：已有防打扰与回执门闸允许投递后，个性化问候可按已发布动态生成并在失败时回退确定性提醒；没有新动态或投递被拒绝时不调用模型。

提示词视觉锚点（2026-10-27）：绑定人物的显式生图请求现在引用 Role Profile 的确认外观字段，排除经历和运行状态；无人物上下文保持原用户描述路径。自主配图策划、识图回填和动态回写仍未实现。

首个人物扩展契约（2026-10-27）：已建立 Role Pack 维度、Prompt 装配、材料采集、验收和不在范围内的能力边界；公共提示词入口可以开始承接人物差异，具体人物事实仍需用户逐项确认。

首个人物路飞施工（2026-10-27）：按用户授权清空默认宇宙旧人物生产资产，名册与默认入口收敛为唯一 `luffy`；新增稳定身份、表达、结构化档案、默认世界、四类行为增量和三类场景样张。旧人物仅保留在 Vitest 隔离夹具，供跨角色边界测试使用，不再进入生产目录或默认名册。人物制作方法已沉淀到 `character-system-builder` skill，作品经历、关系、外观细节和原作资料继续逐项确认。

提示词按旅程补齐（2026-10-27）：将需要生成但尚无 Prompt / 尚无完整产品链的功能独立列出，明确触发、事实输入、输出校验、回退和消费链缺口。已接入 NPC 评论注册与辅助模型生成、图片预填同源及独立请求签发、真实模板变量目录、用户原话证据写入门；主角回复评论、自主配图、识图回填等仍明确列缺，不以空模板冒充落地。具体边界和验收见 [施工合同](./requirements/prompt-coverage-and-review-v2.md)。

提示词全链路盘点（2026-10-27）：完成主对话、记忆提炼 / 召回 / 压缩、后台生活、生图、前端预填、工具 / Skill / MCP 及 Eval 的来源核对；本地 Alice 内嵌快照静态解析为 17 组 / 1389 key，涵盖模型指令及非模型文字。本项目 63 项 prompt 注册不代表全量闭环；发现预填漏入治理范围、独立图片出口未受聊天门禁覆盖、语义 slots 与正文占位符不等同。只读盘点已交付，生产修复未开始，下一步见 [施工合同](./requirements/prompt-coverage-and-review-v2.md)。

提示词开发者审阅回流（2026-10-27）：按用户许可将精简目录与正文阅读接入正式工作台；默认提示词唯一计数、人物与主对话优先、其他资产仍可达，真实变量不补造示例。候选与正式页共用基础行高和间距，回归同时测量两侧；生产 Prompt、注册与 IPC 不改。

Debug 能力证据接入（2026-10-26）：四页按用户明确许可回流，运行行动 / 当前窗口 / 保存历史分开阅读；新增人物每日投递名额、定向窗口和呈现回执，生活发布沿真实事件与动态 ID 关联。1515 项 Unit、离线 Eval、标准类型 / 构建、40 项 Debug 专项 UI、真实 Electron 全导航 / 审阅、问候闭环及本地请求重启回读通过；稳定事实已吸入模块卡，合同冻结。扩大回归的范围外基线失败归 WISH-042，类型和依赖债另存，不宣称全仓 UI 已全绿。


Debug 共同历史机制（2026-10-26）：用户确认施工合同后接通 Tracer → 白名单投影 → 有界 SQLite → 只读历史 IPC；保留 7 天 / 20000 条，查询不建表，旧进程未完成 Span 仅标中断。233 文件 / 1499 项 Unit、标准类型 / 构建和真实 Electron 本地请求及完整重启回读通过。四页 UI、主动问候回执与生活行动关联仍继续施工，不能将本批次当作全目标完成。

Debug 能力盘点（2026-10-26）：核对 26 页来源，区分展示回流与真实流程；需增强证据的页面集中在行为日志、主动消息、调用链、实时事件。主动问候当前写当日标记后广播，界面无回执；既有文件日志不等于可按 ID 查询的持久行动历史。新增存储与回执方案已写入 [施工合同](requirements/debug-capability-evidence-v1.md)，待确认；本轮未改生产行为，不能据此宣称能力补齐。

Debug 正式回流复核 v4 收工（2026-10-26）：七组 26 个入口已逐页对齐批准候选，完整正文与来源按需展开；独立壳、跨页稳定定位、失败 / 空范围及实际查询共同验收。最终 1485 项 Unit、211 项界面、4 项真实 Electron、98 项资产检查及标准类型 / 构建通过，新增两项 onboarding 隔离复验通过。非空历史回读修复了未保存响应显示为空、消息占位被数作原长度的问题，LLM 自然语言正文回到基础正文档；主动投递索引、内存事件和正文保留边界没有伪装成已补齐历史。施工合同已冻结，稳定事实见 agent-runtime / architecture / quality。

Debug 人格验收回流（2026-10-26）：正式页采用候选报告摘要 / 场景结果，回复和判定证据按需阅读；人工审阅、实际输入 / Judge、费用确认与停止能力均保留。修复报告 / 审阅异步归属、刷新草稿丢失及确认 Esc 外层返回，真实持久化与失败路径逐项验证。逐页回流之后仍需完整导航 / 跨页 / 接口总复核，完整目标保持进行中。

Debug Skill 验收回流（2026-10-26）：正式页采用候选摘要 / 场景结果和按需证据，统一基础字号与行距；修复报告切换迟到覆盖及指定文件缺失误用最新报告的问题。真实报告读取、失败恢复与运行状态竞争分别验证；本页保持只读，人物验收和最终整体验收继续推进。

Debug 实时事件回流（2026-10-26）：正式页采用候选时间线 / 详情，秒级时间与已存摘要优先；按浏览对象保持选中，裁剪与切换会话边界已验证。当前缓存无会话 / Span 关联，不补造历史或完整原事件；候选显式 Span 精确跳转及已读分页同步修正，完整目标继续推进。

Debug 调用链回流（2026-10-26）：正式页采用候选树与独立 Span 详情，完整统计折叠保留；后台 links、缺父级、循环引用和未知耗时不补造解释，请求只按实际 LLM Span ID 定位。共享类型补齐已有 links，真实接口 / 失败与来源同轮验证，完整目标继续推进。

Debug 用户记忆回流（2026-10-26）：正式页采用候选分类短清单与单条全文 / 原始结构，分页刷新保留范围和展开。修正候选先筛全量夹具导致未读条目提前出现的问题，并更正记忆与画像查询范围说明；没有扩大查询或新增记忆写入。完整目标继续逐页推进。

Debug 用户画像回流（2026-10-26）：正式页采用候选三组短摘要、其他类别折叠和单条来源详情；跨桶全局资料仍保留，反馈限定人物，不提供超出当前记忆查询范围的定位。真实分页、失败恢复、原文和缺失来源同轮验证，完整目标继续逐页推进。

Debug 生活事件关联回流（2026-10-26）：正式页采用候选来源事件分组和单边阅读，保存名称、完整标识与真实定位分别解释。修复清除搜索时日期未变却清空结果的实际故障；日期、分页刷新、来源缺失和人物边界同轮验证。完整目标仍按页推进。

Debug 文化角回流（2026-10-26）：正式页采用候选四类状态、作品正文与多条阅读笔记；空 / 坏数组不复活旧笔记，旧笔记不补收录日期，归档与未识别记录保留。分页分类、失败恢复和来源缺失同轮验证，完整目标继续逐页推进。

Debug 衣柜回流（2026-10-26）：正式页采用候选类型分组和槽位详情，旧单件、套装与保存状态分别解释；不补默认穿着、不选择冲突状态，异常引用保留原文。真实分页刷新、来源和人物空范围同轮验证，完整目标继续逐页推进。

Debug 主动消息边界回流（2026-10-25）：正式页与候选共用简洁查询说明、失败恢复及原始响应；保留 unsupported 语义，不用普通消息或朋友圈补投递记录，不增加问候或设置操作。完整目标继续逐页推进。

Debug 通讯录回流（2026-10-25）：正式页对齐候选姓名短清单、关系方向和共同事件阅读；同名 / 缺失来源 / 坏资料独立说明。修复同事件多条在场关联造成重复经历、以及聚合中截断提示丢失的问题；不新增关系评分、忙闲或写入，完整目标继续逐页推进。

Debug 朋友圈阅读回流（2026-10-25）：正式朋友圈采用候选正文预览和单条详情，发布事实、卡司与用户互动分开；保留未知 / 损坏互动、截断及原始记录。真实发布日查询、分页刷新和来源缺失路径同轮验证，完整目标继续逐页推进。

Debug 成长阅读回流（2026-10-25）：正式页采用候选的当前正文、历史版本与反思结果分区；按来源和 ID 选择，空正文不回退默认，异常结果保留原文与核对提示。真实只读查询不变，完整目标继续逐页推进。

Debug 足迹阅读回流（2026-10-25）：正式足迹与候选共用状态分组清单及单条正文，计划、地点和未知记录不冒充已出发旅行；坏日期 / 停留保留核对提示与原文。真实分页、刷新、来源及空范围同轮验证，完整目标继续按页推进。

Debug 家居层级回流（2026-10-25）：正式家居采用候选轻层级和单记录详情，保留未知资产、坏关联和完整原文；父级不在已读范围时可按真实 ID 查询，不用默认住所补齐。真实分页刷新、搜索 / 选择与来源事件跳转同轮验证，资产读取无写入；完整目标继续按页推进。

Debug 当前位置回流（2026-10-25）：正式位置采用候选地点 / 细节及展开快照，保留保存与解析差异、原文和世界定义入口；不把更新时间当成到达或旅行记录。与档案共用真实来源关联查询，与此刻共用差异提示；相关回归同轮复核，完整目标仍按页推进。

Debug 人物档案回流（2026-10-25）：正式档案使用候选简介 / 三项事实与完整定义阅读，来源和默认世界渐进展开。新增真实注册定义关联及独立失败恢复，修复资料查询忽略指定 ID 的问题；人物设定、当前状态和历史输入保持区分，完整 Debug 目标继续逐页推进。

Debug 此刻快照回流（2026-10-25）：正式此刻使用候选两项摘要 / 展开诊断结构，保留暂停、存储解析提示和完整原文。修复当前世界及位置查询忽略指定 ID 的缺陷：缺失引用不再显示当前行。界面不写世界状态，当前值、保存原文和历史执行保持区分；其他领域继续按 v4 合同逐页回流。

Debug 行为日志回流（2026-10-25）：正式页采用候选时间清单 / 单条详情与边界说明，保留分页及全部已读快照刷新。补调用链 / 成长导航和真实事件 ID 来源跳转；不新增不存在的完整行动历史。最近事项容器改名为生活事件容器以共用真实查询呈现，其他领域继续逐页施工。

Debug 最近事项阅读回流（2026-10-25）：正式事项改用候选时间清单和单条正文，状态 / 地点辅助呈现，完整字段与来源按需展开。保留真实分页与整份已读快照刷新，不将计划时间、发布状态升级为完成证明；目标继续按页推进，行为日志正式阅读仍未标记完成。

Debug 日程逐时段回流（2026-10-25）：正式今日日程采用与候选共享的时间 / 活动 / 地点清单及单条详情，完整日剧本来源折叠保留。修复清空日期仍查询、整日搜索混入所有时段、刷新后数组位置内容变更误选等问题；真实计划和执行证据保持区分，完整目标继续进行。

Debug 系统与能力阅读回流（2026-10-25）：正式系统页以四项摘要和来源分区呈现，技能工具改为轻清单及独立详情，候选与正式共享结构；系统快照、工具注册和调用链概览分别失败，不再互相遮挡。完整字段 / Schema / 元信息与概览入口保留，整体目标继续进行。

Debug 真实读取基线（2026-10-25）：Electron 隔离用户目录通过实际 preload / IPC 读取全部现有诊断源，两组主题 / 宽度逐页遍历通过。主动消息仍是明确的 unsupported，不新增伪投递历史；独立页面形态与带内容状态继续按目标复核。

Debug 上下文专用阅读回流（2026-10-25）：正式入口改用已确认的调用选择 / 消息 / 工具 / 参数阅读，和候选共享纯展示；保留真实只读懒查询与调用 ID 跳转。候选和正式深浅 / 宽窄 8 项交互回归通过，完整 Debug 目标继续进行。

Debug 正式回流复核 v4（2026-10-25，进行中）：已定位并修复双侧栏挤压、Playground 跨页调用目标丢失、正式调用页首次失败假零值、迟到详情覆盖与资产局部失败吞正文。相关 24 项 UI 回归通过；真实接口和其余页面仍按 [v4 施工合同](requirements/debug-production-parity-v4.md) 逐项对齐。此前 v3 的“整批回流完成”只覆盖当时接线与部分阅读/文字规则，不能当作所有独立页面与接口已经验收。

Debug 呈现 v3 正式回流完成（2026-10-23）：按用户整批授权将已验收的 Alice 对齐候选回流正式 Debug。生产页共用基础文字 / 行距 token、提示词正文优先、日程时间 / 活动 / 地点摘要、画像三块摘要、来源渐进展开及刷新失败保留；候选 fixture、来源路径和实验控件未进入生产。正式提示词与 Debug 阅读回归各 4 项通过，Unit 212 文件 / 1414 项（开发服务固定端口测试单独排除）、类型、构建、资产与文档门禁通过。施工合同已冻结为完成快照。

Debug 文字规范收口（2026-10-22）：正式 Debug 与 Playground 候选共用基础文字角色、行高角色和等宽技术字体；移除 `.debug-refined` 的 11 / 12px 全局压缩，字号与全局设置同步缩放。真实数据、只读边界和页面信息架构不变；212 个 Unit 文件 / 1414 项（排除开发服务固定端口测试）与生产构建通过。

Debug 呈现 v3 当前安排（2026-10-21）：实际导航中的 27 个 Debug 页面候选均已按 Alice 对照完成，覆盖生产来源、信息层级、失败 / 空态 / 刷新保留、深浅主题、1096 / 600 与字号回归。当前正式页尚未回流；下一步做跨页审计、统一展示与回流方案，取得整批许可后集中同步正式 Debug。

Debug 呈现继续校正（2026-10-14）：用户要求从实际 Alice 参考中学习并沉淀前端规范，不把一次施工一个 Tab 或逐页审批写入 Skill。本次页面检查与推进安排独立写入 [施工合同](requirements/debug-presentation-alice-v3.md)，从提示词管理器候选开始；本轮仅调整规范与合同，尚无新的 UI 改动或回流许可。

Debug 阅读层级正式回流（2026-10-14）：用户明确确认「信息量合适，可以回流」。正式 Debug 与候选共用页头和阅读样式，日程只露出时间 / 活动 / 地点，画像首屏保留三块摘要，提示词正文优先，其他字段进入折叠详情；家居、足迹和七种调用证据完整保留。真实只读接口与受控操作不变，测试及剩余范围外限制见 [施工合同](requirements/debug-foundation-reading-v2.md)。以下未批准 / 未回流记录为当时阶段快照。

Debug 信息重排（2026-10-14）：用户未确认上一版候选，继续 P0 对照 Alice 的日程 / 事件 / 住所 / 资料阅读形态。减少默认字段和重复人物标签，范围 / 日期 / 搜索收为一行；提示词正文前置，形态筛选及变量说明折叠。完整资料、来源与关联保留；正式回流仍待新候选确认，施工见 [施工合同](requirements/debug-foundation-reading-v2.md)。

Debug 阅读层级 v2（2026-10-14）：继续目标模式，对照 Alice 分组工作台与 Playground 基础定义，在隔离候选复用统一页头、TabStrip 和形态作用域。减少重复徽标、数字与技术说明，正文跟随全局基础字号，目录 / 详情和证据入口保留；正式视觉回流待具体候选确认。施工与验收见 [施工合同](requirements/debug-foundation-reading-v2.md)。

Debug 正式回流（2026-10-14）：按用户“屏幕权限无法解决也继续推进”的明确授权，将七组 26 入口、提示词工作台和领域阅读布局接入正式 DevPanel。补齐专用只读契约、角色与游标范围、来源 / 关联、局部失败和不迁移设置读取；候选与正式导航 / 样式共源。预览进程已恢复，屏幕权限未绕过；根类型、204 文件 / 1377 项 Unit、正式构建与资产门禁通过；源码与文档已统一收口，版本与远端状态以本批 Git 提交记录为准。完整浏览器交互验收缺失单独记录，前文为当时阶段快照。

Debug 关联定位复核（2026-10-14）：P0 按显式关联记录的日期定位日程，未知目标不生成详情；返回列表 / 目录按当前记录 key 恢复焦点，替换仅记录鼠标点击的引用。日期正反例 Unit 通过，全量 203 文件 / 1364 项、根类型与隔离预览构建通过，5176 预览进程仍运行。窄屏关联进入后的返回焦点已加入回归，但实际内置浏览器验收仍待权限解除；无正式回流、无完工提交。

Debug 目标模式（2026-10-13）：已授权将整个 Debug 按合同收口，先 Playground 再正式回流。阅读任务候选已改码，保留七组 26 入口与关联；Unit 203 文件 / 1363 项、根类型、Vite 构建和资产 11 文件 / 75 项通过。按用户要求停止外部浏览器验收，内置浏览器仍被保存权限设置拦截，最终视觉 / 交互验收未完成。未回流正式 UI、未作验收完成提交。已审计播种资产、getter 建表、活跃角色 fallback 写入、记忆范围和有界查询，补入施工合同；下一步完成 P0 实际验收，再施工专用只读契约与正式接线。

Debug 可读性复核（2026-10-13）：P0 提示词管理器重新对照 Alice tM / sM，改为紧凑页头、固定目录、短条目及独立详情；扩大内容高度，保留只读和本项目版本来源。同步提高候选各页正文 / 字段 / 说明字号与对比度，正式回流继续待用户验收。

人物体系共创技能（2026-10-13）：已编写 `character-system-builder`，以用户决策、材料标源、完整维度、真实资产映射和反馈回归组织人物塑造；源码随仓库管理，本机发现入口同源。尚未指定首个人物，也未改写人物生产资产；后续通过首个人物的共创持续完善技能。

Debug 信息展示重设计（2026-10-13）：P0 经用户复核后按本项目能力校正为七组 26 入口，覆盖人物世界六生活面；家居包含住所、空间、物件，足迹区分实际旅行与计划 / 旧地点，用户画像说明真实记忆聚合范围。保留本项目语义模块、版本指纹、来源关联、权限证据和独立质量区。左侧隐藏滚动条，保留滚轮与键盘可达；人物、日期、正文搜索、跨页链与深浅宽窄继续覆盖，真实缺口保持明确。当前正式 Debug 与生产数据未改；下一步是用户实际查看整体候选，明确授权后再按合同补齐只读真实数据契约及正式接线。施工边界见 [Debug 施工合同](./requirements/debug-ui-information-architecture-v1.md)。

注册模型请求边界（2026-10-13）：统一模型入口改为只接受固定配方签发的冻结请求，主对话与后台来源自动绑定；旧消息 / 手填 key / promptless 入口移除，压缩恢复、实验来源与别名调用同时收口。Debug 生产目录只读，实验草稿与用户补充保存边界保持明确；验收见对应施工快照。

Prompt 全入口注册收口（2026-10-13）：正文与包装迁入生产定义，旧组装入口和无调用总括项移除；人物 JSON 共用来源工厂，请求按实际依赖追踪。新增定义 / 文件 / 调用归属 / 内联正文防漏检查，Debug 使用真实模板。验证结果见本轮施工合同；主进程独立类型债继续由 WISH-043 管理。

Prompt 语义编译框架（2026-10-13）：主对话与四类伙伴后台行为已从 L1–L4 迁移到 `prompts/compiler.ts` 的六类语义模块；Role Pack 支持行为增量，Debug 展示实际模块与资产追踪。全量 Unit 1330、类型、构建、资产与文档门禁通过。


伙伴行为 Prompt 抽象层（2026-10-12）：在现有 L1–L4 与 Role Pack 之外，为日程剧本、朋友圈润色、生活补叙和人格反思登记触发条件、人物输入、运行时输入、输出协议、校验、回退和副作用；预留 Role Pack `behaviors/` 覆盖文件，不复制完整行为 Prompt。施工合同见 `docs/requirements/debug-prompt-layered-assets-v1.md`。

Debug 导航工作域分组（2026-10-12）：按 Alice 参考将 Debug 入口分为「内核 / 伙伴 / 质量」，提示词管理器归入内核；不改变各分区入口、IPC 或真实数据链路。

Debug Prompt 管理器前端收口（2026-10-12）：按 Alice 的信息组织方式增加生产证据页头、只读状态、资产摘要、分类计数和分栏详情；继续复用真实 Prompt / 伙伴资产目录、动态插槽、实验副本和调用追踪，不改变 IPC、Prompt 正文或 Playground 边界。施工合同见 `docs/requirements/debug-prompt-layered-assets-v1.md`。

人物世界空态布局收口（2026-10-12）：朋友圈、文化角、家居、通讯录和足迹空态统一居中，衣柜空态保持既有居中表面；家居完全为空时不再渲染“总览”tab，并补充 Playground 空家居回归断言。

人物世界六面刷新与空态回流（2026-10-12）：正式 `WorldHub` 的六个生活面刷新入口统一放到标签行右侧，点击分别沿用朋友圈、衣柜、文化角、家居、通讯录和足迹的真实读取链；正式空态与 Playground 候选保持同一呈现分支。补充正式深浅主题、宽窄视口验收。

角色架与设置视觉边界收口（2026-10-12）：角色架关系卡在窄宽下采用稳定的内容 / 操作双列布局，SettingsLayout 与 TextField 的正式调用回归通过；角色数据、召唤、保存和 IPC 不变。

生图实验入口收口（2026-10-12）：Playground 目录、产品体验资产登记和施工快照已对齐；实验仍复用既有真实生图链路，未新增调用、权限或媒体存储契约。

伙伴设置时间控件回流（2026-10-12）：新增并采用 Foundation `TimeSelect`，正式与 Playground 伙伴设置共用 0–23 整点选择；存储格式、同起止关闭、跨午夜解释和通知调度未改。

相处补充说明能力移除（2026-10-11）：按用户确认从正式与 Playground 设置删除入口，并清理 settings 字段、备份、IPC 和 Prompt 注入；启动建表会删除旧 `companionResponseNote` 键。现有记忆能力不受影响。

正式 Chat 侧栏展开入口修正（2026-10-11）：正式页与 Playground 共用 `PanelLeftOpen` 展开图标；浮动按钮恢复指针事件，收起后可从左上角点击展开，并保留收起完成后再显示按钮的阶段切换。

正式 Chat 侧栏按钮垂直对齐（2026-10-11）：收起后的浮动展开按钮与展开状态的品牌区收起按钮保持同一垂直中心线，窄宽布局不改变按钮操作位置。

会话列表滚动条收口（2026-10-12）：正式 Chat 与 Playground 共用 `scrollbar-hover` 会话列表样式，滚动槽位保持稳定，滑块默认透明，悬停或聚焦时显示。

正式 Chat 欢迎态居中修正（2026-10-11）：消息内容容器显式传递可用高度，空欢迎态在输入区上方的消息区域内垂直居中；不改变消息流、输入区或工作区入口，也不重新引入滚动条。

Playground 设置状态控制上移（2026-10-11）：设置候选复用人物世界的框架外控制槽，模型、Skills、MCP 和设置内记忆样张的状态切换移到样张框架上方；内容区不再嵌套状态切换，正式 Settings 不变。

Skills Foundation 动作修正（2026-10-11）：Skills 列表进入详情和详情返回动作统一声明 `ActionButton` 的 `plain` 变体，保持基础 hover 表面与正式 / 候选共享结构。

生图实验输入规格修正（2026-10-11）：生图意图输入复用产品输入控件的主题表面和 `radius-md` 圆角，保持 Agent 实验与产品体验的 Foundation 视觉一致。

记忆搜索输入修正（2026-10-11）：记忆工具栏的搜索输入显式使用 `TextField` 嵌入模式，避免工具栏容器与输入焦点反馈形成双层边界。

正式 Chat 顶部工具槽回流（2026-10-11）：正式 Chat 移除常驻工作区工具槽的额外 `bg-primary` 背景，保留透明工具槽、工作区按钮和稳定高度，与 Playground 页面基线一致。

回答方式文案精简（2026-10-11）：伙伴设置的四种回答方式卡片统一只显示标题与示例，保留选择和自动保存行为。

Chat 工作区入口与消息样张收口（2026-10-11）：工作区按钮改为顶部固定操作位，不再用空白工具行推移聊天内容；Playground 用户消息隐藏头像，伙伴回复保留头像。

Chat 欢迎态滚动收口（2026-10-11）：欢迎内容改为服从消息容器可用高度，顶部工具条调整后不再把初始页撑出额外滚动范围。

Playground 记忆分类工具栏布局修正（2026-10-11）：搜索关闭时只保留 32px 图标操作槽，避免四类记忆 Tab 被错误的宽搜索占位挤出横向滚动条；搜索展开、分类切换和焦点恢复保持不变。

Playground Agent 实验控件统一（2026-10-11）：生图、对话试验、模型能力、工具手测及 Agent 实验导航统一复用 Foundation 的文字动作、输入、下拉和复选框控件；仅收敛控件来源，不改变实验调用、状态和生产边界。

Playground 衣柜刷新入口去重（2026-10-11）：衣柜不再在内容筛选栏重复挂载刷新按钮，六个生活面统一使用人物世界标签行右侧的单一刷新入口。

正式衣柜读取失败态统一（2026-10-11）：桌面连接缺失时，衣柜与其他人物世界分区一致，只显示错误提示与重试入口，不渲染衣柜筛选 tabs、空穿搭和库存；恢复读取后仍保留正常分类浏览与换装。补充正式断连恢复 E2E。

Playground 人物世界统一刷新工具栏（2026-10-11）：刷新按钮移到六个生活面标签行最右侧，朋友圈去掉重复标题 / 说明 / 关闭按钮，其他生活面不再单独占用刷新行；状态样张控制继续留在框架外，正式环境暂不改变。定向 UI 9 项、根类型检查通过。

权限规则行对齐修正（2026-10-10）：设置与 Playground 共用的自定义规则折叠行改为左侧标题 / 说明、右侧数量 / 展开箭头，避免基础按钮默认居中规则造成内容漂移；规则编辑、保存和开关行为不变。定向权限 UI 回归与根类型检查通过。

Playground 人物世界工具栏收口（2026-10-10）：状态样张控制区移到右侧产品框架外，文化角、家居、衣柜、通讯录和足迹的刷新入口与内容筛选工具栏对齐，朋友圈直接复用正式标题 / 刷新头部。刷新在 Playground 只做本地视觉反馈，不连接 IPC；正式读取、重试和数据路径不变。全量 Unit 1332 项、根类型、构建、资产 / 文档门禁及人物世界定向 UI 回归通过。

浏览器预览开发入口（2026-10-10）：普通 Vite 端口识别为无 Electron bridge 的开发预览，允许查看 Playground 与 Debug 壳；真实伙伴、设置、会话和调试数据仍限定 Electron preload，不把浏览器预览误认为正式桌面运行。

人物世界正式资产只读回流（2026-10-10）：按 Playground 衣柜与生活面候选收口正式 WorldHub 的维护边界。正式人物世界隐藏资产新增、编辑、删除和生图入口，保留真实读取、图片查看、换装与失败恢复；独立资产维护组件和底层 IPC 不删除。全量 Unit 1332 项、根类型、构建、资产门禁与正式只读 UI 回归通过。

人物世界正式入口校正（2026-10-10）：复核 Playground 与正式 WorldHub 的实际渲染链后确认，两处差异来自正式默认配置而非数据：朋友圈关闭评论时仍保留隐藏输入槽的高度，衣柜 / 文化角 / 家居 / 足迹仍挂载列表尾部新增入口。正式 WorldHub 现在默认关闭评论槽占位，并显式关闭六面列表的手工新增入口；真实读取、点赞评论、换装和失败恢复保留。对应 UI 回归覆盖关闭 / 打开评论几何、角色切换迟到写入和正式资产只读边界。

模型用途安排与侧栏阶段切换回流（2026-10-10）：正式用途安排行改用固定尺寸开关轨道，保留真实启停、排序、删除、保存失败恢复和候选隔离；设置候选移除“仅供预览”提示与额外包裹层；正式 Chat 侧栏采用收起完成后显示展开按钮、展开前先隐藏按钮的阶段门禁，并保留真实会话状态、焦点和减少动效处理。

人物世界候选容器对齐（2026-10-10）：Playground 朋友圈候选补齐与衣柜、文化角、家居、通讯录、足迹一致的 `flex / h-full / min-h-0` 外层契约；六面候选继续只读，不展示正式页的新增写入入口。正式入口的评论占位与列表新增差异另由同日正式入口校正收口。

Chat 侧栏切换阶段门禁（2026-10-10）：收起后先等待整块侧栏完成收缩，再显示浮动展开按钮；展开时先隐藏浮动按钮，再恢复侧栏，过渡期间不允许两套按钮同时可见。补充展开过程隐藏断言，正式默认入口不变。

Chat 侧栏按钮垂直居中修正（2026-10-09）：收起按钮与伙伴信息放入同一行并上下居中；仅调整 Playground 候选位置，连续动效、焦点恢复、正式默认入口不变。补充按钮中心线几何断言。

Chat 侧栏顶部回归修正（2026-10-09）：移除 P0 header 的独立 48px 占位行；伙伴信息恢复顶部 8px 边距，收起按钮与品牌区同一行上下居中，并预留横向空间避免重叠。保留原连续切换、焦点恢复与减少动效；正式默认不变。补充伙伴区顶部及不重叠几何断言，产品阶段不调整。全量 1332 项 Unit、类型及正式构建通过，独立提交快照 UI 构建与 12 项候选 / 正式回归通过，深浅宽窄截图已核对；资产与文档门禁收口，无独立 lint 脚本。

Chat 侧栏切换 P0（2026-10-09）：收起控件移入顶部固定槽，与展开按钮等高；样张保留侧栏挂载，外层引用统一宽度 / 透明度动效，隐藏侧栏 inert，键盘焦点交接与减少动效可用。PrimarySidebar 仅新增显式候选参数，正式默认位置 / 动效不变；产品阶段不调整。根目录及独立提交快照全量 1332 项 Unit、类型、正式构建、独立 UI 构建、16 项 UI 回归、40 项资产与文档门禁通过；逐帧及深浅窄宽截图已核对。无独立 lint 脚本，不宣称 lint 门禁已运行。

Chat 与侧边栏 P1（2026-10-09）：用户明确批准整体回流。正式工具槽去掉重复会话标题 / 横线，工作区按钮常驻且支持无项目空态，正文 / 输入共用 chat 间距宽度，侧栏控件采用基础 10px；思考卡与图片预览采用已确认交互，生图入口只填草稿。会话 / 发送 / 停止 / 审批、真实五工具、拖宽偏好和开发者门控不变，不移植样张数据或 Prompt；产品阶段不调整。根目录及独立提交快照全量 1332 项 Unit、类型、正式构建、独立快照界面构建、44 项 UI、40 项资产与文档门禁通过；已核对深浅宽窄截图。快照 UI 启动构建两次超时后改为先构建再启动预览，单测一次动态 import 超时后独立重跑通过，未放宽断言或超时值。仓库无独立 lint 脚本；未进行真实付费模型调用。

Chat 工作区按钮 P0（2026-10-09）：用户确认仅按钮常驻；Playground 六种聊天状态共用展开 / 收起入口，初次进入默认收起，手动展开后切换状态不重置工作区，收起不卸载内容。全量 1332 项 Unit、根类型、构建、40 项资产与文档门禁通过，独立提交快照六项 UI 回归通过；首次测试页面构建启动超时，重跑通过且不放宽断言。正式入口、真实文件和 IPC 不变，产品阶段不调整。

侧栏与组合输入回流（2026-10-09）：按用户明确授权采用 Sidebar 样张底栏分界，搜索 / 消息输入复用基础 embedded 模式，焦点留在外层。只改共享呈现与界面回归，不带入样张会话、生图 / 思考候选或改动数据、IPC、开发者门控；全量 1332 项 Unit、根类型、构建、40 项资产与文档门禁通过，独立提交快照构建及 17 项输入 / 侧栏 UI 回归通过；产品阶段不调整。

衣柜称呼修正（2026-10-09）：正式衣柜画廊的读取错误统一使用「衣柜」，补充旧名称不可出现的界面断言；仅修文案，不变更数据读取、换装或内部资产命名，产品阶段不调整。

正式回流遗漏校正（2026-10-09）：按用户指出的设置偏移与通讯录错误提示继续自查，实测 5px 滚动条偏移并固定共享设置容器占位；六面读取错误复用既有 ErrorState 与 world 外边距。范围仅为已批准布局和错误态回流的修正，不新增功能、依赖、IPC 或数据契约；保存、角色切换和读取恢复沿原实现，产品阶段不调整。19 项定向 UI、根类型、生产构建、40 项资产与文档门禁通过；全量 Unit 默认并发有一项 Foundation 符号解析超时，原断言串行复核 1332 项通过，WISH-042 不关闭。提交范围独立快照再次通过全量 1332 项 Unit 与构建，未借用其他未提交改动。

设置页头与间距 P1（2026-10-09）：用户明确批准回流，正式九区与样张共用页头文案和 settings 布局来源，记忆滚动交由设置壳；保留真实保存、读取、错误和角色架流程。工作区与独立提交快照全量 1332 项 Unit、根类型及构建通过，正式几何与业务回归共 58 项通过，合同冻结；WISH-042 并发测试超时仍保留，产品阶段不调整。下列 P0 记录保留施工时证据，不覆盖本轮已采用状态。

设置页头与间距 P0（2026-10-09）：按已确认施工合同统一九区候选页头，移除业务页头中的实验眉题，预览身份独立显示；共享内容显式关闭页头，正式默认保留。深浅窄宽几何检查、边缘状态和兼容性回归纳入门禁，候选等待用户视觉验收；P1 正式回流未授权，产品阶段不调整。

设置返回布局回流（2026-10-08）：按用户授权，正式设置显式关闭重复侧栏标题；返回回调、保存检查与来源页面恢复不变。全量 Unit 1326 项、根类型、构建与正式 / 候选返回和保存失败恢复共 18 项 UI 检查通过，产品阶段不调整。

设置样张导航校正（2026-10-08）：移除侧栏重复「设置」，接入共享基础返回按钮并返回 Playground Chat 样张。正式设置默认不变，产品阶段不调整；全量 Unit 1326 项、根类型及设计语言 14 项 UI 回归通过。

人物世界六面正式回流验收收口（2026-10-08）：当前伙伴六面及共享壳层已接真实数据，维护 / 换装 / 角色隔离 / 失败恢复 / 媒体备份链验收。完整浏览器 459 项、提交快照真实 Electron 24 项通过；提交快照全量 Unit 1325 项串行通过，最终工作区新增采用状态检查后全量 1326 项通过，根类型与构建通过，资产 40 项通过。事件替换 / 删除半写入已真实复现并以事务回滚修正；工作区八项旧边框断言按授权同步，不改其产品样式。施工合同冻结，稳定事实归伙伴 / 运行时 / 记忆模块卡与架构 / 质量。主进程独立类型债与并发测试超时仍单独管理，不宣称全项目无风险。

以下六面批次记录保留施工时证据，不以其旧的“待授权 / 尚未完成”覆盖上节当前状态。

六面最终验收（2026-10-08）：完整 UI 重跑 459 项，451 通过 / 8 失败；八项均为工作区五功能 / 状态切换的旧无框断言（期望 0px、实际已有规则 1px），人物世界相关用例通过，现场保留在 var/verification/world-six-full-ui-final。新增四面断连恢复测试先复现加载不结束 / 错误空态，再验证重试成功；相关 7 项通过。真实 Electron onboarding 23 项通过，衣柜整套 / 单件换上、版本冲突与重载均验证；真实 PNG 备份新目录并重启后，朋友圈与摄影列表 / 详情可解码，定位成功，旧摘要拒绝。全量 Unit 197 文件 / 1324 项、根类型、build、39 项资产与 163 份文档结构检查通过；独立主进程类型仍未通过，staged 文档影响检查尚未执行。存量未提交事件关联表 / 生活切片为必要依赖，其审查纳入提交范围尚待用户确认；范围外 UI 修正也未获许可。未提交推送、未冻结合同、未标记整体完成。

六面全量界面回归复核（2026-10-08，目标继续）：完整 UI 首次运行 455 项，406 通过 / 49 失败。人物世界相关 39 项使用旧空 payload / 旧入口，另 2 项仍要求旧通讯录样张和已删除动态尾注；按正式字段与已确认候选迁移后，41 项定向重跑全部通过，未修改角色隔离、迟到写入或失败草稿断言。剩余 8 项工作区标签断言要求无框，实际受已有 Playground surface 规则显示 1px 边框，已登记 WISH-042 并询问是否扩入本轮，不修改范围外产品。最新 build、40 项媒体备份、10 项资产持久化、23 项框架 Eval、1 项 Skill Eval、39 项资产门禁与 163 份文档结构检查通过；文档 staged 影响检查尚未执行，真实桌面换装 / 完整媒体与最终文档、归属暂存、提交推送继续，不标记整体完成。

六面读写隔离复核（2026-10-08，目标继续）：旧版地点 / 开聊组合测试已按本合同迁移并保留错误恢复与底层召唤验证，64 项选定正式 UI 通过；另新增并复现逐条混入外角色与切角通知迟到的读取问题，修复后 2 项通过。内部 addAsset / grant 现在复用结构化字段和引用校验，拒绝跨角色既存发放；保留合法旧正文，数据库失败仍上抛，42 项定向 Unit 通过。真实 Electron 文化笔记更新、家居物件 / 旅行新增、六面入口 3 项，以及迟到通知新增拒绝 / 四类资产切角重载 2 项通过。全量 197 文件 / 1324 项 Unit、根类型和 build 通过；完整 UI 回归正在执行，主进程独立类型存量错误、最终资产生命周期 / 文档门禁及提交推送尚未收口。

六面综合回归（2026-10-08，目标继续）：52 项正式 UI 检查通过，覆盖四主题导航、深浅窄宽六面展示、真实接口替身、失败恢复、换装重载与维护；角色架入口另有 2 项回归通过。通讯录逐条过滤动态角色并复用受控图片网格，跨角色目标无链接，关联原图解码检查通过；窄屏截图无溢出。真实 Electron 朋友圈备份到新目录、重启赞评与重复导入 1 项通过，全量 197 文件 / 1319 项 Unit、根类型、build、39 项资产门禁通过。旧版文化 / 家居 / 地点足迹组合测试及通讯录开聊测试仍待按合同迁移；内部资产写入旁路、完整桌面六面和最终文档 / 提交推送尚未收口，不能宣称整体采用。

朋友圈媒体恢复（2026-10-08，六面目标继续）：真实复现重新编码摘要改变导致动态失图，并将新增事件 / 动态图片字段和关联随媒体恢复同步；重复导入不回添旧摘要，不覆盖既有原始记录。相同像素关系只在说明一致时合并，冲突回滚会话 / 历史与媒体。45 项定向检查、197 文件 / 1319 项全量 Unit、根类型检查通过；六面桌面 / UI 总验收、资产生命周期与最终文档 / 提交仍在施工。

朋友圈真实媒体链（2026-10-08，六面目标继续）：新增受控动态图片读取 IPC，四处同步；事件多图投影记录顺序，正式按近可见网格读取，不用样张 URL。5 项真实数据库 / 文件检查、8 项正式 UI 深浅窄宽回归与窄屏截图检查通过；后补近可见加载也复测。全量 197 文件 / 1316 项 Unit 和根类型检查通过，主进程独立检查仍有既存错误；完整媒体恢复、桌面验收与最终收口 / 提交仍在施工。

六面备份恢复核对（2026-10-08，目标继续）：复现并修正跨资产共享图片被误判重复，以及合法多笔记被旧 payload 容量拒绝；新增真实备份 / 导入 / 数据库重开和重复导入证据，保留单资产及整份文件上限。37 项备份定向测试、196 文件 / 1311 项全量 Unit、根类型检查通过。真实朋友圈媒体链、六面桌面 / UI 完整验收、最终文档与提交推送仍待收口。

朋友圈展示与异步隔离（2026-10-08，六面目标继续）：正式采用精简 hover / 尾注，保留真实赞评与 Debug 入口；读取失败重试、角色归属复核、切换清空及迟到评论拒绝已接线。4 项正式 UI 回归、195 文件 / 1307 项 Unit 和根类型检查通过；整体媒体来源、备份恢复、桌面验收及最终文档 / 提交仍在施工，不提交过程态。

衣柜页面接线（2026-10-08，六面目标继续）：正式衣柜已采用共享画廊与真实 wear-state，单件 / 整套换上和重载恢复已接真实接口；增改删、分类和套装槽位表单保持失败草稿。深浅窄宽换装、读取隔离、候选回归、维护及生图入口验证通过；窄屏截图发现并修复 fieldset 最小宽度撑开。全量 Unit 重跑 195 文件 / 1307 项通过，此前一项 MCP 本地连接测试偶发失败，单独重跑也通过；类型、构建和资产门禁通过。备份、六面完整 UI / Electron 验收、文档最终收口及提交推送继续施工。

衣柜换装数据链（2026-10-08，六面目标继续）：新增真实换装 IPC，完整槽位原子保存与版本冲突拒绝，套装引用校验、换衣后旧图失效、生图迟到结果拒绝绑定及文件清理均经真实数据库 / 工具链验证。全量 Unit 195 文件 / 1306 项、根类型检查与 build 通过；主进程独立类型检查仍有存量错误，不能宣称全项目类型全绿。正式衣柜页面接线、完整六面 UI / 备份 / 角色隔离验收及提交推送仍未完成。

通讯录和文化维护接线（2026-10-08，六面目标继续）：正式通讯录已接共享关系画廊，无召唤入口；真实旅行 / 动态关联、缺失目标、读取失败重试和返回焦点均有 UI 证据。文化表单已接多条笔记、页码、分类状态和感想，新增失败保留完整草稿。8 项通讯录候选 / 正式检查、5 项正式关联与文化维护回归通过，16 项生活展示 / 草稿 Unit 和类型检查通过；衣柜原子换装、跨角色异步失败、整体六面验收仍需收口，不提交过程态。

足迹旅行正式接线（2026-10-08，目标继续）：共享旅行画廊已从候选提取，正式不混入地点或日常动态；加入旅行 / 经历维护草稿与表单。8 项正式 / 候选 UI 回归与资产门禁通过，完成真实布局检查落点迁移；尚待完整写入失败路径与其余六面工作，不提交过程态。

家居维护接线（2026-10-08，六面目标继续）：正式新增住所 / 空间 / 物件入口与结构化编辑表单已接现有 IPC，真实资产选择归属，失败草稿保留，展示依据保存为数组；5 项正式家居 UI 回归、12 项生活展示 / 草稿 Unit 与类型检查通过。内部播种、完整失败路径及其余六面工作仍待收口，尚不提交过程态。

家居回流施工进展（2026-10-08）：正式入口显式采用空间画廊，真实住所总览、同住所空间、具备展示理由与依据的物件按所属角色投影；失效空间引用降级为未归置。图片沿用受控资产媒体读取，详情编辑 / 删除 / 生图仍走原有维护链，不读取样张 URL。4 项正式深浅 / 窄宽 UI 验证通过，包含图片预览、依据过滤、详情返回焦点与维护入口；家居结构化维护表单、空间引用写入校验和完整六面验收仍在施工。

六面回流施工进展（2026-10-08）：文化角正式入口已使用候选四分类与详情，真实多条笔记从资产读取，列表 / 详情感想保持同源；受控资产图片支持固定比例、读取失败重试、预览和定位，正式不读取 Playground 图片字段。WorldHub 明确采用带框分类与人物世界限定形态 / 间距。9 项正式 / 候选浏览器回归通过，覆盖深浅主题及窄宽；其余五面、结构化维护操作与整体最终验收尚未完成，目标保持 active。

人物世界六面正式回流（2026-10-08，目标模式进行中）：用户确认整体施工合同。共享结构化字段校验已接入正式资产创建 / 更新，多笔记完整正文与稳定 ID、套装槽位、空间展示依据、旅行日期 / 停留记录不再按短标签处理；定向测试覆盖重载、跨角色拒绝与失败不部分落库。尚未完成六面页面回流、引用服务、换衣原子更新及最终验收；不作为可交付批次提交。

通讯录头像（2026-10-08）：已生成阿遥 / 许叔两张头像并接入候选，保留无头像与失败样张；正式不改。

通讯录 P0（2026-10-08）：完成关系型人物卡与详情候选、共同经历和旅行关联预览，移除候选召唤信息；生产不改，等待用户验收。

形态最终确认（2026-10-07）：Playground 控件与输入改为 10px，补齐图标按钮样张引用与回归；正式默认不变。

形态规范调整（2026-10-07）：按用户确认，Playground 控件和独立输入统一 14px，基础按钮、图标按钮、分类标签与输入同步，正式默认不变。

分类标签候选（2026-10-07）：Playground 基础 surface TabStrip 统一细边框与控件圆角，正式默认不改，等待人工验收。

固定形态规范候选（2026-10-07）：用户取消三档按钮对照，确定控件 / 输入 / 卡片 / 弹层 / 胶囊五种语义圆角，在设计语言集中展示并由 Playground 明确节点继承；不自动回流正式默认。

输入边界与导航候选（2026-10-07）：已按用户批准删除底部重复产品入口，独立输入与嵌入输入使用显式外观，统一候选圆角、边框及错误态；正式默认未自动回流，等待人工验收。

基础布局参数候选（2026-10-07）：四项滑块与数字输入、三种预设、自定义与重置已接通；五组加粗标题与独立边框，仍限 Playground，等待人工验收，不改变正式默认值。

基础布局五组样张（2026-10-07）：用户确认以文字、图片、图文组合、模块、边界与对齐替换旧旅行详情及两块规则说明；各组同时自然展开，密度共享，模块复制动作保留 hover 槽位检查。正式页面不改，仍待用户验收。

基础布局样张展开（2026-10-07）：取消固定高度与内部滚动，完整呈现图片及正文；产品详情与正式页面保持不变。

透明度样张修正（2026-10-07）：移除文字节点独立背景，仅外层表面响应滑块，消除重复叠加的小色块；正式页面不改。

基础布局展示修正（2026-10-07）：设计语言改为紧凑 / 标准 / 宽松，不再按产品模块分类；透明度移除重复标题，文字底色同步变化，文字自身保持不透明。产品体验场景映射与正式默认布局不改，仍待候选验收。

产品体验间距 P0（2026-10-07）：四类场景密度纳入共享定义，设计语言与产品体验读取同源参数，正式默认布局不改。本批覆盖主要内容容器、共享设置卡片和内容组；内部工具尺寸保留独立规则，候选等待用户验收与回流许可。

设计语言布局 P0（2026-10-07）：新增「布局与间距」「透明度」，分类复用基础 Tab；足迹、文化角、家居候选共享内容边距与左对齐限宽参数，媒体按钮有显式零内边距接口。候选等待人工验收，正式页面默认行为不改。

设计语言布局研究（2026-10-07）：已核验 Alice 本地设计系统的色板 / 透明度 / 例外 / 收拢分类；存档「布局与间距」施工合同与前端验收流程。具体施工方案待确认，尚未新增 Tab、共享布局或自动门禁，正式页面未改。

详情返回复核（2026-10-07）：人物世界各面入口已检查；仅足迹候选需调整返回定位，文化角 / 家居已使用基础控件且左对齐，不改正式页。

足迹候选验收修正（2026-10-07）：空态文字改为框内居中，基础组件增加显式无按钮居中选项，默认行为不变；仍处于 Playground 验收阶段。

S6 / 足迹 P0（2026-10-07）：合同方案已确认，Playground 接入独立旅行清单 / 详情候选与边缘样张，并接入真实生成的古镇运河封面，待用户实际验收。正式页面和后端未改，原地点数据不自动变成旅行；日常完整记录的 Debug 待办保持。

S6 / 衣柜服装图标对照（2026-10-07）：用户选定上装、鞋子保留原图标，套装、下装、外套使用 Phosphor，Playground 默认展示选定组合并保留图库对照；保留状态与固定占位，不安装整库，正式回流尚未授权。

S6 / 衣柜鞋子文案（2026-10-07）：候选分类与槽位改称鞋子，底层 `shoes` 不变；服装图标继续核对外部图库，未引入第二套依赖或改正式页面。

S6 / 生活面分类图标（2026-10-07）：用户确认衣柜与家居分类沿用文化角图标标签；仅更新候选，复用 TabStrip 的尺寸、间距和选中背景，保留衣柜分隔符，不改正式界面。

S6 / 家居 Playground 候选（2026-10-07）：交付总览、四个示例空间、只读详情、九张真实生成配图及缺图 / 失败 / 长文等隔离状态。显式展示理由与依据决定卡片可见性，没有有意义物件时只保留场景；尚未实施真实 Schema、Agent 写入、运行时生图或正式回流。

S6 / 家居操作接口合同补齐（2026-10-07）：按用户要求明确物件读取、添加、编辑、归置、归档恢复及图片任务服务，保留住所 / 空间维护能力；补版本冲突、幂等、权限和关联校验。只更新施工合同，不宣称接口已实现。

S6 / 家居空间方案存档（2026-10-07）：用户确认总览只放鸟瞰图，各空间展示场景与物件，并允许真实生图。新增 home-spaces-v1 施工合同，拟定住所 / 空间 / 物件关联、未归置和版本化图片职责；详细方案待审阅，本轮不改 UI、后端或人物事实。

S6 / 书籍作者状态行（2026-10-07）：按用户反馈合并候选列表与详情的作者 / 阅读徽标行，复用既有 Badge，不改笔记层级或正式页面。

S6 / 朋友圈装饰精简候选（2026-10-07）：按用户反馈移除 hover 放大镜和底部重复文案，蒙版、预览与空态保留。使用显式隔离展示参数，正式默认行为不变，等待回流许可。

S6 / 朋友圈独立状态样张（2026-10-07）：增加九种隔离样张，默认保留综合列表，单独检查纯文字、1 / 2 / 3 / 9 图、长正文、多评论及空态。复用统一状态切换和 MomentsPanel，切换重置赞评草稿；仅 Playground，正式未回流。

S6 / 音乐听感一致性（2026-10-07）：音乐复用影视已确认的同源展示规则，列表两行截显正文，详情展开同一内容，空正文时共同使用摘要；不改生产数据、书籍或摄影。

S6 / 影视观后感一致性（2026-10-07）：复现列表读取 summary、详情读取 detail 导致文案不一致；候选共用 detail 正文，空正文时两处共同使用 summary。列表两行截显、详情全文，不改写夹具或生产数据；正式未回流。

S6 / 套装与文化角三类候选（2026-10-07）：衣柜在全部后增加套装，三套隔离组合可预览并整套换上，成功一次替换槽位且清除未指定外套，失败保留原组合；当前图片按已知组合匹配。影视 / 音乐资料、状态徽标与感受分层，摄影保留横竖比例及弱化地点日期，详情长文内部滚动。补精简信息、套装空态和失败回归；仍仅 Playground，正式与后端不变。

S6 / 书籍信息层级候选（2026-10-07）：用户确认作者 / 阅读徽标 / 最新笔记区分，书籍详情采用紧凑书目区、整体感受与多条读书笔记。合同补页码 / 章节与记录排序，候选增加多笔记与无笔记故事；徽标从基础故事提取共享实现，候选依赖独立登记，不改变正式文化页和存储。

S6 / 文化角四分类候选（2026-10-06）：按用户许可建立书籍 / 影视 / 音乐 / 摄影独立浏览与页内详情候选；不显示全部和维护表单，长感受与笔记放入限高详情。补真实生成示意配图、横竖摄影及七种隔离故事。仅 Playground，正式页面、数据库和 Agent 能力继续依施工合同推进，尚未回流。

S6 / 文化角四类方案存档（2026-10-06）：用户确认书籍 / 影视 / 音乐 / 摄影四分类、不设全部、列表简洁与详情展开、摄影为伙伴作品集、Agent 维护。已核对现有混合列表和资产写入约束，新增 `culture-corner-v1.md` 施工合同；字段、记录模型及实施方案仍待确认，本轮不改 UI、数据库或正式维护入口。

S6 / 衣柜单行视图候选（2026-10-06）：按用户确认，将衣柜内部收为“正在穿着 | 全部 / 上装 / 下装 / 外套 / 鞋履”一条 Foundation 标签行；默认只展示当前穿搭，分类只展示衣物网格，不再上下叠放。换上成功返回当前穿搭，失败留在列表并提示；正式页面行为不变，仍待候选验收。

S6 / 衣柜主区域比例与样张补齐（2026-10-06）：根据用户反馈，Playground 当前穿着改为居中图片与下方衣物信息，去掉“当前这一套”、重复标题和大卡片外框，主图上限 240 × 320px。补齐 8 张单件图与 2 张全身图，默认库存 9 件均有图，小林三套组合均可预览；新增无图衣柜故事，生产行为不变。

S6 / 衣柜穿搭图与初始组合候选（2026-10-06）：施工合同补齐当前穿搭版本、图片签名 / 请求 / 状态、Role Pack 三套初始组合及幂等播种契约。Playground 移除维护入口，接入真实生成全身图，支持三套初始组合和图片生成中 / 失败样张；单件换上后不继续展示旧组合图。当前仅候选，后端真实生成、角色播种和正式回流仍在合同 Phase 2 / Phase 3 范围，未宣称生产完工。

S6 / 衣柜操作边界确认（2026-10-06）：施工合同确认普通衣柜只保留浏览、分类、预览和换上；添加、字段纠正、淘汰由 Agent 经受校验的世界服务执行，淘汰保留历史。字段字典保留完整 Schema，用户对话意图与 Agent 执行来源分开记录。本轮仅更新合同；候选入口、后端动作和正式回流尚待施工，不宣称已生效。

S6 / 状态样张统一入口（2026-10-06）：衣柜、记忆与基础故事筛选共用 PlaygroundStateSwitcher，移除衣柜 ActionButton 对选中颜色的覆盖；样张控制与产品动作分离，不调整正式页面。

S6 / 人物世界候选导航对齐（2026-10-06）：根据用户验收反馈，将基础标签样张和人物世界 Playground 导航统一为 surface 呈现，移除选中底线；正式页未回流，候选仍待用户验收。

S6 / 衣柜字段合同与 Playground 候选（2026-10-06，进行中）：字段范围已确认，施工合同补齐字段含义、枚举、默认值、写入责任和穿着事件幂等语义。衣柜候选提供四槽位穿搭、图片与名称卡片、分类筛选、局部换上及失败保留原穿搭；配有真实生成外套样张和完整 / 部分 / 空衣柜 / 失败故事。正式页与数据库尚未改为新衣柜模型，等待候选验收后再按合同推进后端和回流。

S6 / Foundation 图片预览正式回流（2026-09-30）：用户确认图片预览候选后，统一接入正式 Chat 附件与生图结果、Markdown / 工作区文件预览、朋友圈、衣柜、文化角、家居和足迹图片；所有入口复用 `ImageViewer`，保留真实图片读取、定位、重试和社交数据链，不带入 Playground 样张或实验入口。正式图片预览、四主题桌面 / 窄屏生图回归与人物世界入口专项通过。

S6 / Foundation 图片预览器候选（2026-09-30）：在 Playground 基础组件中完成统一图片预览器候选，按 Alice 的实际行为提供单图 / 多图预览、滚轮缩放、拖动、左右切换、复制、下载、Esc 和背景关闭；验收通过后已按下一条记录回流正式图片入口。

S6 / 朋友圈多图样张（2026-09-30）：按 Alice 的动态内画廊思路，在 Playground 人物世界补充两图、三图和九宫格样张；单图保持横向比例，多图固定方格占位，展开评论后画廊自身几何不变，暂不回流正式页面。

S6 / 朋友圈与 Debug 分层（2026-09-30）：正式朋友圈和 Playground 人物世界样张不再展示“查看生活切片”或“与某人同框”；朋友圈保持动态、配图、地点和社交互动，生活切片详情及事件关联读取保留，后续接入 Debug 伙伴世界证据面。

S6 / Foundation 输入边界修复（2026-09-30）：移除 `TextField` 对 `border-0` 的强制覆盖，恢复业务层显式边框与无框嵌入输入的分层语义；伙伴设置四主题桌面 / 窄屏保存失败与长文本回归 `8/8` 通过。

S6 / 生图入口分层收口（2026-09-30）：独立“生图实验”归入 Playground 的 Agent 实验，不再作为产品体验一级入口；Chat、朋友圈、衣柜、文化角、家居和足迹继续在各自样张中展示图片状态，正式产品不增加独立生图入口，Debug 承载真实生成链路诊断。

S6 / 生图能力统一接入（2026-09-30，已完成本批）：生图结果已绑定人物世界资产，资产图片已接入受控读取、定位、会话 / 生活资产共用媒体备份恢复；Playground 候选已验收并回流正式 Chat 与人物世界资产入口。候选覆盖对话、家居、衣柜、文化角、足迹归属和生成中 / 成功 / 空态状态；提示词策略不在本批范围。

S6 / 人物世界第一版收工（2026-09-30，已完成）：六个生活面（朋友圈、衣柜、文化角、家居、通讯录、足迹）固定保留；Alice 只参考图片、生图、空间化和信息层级，不删文化角、不把虚构事实带入生产。Playground 候选、`companion_event_links` 真实链路、生活切片局部详情、真实生图资产、正式人物世界回流、备份恢复和质量门禁均已通过。全量 Unit 185/185、UI E2E 381/381、TypeScript、build、assets 38/38、docs:validate 和关键 Electron 备份恢复 1/1 通过。RAG、MCP OAuth、完整 PTY、跨设备同步和旧数据兼容继续后置。

S6 / 人物世界模型与生活切片合同（2026-09-30，进行中）：`companion-world-model-v1.md` 已按本轮修正更新为当前目标事实源：六面固定、静态 / 动态分层、事件关联可回放、真实生图边界、Playground → P2 后端 → 正式回流的顺序。`companion_event_links` 已开始进入 schema / 类型施工，未完成读写、投影和测试前不宣称生活切片链路收工。

S6 / Foundation 输入基线正式回流（2026-09-23）：Playground 验收通过后，将无内嵌边框与低对比焦点反馈回流到正式记忆编辑、朋友圈评论和工作区输入；真实保存、评论、终端、浏览器和隐藏态几何保持不变。全量 Unit 185/185、正式 UI E2E 27/27、根 `tsc`、build、assets 与 docs 门禁通过。

S6 / 朋友圈卡片高度收口（2026-09-23）：朋友圈动态卡片明确按内容高度收缩并从列表顶部对齐，修复短动态底部出现大块空白的问题；正式朋友圈赞评与卡片高度回归通过。

S6 / 人物世界衣柜重复壳审计（2026-09-23）：移除衣柜 / 书架面板重复的“物什”标题、主角说明、关闭和常驻刷新栏；人物世界外层负责页面上下文，面板保留衣柜 / 书架子切换，读取异常时提供面内重新读取。正式衣柜读取隔离与恢复在两主题、两宽度下 12/12 通过。

S6 / TextField 默认边界收口（2026-09-23）：Foundation `TextField` 默认声明 `border-0`，由组合控件自行决定是否提供边界；显式使用 `border` 的表单保持原有样式，搜索、工具栏等外层容器不再露出浏览器原生双边框。记忆搜索四主题桌面 / 窄屏用例 8/8、Foundation 定向 Unit 36/36 通过。

S6 / 记忆搜索边界收口（2026-09-23）：移除记忆搜索内部输入的原生边框，保留搜索控件唯一的外层语义边界，避免出现双层内边框；四主题桌面 / 窄屏记忆搜索用例 8/8 通过。

S6 / 人物世界重复壳审计（2026-09-22）：移除通讯录面板重复的标题、说明、刷新和关闭栏，统一由人物世界外层身份头部与 tab 提供页面上下文；读取异常时保留就地重新读取入口。同步更新通讯录样张验收，避免产品体验层重复承担页面级导航职责。

S6 / 设置开关颜色语义收口（2026-09-22）：共享 `SettingSwitch` 的开启轨道改用主题 accent，开关圆点改用输入背景色，修复浅色主题下深色圆点与轨道对比突兀的问题；伙伴设置、开发者模式、权限规则与 Playground 共享同一修复。根 `tsc`、定向注册测试 39 项与 `vite build` 通过。

S6 / Foundation 焦点语义与设置样张补齐（2026-09-22）：`TextField`、`ActionButton` 与 `Button` 的焦点表现统一由基础 CSS 提供，输入框由 2px 强外扩改为 1px 低对比语义环，导航按钮移除浏览器黑色默认轮廓；正式记忆页补齐标题，Playground 模型页默认展示三家连接商、多个模型及跨用途路由组合。根 `tsc`、定向 Foundation / 产品注册测试 40 项与 `vite build` 通过。

S6 / 返回导航基础控件统一（2026-09-22）：Foundation `ActionButton` 新增 `plain` 变体，统一正式设置与 Playground 的返回入口；固定操作槽、低强调表面和 hover 背景由基础组件提供，正式页面不再维护孤儿按钮样式。定向 Foundation / 注册表测试、根 `tsc` 与 `vite build` 通过。

最终收工 / 全产品体验回流冻结（2026-09-22）：完整 Renderer UI 门禁 `379/379`、全量 Unit `185/185` / `1250/1250`、根 `tsc`、build、assets `38/38`、docs `155` 份 Markdown，以及正式 Electron 主线证据均已收口。Chat、人物世界、设置、记忆、主题 / Foundation、工作区五工具均已登记为 `adopted` 并保留真实入口、真实 IPC / 存储和生命周期证据。RAG、MCP OAuth、完整 PTY 和第三方互操作按用户决定或既有非目标继续后置；本施工合同已冻结。

S6 / Foundation 生命周期收口与四体验采用（2026-09-22）：新增正式 `Button`、`EmptyState`、`ErrorState` 三个共享基础组件，浏览器工作区、角色架和 Playground Foundation 故事均实际渲染这些组件；注册表来源、正式消费者 import / JSX 链和无 IPC 约束由定向 Unit 固化，39 项通过，根 `tsc` 与 `vite build` 通过。`experience.chat`、`experience.world`、`experience.settings`、`experience.workspace` 已从 `playground` 提升为 `adopted`，但这不表示 RAG 或 MCP OAuth 已完成；两项继续按用户决定暂缓并保留在合同的未完成边界。

S3 / S4 来源与生命周期收口（2026-09-22）：复核正式人物世界六面后确认，衣柜 / 书架 / 文化角无 Role Pack 来源即为空态，家居 / 足迹仅从 `world.default.json` 初始化，用户创建和已发布事件不走服务默认值；新增 `companion-source-boundary.test.ts` 固化六角色来源矩阵。正式设置的普通队列、权限、模型草稿和 MCP 向导均由同一 `prepareToLeave` / `beforeunload` 闸门管理，新增 `settings-lifecycle-boundary.test.ts` 固化接线，既有 Electron 组合证据覆盖隐藏、内部导航、退出和重载。S3、S4 不再是当前回流阻塞项；RAG / MCP OAuth 仍按用户决定暂缓。

S6 / 正式入口组合审计收口（2026-09-22）：完整 Renderer UI 门禁 `npm run test:e2e` 379 项全部通过；本轮定向复核的正式工作区、设置与 Playground 跨页、记忆长文编辑 / 失败恢复、权限自定义规则、关于页开发者模式共 35 项也全部通过，覆盖四主题与宽窄窗口。审计同时扫描正式组件对 Playground fixture / preview 注入的边界，未发现正式入口引入隔离样张的路径。当前已验证的是入口、状态和隔离证据，不等于四个 `experience.*` 自动进入 `adopted`；仍需按施工合同完成最终人工入口确认并冻结合同。RAG 与 MCP OAuth 继续按用户决定暂缓，OAuth 专项失败不计入本轮正式产品主线。

S5 / onboarding 独立性收口（2026-09-22）：正式 `onboarding.test.ts` 完整 22 项通过；独立启动的 Skills、模型路由、人物世界六面、工作区、终端、权限和记忆代表用例也通过。独立首启模型路由首次暴露保存连接断言仍使用默认 5 秒的问题，根因是 Windows 安全存储冷启动；测试改为有界 20 秒等待后独立通过，不改变产品保存链路。共享前置仍只承载本地服务与独立临时 user-data-dir，不再把前序模型配置当作该用例的成功条件。

S5 / S6 正式 Electron 当前回归（2026-09-22）：运行 `npm run test:e2e:electron` 的 41 项套件，36 项通过、4 项因外部模型凭据条件跳过；唯一失败为已暂缓的 `mcp-oauth.test.ts`，错误是测试尝试处理已不存在的 JavaScript dialog（`Page.handleJavaScriptDialog: No dialog is showing`）。正式设置、记忆、人物世界、权限、Skills、工作区、终端、侧聊、生图、备份与凭据恢复用例均通过。该结果关闭本轮 S5 的主线 Electron 依赖证据缺口，但不把 OAuth 标记为完成，也不因此将四个产品体验资产批量提升为 `adopted`。

R13 / 设置与工作区跨页组合验收（2026-09-22）：正式工作区进入设置与 Playground 后保留终端实例，返回后继续显示原命令状态；切换项目才清理旧终端。首轮 127 项定向 UI 中仅该用例因设置返回按钮缺少“返回聊天”辅助语义失败；SettingsLayout 桌面返回 tooltip 补齐后，独立用例通过，工作区 / 设置相关 Unit 4 文件 34 项与根 tsc 通过。移动端隐藏返回控件保留独立 title，避免响应式隐藏节点污染严格定位。未改变保存保护、导航、IPC 或工作区生命周期；全产品 experience 仍未提升为 adopted，RAG / MCP OAuth 继续暂缓。

R12 / 全产品回流组合审计（2026-09-21）：先按“正式入口、真实数据链路、状态覆盖、测试证据”四条链复核人物世界，不再把 Playground 样张或单个生活面当作整体完成。定向 Unit 6 个文件 / 46 项通过；正式 Electron 伙伴设置、文化角更新与重载、生活资产新增与重载、生活资产备份往返、迟到切角写入保护 5 项通过；此前六面正式入口测试覆盖朋友圈、衣柜、文化角、家居、通讯录、足迹。当前人物世界没有被证据支持的实现缺口，仍不提升 `experience.world` 为 `adopted`；下一批转审设置与工作区的跨页组合状态、错误恢复和正式入口独立性。RAG / MCP OAuth 继续暂缓。

R01 / R14 Debug 运行概览证据入口基础复用（2026-09-21）：正式 `DebugOverview` 的四个真实证据入口统一使用 Foundation `ActionButton`，保留 Prompt、请求与运行、伙伴世界和系统工具的真实导航，不引入 Playground fixture。正式 Debug 导航 UI 回归 1 项、Foundation / 产品注册定向单测 26 项、根 tsc 通过；整体回流目标仍进行中，RAG / MCP OAuth 后续保持暂缓。

R01 / R14 Debug 请求与运行切换基础复用（2026-09-21）：正式 `DevPanel` 的 LLM 调用 / 调用链 / 实时事件切换统一使用 Foundation `ActionButton`，保留真实诊断数据、焦点跳转和子视图状态。正式 Debug 导航 UI 回归 1 项、Foundation / UI 注册定向单测 34 项、根 tsc 通过；整体回流目标仍进行中，RAG / MCP OAuth 后续保持暂缓。

R01 / R14 全页 Debug LLM 调用控件基础复用（2026-09-21）：正式 `LLMCallsPanel` 的查询输入、状态筛选、调用列表、详情标签、复制、刷新 / 导出 / 分页和清空入口统一复用 Foundation `TextField` / `SelectField` / `ActionButton` / `IconButton`；保留真实 Debug 查询、资产证据和懒加载链路。正式 Debug 导航 UI 回归 1 项、定向 Foundation / 产品注册 / LLM Debug 存储单测 19 项、根 tsc 与 vite build 通过；整体回流目标仍进行中，RAG / MCP OAuth 后续保持暂缓。

R01 / R14 对话 Debug 源码控件基础收口（2026-09-21）：现有 `ConversationDebugAside` 源码组件的展开行、详情复制 / 导出动作、会话导出 / 清空 / 关闭入口统一复用 Foundation `ActionButton` / `IconButton`，清空记录改为应用内 `ConfirmPanel`；组件当前没有正式挂载点，不计入正式产品回流证据。定向调用链单测 6 项、根 `npx tsc --noEmit` 与 `npx vite build` 通过；整体回流目标仍进行中，RAG / MCP OAuth 后续保持暂缓。

R01 / R14 Chat 记忆引用与权限确认基础复用（2026-09-21）：正式 Chat 的记忆引用“记错了 / 改正”和权限确认“拒绝 / 允许执行”统一使用 Foundation `ActionButton`；保留记忆纠正 / 删除回调、审批危险色与原有尺寸语义。定向 Foundation 12 项与根 tsc 通过；整体回流目标仍进行中，RAG / MCP OAuth 后续保持暂缓。

R01 / R14 Chat 回调折叠控件基础复用（2026-09-21）：正式消息流的思考过程与工具调用折叠行统一使用 Foundation `ActionButton`，保留流式阶段、工具结果、图片结果和折叠状态；业务层仅覆盖卡片内边距，hover 前后不改变消息布局。定向 Foundation 11 项与根 tsc 通过；整体回流目标仍进行中，RAG / MCP OAuth 后续保持暂缓。

R06 / R14 Markdown / Diff Foundation 收口（2026-09-21）：共享 `DiffViewer` 的统一 / 并排视图切换改用 Foundation `IconButton`，固定 24px 操作槽；基础故事、正式 ReviewPanel、文件预览和工作区候选继续共用 `CodeBlock` 与语义主题清洗。定向 Foundation / 语法 / 工作区契约 21 项、根 tsc 通过；整体回流目标仍进行中，RAG / MCP OAuth 后续保持暂缓。

R06 / R14 审阅文件列表基础复用（2026-09-21）：正式工作区审阅面板的文件选择行统一使用 Foundation `ActionButton`，保留全宽多行文件信息、选中态和真实 diff 链路；hover 前后固定操作槽与列表几何，不改变 session 文件变更 IPC。定向工作区 Foundation / 后端契约 8 项与根 tsc 通过；整体回流目标仍进行中，RAG / MCP OAuth 后续保持暂缓。

R12 / R14 通讯录操作基础复用（2026-09-21）：正式通讯录卡片的“最近互动”跳转统一使用 Foundation `ActionButton`，保留真实召唤会话入口、时间与标题展示；通讯录 Playground / 正式 UI 6 项通过，UI / 产品体验注册单测 26 项、根 tsc 通过，未改召唤 IPC、关系数据或角色切换契约。

设置导航 hover 基础复用（2026-09-21）：修复共享 `SettingsLayout` 中未选中导航项因 `ActionButton` 内联背景覆盖而失去 hover 反馈的问题；保持 active 状态、导航切换和保存保护不变。设置相关 UI 17 项中 15 项通过；2 项为现有未提交测试对已完成产品变化的旧断言（旧“返回聊天”入口、已删除品牌占位文案），未修改或混入。本批仍不提升整体设置体验为 `adopted`，RAG / MCP OAuth 后续保持暂缓。

R01 / R14 主侧栏导航基础复用（2026-09-21）：伙伴身份 / 角色架入口、开发入口 Debug / Playground 与人物世界 / 设置底栏统一使用 Foundation `ActionButton`，保留开发者模式门控、导航目标、active 状态和 hover 几何；新增 Foundation 门禁防止正式侧栏回退为裸按钮。定向侧栏 UI 7 项、Foundation Unit 4 项、全量 Unit 1244 项、根 tsc 与 vite build 通过；整体回流目标仍进行中，RAG / MCP OAuth 后续保持暂缓。

正式设置与人物世界组合复核（2026-09-21）：使用正确的 Electron 验收配置运行正式入口 18 项全部通过，覆盖 Skills、模型与伙伴设置、文化角 / 家居 / 足迹、生活资产备份、朋友圈、人物世界六面、角色架切角、开发者模式、工作区侧聊与终端、权限规则、记忆增改删、MCP 凭据恢复与异常断开。该证据关闭本批真实入口回归，不提升四个产品体验为 `adopted`；仍需 S6 的全产品组合审计，RAG / MCP OAuth 后续保持暂缓。

正式工作区组合复核（2026-09-21）：运行工作区后端契约、Foundation 控件审计和产品体验注册表单测 11 项全部通过；正式右坞侧聊创建 / 切换 / 迟到事件隔离 / 重试 / 停止，以及文件内预览、收起重开、审阅、终端和正式入口回归 5 项通过。确认五个工具均走真实 IPC / Runtime，正式面板不依赖 Playground fixture；前端继续运行于 `http://127.0.0.1:5174/`。该证据只关闭工作区本批复核，不提升四个产品体验为 `adopted`，RAG / MCP OAuth 后续仍暂缓。

文件提及弹层操作槽收口（2026-09-21）：正式 Chat 的文件提及弹层关闭按钮改用 Foundation IconButton，固定 28px 槽位；文件列表选择行和项目文件真实读取链路保持不变。整体回流目标继续进行，RAG / OAuth 后续保持暂缓。

关于页正式文案收口（2026-09-21）：移除“品牌标语待定”占位文案，改为“有性格、有记忆，也会和你一起成长。”；不改变开发者模式真实设置链路。该项属于正式页面体验收口，整体回流目标继续进行，RAG / OAuth 后续保持暂缓。

朋友圈操作槽基础复用（2026-09-21）：正式朋友圈的刷新、关闭和动态选项统一使用 Foundation IconButton 与 Lucide 图标，固定操作槽不随 hover 改变几何；真实赞评 IPC 与 Alice feed 展示保持不变。类型检查通过，完整 UI / Electron 回归仍按组合批次继续；RAG / OAuth 后续保持暂缓。

记忆页基础控件收口（2026-09-21）：正式记忆页关闭、分类筛选、预览编辑 / 删除及非紧凑编辑态统一复用 Foundation IconButton / ActionButton / TextField；保留记忆 IPC、敏感检测、长记忆多行编辑和日期操作槽布局。记忆清单专项 UI 4 项通过（两主题、宽窄视口、hover/focus、编辑态与长记忆切换），根 tsc 通过。本批仅收口控件来源与几何稳定性，其他正式页面和整体回流目标继续进行；RAG / OAuth 后续保持暂缓。

R01 / R14 主侧栏基础控件回流（2026-09-21）：PrimarySidebar 的搜索、 新对话、折叠、重命名和删除控件统一接入 Foundation TextField / ActionButton / IconButton；删除按钮使用固定 24px 槽位并以 visibility 控制显隐，hover 前后行几何保持不变。侧栏搜索、删除槽几何和折叠 3 项 UI 回归通过，根 tsc 通过；后续继续审计其他正式页面的局部裸控件。RAG / OAuth 后续保持暂缓。

R06 工作区入口基础复用（2026-09-21）：App 工作区开关改用现有 Foundation IconButton，保留原有状态、32px 尺寸与 aria-controls；折叠几何 UI 四个主题 / 宽度组合通过，证据 var/verification/workspace-toggle-foundation。仅统一入口控件，工作区候选内的浏览器、终端和侧聊样张仍需继续核对共享呈现，不将此项视为全产品采用完成。RAG / OAuth 后续保持暂缓。

工作区资产注册补全（2026-09-21）：产品体验注册表补登记正式浏览器、终端、侧边聊天面板及 App 入口，并声明工作区实际使用的 Foundation ActionButton；资产审计 37 项通过。注册表只补齐真实调用链映射，不改变工作区运行行为或 Playground 隔离边界。

R04 角色架入口回流验证（2026-09-21）：App 侧栏头像和人物世界通讯录的“去角色架”统一进入 SettingsPanel 的伙伴与相处 → 角色架；移除 WorldHub / ShellView 的旧 shelf 路由。快捷进入会记录原视图，关闭角色架后回到伙伴设置，设置返回再恢复原聊天或通讯录；正式 UI 宽屏 / 窄屏 2 项通过，真实 Electron 切角、重载保留与恢复原角色仍通过。Unit 1243、根 tsc、vite build 通过；本批不涉及 IPC、存储、RAG 或 OAuth。

Debug 新对话入口修复（2026-09-21）：从 Debug 页面点击侧栏“新对话”现在会先切回聊天，再创建并载入新会话；独立 UI 回归通过，避免会话已创建但仍停留在 Debug 的正式导航断链。证据 var/verification/debug-new-conversation；不涉及 IPC、存储、RAG 或 OAuth。

R10 MCP 清单共享验证（2026-09-20）：McpServiceList 已进入正式设置与候选真实 JSX，数量、添加与空态不再独立维护；保留真实列表来源、管理互斥和离页保护。45 项 MCP UI 回归通过（四主题宽窄、几何、失败重试与候选场景），深浅截图已检查；真实 Electron 普通新增、保存在途拒绝 reload / quit、完整重启恢复连接及工具许可 1 项通过（15.9 秒）。Unit 1243、根 tsc、vite build、资产 37 项通过，无独立 lint 脚本，构建保留既有警告。证据 var/verification/mcp-list-shared 与 mcp-list-electron；不运行 OAuth / RAG 专项，不提升整个设置体验 adopted。角色架旧导航已移除，后续继续做全产品组合审计。

R04 角色架共享回流（2026-09-20）：CharacterShelfPanel 与候选 RoleShelfFixture 共用 CharacterShelfContent，卡片复用 Foundation ActionButton、刷新 / 关闭复用 IconButton；正式旧卡片和 Catch-up 内部说明移除，后端切角与追赶逻辑不变。正式容器保留真实读取 / requestSwitch，新增读取失败重试、切换失败留页和同步单请求锁，卸载后忽略迟到显示。四主题宽窄、长文、hover、流式拒绝 / 异常 / 重试及候选入口 11 项 UI 通过，深浅截图已检查；独立 Electron 正式点击切角、身份更新、重载保留与切回通过（14.2 秒），Unit 1242、根 tsc / vite build 通过。证据 var/verification/character-shelf-shared 与 character-shelf-electron；未改 IPC / 主进程 / 角色资源 / 依赖，构建保留既有警告。本批未跑完整 UI / Electron，不提升整个设置体验 adopted，RAG / OAuth 后续继续暂缓。

S5 / S6 桌面收口复核（2026-09-20）：本地模型、生图、备份崩溃恢复、朋友圈备份、配置生命周期及凭据持久化 6 文件共 12 项通过（2.1 分钟、无重试），证据 var/verification/production-rollout-backend。六面入口单独运行通过；__lifeStore 实际由生产 engine 初始化，不是前序用例注入。伙伴偏好单独运行在重载后的隐藏设置按钮失败，根因缺失前序模型配置；用例自行通过真实 IPC 配置本地模型后独立通过（18.8 秒），整组 onboarding 21 项通过（58.8 秒）。证据 world-entry-standalone / companion-settings-standalone / companion-settings-independent / onboarding-companion-independent-full 均位于 var/verification/。仅改测试准备，未改产品启动、IPC、Prompt、阈值或权限；Unit 1241、根 tsc 通过。未运行 OAuth / RAG 专项及付费外部模型；其他 onboarding 用例独立性与全产品采用审计不据此自动关闭。

全产品组合复核（2026-09-20，代码 dc6a47f）：chat / markdown-theme / checkbox 三组 UI 共 363 项通过（8.2 分钟、无重试），证据 var/verification/production-rollout-combined-ui；排除 mcp-oauth-ui 专项。正式 Electron onboarding 21 项通过（1.8 分钟、无重试），证据 var/verification/production-rollout-onboarding，覆盖真实配置、Skills、六面资产 / 赞评、角色隔离、文件 / 终端 / 侧聊、权限、记忆重启和普通 MCP。未运行 OAuth / RAG 专项或付费外部模型，不冒充全部 Electron 文件通过。合同当前清单已按代码修正 starter、watcher、外部模型测试入口等旧描述；onboarding 共用 beforeAll 的前置依赖仍需收口，整体验证与 adopted 状态尚未关闭。

R01 审批入口共享（2026-09-20）：ChatApprovalControl 组合 Foundation ActionButton，App 与 ChatSurface 同源，候选仍禁用且零生产 API。正式 settings.set 成功后才更新模式；拒绝 / 取消保留旧值、显示通用错误并可重试，在途同步锁拒绝重复写入，关闭菜单后响应不抢焦点。定向 UI 17 项通过，Unit 单独重跑 1241 项通过，根 tsc 通过。首轮 UI 14 通过 / 2 外部点击坐标落入菜单，改点真实外部区域后全绿；首次 Unit 与 UI 并行时文件扫描一项超时，未改阈值和业务，独立全量通过。证据 var/verification/chat-approval-verified，深浅宽窄截图已检查。未改 IPC / 主进程 / 权限策略，不代替真实 Electron 高风险确认验收；全产品组合验收仍进行中，RAG / OAuth 后续暂缓。

R01 消息外框共享验证（2026-09-20）：App 与候选实际调用 ChatMessageFrame，正式保留 Markdown、记忆引用、工具回合与编辑操作。四主题宽窄、长文本 / 代码、hover 尺寸、编辑取消 / 删除、历史角色及历史生图等定向 UI 12 项通过；Unit 1240、根 tsc / vite build 通过，深浅截图已检查。证据 var/verification/chat-message-frame-final。首轮测试字符串语法错误已修正后重跑；本批未跑完整 UI / Electron，不借用之前 352 项作为本批全量证据。审批菜单共享与全产品组合验收继续，RAG / OAuth 后续仍暂缓。


R01 输入区最终验证（2026-09-20）：完整 UI 352 项通过（8.1 分钟、无重试），含新增图片粘贴载荷断言；证据 var/verification/chat-composer-full-ui。Unit 1239、根 tsc / vite build、资产 33 项与文档门禁通过。只证明本批共享呈现及 Renderer 回归，不替代真实 Electron / 外部模型验收，不提升整个 Chat 或全产品采用状态。

- R01 输入区共享回流（2026-09-20）：ChatComposer 统一正式与候选的输入卡片、Foundation 输入及附件 / 发送 / 停止按钮，正式回调和审批契约保持原入口。候选发送仅更新内存，附件只读文件名，无动作审批项明确禁用。定向 UI 14 项通过、四主题宽窄截图已检查；Unit 首轮发现 Provider 测试仍要求标签内联 App，调整为调用方传值与共享组件展示双断言后 1239 项通过，根 tsc / build 通过。消息流和审批菜单仍待复用核验，整体体验不提升 adopted；RAG / OAuth 后续保持暂缓。

2026-09-20 本批最终完整 UI 回归：342 项通过（8.0 分钟，无重试），证据 var/verification/chat-welcome-full-ui（npm 脚本未透传 output 参数，结果从 test-results 复制留存）。覆盖当前欢迎区共享和此前 MCP 管理互斥后的代码；不替代 Electron / 外部模型验收，不关闭全产品合同。

- R01 欢迎区共享回流（2026-09-20）：App 与 Playground 现在实际调用 ChatWelcome，统一候选图标、字号和 Foundation 快捷按钮，正式仍注入当前角色文案及真实发送 / 世界入口。7 项 UI 定向回归、Unit 1238 通过，深浅宽窄长文截图已检查。证据 var/verification/chat-welcome-shared；输入区与消息流仍有独立渲染，下一步沿实际状态和回调核验共享范围，不把欢迎区完成等同 Chat 或全产品完成。RAG / OAuth 后续仍暂缓。

- S5 协议验收入口独立化（2026-09-20）：单独运行 onboarding 自定义协议用例时，首屏已在设置，旧首句点击隐藏侧栏按钮超时。现等待启动后按设置实际可见性进入；首次保存等待遵循生产安全存储 15 秒上限，局部断言预算 20 秒。失败清理仅销毁独占测试 Electron 窗口，避免草稿保护导致 teardown 超时，不改产品 beforeunload。单独完整重启协议用例通过（11.7 秒），整组 onboarding 21 项通过（57 秒），Unit 1237 通过。electron.test.ts 已使用新连接表单和逐例独立目录，旧清单中的旧 UI 描述不再成立；本批不调用外部模型，不把其余 onboarding 用例宣称为全部独立。 全产品目标仍进行中，RAG / OAuth 后续继续暂缓。

- S4 MCP 向导与管理互斥（2026-09-20）：受控 Renderer 红测复现新连接已提交、向导响应未返回时删除旧服务，实际 settings.set 载荷 [] 将 old / new 一起清空。SettingsPanel 在 mcpAdding 期间拒绝 runMcpAction 并禁用服务卡，mcpBusy 期间禁止打开向导；刷新完成或取消后释放。红测转绿，双向入口互斥、保存失败重试及四主题卡片共 10 项通过，Unit 1237、根 tsc / build 通过。未改主进程 / IPC / 配置格式或 OAuth 登录逻辑；这是当前正式设置路径证据，不外推所有配置写入。 全产品最终验收仍进行中，RAG / OAuth 后续暂缓。

- 当前完整 UI 组合回归 337 项通过（2026-09-20，代码 18230aa，7.7 分钟，无重试）。正式身份区、设置、记忆、人物世界、工作区、Markdown 及候选隔离在同一批次通过。下一步定向核验 S4 MCP 向导与已有服务管理的重叠写入；现仅代码线索，不先判定故障。其余合同验收继续，四项体验不提升 adopted，RAG / OAuth 后续仍暂缓。

- R12 身份区共享回流（2026-09-20）：新增 WorldProfileHeader，App 将当前角色名称 / 简介传给 WorldHub；Playground 同组件只传隔离 persona。删除候选重复头部 JSX、写死头像字符和固定人设，使用姓名首字占位与语义底色，不复制装饰圆形或假地点。返回按钮保持 Foundation 固定尺寸；四主题宽窄、真实入口身份与候选切角 9 项 UI 通过，深浅截图已检查，Unit 1237 通过。仅修改 Renderer，不新增后端 / IPC / 上传功能；全产品 S6 仍进行中。

- R12 六标签定义与身份头部复核（2026-09-20）：候选独立 `PLAYGROUND_WORLD_TABS` 已删除，直接采用 `WorldHub` 默认定义；足迹图标从正式宫格对齐候选 `MapPin`。正式与候选当前均使用 `WorldProfileHeader`，正式传入真实角色名称 / 简介，候选传入隔离 persona，不再存在写死头部副本。身份头部不再是 S6 缺口；人物世界整体采用状态仍保持进行中，不能据此提升 adopted。

- S4 普通 MCP 新增向导桌面验收（2026-09-20）：独立 Electron 用户目录与本地 SDK 服务，从正式向导测试工具、取消单工具许可并保存；仅延迟原 mcp:save-tested handler 验证 reload / quit 被拒绝，释放后真实落盘、重载及完整重启恢复连接和 allowedTools。专项 mcp-wizard-desktop 1 项通过（13.8 秒），Unit 1237 通过。无生产代码 / IPC / 依赖变更，不覆盖跨入口写入竞争或未提交草稿，不恢复 RAG / OAuth 后续，S4 / S6 总项仍进行中。

- S5 正式 Electron 组合核验（2026-09-20）：33 通过、4 外部模型条件跳过、朋友圈备份导入 1 项等待超时。带日志复现导入在 8521ms 正常完成，测试 5 秒预算小于生产加密持久化 15 秒等待上限；只调整新目录导入断言至 20 秒，完整重启及重复导入用例随后通过，Unit 1237 通过。生产代码未改，证据见质量总控；S4 新增 MCP 向导真实保存重启、S6 全产品采用仍未关闭，RAG / OAuth 后续继续暂缓。

- S4 MCP 向导 Renderer 保存保护（2026-09-20）：saving 原本只禁表单关闭按钮，beforeunload 红测放行；现以表单同步 ref 接入 Settings 离页 / 卸载判定。保存及刷新在途留页，失败重试，测试 / 取消仍可离页。12 项 UI、Unit 1237、根 tsc / build 通过；未改后端。普通向导真实 Electron 保存重启与跨入口竞争仍待核验，不能以本批关闭 S4 / S6；RAG / OAuth 后续暂缓。

- S4 MCP 普通管理在途保护（2026-09-20）：停用 / 删除 / 工具许可三条红测确认请求挂起但卸载放行；runMcpAction 新增独立导航保护，OAuth 启停与重试明确排除。UI 13、真实 Electron MCP 删除 / 权限保存的 reload / quit 保护及重启恢复 2、Unit 1237、根 tsc / build 通过。不改后端 / IPC；新增向导、未提交草稿和跨入口竞争继续核验，不关闭 S4 / S6，RAG / OAuth 后续暂缓。

- S4 权限在途保存保护（2026-09-20）：规则保存 pending 时 beforeunload 原本放行，受控红测复现后以独立计数保护卸载和内部导航；失败保留表单并可重试。UI 模式 / 规则 / 既有规则四主题与普通队列 11 项，真实 Electron 重载 / quit 拒绝、真实写盘与完整重启恢复 1 项，Unit 1237、根 tsc / build 通过。不改权限策略 / IPC / 后端；MCP 独立操作及其余总体验边界继续，RAG / OAuth 后续暂缓。

- 全产品当前 UI 组合回归（2026-09-20）：50f20c1 代码的完整 ui 项目 331 项通过，8.2 分钟，无重试，证据 var/verification/rollout-current-ui。不改产品代码、不提升四项 experience 状态。下一步具体核验 S4 权限独立保存的 pending / 离页 / 卸载边界：savePermissionSetting 绕过普通设置队列，现有 beforeunload 只检查普通队列；当前仅代码证据，尚未运行该故障复现。真实 Electron 总验收、其余合同缺口继续，RAG / OAuth 后续暂缓。

- S5 watcher 测试误报已定位并修复（2026-09-20）：真实日志显示文档阶段收到的是迟到的第二次 index.html change，不是被忽略的文档事件。测试改用真实服务刷新路径归因，不清空历史后猜来源；正常 / 交叠场景通过，Unit 1237、根 tsc / build 通过。未改产品监听配置；S5 其余验收可靠性和 S6 总体验仍待完成，RAG / OAuth 后续保持暂缓。

- R12 通讯录共享呈现（2026-09-20）：WorldSurface 删除独立姓名行并复用 CastPanel 的隔离 previewData，保留正式忙闲 / 摘要 / 开聊能力。深浅宽窄隔离与既有正式交互共 7 项 UI、Unit 1236、根 tsc / build 通过；检查深浅截图。候选现能展示真实组件形态，最终视觉确认与全产品 S6 仍未关闭，不提升 adopted；RAG / OAuth 后续保持暂缓。

- R12 人物世界内部术语清理（2026-09-20）：共享 MomentsPanel / AssetsPanel 将动态、穿着空态及书架说明改为用户文案，旧回顾标题也不再显示 Catch-up；不改变数据链或生成行为。正式红测转绿，四主题宽窄及 Playground 同源回归 11 项、Unit 1236、根 tsc / build 通过；检查深色窄屏截图。通讯录共享呈现仍待处理，不关闭 S6 或提升 adopted，RAG / OAuth 暂缓。

- R12 / R14 人物世界基础导航复用完成（2026-09-20）：WorldHub 手写 Tab 与返回按钮替换为已验收 Foundation TabStrip underline / IconButton，正式与候选同轮生效，体验注册表补真实 WorldHub source / formal 路径。四主题宽窄、键盘、hover 尺寸、溢出和返回 8 项通过，候选隔离与六面正式入口 3 项通过；已查看浅色宽屏与深色窄屏截图。Unit 1236、根 tsc / build 通过；通讯录呈现差异及内部术语已记录，不提升 adopted、不关闭 S6，RAG / OAuth 保持暂缓。

- S4 普通设置队列卸载保护已落地（2026-09-20）：有待保存 / 在途 / 失败保留项时阻止重载退出，原自动保存完成后放行。UI 红测转绿，最新值排队、失败重试及应用内离页 3 项通过；真实 Electron 局部扣住 800ms 防抖回调，验证 reload / quit 拒绝、释放后真实落盘与完整重启恢复，整组生命周期 3 项通过。Unit 1236、根 tsc / build 通过。未改主进程 / IPC / 依赖，MCP 与权限独立操作、其余 S4–S6 仍待核实；RAG / OAuth 后续暂缓。

- S6 新增资产跨角色误写已修复（2026-09-20）：真实 Electron 红测在小林旧表单提交后，主进程日志确认衣物写到 zhou。新增请求现绑定页面快照 roleId，主进程拒绝无效 / 过期角色，受理后固定归属。四页过期新增无落库、正常新增重载、跨角色编辑删除拒绝均经真实 IPC 验证；独立用例及完整 onboarding 21 项通过，UI 40、Unit 1236、Eval 23 + 1、根 tsc / build 通过。其他设置生命周期、总体验采用仍继续，RAG / OAuth 后续暂缓。

- S6 生活资产旧写入回调隔离已落地：四页红测证明切角后旧 busy 锁住新角色；新增、编辑、删除均使用写入代次，旧成功 / 失败不清新草稿，新请求 pending 时旧 finally 不解锁。定向 UI 39 项通过，含浅色宽屏、深色窄屏与既有切角读取；检查两张截图。Unit 首跑监听测试 1 失败，原断言复核 1236 全过；根 tsc / build 通过。后端受理角色竞争与总体验采用仍待验收，RAG / OAuth 不恢复。

- S4 模型草稿离开保护已落地（2026-09-20）：同一判定保护内部导航、桌面重载和显式退出；取消退出恢复普通关窗隐藏，后台索引只在最终退出停止。未提交凭据不写盘，强杀 / 崩溃不保证恢复。真实 Electron 生命周期及 onboarding 共 22 项、UI 保存中 / 手动输入 / 保存失败回归 3 项通过；其他设置队列及在途写入竞争仍未关闭，RAG / OAuth 后续保持暂缓。

- S6 三个生活面切角已修复：文化角 / 家居 / 足迹此前未订阅角色通知，现共用订阅并清旧展示与草稿。三条受控红测转绿；真实 Electron 单独验证四类资产页面切角更新、来回切换及重载归属，完整 onboarding 20 项通过；Unit 1236、根 tsc / build、UI 定向 12 项通过。未提升总体验采用状态，其他生命周期和总验收仍继续，RAG / OAuth 保持暂缓。

- S6 衣柜读取缺口已复现并修复：失败无反馈、混合角色响应、旧请求覆盖新角色共三条红测转绿；正式组件增加请求序号、角色校验与原位重试，切角清旧展示，普通刷新失败保留内容。Unit 1236、根 tsc / build、深浅宽窄及删除 / 候选定向 14 项通过。只收口读取边界，不关闭全产品验收或写入生命周期；RAG / OAuth 仍暂缓。

- S6 正式界面审计推进：改动前 chat / Markdown / checkbox 263 项通过，已人工检查正式文化角、家居长文、记忆编辑失败态和审阅代码截面。外观页遗漏的开发说明已从正式 / 候选共享组件清除，正式入口红测转绿；Unit 1236、根 tsc / build、定向四主题宽窄与候选隔离 6 项通过。尚不能关闭 S6：衣柜读取角色一致性及失败反馈需复现，UI 替身不能替代真实持久化验收；四个体验资产状态不变，RAG / OAuth 仍暂缓。

- S5 外部脚本迁移及 Stop 缺陷已收口：四项从独立目录经正式模型配置进入，事件断言替代旧样式选择器与用户文案误命中；验证中发现流读取取消被标成模型故障，已按真实信号返回 aborted。本地协议四项通过，无 Key 四项跳过，Unit 1236、Eval 23 + 1、根 tsc / build 通过。尚未运行外部供应商验收；不关闭其余 S5 / S6，RAG / OAuth 继续暂缓。

- S4 首次凭据强退子项已修复：敏感设置保存先等待 Windows 系统加密记录落盘，失败零提交；备份共用前置保护。正式 UI 首次保存后立即强退，重启真实认证通过；主回归 22 项通过，Unit 1235、根 tsc / build 通过，主进程本批对照 71 → 71 无新增但并非全绿。S4 的草稿 / 写入竞争和 S6 尚未完成，RAG / OAuth 继续暂缓。

- S5 工作区验收前置已解除：三项用例显式准备真实模型配置、独立项目及右坞，不再依赖先前测试成功。原侧聊用例独立运行失败，修复后三项分别单跑通过，完整 onboarding 19、Unit 1227、根 tsc / build 通过。未改正式产品行为；其余套件独立性、外部脚本和 S6 继续，RAG / OAuth 仍暂缓。

- S5 文档监听子项收口：Vite 不再监听 docs / methodology / agent-skills / .agents/skills，保留原验收产物排除及源码更新。真实 Vite 红测捕获四类文档 HTML 事件，修复后文档无 watcher / WebSocket 重载通知，入口 HTML 与源码 Markdown 仍可更新。Unit 1227、根 tsc / build 通过。未改正式 UI 或体验采用状态；onboarding 前置依赖与其余 S5 / S6 项仍待完成。

- S3 无来源生活默认值已移除：正式初始化不再为角色自动编造衣柜、书架及文化作品，用户 / 事件 / world.default 路径保留，Playground 样张不变。5 条角色空态红测转绿；Unit 1227、Eval 23 + 1、根 tsc / build、onboarding Electron 最终 19 项通过，主进程 72 → 72 无新增。证据 `var/verification/s3-living-source-final`；旧开发库残留未批量清理，人物世界总验收及其他收尾包仍进行中。RAG / OAuth 后续继续暂缓。

- 2026-09-20 用户调整优先级：RAG 与 MCP OAuth 后续工作暂缓，待共同研究并明确恢复后再做。已撤回本轮未提交的 RAG 代码与测试，保留已提交能力；暂缓不等于完成，也不继续追加相关实现或测试。其余 Playground 正式回流继续；范围与重启条件见 `docs/deferred/rag-mcp-oauth.md`。

- S2 配置提交唤醒已接通：模型双键保存、单键保存和实际写入模型设置的备份导入，仅成功落盘后通知索引 worker；取消旧请求、重读配置，失败保存恢复原值且不通知。Unit 182 文件 / 1222 项、Eval 23 + 1、根 tsc / build、正式 Electron 有 Key / 无 Key 2 项通过。证据 `var/verification/s2-model-save-index-electron`。独立嵌入配置、RAG 重建及 S3–S6 仍未完成。

- S2 已补向量空间隔离：记忆 / RAG 共用实际请求空间、返回模型和维度身份，查询先过滤再计算相似度；结构化源在核对时重建，旧对话和文档源保留。4 条真实库红测已转绿，全量 Unit 1215、Eval 23 + 1、根 tsc / build、Electron 恢复 2 项通过，主进程对照 71 → 71 无新增。当前尚未完成独立嵌入配置、配置变更唤醒及文档重建，不关闭 S2 或 S3–S6。

- S2 文档检索断点已修：真实 Vectra 红测复现已导入两份文档但查询返回空数组；补齐 queryItems 参数后，继续修正 rag_search 对无 Key 连接的拒绝。新增 4 条测试覆盖真实导入 / 检索、topK、重开磁盘索引、配置拒绝及既有失败返回；全量 Unit 182 文件 / 1210 项、根 tsc / build 通过。未改 UI 或 IPC，不以 Unit 代替正式全产品验收；独立嵌入配置、向量空间身份及 S3–S6 仍待收口。

- 2026-09-20 S2 定向修复：移除 Embedding 进程级永久 404 熔断，启动 / 提交后的记忆同步及 RAG 导入不再用 Key 非空替代连接就绪；不改 UI、IPC 形状或凭据持久化。旧判断在新增测试中出现 5 个确定失败，修复后全量 Unit 181 文件 / 1206 项、根类型检查 / Vite build、独立 Electron 有 Key / 无 Key恢复 2 项、Eval 23 + 1 通过。证据目录为 var/verification/s2-embedding-auth-electron。S2 仍需独立嵌入模型配置与切换后的向量空间一致性；S3–S6 未关闭，不以本批测试替代全产品正式验收。

- 2026-09-19 S1 记忆派生索引恢复收口：SQLite 作为唯一结构化源，主进程启动 / 成功提交触发串行核对，失败 30 秒退避并在退出时取消；Vectra 使用原子快照写入、稳定记忆 ID、分类 / 角色元数据和当前三参数检索 API。新增 9 条真实 SQLite / Vectra Unit 与独立 Electron 强退恢复测试；全量 Unit 180 文件 / 1200 项、S1 Electron 1 项、完整 Electron 27 通过 / 4 外部模型条件跳过、Eval 23 + 1、根 tsc / build 通过。发现的首次保存连接后立即强退导致系统加密状态未落盘缺口已记录到 S4，不混入 S1 通过结论。S2–S6 仍未完成。

- 2026-09-19 收口审计：原目标与 R01–R14 范围不变，已将当前已知剩余工作统一为 6 包及完成条件，见全产品回流施工合同文首「当前收口清单」：记忆索引恢复、模型 / 嵌入配置、生活数据来源、草稿生命周期、验收可靠性、全产品正式验收与采用。普通关窗实际隐藏到托盘，不能继续混称关窗丢稿；四个体验注册项仍未 adopted。此次只更新审计与进度，不修改产品代码，不以历史通过数字当作本轮验收。

- R06 模型诊断窗口生命周期：已接主框架归属、准备阶段存活复核、在途 AbortSignal 与监听清理；两条旧请求继续成功的红测已转绿。正式 Electron 已验证重载断开真实 HTTP 及重进成功重试。Unit 1191、根 tsc / build 通过，主进程 74 → 74 无新增；完整 Electron 26 通过 / 4 外部模型条件跳过，Eval 23 + 1、资产 31 通过。证据 `var/verification/model-diagnostic-electron-full`。没有修改页面视觉，未重跑纯 UI 套件；无独立 lint 脚本，构建保留已有拆包警告。关窗草稿保护、多窗口冲突、向量恢复及全产品审计仍继续。

- R07 朋友圈历史与用户赞评进入整份备份：只恢复已发布历史，不重放世界事件或奖励。独立 Electron 验证正式数据页导出、新目录导入、完整重启与重复导入保留新增评论；完整 Electron 25 通过 / 4 条件跳过，UI 结果文件 passed。Unit 1182、根 tsc / build 已通过，主进程类型对照 74 → 74 无新增。全产品回流仍进行中，继续模型生命周期、派生向量恢复和最终正式入口逐项审计。

> **当前状态入口**：只记录项目现在在哪、最近完成、下一步和阻塞项。完整历史见 [`../_archive/ledgers/progress-through-2026-08-16.md`](../_archive/ledgers/progress-through-2026-08-16.md)。

## 人读摘要（约 30 秒）
- 2026-09-19 R07 核心导入事务与进程崩溃恢复：以真实 SQLite 红测复现设置 / persist 失败残留半份数据，现改为所有核心表同步事务、一次快照落盘和失败补偿；记忆去重 / 设置加密共用存储原语，向量仅成功后发布。空库默认 [] 不再阻止备份配置恢复。带管理标记的图片目录在窗口启动前按持久引用核对，未提交才清理。真实 Electron 在快照替换前 / 后 SIGKILL 并重启，两种状态验证通过；完整 Electron 24 通过 / 4 条件跳过，证据 backup-atomic-crash-kill / backup-atomic-electron-full。最终 Unit 178 文件 / 1168 项、根 tsc、Eval 23 + 1 通过，主进程 75 → 74 无新增诊断；build 与 staged 文档门禁随提交复核。没有 UI 布局变化、无独立 lint、未重做打包 / 外部服务 / 断电验证。向量派生索引崩溃补齐、朋友圈互动备份及全产品验收仍未关闭，目标继续。
- 2026-09-19 R06 用户主动生图独立批次收口：正式设置、审批、真实 Images / Gemini 适配、项目 PNG、主 / 侧聊天共享展示、重启定位及媒体备份恢复已接通。最终 Unit 176 文件 / 1161 项、根 tsc 与 build 通过；追加在途取消和并发同名文件保护，真实 Electron 与 Windows 目录产物专项各 1 通过，取消关闭请求且不落图 / 不重试。完整 UI 267、Electron 22 通过 / 4 条件跳过、Eval 23 + 1、资产 31 沿本批最终生产代码验证；主进程类型对照 75 → 75 无新增，仍有存量债。打包取消证据 generated-image-packaged-cancel。下列同批施工记录为历史过程，不再代表当前缺口；提交推送结果以 Git 为准。下一步仍为 R07 跨存储恢复、R06 模型生命周期及 R01–R14 正式入口总验收，不冻结整个回流合同。无独立 lint；未做外部付费生成、安装向导 / 签名发布或新依赖审计。
- R06 媒体备份与 Windows 打包产物验收：导出保留工具配对、携带实际 PNG 字节且不暴露恢复路径；导入在解码 / 摘要 / 规模 / 归属校验后写 userData 独立目录，重复导入不复制，写文件或会话事务失败清理本批目录。正式 Electron 已覆盖删除原图与会话后导入、完整重启显示 / 定位，无再次生图请求；打包后的 `My Agent.exe` 同一流程通过，sharp 原生模块实际参与生成与恢复。首个中断包的 package.json 全零，启动失败，不计成功；重新 electron-builder --dir 明确退出 0 后验收通过。当前最终 Unit 176 文件 / 1160 项（直接 npx vitest run --maxWorkers 2）、完整 UI 267、Electron 22 通过 / 4 条件跳过、打包专项 1、Eval 23 + 1、资产 31 通过；根 tsc / build 通过，主进程对照 75 → 75 无新增。高并发单测两次超时 / worker 退出已保留证据，没有放宽断言或超时。证据 `var/verification/generated-image-backup-ui-final`、`generated-image-backup-electron-final`、`generated-image-packaged-complete`。没有运行安装向导、签名发布、外部付费生成或依赖重新审计；R07 跨存储原子性 / 崩溃恢复、R06 剩余生命周期和全产品最终清单继续，尚未提交推送。
- R06 文件定位与侧边聊天图片链路已验证，整体仍为未提交施工态：定位复用会话文件摘要校验，拒绝子框架与异步等待后的销毁 / 导航 / 脱离，失败可重试；侧边聊天使用共享工具事件与图片卡。新增红测复现下一批 index 0 覆盖已完成工具，已改为匹配 pending 流索引并按消息 callId 分配结果。独立 Electron 验证主聊天重启定位、侧聊天生成定位与关闭后保留项目文件，测试仍是本地协议而非外部模型质量证据。全量 Unit 175 文件 / 1142 项、UI 267、Electron 22 通过 / 4 外部模型条件跳过、Eval 23 + 1、资产 31、根 tsc / build 通过；主进程原配置对照 75 → 75 无新增根诊断，仍非全绿。证据 `var/verification/generated-image-reveal-ui-full`、`generated-image-reveal-electron-full`，专项深浅宽窄与侧聊天截图已检查。前端 5174 直连 200；无独立 lint，未重跑依赖审计。下一步补媒体备份恢复与安装包 native 验收，再收口完整失败流程及全产品清单；未提交推送，不标整体完成。OAuth 首次登录保持已批准范围，后续按 WISH-045，不扩展。
- R06 已接通正式生图主链，仍为未提交施工态：image_generate 已注册，正式 / 候选统一生图用途，附图理解归主模型；共享图片结果支持固定区域、原图查看、读取重试和会话迟到隔离。独立 Electron 验证正式设置 → 审批前零请求 → 一次本地 Images 请求 → 实际 PNG → 完整重启恢复；不把测试图片当外部模型质量证据。请求前补配置等待期间的权限复核，并要求主进程显式 workspaceRoot，缺项目不能向进程回退目录生图，两项均先红后绿。最终 Unit 175 文件 / 1135 项、完整 UI 267、Electron 22 通过 / 4 外部模型跳过、Eval 23 + 1、资产 31、根 tsc / build 通过；主进程原配置 75 → 75 无新增根诊断，仍非全绿。证据 `var/verification/generated-image-ui-full` 与 `generated-image-electron-full`；深浅宽窄及真实重启截图已检查，前端 5174 直连 200。文件定位、侧边聊天工具图片、媒体备份、安装包 native 验收及全产品清单仍待继续，未提交推送；本轮无独立 lint，未重跑依赖审计。
- R06 本轮最终底层门禁：174 个 Unit 文件 / 1131 项通过；原主进程 tsconfig 与 HEAD 对照 75 → 75，无新增根诊断，仍非全绿。生产入口尚未开放生图，当前改动继续按施工态保留，不作为功能交付或提交推送。
- R06 生图继续施工（未提交、未开放正式入口）：新增 sharp 0.35.4 完整解码、8MB / 16M 像素 / 8192 边长限制及 PNG 重编码；独立 image_generate 实现真实落盘、拒绝覆盖 / 目录链接、取消与权限变化复核、临时文件清理，尚未加入 builtin 注册。session:readGeneratedImage 四处同步，只从本会话工具引用查文件并复核摘要，不能传任意路径。Unit 全量 1130 通过后补 IPC 主框架专项 1 通过；根 tsc / build 通过，最终 Electron 21 通过 / 4 条件跳过，证据 `var/verification/image-generation-external-electron`。修正主进程 Vite 8 配置被旧 rollupOptions 遮蔽导致 external 无效的问题，产物现实际 externalize sharp；Electron 42.9.1 的 Node 模式实际编码解码 3×2 PNG 通过，但不是安装包验收。生产依赖审计仍 4 项既有风险。下一步：正式共享图片展示、工具消息保存后发布时序、用途切换 / 注册及正式生图端到端；全产品目标保持进行中。
- R06 当前施工态的既有 Electron 回归：21 通过 / 4 外部模型条件跳过，证据 `var/verification/image-generation-scaffold-electron`。这证明网络抽取、工具结果扩展与 schema 变更未破坏已覆盖入口，不是正式生图流程验收；尚未重跑完整 UI / Eval / 依赖审计，无独立 lint。
- R06 生图已进入未提交施工态，尚非可交付功能：新增 Images / Gemini 生成请求适配器与独立配置工厂，OAuth 受限网络提取为共享工具且保留原接口。结构化图片引用已接 Registry → Loop → callback / 历史还原，以及 Runtime → SQLite schema v17 → 重载 / 分支复制；普通文本工具保持原结果形状。全量 Unit 1117 与根 tsc / build 通过，本地协议覆盖一次请求、取消、非法响应、大小限制与下载越界，SQLite 重开和分支引用有实测。主进程原配置诊断 75 → 75，仅导入来源说明变化，不宣称全绿。尚缺完整图片解码 / 像素限制、安全落盘、工具注册及权限、正式图片读取展示、image 用途切换和正式生图 Electron 验收；当前不暴露生图入口、不提交过程态。未跑外部供应商或付费生成；合同与全产品目标继续。
- 本轮依赖审计重新取得结果：全部依赖 7 项、生产依赖 4 项漏洞，继续登记 WISH-044；没有修改依赖或宣称发布门禁全绿。前端 5174 返回 HTTP 200。
- R10 MCP 首次 OAuth 登录闭环已接通：正式共享表单主动打开浏览器，授权回调后返回发起窗口，连接发现工具并按许可保存；取消、超时、拒绝、窗口失效和凭据过期均可恢复。SDK 处理协议，令牌仅主进程内存，重启需主动重新登录，后续持久化 / 自动刷新 / 账户管理见 WISH-045 与 DEC-043。Unit 1096、完整 UI 258、Electron 21 通过 / 4 外部模型条件跳过、Eval 23 + 1、资产 31、根 tsc / build 通过；主进程类型对照 75 → 75 无新增，非全绿。证据 `var/verification/mcp-oauth-ui-full` 与 `mcp-oauth-electron-full`，深浅宽窄截图已检查；本地协议证据不等于所有第三方服务兼容。未改依赖，无独立 lint；真实生图、备份跨存储恢复与全产品回流验收仍未完成。
- R03 / R14 外观共享收口：正式设置与候选共用 AppearanceSettingsContent，主题 / 字号来自设计资产并组合 Foundation ActionButton；选中图标始终占位，候选仅改内存。Unit 1078、完整 UI 254、根 tsc / build 通过，宽窄深浅截图已检查。Electron 首轮 19 通过 / 1 本地模型发现超时 / 4 外部模型条件跳过；原码原断言开启 trace 完整复核 20 通过 / 4 跳过，不据此关闭 WISH-042。证据 `var/verification/appearance-shared-ui`、`appearance-shared-electron`、`appearance-shared-electron-trace`。未改主进程 / IPC / 依赖，未重跑 Eval 或主进程类型对照；无独立 lint。OAuth 仅首次登录闭环的范围已确认并登记后续计划，尚未实现；全产品目标继续。
- R07 记忆备份预检已与真实存储同源：6 项红测复现正文长度 0 / 1 / 20,001 被备份放行后修复，非法备份在首次业务写入前整份拒绝。Unit 1077、根 tsc / build、Electron 20 通过 / 4 外部模型条件跳过；正式按钮验证三种非法备份零数据改动，随后合法导入与重复合并成功。主进程对照 75 → 75 无新增根诊断，仅移除重复 import 后依赖来源说明变化。无 UI / 依赖 / Prompt 改动，未重跑全量 UI、Eval 或依赖审计；无独立 lint。证据 `var/verification/backup-preflight-electron`。合法输入的跨存储原子导入与崩溃恢复仍未完成，全产品目标继续。
- R07 主进程备份归属与互斥已补齐：对话框绑定请求窗口，子框架拒绝；准备阶段失效不写入，commit 后持锁收尾，旧请求 finally 不释放新租约。5 项 handler 红测复现错误归属、并发进入和迟到写入后转绿；最终 Unit 1069、完整 UI 252、Electron 20 通过 / 4 外部模型条件跳过、Eval 23 + 1、根 tsc / build 通过。Electron 真实 IPC 验证对话框 pending 时 import 返回 busy，取消后正式按钮可完成真实文件往返。主进程 Compiler API 与 HEAD 对照 75 → 75 无新增，仍非全绿；无独立 lint，未改依赖。证据 `var/verification/backup-ownership-ui` 与 `backup-ownership-electron`。备份互斥不等于跨存储原子导入或崩溃回滚，R07 剩余恢复边界及全产品目标继续。
- R07 数据与隐私页已抽为共享 DataSettingsContent，正式与候选共用备份操作 / 范围说明和 Foundation 按钮；取消静默、失败重试与脱敏、同步防重入、跨设置子页 busy 和迟到反馈隔离均覆盖。Unit 1057、最终 UI 252、Electron 20 通过 / 4 外部模型条件跳过、资产 30、根 tsc / build 通过；正式按钮实际触发真实备份文件并在独立目录恢复，重复导入不新增生活资产。首轮 UI 的旧整段文案断言改为逐项检查；首轮 Electron 导入新目录已自动在设置却点击隐藏侧栏，修正初始化断言后完整通过，未改后续工作区失败路径或超时。证据 `var/verification/data-settings-ui-verified`、`data-settings-electron-verified`，原失败现场仍保留。截图已核验；无独立 lint，未改主进程 / IPC / 依赖，未重跑 Eval / 主进程类型对照 / 依赖审计。设置整体卸载 / 多窗口备份并发、OAuth、生图语义与全产品验收仍未完成。
- R01 / R14 快捷键导航修复：受控红测确认设置保存期间 Ctrl+b 重渲染会取消待执行离页；App 改为按已提交视图维护监听，普通渲染不取消保存后导航，回调读取当前状态，真实切页 / 卸载仍取消旧请求。Unit 1056、完整 UI 243、独立 Electron 20 通过 / 4 外部模型条件跳过、资产 29、根 tsc / build 通过；证据为 `var/verification/navigation-red`、`navigation-focused`、`navigation-ui-full` 与 `navigation-electron`。此前 Electron 偶发返回失败未取得同根因证据，WISH-042 不关闭。无主进程 / IPC / 依赖变化，未重跑 Eval、主进程类型对照或依赖审计；无独立 lint 命令。全产品回流目标仍进行中。
- R10 工具许可复选框已提取为 Foundation CheckboxField，MCP 服务卡 / 添加向导与基础故事实际共用；许可状态、IPC 与授权规则未改变。Unit 1056、完整 UI 241、资产 29、根 tsc / build 通过；四主题宽窄覆盖 label / Space / disabled、16px 固定尺寸、失败保留与空许可提交，截图已查看。早期定向发现 rem 实际为 15px，已改明确像素尺寸；测试导航与禁用标签点击问题已按现场修正。Electron 独立回归 20 通过 / 4 外部模型条件跳过；证据为 var/verification/checkbox-ui-full 与 checkbox-electron。本批未改主进程、IPC 或依赖，未重跑 Eval / 主进程类型对照 / 依赖审计；无独立 lint 命令。全产品目标仍进行中。
- R04 伙伴设置的回答方式与提醒数字字段已从原生控件改为 Foundation，正式和候选共用同一组件；候选补充说明 / 时段 / 次数可隔离编辑。Unit 1055、完整 UI 233、资产 28、根 tsc / build 通过，四主题宽窄截图与键盘 / hover / 保存失败恢复已覆盖。首次 Electron 为 16 通过 / 4 失败 / 4 外部模型跳过；UI 结束后原码原断言带 trace 完整复核为 20 通过 / 4 跳过，不能据此关闭 WISH-042。证据 `var/verification/companion-foundation-ui-full`、`companion-foundation-electron` 与 `companion-foundation-electron-repeat`。本批未改主进程、IPC 或依赖，未重跑 Eval / 主进程类型对照 / 依赖审计；无独立 lint 命令。MCP 复选框提取、OAuth、窗口生命周期、生图语义及全产品验收仍未完成。
- R06 高级区已采用共享 ModelAdvancedSettings，Foundation 输入 / 按钮和候选三个参数同源，正式旧 Top P / 最大输出控件移除；测试接已保存主用途首选，筛选函数与配置工厂同源。参数前后端校验、Temperature 零值、行内失败重试与换 Key 后测试失效已接通。Unit 1054、完整 UI 229、Electron 20（4 外部模型跳过）、资产 27、Eval 23 + 1 通过。证据为 `var/verification/model-advanced-ui-full` 与 `model-advanced-electron`。主进程对照 75 → 75 无新增；新增共享文件显式纳入 composite 后根检查曾报 TS6305，已拆开根 / 主进程检查入口并复验构建。审计仍全量 7 / 生产 4，无独立 lint 命令。生图语义、关窗 / 多窗口、旧外部模型脚本及全产品回流继续。
- R06 空配置已停止旧身份回退：正式清单不再生成 legacy-primary，主用途只读保存的路由，辅助 / 图片未独立配置时沿用新主用途，Chat 和 Debug 显示实际配置。独立 Electron 覆盖删空、完整重启、未配置无请求及重新配置；同时修复 invoke 回执早于 error / done 导致提示丢失，三个受控时序用例通过。Unit 1038、完整 UI 221、Electron 20（4 外部模型条件跳过）、根 tsc / build、Eval 23 + 1、资产 26 项通过，证据为 `var/verification/model-empty-ui-verified` 与 `model-empty-electron-verified`。主进程对照 75 → 75 无新增，依赖审计仍全量 7 / 生产 4，无独立 lint 命令；文档及 diff 门禁通过。被跳过的旧外部模型脚本需单独更新，不作为供应商验收证据。存量嵌入字段物理清理、高级模型控制、生图语义与全产品回流继续。
- R06 清单外层已共用 ModelConnectionList：标题右侧添加、连接数量、空态及新增 / 编辑禁用采用同一实现，添加来自 Foundation。Unit 1028、完整 UI 218、根 tsc / build、资产 26 项通过；Electron 首次 16 通过 / 4 失败 / 4 跳过，既有 Playground 快捷键返回失败导致后续缺前置，原码完整重跑 20 通过 / 4 跳过。证据 `var/verification/connection-list-ui-full`、`connection-list-electron`、`connection-list-electron-repeat`；不关闭 WISH-042。本批不改主进程、IPC 或依赖，未重跑 Eval / 主进程类型对照 / 依赖审计，无独立 lint 命令。下一步优先处理空数组重开时旧连接与全局模型回退，随后继续高级设置及全产品差异。
- R06 连接卡片已回流为共享 ModelConnectionCard：正式与候选同源，Foundation 操作与输入、请求状态固定操作槽、长名称截断、模型增删启停与内联编辑均有覆盖。Unit 1027、完整 UI 218、最终 Electron 20（4 外部模型条件跳过）、根 tsc / build、Framework Eval 23、Skill Eval 1、资产 25 项通过。首次 Electron 旧拼接文案断言导致首次配置未完成，已改为标题及真实启用状态双断言；其他失败现场保留在 `var/verification/connection-card-electron`，最终证据为 `connection-card-electron-verified`，不关闭 WISH-042。未改主进程、依赖或 IPC，未重新执行主进程类型对照和依赖审计；无独立 lint 命令。模型整页外层布局 / 高级设置、生图语义、多窗口 / 关窗保护及全产品回流继续。
- R06 用途安排界面已回流：正式页和候选共同渲染 ModelUsageArrangements，使用 Foundation 选择 / 按钮 / 固定图标操作槽；正式保留整组保存失败恢复，候选只改内存。符号级 Unit 校验真实绑定并拒绝未使用 import / 遮蔽；四主题宽窄、长名称、hover / pending 几何与排序启停删除有 9 项定向 UI 证据。完整 Unit 1026、UI 210、Electron 20（4 外部模型条件跳过）、根 tsc / build、Framework Eval 23、Skill Eval 1、资产检查通过；证据位于 `var/verification/usage-arrangements-ui-full` 与 `usage-arrangements-electron`。本轮未改主进程、依赖或 IPC，未重跑依赖审计；既有类型与审计问题不关闭。连接卡片其余结构、生图语义、多窗口 / 关窗保护与全产品回流继续。
- R06 用途备用链已接通：三用途按保存顺序装配独立连接，辅助 thinking 按目标计算；一次性连接覆盖隔离备用池，取消 / 已交付模型事件后不再切换。独立 Electron 验证正式添加排序、重启、首选 503 后备用回答及认证头隔离。Unit 1025、完整 UI 201、完整 Electron 20（4 外部模型条件跳过）、Framework Eval 23、Skill Eval 1、根 tsc / build、资产检查通过。主进程对照 75 → 75，无新增；依赖审计仍全量 7 / 生产 4，未改依赖，无独立 lint 命令。证据位于 `var/verification/fallback-electron-full`、`fallback-ui-full`。模型整页其余差异、多窗口 / 关窗保护、OAuth 和全产品回流继续。
- R06 本机兼容无 Key 调用链已接通：共享认证判断贯穿正式测试 / 发现、Runtime 与已有辅助入口；App 首启和顶栏使用主配置工厂派生的就绪状态及实际模型。独立 Electron 覆盖正式配置、模型发现、连接测试、完整重启后对话与 401 后补 Key 重试；真实请求诊断发现的空 Embedding Bearer 也已修复。Unit 1013、完整 UI 201、完整 Electron 20（4 条件跳过）、Framework Eval 23、Skill Eval 1、根 tsc / build 通过；主进程对照仍 75 条存量诊断，无新增。依赖审计仍全量 7 / 生产 4 项，WISH-042 稳定性问题不因本次跑通关闭。备用用途链、模型整页剩余差异、本地向量配置及全产品回流继续。
- R06 本地连接审计：直接运行生产共享校验，localhost / IPv4 / IPv6 回环无 Key 均复现拒绝；追踪发现 Runtime 和 App 首启仍依赖密钥存在，放开测试 / 发现不足以接通真实对话。已把认证判断、请求头、首次启动和完整重启后流式对话纳入合同验收；本轮仅修正施工边界，尚未修改此项生产行为。
- 2026-09-19：R06 应用内草稿离页保护已接通：连接草稿、手动模型输入和保存中状态阻止设置切页、返回与导航快捷键，不自动写入草稿 Key；未修改编辑可离开。Unit 990、UI 201、Electron 19（4 条件跳过）、根 tsc / build 与资产检查通过。Electron 确认拦截前后真实配置不变。关窗 / 崩溃保护、多窗口冲突、模型整页剩余差异及全产品回流继续；WISH-042 偶发失败、主进程 75 条存量类型诊断与依赖审计风险未关闭。
- 2026-09-19：R06 模型测试 / 发现请求增加按连接令牌，换端点 / 协议 / Key 或删除后拒绝旧结果，取消 / 失败保存保留原结果，IPC rejection 可重试；首个测试模型变化只清理测试，不影响发现列表连续添加。Unit 990、最终 UI 199、最终 Electron 19（4 条件跳过）、根 tsc / build 通过。此前完整 Electron 两次快捷键返回失败及一次终端完成标记超时仍记录 WISH-042，未宣称修复；临时 App 探针已移除，增加测试失败的无正文 Renderer 诊断摘要。草稿离页保护、多窗口旧快照冲突及全产品回流继续。
- 2026-09-19：R06 正式模型页已切换专用整组保存 IPC，连接 / 路由一次落盘，SQL 或文件替换失败恢复已写键原值；凭据合并与单键模型入口共用写队列。Unit 990、UI 198、Electron 19（4 项条件跳过）、Framework Eval 23、Skill Eval 1、根 tsc / build 通过。主进程仍 75 条存量诊断，同一 TS6307 引用链因新增类型 import 改变，无新增诊断项。真实 SQLite 覆盖写入 / 落盘失败、重试与重开，Electron 覆盖整组保存 / 非法载荷拒绝 / 完整重启 / 关联删除；离页草稿、迟到响应、多窗口旧快照冲突及全产品目标仍未完成。
- 2026-09-19：R06 原子保存前置检查发现数据库 rename 失败会退回 copy 覆盖旧库；3 项故障注入红测复现后删除该回退，临时写 / 替换失败保留旧快照并提示重试。Unit 982、Electron 19（4 项外部模型条件跳过）、Framework Eval 23、Skill Eval 1、根 tsc / build 通过；主进程对照仍 75 条、无新增。无 UI 改动，本批不重复静态 UI。连接 / 路由整组保存与失败后内存恢复仍未实现；已确认 sql.js 未提交事务内 export 会结束事务，后续不能直接套事务加 persist。全产品目标继续。
- 2026-09-19：R06 连接添加 / 编辑表单已由 Playground 与正式设置共用，五类来源、预设和自定义协议实际回流；测试 IPC 保留协议，保存 / 测试 / 发现只在端点与协议一致时复用已存密钥。Unit 979、UI 198、Electron 19（外部模型 4 项条件跳过）、Framework Eval 23、Skill Eval 1、根 tsc / build 与资产检查通过。主进程对照仍为 75 条存量诊断，无新增；依赖审计全量 7 / 生产 4 项未解决。模型整页、路由原子保存、离页草稿与迟到结果隔离仍在合同和待办中，全产品目标不收口。
- 2026-09-18：R06 工厂红测复现独立用途借用全局 / 主连接密钥及显式协议丢失，已改为同连接整体装配；没有有效用途路由才整体回退。Unit 970、Framework Eval 23、Skill Eval 1、UI 190、Electron 18（外部模型 4 项条件跳过）、根 tsc / build 和资产检查通过。主进程同工作树对照前后 75 条存量诊断，无新增；依赖审计仍全量 7 / 生产 4 项，不宣称通过。整页核对表新增协议 IPC、本地无 Key、备用路由链和共享表单差异；全产品目标继续。
- 2026-09-18：正式模型保存红测确认写入失败仍关闭编辑态；改为保存成功再更新列表和清理草稿，保存中串行且禁用相关控件，失败提示且可重试。Unit 960、UI 190、Electron 18（外部模型 4 项条件跳过）、根 tsc / build 通过；模型候选来源分类 / 添加表单差异和连接路由原子保存仍未完成，不能把共享基础输入当作整页回流。
- 2026-09-18：模型连接文本输入、用途选择与 MCP 认证选择接入基础组件，新增符号引用负例、Bearer 载荷与 hover 几何检查。Unit 960、根 tsc / build、UI 189 通过；Electron 首轮 14 通过 / 4 失败 / 4 条件跳过，未改代码的 trace 定向 1 项及完整复跑 18 项通过（4 条件跳过）。首次快捷键返回失败及测试前置依赖继续记入 WISH-042，不宣布稳定性已修复。OAuth 新授权边界仍待确认，全产品目标不收口。
- 2026-09-18：回流管理补齐四个体验的正式入口、真实数据路径与测试导航字段，保留未 adopted 状态；路径存在只作导航检查，不替代行为验收。R10 OAuth 的回调、凭据、取消、刷新与真实 Electron 验收方案已写入总合同，新的浏览器授权边界待确认，尚未编码。
- 2026-09-18：全产品入口复核发现开发者模式关闭后快捷键仍可进入 Debug / Playground；真实 Electron 红测复现后补保存后配置核验与离页失效保护。Unit 959、UI 189、Electron 18（外部模型 4 项条件跳过）、根 tsc / build、资产与文档门禁通过。MCP OAuth 和全产品逐项采用核验继续进行，不把入口修复当成全产品完成。
- 2026-09-18：R10 MCP Bearer 凭据完整重启专项通过：真实 Electron + 本地认证服务覆盖无认证 401、SQLite 密文、Renderer 脱敏、完整重启后自动认证和工具发现。Unit 959、完整 Electron 18（外部模型 4 项条件跳过）、根 tsc / build 通过；未改生产代码，本批不重复 Renderer UI。OAuth、第三方认证及全产品采用核验仍进行中。
- 2026-09-18：R01/R02 设置快捷键保存保护通过验收：正式入口红测复现 Ctrl+, 保存失败时卸载设置；改用同一保存队列后失败留页、成功才新建并重开恢复。Unit 959、完整静态 UI 189、Electron 18（外部模型 4 项条件跳过）、根 tsc / build 通过。全产品采用核验、MCP OAuth 和凭据完整重启证据仍未完成。
- 2026-09-18：R13 上下文批次验证通过：Unit 959、静态 UI 188、Electron 18（外部模型 4 项条件跳过）、根 tsc / build、资产与文档检查通过。覆盖文件乱序 / 缓存 / 关闭来源、审阅多实例 / 主会话切换 / 清空失败重试与迟到 diff。UI 改为独立 ui-e2e 静态构建，补 Markdown 夹具入口及压缩后秒单位的动效显示；此前开发服务器中途重载的来源仍由 WISH-042 管理。OAuth、凭据完整重启和全产品采用核验仍未完成。
- 2026-09-18：人物世界验收修复：朋友圈共享卡片 hover 不再 translateY，评论槽严格几何断言通过；衣柜删除验收同步真实按钮名称和脱敏错误文案，补齐入口夹具。全量 Unit 959、UI 186、Electron 18（外部模型 4 项跳过）及根类型 / 构建通过；全产品目标仍进行中。
- 2026-09-18：R10 本批验收收口：Unit 161 文件 / 959 项、完整 UI 186 项、真实 Electron 18 项通过（4 项外部模型按凭据条件跳过），根 tsc / build、资产检查、Framework Eval 23 项与 Skill Eval 1 项通过。主进程类型对照前后 75 条，无新增主诊断，不代表主进程门禁通过。Electron 首启测试按当前模型添加与路由优先级更新；stdio 夹具使用绝对模块地址，消除项目切换后的模块解析失败。OAuth、safeStorage 凭据完整重启恢复、R13 与全产品 adopted 仍未完成。
- 2026-09-17：R10 补齐停止 / 替换连接归属保护与设置页迟到查询隔离，失败复现后修复；Unit 161 文件 / 959 项通过。朋友圈卡片 hover 位移已定位为 translateY(-1px) 并移除，衣柜删除测试按真实契约修正，连同 Foundation Markdown 定向 3 项通过。此前完整 UI 183 通过 / 3 失败；完整回归仍待本批收口，Markdown 偶发超时未因重跑通过而关闭。
- 2026-09-17：R10 MCP 异常断开 UI 已接入：意外 transport close / 可重连 callTool 失败会保持快照行为 error + reconnecting，设置页显示连接失败和重试，不再静默变成未连接。手动断开仍移除快照。OAuth 与全产品 adopted 仍未完成。
- 2026-09-17：共享 Prism 主题清洗已进入 CodeBlock：oneLight 容器白底去掉，内部 token 透明，Diff 语义高亮保留。正式审阅、文件预览、Foundation Markdown / Diff 与 Playground 工作区审阅共用同一入口。全产品 adopted、MCP OAuth 和工作区跨页状态仍未完成。
- 2026-09-17：R06 正式模型发现收口主进程 `settings:fetch-models`：OpenAI Compatible / Anthropic 读 `/v1/models`，Gemini 明确不支持；无 Key 不发请求，已存 Key 只按连接注入，401 可重试且不回传凭据。Playground 获取仍是隔离 fixture。MCP OAuth / 异常断开与全产品 adopted 仍未完成。
- 2026-09-17：R12 人物 starter 来源复核收口无 `world.default.json` 的运行态泄漏：lin / zhou / xia 默认居所和当前位置改为「未设定」，Catch-up 空居所不再写「日常住处」。衣柜 / 文化分味播种仍不是已确认人物事实。全产品目标保持进行中。
- 2026-09-17：R11 正式关于页与 Playground 共用开发者模式开关；真实 `settings.developerMode` 控制侧栏 Debug / Playground 整组入口和 Chat 顶栏 Debug 按钮，候选只改内存样张。Electron 独立目录覆盖开关、隐藏入口和完整重启恢复。UI E2E 的 `ui-e2e` 模式仍显式保留开发入口。全产品目标保持进行中。
- 2026-09-17：R12 六面正式入口 Electron 从侧栏人物世界点齐六个生活面，断言真实 companion 数据；文化 starter 去掉无证据数量，小林家居 / 常去保持空态。人物 starter 来源复核仍未完成，全产品目标保持进行中。
- 2026-09-17：R12 正式朋友圈赞 / 评论落独立用户表，正式入口走真实 IPC，Playground 仍用本地夹具。Electron 覆盖播种、赞评、空值 / 超长拒绝和重载保留。通讯录忙闲预检与衣柜 / 文化角 / 家居 / 足迹真实增改删已落地。人物 starter 复核当时仍未完成，全产品目标保持进行中。
- 2026-09-17：R07 正式备份补齐生活资产与播种标记。导出导入按 id / 播种键合并，会话与资产同一事务失败回滚；旧备份缺字段仍可导入。Electron 覆盖独立目录真实往返与二次导入不覆盖。朋友圈互动、MCP、权限、凭据和项目路径仍不进入备份。人物 starter 复核当时仍未完成，全产品目标保持进行中。
- 2026-09-16：确认流程收尾完成。正式记忆敏感新增绑定不可变草稿快照，改稿 / 换组 / 取消会使旧确认失效；衣柜删除与通讯录强制开聊失败后保留确认，处理中禁止取消和重复提交。Playground 候选不写真实 IPC。全产品目标仍进行中。
- R10 MCP 添加向导已完成核心生产闭环：正式 preload / 主进程测试连接、工具与资源发现、保存接管、配置并发锁及完整重启后的配置恢复均有证据；新增真实 Electron 用例后整套 Electron 回归为 11 项通过、4 项外部模型跳过。OAuth、第三方认证和异常断开 UI 恢复仍未完成，全产品目标保持进行中。
- 2026-09-17：R08 正式权限页规则卡片与新增草稿已收口：正式入口复用共享编辑器，覆盖四主题宽窄、添加 / 取消几何不跳、空 pattern 不提交、保存失败保留草稿和原规则、重试不重复写入。Playground 仍只改本地列表；MCP OAuth / 异常断开与全产品 adopted 未完成。
- R08 文件规则后端已接入原生修改 / 删除 / 旧 path 的真实消费，补目录子项、symlink、一次性确认及执行前复核；共享枚举与补丁目标保持唯一来源。页面卡片与新增草稿不再视为待回流；全产品目标保持进行中。
- 2026-09-16：R05 记忆整页已回流四类导航、同行搜索、独立卡片与列表后新增行；正式与故事共用管理组件，旧类别 / 顶部表单 / 技术页脚不再进入正式页。旧六类唯一映射、各分组独立草稿、IME / Escape、分类计数、内部滚动与真实四类增改重启已覆盖；Unit 显式串行 152 文件 / 883 项、最终 UI 150 项（var/verification/memory-management-no-writes）、Electron 9 项（4 项外部模型跳过）、根 tsc / build、资产检查通过。前两轮 UI 被文档写入触发的 Vite full-reload 中断，该子因已受控复现、监听配置尚未修复，记录 WISH-042。下一项为 MCP OAuth / 异常断开恢复、Markdown / Diff 全入口无白底及工作区跨页状态；全产品目标仍进行中。
- 2026-09-16：R05 修复长文删短时编辑器卸载和异步写入重复提交；失败保留草稿、刷新失败只重读、离页迟到响应隔离。Unit 串行 150 文件 / 880 项、UI 142 项、Electron 9 项（4 项外部模型跳过）、根 tsc / build 与资产检查通过；真实独立目录验证增改、完整退出重启恢复和删除，四主题宽窄及操作槽几何由正式入口 E2E 验证。默认并发 Unit 出现既有 MCP 30ms 超时，仍记 WISH-042。正式四类导航、搜索与列表后新增行尚未回流，R05 整页及全产品目标均未完成。
- 2026-09-15：设置回流继续推进：正式权限页的自定义规则改为默认收起、展开后复用真实 `PermissionRulesEditor`，补正式入口 E2E 验证收起 / 展开 / 再收起；未改变权限引擎或持久化契约。设置其余页面仍需逐页替换旧展示壳，整体目标未完成。
- 2026-09-15：R10 纠偏：正式与 Playground 添加表单真正共享同一组件，修复测试成功后被 effect 清理的问题；补取消失败恢复、迟到响应隔离、字段失效重测、卸载禁止新测试、保存后独立刷新，以及草稿参数保真。最终 Unit 149 文件 / 870 项、根 tsc / build、资产与文档检查、Eval 23 + 1 项和既有 Electron 8 项通过（4 项外部模型用例跳过）；全量 UI 首次 130 通过 / 1 偶发退出超时，原断言带 trace 复跑 3 次通过，随后完整 trace 回归 131 项通过（var/verification/mcp-shared-form-full）。偶发退出仍归 WISH-042，不能称为已修复。未修改主进程实现，旧主进程类型诊断仍由 WISH-043 管理；审计全量 7 / 生产 4，未改依赖。配置写入锁覆盖、资源接管、保存幂等和新向导真实 Electron 恢复继续列在 R10 / WISH-045，整体目标未完成。
- 2026-09-15：R10 添加向导所需的生产 Streamable HTTP / Bearer 契约已接入共享类型、传输工厂、连接 IPC 与安全存储视图；真实本地 SDK 协议和 stdio 子进程验证通过。修复资源专用服务被 tools/list 误判连接失败的问题；无工具能力和已声明工具但发现失败分别验证。最终 Unit 147 文件 / 856 项、UI 120 项、既有 Electron 回归 8 项、根 tsc / build、Eval 23 + 1 项通过。主进程独立 tsc 仍失败，同一编译器前后对比无新增且消除 MCP 环境变量类型诊断；不将本批当作向导或全产品完成。审计仍为全量 7 / 生产 4，未改依赖。
- 2026-09-15（初版记录，后续纠偏见上）：R10 正式向导替换旧直接连接表单，主进程接入窗口 requestId、测试 / 保存和数量上限。最初 Renderer 替身未令取消使测试失效，漏检了成功后的提前取消，不能作为有效闭环验收；配置锁也未覆盖全部写入路径。新向导真实 Electron、OAuth 和异常恢复仍未完成。
- 2026-09-15：R10 MCP 服务列表接入与 Playground 同源的卡片，重试、启停、删除与工具许可沿用既有 IPC；保存失败不提前断开、许可快照不被后续启停覆盖。最终默认 Unit 146 文件 / 844 项、串行 UI 112 项、Electron 现有回归 8 项、根 tsc / build、Eval 23 + 1 项通过；MCP 的 Renderer IPC 替身不是外部服务验收证据。添加向导 / Streamable HTTP / 认证和主进程统一变更仍未完成。
- 2026-09-15：验收中定位并修复 trace HTML 进入 Vite watcher 导致重载，以及 Foundation 符号测试意外解析外部类型图的成本问题；分别保留真实 watcher 正反例与完整符号 / 遮蔽断言，不关闭源码 HMR、不增加超时。此前无对应 HMR 的偶发退出仍归 WISH-042；依赖审计仍为全量 7 项 / 生产 4 项，未改依赖。
- 2026-09-15：文化角真实 Electron 验收暴露旧资产更新统一截为 24 字的问题；文化 / 书架正文改为有界完整保存并拒绝超限，书架 Prompt 摘要单独限长。最终 Unit 串行 839 项、UI 104 项、Electron 本地回归 8 项通过；根类型检查、build、Eval 23 + 1 项通过。主进程独立类型检查仍有 71 条既有诊断，本批无新增；并发 Unit 稳定性与依赖审计未清零，继续由 WISH-042/043/044 管理。
- 2026-09-15：R12 文化角继续回流，正式页与 Playground 共用四类文化卡片和关联读书笔记，移除旧嵌套列表与英文类型展示；已有书架内容和笔记保留。本批不改人物内容与数据库结构，文化 starter 的来源复核、编辑流程及全产品验收仍未完成。
- 2026-09-15：R12 家居 / 足迹的正式页与 Playground 已共用展示组件，住所与常去地点接入真实角色资产及同库初始化标记；并发、删除后重载、事务失败与刷新重试已有专项测试。六生活面整体、编辑入口及用户备份恢复仍未完成，保持原总目标进行中。
- 2026-09-15：Electron 回流回归已收口为 7 项通过、4 项按外部模型凭据跳过；测试从正式入口恢复 Chat / Debug 状态，首启模型路由、伙伴设置、Debug、workspace、终端和侧聊均通过真实 Electron。

- 2026-09-15：模型设置用途选择改为替换该用途的旧兼容路由，避免 legacy-primary 优先级遮蔽用户新选择；连接密钥在提交后立即从 Renderer 状态脱敏，后续路由保存由主进程安全合并。真实 Electron 首启路由回归已通过。

- 2026-09-14：MCP 工具许可链路已接入配置校验、持久化、Registry 过滤、执行前校验和正式设置工具清单；认证、连接失败恢复及真实 MCP 服务 Electron 证据仍需继续补齐。
- 2026-09-14：正式数据与隐私页完成动作卡回流，导入/导出在忙碌期间互斥并保持真实 IPC；数据恢复的无效备份与取消路径仍由 Electron 数据测试持续覆盖。
- 2026-09-14：正式模型页补齐 Playground 的折叠高级设置，暴露真实预算与生成参数字段；模型多连接、用途路由、密钥安全存储、主对话真实消费与主进程模型发现 / 认证失败恢复已完成；Playground 获取仍是隔离 fixture，编程套餐真实调用仍见 WISH-027。
- 2026-09-14：正式设置继续收敛到 Playground 已确认的体验，移除语言占位与关于页重复运行信息；人物世界家居补充真实空间物件读取，足迹补充地点、摘要和日期。家居/足迹仍是派生只读视图，独立事实源未宣称完成。
- 2026-09-14 全产品回流目标启动时：正式设置已切九区共享导航，并接入共享伙伴设置；相处说明使用独立字段、增量自动保存和失败重试。彼时七个旧主题现已被四主题同源替代，人物世界 / 记忆 / 模型 / Skills / MCP 等继续逐项验收。不得以导航或右坞局部完成代替全产品回流，恢复入口：[全产品回流合同](./requirements/product-experience-production-rollout-v1.md)。
- 2026-09-15：正式外观页已回流 Playground 确认的四主题卡片样式，主题资产、全局 DOM、Markdown / Diff 读取同一注册表；旧主题持久化值仍通过归一化映射兼容。设置其它内容页仍需逐页完成 demo 样式回流。
- 2026-09-15：正式权限与自动化、数据与隐私、关于页面已改用 Playground 同源的 SettingCard / SettingRow 结构；真实权限编辑器、导入导出 IPC 和本机信息保留。模型与 MCP 内容页仍需继续回流。
- 正式模型与 MCP 页面已完成第一阶段样式回流：连接、密钥、测试、添加、启停和删除均改用同源卡片与固定操作槽；真实 Provider / 安全存储 / MCP IPC 保留。模型多连接与用途路由仍需在真实存储契约明确后回流。
- 2026-09-14：范围进一步收敛：正式设置不再为旧 UI 保留兼容展示；后续逐页以 Playground demo 为唯一体验基线，真实后端、用户数据和安全边界保留，重复入口与已被 demo 取代的旧展示可删除。当前仍需完成模型 / MCP 内容页和正式入口逐页验收。
- 2026-09-15：设置体验继续清理孤立展示：Playground 与正式开关滑块统一使用主题文本 token，正式关于页移除 demo 未采用的旧宣传卡；开发者模式等真实配置能力保留。
- 2026-09-15：基础控件主题审计继续收口：危险/生成动作、Surface 开关和权限确认按钮移除固定白色文字或滑块，统一从主题语义 token 取色；真实网页样张内容不受影响。
- 2026-09-15：正式 Skills 管理器继续对齐 Playground 列表到详情的视觉基线；真实校验、保存、版本历史、回滚和隔离试跑链路保留，旧 cyan / 固定圆角展示已移除。
- 2026-09-15：模型真实路由后端开始落地：新增加密连接配置与按用途路由协议，主/辅助配置工厂按顺序选择第一个有效连接，旧单连接字段为空时保持兼容；Renderer 脱敏连接密钥，备份保留连接结构但不导出密钥。正式模型多连接编辑 UI 尚待接入。
- 正式 MemoryPanel 已回流 Playground 已确认的长记忆编辑、敏感信息首行提示、日期右侧固定槽和图标操作；真实记忆 IPC / CRUD 保留。正式真实数据列表的几何、失败恢复和敏感确认仍需补 Electron 级回归证据。
- 正式人物世界已从旧的朋友圈 / 物什 / 名册入口扩为六个生活面：朋友圈、衣柜、文化角、家居、通讯录、足迹。衣柜和通讯录沿用真实 companion 数据；后三个新增生活面暂以真实书架、在场状态和动态地点派生只读展示，独立事实源和编辑能力仍登记为后续缺口。
- 2026-09-14：Agent 命令控制台增加当前实例命令历史回看；上下键只影响空闲输入，历史不进入会话、长期记忆或 Agent 上下文。 同批补充工作目录与退出状态表达。
- 2026-09-14：基于 Alice 源码审计确认，正式终端定位为 Agent 命令控制台；完整 PTY 暂缓，不再作为当前工作区回流阻塞项。后续优先打磨 Agent 命令的可见性、权限解释、失败恢复和任务关联。
- 2026-09-14：复核 Unix 终端进程组实机证据；当前 Windows 主机没有可用 WSL、bash 或 sh，不能把 Windows Electron 回归外推为 Unix 完成。代码路径仍保留类 Unix `detached` 进程组终止实现，待 Unix 环境补证。
- 共享 DiffViewer 批次：基础故事、候选和正式审阅已接入同一内容与模式控件；空稿误禁用和缺稿空白已复现并修复。审阅专项、基础深浅宽窄和真实符号复用专项通过，当前批次完整门禁待收口。
- 工作区当前状态：五工具已进入正式 ChatRightDock；文件、审阅、命令控制台、受限只读网页和独立侧聊均有真实 IPC。侧聊真实 Electron 验证发现并修复跳过记忆后对 undefined 调用 trim、异常处理 span 越域，以及关闭时删除早于 Runtime 收尾的问题；本地 SSE + 独立数据目录已验证正式文件读取、流中关闭、连接终止、删除与重新发送。
- 工作区 Foundation 复用继续收口：图标按钮已从正式右坞、审阅工具栏和 Playground 工作区候选抽出为固定尺寸 `IconButton`；业务语义与回调保持在 Experience 层。
- 工作区添加菜单已抽为 Foundation `WorkspaceToolMenu`，正式实例和 Playground 隔离实例共用交互行为；全量控件复用仍未完成。
- 正式工作区的文字恢复/打开动作已抽为 Foundation `ActionButton`，浏览器、审阅、侧聊和文件预览共用固定高度与语义色；真实回调和 IPC 未改变。
- 工作区输入控件已抽为 Foundation `TextField`，地址栏、命令控制台、侧边聊天和输入故事共用同一视觉与稳定几何实现；业务提交、IPC 和会话状态仍由正式页面保留。全量控件复用仍未完成。
- 正式浏览器刷新、终端运行/终止和侧边聊天发送/停止操作槽已统一接入 Foundation `IconButton`；图标按钮的固定尺寸和无障碍命名由基础层提供，真实回调仍由各面板保留。全量控件复用仍未完成。
- 正式文件浏览器的刷新、搜索、复制、系统打开和关闭预览也已复用 Foundation `TextField` / `IconButton`；文件树节点和 HTML 预览/源码切换仍保留业务层语义。全量控件复用仍未完成。
- 文件浏览器的 HTML “预览 / 源码”模式选择已抽为 Foundation `SegmentedControl`，Foundation 故事和正式预览共用同一选中态与固定操作槽。全量控件复用仍未完成。
- 新增正式工作区后端调用链门禁，静态验证五功能分别绑定真实 project/session/terminal/browser/chat IPC，且生产面板不依赖 Playground fixture；该门禁不替代 Electron 生命周期证据。
- 终端 Windows 真实生命周期已验证：权限拒绝后重试、2 万字符完整输出、停止和关闭标签后父子进程退出。主进程终止以 close 为准，失败/超时可重试，未握手记录到期清理；大块输出不再误触累计上限。
- 侧聊恢复与归属已验证：创建会话失败可以真正重建并发送；父会话切换清空旧正文/草稿/确认并隔离迟到错误。Renderer 故障注入和真实 Electron 流中切换/旧记录删除/新侧聊发送均通过。
- Markdown 代码块复制槽现在也复用 Foundation `IconButton`，复制失败提示和原文复制逻辑保持在 Markdown 层；固定操作槽由基础层统一。
- 2026-09-13：修复 Agent Loop 权限与工具资产记录读取错误上下文的问题：会话 ID 统一从 `toolContext.sessionId` 取值；相关 Runtime 测试通过。主进程全量类型检查仍受既有 `tsconfig.node.json` 文件集与跨模块诊断阻塞，未用排除项掩盖。
- 2026-09-13：全量 UI E2E `90/90` 通过，正式 ChatRightDock 的五功能入口、主题与窄宽、文件多预览、审阅、终端多实例、受限浏览器、侧边聊天失败恢复/流式/停止、折叠和 Playground 隔离均有回归证据；侧边聊天不再处于“视觉待验收”。完整 PTY、浏览器脚本/登录交互和 Unix 终端实机证据仍按合同保持为独立缺口或明确排除。
- 共享 Markdown 与 DiffViewer 已改为基础层同源：代码高亮、Mermaid、统一/并排差异内容和模式控件均由真实 Foundation 实现提供；空稿可并排，缺稿自动回退统一视图。当前批次自审、807 项 Unit（串行）、根类型检查/build、90 项 UI、6 项真实 Electron、23 项 Framework Eval、1 项 Skill Eval 和资产检查通过；4 项外部模型测试按条件跳过。四主题和差异长文件截图已检查，无新增独立 lint 命令；既有构建警告与 WISH-043/044 仍保留。
- 正式工作区界面统一阶段已收口：Foundation 控件、五功能入口、长内容滚动、固定操作槽和真实 UI 回归均有门禁；新增工作区 Foundation 控件审计，防止重新引入局部皮肤。受限浏览器又补齐 requestId 归属和关闭时取消，下一步仍是 Unix 终端实机证据、完整 PTY 和浏览器交互能力的独立合同，目标未完成。
- 门禁发现：默认 `npx tsc --noEmit` 只检查 src，单独主进程检查存在既有跨项目配置和类型错误；不得再以默认 tsc 通过声称主进程全量类型通过。见 WISH-043。

### 既有施工记录

- 2026-09-13：正式工作区错误恢复与外部打开动作统一接入 Foundation `ActionButton`；补充基础故事、资产注册和目录门禁，不改变浏览器、审阅、文件或侧聊的真实数据路径。


- 2026-09-13：正式工作区地址栏、命令控制台、侧边聊天和 Foundation 输入故事统一接入 `TextField`；补充事件类型与目录测试，未改变提交、停止、流式或 IPC 行为。全量基础控件复用仍在进行。
- 2026-09-13：正式浏览器、终端和侧边聊天的图标操作槽统一接入 `IconButton`；补充真实调用门禁与工作区 E2E，未改变 IPC、流式或进程生命周期行为。全量基础控件复用仍在进行。
- 2026-09-13：正式文件浏览器的通用操作槽和搜索输入统一接入 Foundation；补充文件多预览与内部预览回归，未改变项目读取 IPC 和预览状态契约。全量基础控件复用仍在进行。
- 2026-09-13：补充 `workspace-backend-contract.test.ts`，锁定正式五功能的真实 IPC / Runtime 入口和 Playground 隔离边界；完整 PTY、浏览器脚本交互与 Unix 实机证据仍按合同标记为缺口或明确排除。
- 2026-09-13：文件预览的 HTML 模式选择回流 Foundation `SegmentedControl`，补充故事、注册表和真实文件预览调用门禁；不改变文件读取或沙箱契约。

- 2026-09-13：补齐聊天 IPC 的窗口归属边界：活动会话绑定发起 Renderer，其他窗口不能发送同会话消息或中断；缺省会话 ID 不再触发全局中断；重复发送不会提前释放首个请求的归属。

- 2026-09-13：侧边聊天补齐失败恢复：错误态重试会复用失败消息重新调用真实 `chat:send`，避免只清空错误提示而不执行重试；新增 Renderer E2E 覆盖第一次错误后重试次数为 2；仍需补完整 Runtime 竞态和 Electron 边界回归。

- 2026-09-13：正式工作区生命周期继续回流。终端后台实例、设置／Playground 导航保持，项目切换重建与取消清理，启动迟到／失败／取消和终止失败重试已补 Renderer 实现与回归；主进程终止按发起窗口校验 run 归属，Windows 使用 taskkill `/t` 回收进程树，退出事件前不提前删除运行记录。完整 PTY、浏览器交互和侧聊完整失败恢复仍是后续缺口，目标保持进行中。
- 2026-09-13：正式审阅补齐真实 `before/after` 契约，支持 unified／并排视图、列表与 diff 错误重试及过期请求隔离；新文件没有旧稿时不伪造并排数据。浏览器／侧聊后端与完整 PTY 仍未完成；终端早到输出和进程树清理已补握手与主进程实现。
- 2026-09-13：浏览器工作区完成第一版受限只读真实链路：主进程 URL/DNS 校验、拒绝重定向、超时与响应上限，Renderer 使用无脚本 sandbox/CSP，并补成功、失败、重试和地址恢复回归。完整浏览器交互、登录和站内导航不在本批范围。
- 2026-09-13：侧边聊天完成第一版真实链路：独立 `workspace` 会话不进入主会话列表，消息走现有 Runtime 流式事件，支持停止、事件隔离和卸载清理；上下文关联、工具确认隔离和完整失败恢复仍需后续契约。
- 2026-09-13：补齐侧边聊天工具确认的会话归属，主 Chat 与 workspace 确认队列分离；上下文关联和完整失败恢复仍待补齐。
- 2026-09-13：补齐 workspace Runtime 的记忆副作用边界：不读取长期画像、不做向量召回、不排队画像提取、标题、向量索引或反思；上下文关联和完整失败恢复仍待补齐。
- 2026-09-13：侧边聊天接入父会话最近 6 条用户/伙伴消息、当前项目路径和当前文件／审阅焦点的受控上下文，作为本轮 Prompt 参考，不写回 workspace 历史或长期记忆；完整失败恢复仍待补齐。
- 2026-09-13：修复 workspace 会话写入归一化遗漏，存储层现在保留 `session_kind=workspace`，并补充创建后读取回归；侧边聊天上下文关联、工具确认隔离和完整失败恢复仍待补齐。

- 2026-09-13：工作区回流补齐原文渲染边界。共享 CodeBlock 同时用于基础故事、候选审阅、正式文件代码预览及正式审阅，避免将文件重新拼成 Markdown 导致围栏／aside 改写；新增实际绑定的源码检查和原文、复制、滚动回归。五功能菜单顺序与候选对齐并去除转义残留。浏览器／侧聊仍只有未接入壳，目标未完成。

- 2026-09-13：正式文件工作区完成一批回流：顶层只保留“文件”工具，内部左树右多预览；真实 project IPC 读取按路径隔离，支持乱序、关闭重开、失败重试和项目实例隔离。浏览器、侧边聊天和终端多实例契约仍未完成。

- 2026-09-13：工作区 P1 共享标签批次：TabStrip 同时接入基础故事、候选工作区和正式右坞；已加源码复用负例、固定关闭槽和键盘／后台关闭回归。五功能界面与后端尚未完成，继续处理文件左右多预览和实例生命周期。

- 2026-09-13：正式工作区 P1 回流进行中。当前落地 PanelRight 入口与同页折叠保留（文件预览、当前终端草稿），既有分隔线保留；尚未完成五功能界面统一。下一步从共享 Foundation 标签接入正式右坞，再补文件内部多预览、实例生命周期及真实浏览器／侧聊后端，缺口见工作区施工合同和 WISH-041。
- 2026-09-13：Chat 处理中样张补充对话与工作区分隔线，复用 icon registry 中的 PanelRight 图标提供右上角收起 / 打开；收起保留工作区标签和任务状态，宽窄窗口均验证不溢出。仅 Playground。

- 2026-09-13：Skills 详情样张的完整文件改为最高 48vh 的独立滚动区，支持键盘阅读并阻止边界滚动传递，不再随正文长度撑长设置页面。正式只读正文已有高度限制，本轮未改正式页。

- 2026-09-13：权限样张每条规则复用现有 SettingCard 独立包裹，自定义规则外层只作折叠分组；“添加”移到完整列表下方，展开与取消保持原位。仅 Playground，不涉及正式权限逻辑；全量基础复用施工合同仍待确认。

- 2026-09-13：基础复用链路审计确认 Markdown 变体遗漏、Diff 两套实现、局部主题与根主题读取不一致，以及注册表缺少真实调用校验。三个主要体验文件有 123 处直接交互 JSX 声明，需分类迁移；已写 `foundation-reuse-enforcement-v1.md`，待确认跨组件施工边界，尚未修改产品代码或宣称修复。

- 2026-09-13：设置候选与基础主题对照统一读取瓷青、曜石、松烟、绛紫四个候选；局部切换实际配色，不再展示七个旧生产选项。正式主题、全局 DOM 和用户设置不变。

- 2026-09-13：修复 Playground 自定义规则点击“添加”后已有列表上跳：固定入口尺寸，原位切换“取消添加”，表单仅向下展开；补齐深浅主题与宽窄屏的位置稳定性回归。

- 2026-09-13：记忆 Playground 候选将日期与正文保持同一行，并在右侧固定槽中与编辑 / 删除图标原位替换；新增“长记忆”样张，验证长文本换行、hover 和窄屏布局。仅 Playground，未回流正式记忆页。

- 2026-09-13：修复长记忆编辑态被压成单行输入框：长文本改用多行编辑区，短记忆保持紧凑输入，保存 / 取消继续固定在右侧操作槽。仅 Playground。

- 2026-09-13：敏感记忆候选使用卡片第一行提示“敏感信息：涉及健康隐私，请谨慎保留。”，移除重复标签和操作说明，编辑时保留提示占位。仅 Playground。

- 2026-09-12：更正记忆 Playground 候选的日期位置：正文左侧、日期同一行右对齐，底部不再重复显示日期。

- 2026-09-12：正式记忆条目的日期改为与正文同一行右对齐，避免日期单独落到下一行。

- 2026-09-12：工作区候选移除浏览器内容区重复图标，并让 Playground Diff 代码块跟随主题底色。

- 2026-09-13：权限与自动化候选将已有规则统一为“自定义规则”并默认收起；展开后看列表和“添加”，点击后才显示表单；保存追加规则并收起表单，取消不写入、空白禁存。仅 Playground，未回流正式设置。

- 2026-09-12：记忆紧凑卡默认显示日期，悬停或键盘聚焦时切换为编辑/删除图标；仅调整 Playground 候选交互，不回流正式页面。

- 2026-09-12：记忆清单取消嵌套预览画布；正文、日期、编辑和新增行为不变，仅调整 Playground 外层布局。

- 2026-09-12：模型连接编辑改为当前卡片内展开，不再跳到下方表单。

- 2026-09-12：记忆分类「协作习惯」改名为「工作方式」。

- 2026-09-12：记忆删除改为卡片内确认，不再使用全局弹层。

- 2026-09-12：记忆条目卡改为正文优先，来源收成下一行淡色说明，日期和操作仍在同一行。

- 2026-09-12：模型连接清单补了编辑入口，复用添加表单改已有连接。

- 2026-09-12：Chat「处理中」对齐五功能工作区，任务进度卡和旧预览坞已从 Playground 候选移除。

- 2026-09-12：人物世界头图删除「看记忆」和「近期生活」，进入记忆改走左侧设置。

- 2026-09-12：设置侧栏删除 Debug / Playground 导航说明，只保留关于入口。

- 2026-09-12：新增记忆输入焦点改为主题描边，去掉默认黑圈。

- 2026-09-12：新增记忆的保存/取消改为图标，与编辑态一致。

- 2026-09-12：工作区文件预览关闭收入同一标签，与工作区标签关闭方式一致。

- 2026-09-12：记忆编辑态日期位置保持不变，保存/取消改到原图标槽。

- 2026-09-12：工作区文件预览关闭改到对应标签，与工作区标签关闭方式一致。

- 2026-09-12：设置页删除独立「回到 Chat」按钮，回到对话改走 Playground 左侧导航。

- 2026-09-12：记忆纠正态输入框与展示正文对齐为 13px，避免编辑时字号跳变。

- 2026-09-12：修完 MCP 工具清单和权限规则卡的层级问题，并把“新规范必须回头修旧页”写进前端规则与质量门。

- 2026-09-12：记忆清单改为独立条目卡并对齐设置卡片语言；扫描后仍待处理：MCP 工具清单还在用内部分割行，权限规则卡内容偏多。

- 2026-09-12：记忆分类 Tab 下方解释小字已移除，分类本身足够说明；仍只改 Playground。

- 2026-09-12：记忆搜索展开后对齐对话搜索框，左侧放大镜、右侧清除；仍只改 Playground。

- Playground 状态切换统一候选已按 MCP 独立选项收口，覆盖 Chat、记忆、设置场景、工作区和公共故事选择；等待用户视觉审阅。

- 工作区按用户截图收平标签和添加菜单，关闭图标移入各标签，删除重复收起入口；浏览器地址栏居中且可编辑，等待 P0 视觉审阅。

- 2026-09-11：补齐 MCP 添加表单与校验/保存样张；工作区五功能方向已获认可，本轮新增窄栏 Chat 壳、开关入口、添加选择菜单和左右文件预览，等待审阅补充交互。

- 工作区五功能 P0 已实现，等待用户审阅：审阅、浏览器、文件、终端、侧边聊天，共 21 种形态；已撤掉旧任务阶段样张。正式接入边界见 WISH-041。

- Skills 详情审阅调整：恢复详情卡片；“返回 Skills”图标与文字独占上一行，名称与开关共同下移一行。

- 2026-09-10：MCP 候选改为 12 个场景 Tab，直接审阅多服务和工具数量，替换旧串行向导；后端缺口记入 WISH-040，等待用户审阅 P0。

- 2026-09-10：Skills 候选改用两个真实内置 SKILL.md，清除虚构描述、文件与死开关；触发条件置于描述上方，详情使用单张外层卡片。等待用户审阅，未回流正式设置。

| | |
|---|---|
| **当前阶段** | 公开 alpha；基础运行时、伙伴世界、记忆、权限、Debug / Playground、生产资产与安全边界主线已落地。 |
| **当前施工** | 产品体验 E0 / E1 正在 Playground 验收；模型配置解耦候选已完成，等待用户确认是否回流正式 Settings、Chat 与 Runtime。 |
| **产品主线** | 继续打磨伙伴体验、人物故事与 Pack 内容；真实 Persona Eval 结果仍需人工语气与审美验收。 |
| **明确暂缓** | 原生语音输入、Playground Prompt Lab 加厚、生图 Moments。 |
| **明确不做** | 当前威胁模型下不做 OS 级 Shell 强隔离和 Python 嵌入沙箱，见 DEC-037。 |
| **历史** | 完整施工流水和旧测试数字已冻结到归档，不再由本文件重复维护。 |

## 2026-09-07 · 连接卡片操作与模型候选

## 2026-09-09 · 扩展与工作坞用户故事候选

- 扩展与工具候选已拆为 Skills / 外部能力（MCP）两个内部 Tab；Skills 默认只展示名称、用途、来源、范围和启用状态，详情承载版本、校验、工具白名单与隔离试跑。
- MCP 候选补齐常用 / 自定义来源、连接方式、测试获取工具、工具选择和保存结果；全部状态仍为 Renderer fixture。
- 当时的工作区候选以文件任务按需出现；该候选已被五功能施工合同替代，当前入口不再与任务阶段绑定，确认与恢复动作仍留在 Chat。
- 正式 Settings、Chat、MCP / Skill IPC、任务队列与文件系统均未改变。
- 扩展页继续收平为直接命名的 Skills / MCP 两个 Tab；Skill 条目去掉“当前状态”，把更多信息降到辅助详情层，避免卡片套卡片。
- Skills Playground 使用独立卡片：名称查看详情，纯开关控制隔离启用状态；保留“单个 / 多个 / 详情”审阅状态，触发条件优先使用源 when_to_use，描述保留原文。

## 2026-09-08 · 记忆管理用户故事候选

- 按用户确认的第一性原理，将设置里的“记忆”从跳转空壳改为长期信息管理入口：第一屏提供分类、搜索和添加记忆。
- 复用已有四类记忆边界：身份信息、工作方式、沟通偏好、我们之间；添加记忆支持分类、搜索、编辑和删除，来源仍只在 Debug 样张开启后显示。
- 新增内容和操作只存在 Playground Renderer fixture；正式 MemoryPanel、memory IPC、存储、Prompt 和自动提取链路未改。
- 本轮继续收口记忆列表：移除条目顶部空白操作区，将编辑 / 删除与日期对齐；敏感 fixture 改为命中共享健康检测规则，并补充警示回归断言。

- 按用户浏览器注释，将获取已有模型 / 测试连接移到每个连接卡片右上角，手动添加改为加号；连接详情不再折叠。
- 参考 CC-Switch 的模型获取流程，但按用户确认收敛为候选项直接加入，不再引入下拉控件。已添加项禁用并显示勾选，未启用模型显示空心圆；手填 ID 和 Enter 提交保留，草稿 / 候选按连接隔离，重置样张清理未完成的获取。
- 仅 Playground、隔离 E2E 和文档；正式 Settings、共享预设、IPC、存储、Runtime 均未改变，真实模型发现仍属施工合同 P1。
- 验证：自审、780 项 Unit、类型检查、build、assets:check 和完整 UI E2E 25 项通过；深浅主题各完成 1165px / 520px 截图检查。首次专项有一条超时且快照回到 Chat，未改代码复跑及完整回归均通过，原因未确认；未用重试配置掩盖失败。仓库没有独立 lint 命令，构建仍有大包与混合导入警告。

## 2026-09-06 · 编程套餐连接候选

- 复核 Alice 本地 Provider 清单，复用已有六个套餐预设；添加连接按官方 / 编程套餐 / 聚合与中转 / 本地 / 自定义分开，名称左置并随预设更新地址。
- 去掉候选详情按 Provider ID 猜协议的展示分支，避免 MiniMax Token Plan 被误标为 OpenAI；预设展示服务入口，自定义才展示显式适配器。普通 Ark 仅在候选归聚合，生产注册表不改。
- 保存连接保持空模型清单，不改变上方用途；取消重开和跨渠道切换清除临时 Key。获取模型在测试左侧，手动添加按钮在输入右侧。
- 本轮仅 Playground 与隔离 E2E / 文档；正式 Settings、Chat、IPC、存储、Runtime 不改。真实套餐接入和官方使用限制验证进入 `WISH-027`，仍待人工候选验收与回流许可。
- 自审、Unit 136 文件 / 780 项、类型检查、build、assets:check 和完整 UI E2E 21 项通过；深浅主题各完成 1165px / 520px 截图检查。仓库没有独立 lint 命令；build 仍有大包和混合动态 / 静态导入警告。

## 2026-09-05 · Debug 运行概览第一阶段

- 正式 Debug 新增只读“运行概览”入口，默认先进入概览，并读取当前模型 / 凭据状态、伙伴快照、Trace 数量与错误数、当前窗口事件数，再跳转到 Prompt / 资产、请求与运行、伙伴状态、系统与工具真实证据面。
- 复用现有 Debug 分区和 IPC，不新增诊断动作、不改变 Settings、Prompt、权限、存储或 Runtime。
- 完整 Unit、类型检查、build 和 Debug 导航专项 E2E 已通过；完整 UI E2E 中另有 Playground 候选用例失败，未归因于本轮 Debug 改动。
- 受控诊断动作、跨请求统一运行关联和更完整的概览指标仍属于后续施工范围。

## 2026-09-05 · DSH / CC-Switch 模型与工作区研究

- 拉取官方 `deepseek-ai/deepseek-harness` 与 `farion1231/cc-switch` 到 `_reference/framework-harness/repos/`，结合 Alice 参考源码复核模型设置前端结构。
- 新增《模型与工作区用户故事重构 v2》施工合同：连接配置、模型清单、使用安排、任务运行快照四层分离；模型设置与工作区按职责分界。
- 下一步只在 Playground 验证空态、单 / 双连接、添加流程、模型用途和工作区状态矩阵；正式 Settings、IPC、存储与 Runtime 不变。

## 2026-09-06 · Playground 模型配置解耦候选收口

- 模型页已拆成上方“模型使用安排”和下方“连接与模型清单”：主对话、辅助任务、生图分别支持多模型与 fallback 优先级，连接只维护端点、适配器和模型列表。
- 添加连接不再要求“首个模型 ID”；自定义连接使用 OpenAI Compatible、Anthropic、Gemini 适配器，聚合 / 中转 / 统一网关统一作为用户命名的连接入口。
- Playground 已补齐按连接获取已有模型、逐项加入清单、手动添加、失败反馈，以及空态 / 单连接 / 多连接状态样张；获取交互仍是 Renderer 隔离 fixture，不调用真实 IPC 或保存真实设置。
- 同轮更新了相处补充说明的位置和模型候选 E2E 断言；正式 Settings、Chat、Runtime、IPC、存储与真实模型连接未改变，等待用户明确回流许可。

- Provider 入口分类调整为“聚合 / 中转 / 统一网关”优先：阿里云百炼、硅基流动归入聚合 / 中转预设，不再出现在官方服务商列表。
- 高级设置中的会话 / 每日预算已明确单位为 Token，按输入与输出 Token 合计统计，0 表示不限制。
- 添加连接进一步按入口类型提供常见预设：官方服务商、聚合 / 中转、本地服务都先选择已有入口，连接名称随预设生成清晰默认值且仍可手动修改；只有自定义连接显示协议适配器。
- 添加连接表单进一步区分入口来源与协议：官方服务商选择官方预设并使用官网地址，只有自定义连接需要选择 OpenAI Compatible、Anthropic 或 Gemini 适配器。
- 模型连接详情操作行已按使用顺序收口为“获取已有模型 → 测试连接 → 手动添加模型”，模型 ID 输入保持在同一行并支持窄宽换行。
## 2026-09-05 · Playground 设置模型与相处方式重构候选

- 将回答方式归入伙伴与相处，记忆单独作为长期信息管理入口，避免设置语义交叉。
- 模型候选改为连接入口列表 → 连接详情 → 连接中的模型，提供空态、单连接、多连接、来源选择和模型用途样张；主视图不再铺开模型能力诊断。
- Provider 仍只提供入口与端点，模型 ID 继续由用户账户实际提供；所有新增交互仅存在于 Renderer fixture。
- 正式 Settings、IPC、存储、真实凭据和模型连接未改变，等待 Playground 人工验收。

## 2026-09-04 · Playground 设置文案与交互澄清

- 记忆与相处把“解释粒度”改为“回答方式”，补充“自动 / 讲清楚一些 / 重点优先 / 直接一点”的使用例子，降低理解成本。
- 扩展与工具、关于页移除内部实现说明和沿用 Alice 的品牌标语，改用用户可理解的产品文案与待定占位。
- 权限页新增规则样张编辑：操作类型、处理方式、匹配内容均可在 Renderer 隔离状态中修改并即时反馈。
- 继续保持 Playground P0 边界：正式 Settings、权限引擎、生产配置和真实外部连接未改。

## 2026-09-03 · Playground 设置候选补充

- 复核 Alice 方法论 / 本地构建产物与 Codex 类配置的分层思路；确认设置一级 IA 不再扩张，缺口落在页面内部能力和作用范围表达。
- 设置候选新增模型“运行预算”（会话 / 每日）以及 Skills 管理样张（启用、版本、校验、隔离试跑），并在关键区域标明本机 / 伙伴 / 全局作用范围。
- 正式 Settings、IPC、存储、真实凭据、MCP 连接和模型请求均未改变；继续等待 Playground 人工验收后再决定是否回流。
- 角色架已归入设置壳内的“伙伴与相处”详情区，保留左侧设置导航，不再以全屏内容替换整个设置样张。

## 2026-09-02 · Playground 设置体系候选

- 完成设置现状审计：核对现有 11 个 Tab、真实设置存储 / IPC / 安全边界，以及 Alice 的模型、权限、MCP 和记忆分层启发。
- 新增《设置体系信息架构与体验候选 v1》施工合同；建议将设置收敛为 7 个主入口，伙伴成长调校、Debug / Playground 和关于信息下沉到合适层级。
- Playground 已建立隔离设置候选：日常 / 高级分组、外观、伙伴与相处、模型、记忆、数据与隐私、权限与自动化、扩展与工具及关于；开关、折叠、状态和 MCP 步骤只更新 Renderer 样张。
- 正式 Settings、IPC、存储、真实凭据、MCP 连接和数据导入导出均未改变；等待用户验收候选后再决定是否回流。
- 补齐窄宽导航的可滚动边界、键盘切换和 `tabpanel` 关联；浏览器验收确认宽屏 / 窄宽布局不再被内容撑开。

## 2026-09-01 · Playground 记忆信息架构候选

- 记忆候选从“关于你 / 关于我们”收敛为“身份信息 / 协作习惯 / 沟通偏好 / 我们之间”四类一级导航，每条隔离记忆只归一个展示主类。
- 多条记忆改为紧凑单列列表；普通模式移除“之后会”并隐藏来源，隔离 Debug 开启后才在右上角提供“查看来源”开关。
- 样张已按“稳定背景 / 如何协作 / 如何沟通 / 我们共同确认过什么”重写并通过隔离断言，四类 Tab 不再共享兜底内容。
- 正式记忆的数据分类、provenance、IPC、Prompt 和 UI 仍不变；当前完成 Playground 验收后等待用户决定是否回流。

## 2026-09-01 · Playground 记忆布局收口

- 记忆候选已收口为“关于你 / 关于我们”两类归属主导航；多条记录以两列中性卡片呈现，保留来源与后续影响证据。
- Playground 隐藏重复的 MemoryPanel 技术标题和分类筛选，状态样张降为隔离验收工具；正式 MemoryPanel、数据模型、IPC 和持久化不变。
- 类型、Unit、关键 Renderer E2E 和 Vite / Electron build 已通过；下一步继续按产品体验合同推进其余页面。

## 2026-08-31 · Playground 记忆系统与人物世界边界候选

- 重新建立记忆边界：用户长期信息与关系约定进入记忆；伙伴生活由人物世界呈现；当前进行中的动作与系统运行轨迹进入 Chat / 工作区 / Debug。
- Playground 记忆样张扩展为“关于你 / 关于我们”两种归属，每种展示 6 条隔离夹具，用于验收多条记录下的密度与层级。
- 生产 `MemoryCategory` 与 IPC 契约暂不迁移，先通过 Playground 验证用户心智和模块边界。

## 2026-08-31 · Playground 记忆与设置关系旅程候选

- 建立记忆与设置关系旅程施工合同：从人物世界 / Chat 进入记忆，理解“来自什么、之后会怎样相处”，必要时纠正，再进入记忆管理并回到 Chat。
- `MemoryPanel` 只在显式 Playground 夹具中展示关系证据，并支持 Renderer 内存级的编辑 / 删除；不读取、写入真实记忆或调用 IPC。
- Settings 候选新增“记忆管理”场景，直接定位记忆分区并可回到隔离记忆页；正式设置默认分区和行为保持不变。

## 2026-08-30 · 产品体验总图与用户旅程施工合同

- 建立产品体验总合同，明确“建立关系 → 自然聊天 → 记住重要的事 → 生活连续性 → 回来继续聊天 / 一起做事”的核心价值闭环。
- 固化正式产品的少量长期目的地：Chat、人物世界、设置；工作区按任务上下文出现，记忆归入设置，业务状态不作为正式一级目的地。
- 规划首次进入、日常陪伴、人物世界、记忆 / 设置、任务工作、角色切换六条主旅程；下一步只进入 Chat 主旅程施工，不同时扩改其他页面。

## 2026-08-31 · Playground 人物世界图标语义收敛

- 衣柜候选使用 `Shirt` 图标，朋友圈和通讯录候选分别使用 `Newspaper` 与 `Users`，让六个生活面入口的图标和语义一致。
- 本轮仍只改 Playground 候选，正式人物世界默认入口不变。

## 2026-08-30 · Playground 人物世界六维入口施工

- 冻结人物世界候选 IA 为“朋友圈 / 衣柜 / 文化角 / 家居 / 通讯录 / 足迹”，其中足迹置于最后。
- 文化角承载书、笔记、音乐、电影与摄影；家居承载空间与生活物件；足迹承载旅行、地点和移动连续性。
- 本轮只在 Playground 建立隔离样张，正式人物世界默认入口不变。

## 2026-08-30 · Playground 人物世界入口命名收敛

- 人物世界 Playground 将“名册”候选标签改为“通讯录”，保留内部 `cast` 语义 key 与正式页面默认文案；后续再根据候选验收决定是否回流正式 UI。

## 2026-08-30 · Chat 主旅程确认与结果语义收敛

- Playground 需确认态改为舞台级应用内全局确认层，和生产 App 根层确认队列、Alice 独立 permission request 的职责对齐，不再把权限卡伪装成 Chat 消息。
- 已完成态收敛为普通伙伴最终回复；未完成态保留为失败恢复面板，明确“失败原因 + 没有修改什么 + 重试 / 回到对话”的产品目的。
- 本轮仍只改 Playground 候选，不改变生产确认队列、权限引擎或 Chat 行为。

## 2026-08-30 · Chat 主旅程六态施工开始

- Chat Playground 从三态扩展为六态：初次进入、正在聊天、处理中、需确认、已完成、未完成。
- 本轮只做 UI 生命周期候选：需确认复用权限确认卡，完成 / 失败提供明确的下一步；只有处理中打开隔离工作区。
- Prompt / Runtime 只登记未来结构化状态接入边界，本轮不改生产提示词、任务识别、工具调用或权限策略。

## 2026-08-29 · 产品体验 E0 / E1 开始：Chat 主旅程候选

- 新增《产品体验骨架与主旅程 v1》施工合同，产品体验从局部页面调整切换为按主任务和用户旅程验收。
- Playground Chat 候选增加“初次进入 / 正在聊天 / 处理任务”三种共享骨架状态；处理任务状态按需显示隔离 Right Dock。
- 首次进入保持轻量，不展示换主角入口；角色架继续由设置承载。

## 2026-08-30 · Playground 朋友圈图片内容位

- 朋友圈动态卡增加可选图片内容位，首条隔离样张展示窗边茶杯与笔记的本地图片；单图使用受约束的 3:2 比例，多图预留最多九宫格布局。
- 移除动态卡右上角重复的“生活动态”标签，保留主角名、相对时间、地点、正文、评论和赞 / 评论操作。
- 朋友圈带图动态的地点信息移到图片下方左侧，时间行只保留相对时间，信息顺序更接近微信朋友圈。
- 本轮仍只增强 Playground fixture 与共享渲染能力，不新增生产生图、上传、存储或互动 IPC。

## 2026-08-29 · Playground 朋友圈 Alice 结构候选

- 参考本地 Alice 方法论第十八章与已保存源码，提取“人物身份头图 → 单一生活导航 → 近期动态流”的结构，不复制 Alice 的图片资产或产品文案。
- Playground 人物世界样张新增 CSS 头图 / 当前主角信息、相对时间和更接近社交流的动态卡；正式人物世界保持原有入口和数据边界不变。
- 新增第三条隔离动态夹具并补充 Alice 候选样式标识，便于验收信息密度、卡片节奏和浅 / 深主题表现。

## 2026-08-29 · Chat 空态移除换主角入口

- 首页空态只保留问候和当前主线建议，不再出现「换个主角」操作。
- 换主角统一从设置中的角色架进入，避免在首次进入 Chat 时打断主任务。

## 2026-08-29 · Chat 侧栏搜索与切换动效收口

- 会话搜索改为在 Primary Sidebar 顶部入口行内展开，输入、关闭和收起侧栏保持同一行，不再额外占用下一行。
- 侧栏收起 / 展开改为常驻轨道的宽度、透明度和位移动效；ResizeHandle 与侧栏同步进退，避免卸载 / 挂载造成硬切。
- 新增 Renderer E2E，验证搜索过滤、Escape 关闭、同一行布局，以及侧栏轨道收缩到 0 后可恢复。

## 2026-08-29 · 记忆与 Skills 入口收进设置

- Primary Sidebar 产品区只保留人物世界与设置，不再把记忆作为独立产品宫格入口。
- 底部开发 / 产品分组标题去除，仅保留 Debug、Playground、人物世界和设置四个实际入口。
- 移除 Memory / Skills 的 SecondaryNav 工具列，Settings 的「记忆」与「工具」分区成为统一入口；MemoryPanel、SkillsPanel 能力本身不删除。

## 2026-08-29 · Debug 入口全局化

- 移除 Chat 内 `conversationDebugMode` 与右侧半屏 `ConversationDebugAside`，避免把开发诊断叠进产品对话。
- Debug 统一由 Primary Sidebar / Settings / Chat 辅助入口进入全页 `DevPanel`；请求与运行域继续承载真实 LLM 调用、Trace 和事件。
- Debug 内部不再显示冗余的“Debug”身份行，刷新保留为返回按钮旁的轻量操作。

## 2026-08-28 · Playground 确认内容回流正式 UI

- 用户已明确授权回流；正式 UI 只接收可服务真实流程的视觉规则和交互，不复制 Playground 的来源路径、采用标记、目录、调试滑杆或隔离 fixture。
- Chat 右侧工作坞进入正式模式：默认预览，文件 / 预览 / 审阅 / 终端通过“+”按需添加；文件与预览共享选中文件，审阅 / 终端保持真实组件和真实 IPC 边界。
- Markdown 代码块改用 `--bg-tertiary`，正式人物世界默认使用朋友圈式动态流，正式记忆分类统一为四类语义色。
- 新增 `.agents/skills/playground-to-production`，固化“候选审计 → 选择性回流 → 真实数据边界 → 文档与门禁”的执行流程。

## 2026-08-29 · Playground 交互与产品体验页收口（候选）

- Chat 空态移除主角切换规则说明条，欢迎区回归轻量主视觉。

- 人物世界 Playground 收敛为朋友圈、物什、名册；角色架改放到设置样张，业务状态页移除伙伴状态条。
- 朋友圈样张补充微信式赞 / 评论操作行，并保持交互隔离在 Playground。


- 校准产品体验基础引用：Chat 不再显示未在样张中体现的 Markdown 渲染器；工作区登记其实际文件预览引用。

- 分隔线边界改为同卡内的正确 / 不当使用可视化对照，删除独立纯文字卡。

- 分栏拖拽的最小 / 最大边界说明已并入同一张拖拽预览卡，减少无意义的独立故事层。

- 修复主题比较假按钮：当前主题改为状态标签，其他主题才显示“设为比较”。
- 修复动效样张可见性：使用可观察的轨道内位移动画，并保留开关和真实 token 时长。
- 修复 Foundation 标签样张不可点击问题，补齐 tab 状态和内容切换。
- 产品体验页统一 Chat、人物世界、记忆、设置和工作区的体验舞台与基础引用信息层级，只改 Playground。

## 2026-08-29 · Playground 主题方向重新拉开（候选）

- 用户反馈宣纸与铜版过于接近；主题候选改为瓷青、曜石、松烟、绛紫四个差异更明显的方向。
- 新候选覆盖冷色浅色与莓果深色，避免继续堆叠暖白、铜棕和低饱和棕色。
- 同步更新主题比较 E2E；仍只影响 Playground 隔离样张。

## 2026-08-28 · Playground 高级感视觉收口（候选）

- 主画布增加低对比度主题氛围层，导航、页头、故事块和 token 卡统一材质、圆角与边界节奏；不新增 IA 层级。
- 故事块改为卡片底与细边界，移除可见“边缘”标签；边缘态仍通过 `data-edge` 和无障碍文本保留证据。
- 设计语言 token 卡增加克制的悬停层次；窄屏 Playground 导航选择器同步修正为 `aside`。
- 本轮只影响 Playground P0 候选，不改变正式 UI、生产主题或生产资产。

## 2026-08-28 · Foundation Design Language v2 开始施工

- 补充审美判断原则：层级、对齐、留白、克制、状态可感知和动效服从任务。
- 新增施工合同 `docs/requirements/foundation-design-language-v2.md`，记录 Radix / Ant Design / Primer / Carbon / Mantine / MUI / shadcn/ui 的研究结论与不引入整套依赖的边界。
- Playground 设计语言开始改为颜色角色、4 个主题候选微型界面、圆角角色和 easing 动效展示；Foundation 基础组件增加统一状态检查矩阵。
- 当前仍是 P0 候选施工，不改变正式主题、正式组件和生产页面。

## 2026-08-28 · Playground 视觉减噪与主题比较迭代

- Foundation 故事 Tab 改为轻量横向文字导航，减少灰色容器和胶囊按钮对内容预览的干扰。
- 主题候选增加 Playground 内的当前比较方向和选中反馈，方便在统一微型界面中做审美判断。
- 本轮不新增 IA 层级，不改变正式主题或正式组件。

## 最近完成

### 2026-08-27 · Alice 基础组件对照与 Foundation 补齐（候选）

- 对照 Alice 基础组件 Playground，按当前真实产品契约补入 IconButton、Card、Badge、Tag、Divider 五类通用 Foundation 故事；暂不复制 ToggleRow、NavItem、ThemePicker、划词工具条和 Kbd。
- Foundation 导航收敛为 13 个按任务拆分的入口，入口由 `foundation-story-registry.ts` 派生，仍保留每个底层 story 的真实预览。
- 新增组件资产注册、隔离 renderer fixture、Unit 和 Renderer E2E 覆盖；本轮仍停留在 Playground P0，未回流正式页面。
- 下一步从“补齐目录”切换到 Foundation 统一样式验收：颜色语义、尺寸密度、焦点 / 禁用 / 错误、窄宽和深浅主题。


### 2026-08-27 · Playground 来源与图标尺寸展示收口（候选）

- 页头基础引用与 `.tsx` 来源统一同一行，来源固定宽度、省略并支持 hover 查看完整路径。
- 图标尺寸独立为固定阶梯样张卡，自定义尺寸只影响少量预览图标，目录本身保持稳定视觉重量。
- motion 样张增加统一播放开关，开发者可以随时开启或停止持续动画。
- 基础与 Agent 实验页的来源路径与标题说明同行展示，统一固定长度省略和 hover 查看。
- 故事卡来源补齐可定位的 `.tsx` 路径。


### 2026-08-26 · Playground 控件与故事导航收口（候选）

- 图标目录将来源路径放到搜索按钮左侧，尺寸改为固定值 + 自定义滑杆；移除重复的独立尺寸故事卡和说明文字。
- 设计语言增加圆角实时滑杆，motion 样张改为自动播放，毫秒值与 token 名同行。
- Foundation 基础组件 Tab 按任务合并为按钮、输入与表单、标签与选择、弹层与菜单、状态与反馈、开发基础；底层故事仍完整渲染。
- Chat、工作区等产品体验的来源路径统一移到基础引用行最右侧，支持省略与 hover 查看。
- 其他一级 Playground Tab 同步采用同一页头规则，并登记可定位的 `.tsx` 来源；长路径固定长度省略、hover 查看完整值。
- 本轮仍只影响 Playground P0，未回流正式产品页面。


### 2026-08-26 · Chat Playground 页头信息归位（候选）

- Chat 用途说明与标题同行，基础引用行右侧展示真实实现来源路径。
- Chat 组合样张区域不再重复展示 `.tsx` 来源，下面只保留宽度切换与实际页面预览。
- 本轮仍只影响 Playground P0，未回流正式产品页面。


### 2026-08-26 · Playground 图标目录头部收口（候选）

- 图标搜索并入目录标题行，展开后使用紧凑的固定宽度输入，不再单独占用内容行。
- 隐藏图标目录中的 `.ts` 源路径；真实注册表、稳定 key 和采用证据仍保留给 AI / Debug 使用。
- 本轮仍只影响 Playground P0，未回流正式产品页面。


### 2026-08-25 · Playground 页面组合减层（候选）

- Chat 组合样张移除独立的“页面组合样张”来源行，来源仅作为工具行中的低对比路径，并与标准 / 分栏宽度切换合并，减少页面顶部层级。
- Lucide 图标目录数量统计移入目录标题同行，搜索区域不再额外占一行。
- 本轮仍只影响 Playground P0，未回流正式产品页面。


### 2026-08-24 · Playground 基础视觉减噪

- 移除设计语言页无实际产品流程的“重新读取”按钮，Token 展示改为随页面状态自然更新。
- Markdown 故事的代码块增加 Playground 专用层级色，修复浅色主题下代码区过白的问题，不改变正式 Chat 默认样式。
- 图标尺寸改为同一语义图标的 12 / 14 / 16 / 20 真实预览，搜索默认收起为放大镜，点击后展开输入。
- 设计语言的三档 motion token 增加可点击动画样张；页头去掉重复工作域小标题和“隔离实验”徽标。
- 产品体验页将基础能力依赖收进统一页头的轻量元信息行，移除内容区前额外的依赖卡和“这页如何组成 / 体验组成”摘要层。
- 清理 Playground 样张中的特定人物和外部参考产品名称；本轮仍只在 Playground P0，不回流正式页面。

### 2026-08-24 · Foundation 故事注册架构

- 新增 `src/shared/foundation-story-registry.ts`，统一维护 Foundation story key、组件 assetKey、Tab viewId、视觉分组和 renderer 关系。
- Foundation catalog、工作台分组和高级候选故事不再各自维护完整入口清单；一致性 Unit 会检查注册资产、renderer 分支和实际故事入口。
- 组件资产注册表继续负责组件身份与生命周期，故事注册表负责 Playground 展示事实，二者职责分离但通过 assetKey 关联。

### 2026-08-24 · Foundation 常用与候选组件补齐

- 基础组件工作台补齐下拉选择、表单字段、复选框、开关和差异查看器等已使用 / 高频控件故事。
- 同步加入对话框、弹出层、下拉菜单、可搜索选择、命令面板、右键菜单、滚动区域、提示浮层、骨架屏和进度条的隔离候选故事；候选生命周期不冒充生产采用。
- 本轮完成后，Foundation 下一阶段转入统一样式、焦点、禁用、错误、窄宽和深浅主题验收，暂不继续扩大目录。

### 2026-08-23 · Playground 布局收口

- Playground 壳统一提供工作域、当前一级 Tab、目的说明和内容宽度，面板不再各自漂移。
- 基础故事筛选在数据层保留基础控件 / 状态反馈 / 开发基础归类，但界面收敛为无灰色分组标题的单行横向切换；产品体验依赖改为紧凑证据摘要；页面组合移除外层故事卡套内层预览的重复包裹。
- 本轮仍停留在 Playground P0，未改变正式产品页面。

### 2026-08-23 · Foundation 基础模块补齐

- 基础组件工作台不再只展示按钮、输入和工具卡；新增标签切换、生成动作、提示条、加载指示器、Markdown 渲染、资产目录、文件树和分栏拖拽等可交互故事入口。
- Foundation 页面收敛为“单行横向故事切换 + 真实预览”，移除无预览价值的资产总览和候选文字区；完整登记继续由注册表 / Debug 承担。
- 图标采用标记统一放到具体图标卡右上角；Markdown、文件树等正式基础能力继续使用真实组件 + 隔离样张验收。
- 本轮仍停留在 Playground P0，不回流正式产品页面。

### 2026-08-21 · Playground 两层边界与 Tab 事实表收口

- 将 Playground 文档固化为 `Foundation → Experience` 两层产品设计模型；`Agent 实验` 只作为独立隔离工作域，不引入第三层架构。
- 新增施工合同中的 Tab 事实表：设计语言、图标与视觉、基础组件、Chat、人物世界、记忆、设置、工作区和 Agent 实验各自的职责与禁区。
- 原“设计令牌”改名为“设计语言”，移除不属于该层的“组合实验”；基础组件不再展示记忆芯片、伙伴状态条等业务结构。
- 产品体验摘要改为“体验组成 / 基础能力”两行，业务组成与 Foundation 依赖均从注册表派生；人物世界的朋友圈、物什、名册三个 Tab 增加隔离样张并可逐个切换，角色架改在设置样张中查看。
- Playground Right Dock 支持同类型 Tab 多实例，实例具备独立标识；仍保持只读样张，不连接真实审阅或终端。
- 本轮仍是 Playground P0 候选施工，不回流正式 Chat、设置或人物世界默认行为。

### 2026-08-19 · Playground 全屏壳与目录减噪

- Playground 改为与设置一致的独立全屏工作区，进入后不再保留产品 Primary Sidebar，消除双层侧栏。
- 删除页面顶部重复说明块、基础组件“组件索引”和全局采用标记开关；采用图标只保留在有直接证据的具体资产上。
- 图标目录收敛为紧凑的图标 + 中文名 + 灰色英文名，key / 用途 / 优先级继续留在注册数据和搜索中。

### 2026-08-19 · 产品体验基础依赖门禁

- 新增产品体验注册表，为 Chat、人物世界、记忆、设置、工作区和业务状态声明稳定 key、真实来源与 `usesFoundation`。
- UI 资产显式区分 foundation / experience；TypeScript 与 Unit 会阻止不存在、非基础层或生命周期不兼容的依赖。
- `assets:check` 增加产品体验资产家族；Playground 双向展示“使用的基础 / 被哪些体验使用”，反向关系完全派生。

### 2026-08-19 · Playground 两层设计工作台候选

- Playground 导航收敛为“基础 / 产品体验 / Agent 实验”三个工作域；基础组件和业务状态在工作台内筛选，不再把按钮、输入、确认框等混成一级导航。
- 产品体验按 Chat、人物世界、记忆、设置、工作区直接进入，页面组合去掉第二套内部页面导航。
- 已把“产品体验缺基础能力时先回基础侧创建并验收”的 AI 开发规则写入前端规范。

### 2026-08-19 · Playground 导航与生活面精修候选

- Playground 组件故事已提升为一级入口，保留“设计 / Agent 实验”作为视觉分组，不再嵌套第二套页面导航。
- Right Dock 候选拆分为文件、预览、审阅、终端四个 Tab，默认仅显示预览，文件 / 审阅 / 终端通过“+”添加；审阅与终端只渲染隔离占位。
- 人物世界候选移除重复“生活广播”标题和 Catch-up 独立卡，改为社交流样张；记忆候选收敛为三种主色 + 灰色。
- Chat 壳候选移除主内容区独立“新对话”顶部框，让欢迎区直接承接内容；侧栏入口不变。
- 新增 Renderer E2E 覆盖一级导航、右坞按需 Tab、朋友圈样张、记忆颜色；本轮仍停留在 Playground P0，未回流正式页面。

### 2026-08-18 · Playground 页面基线精修候选

- Sidebar 候选底栏真正贴底，隐藏“开发 / 产品”标签，主侧栏候选只保留人物世界 / 设置；已删除被否决的“二级页收起”和工具 Secondary Nav。
- Right Dock 加入只读项目文件树 / 代码预览样张，人物世界加入只读 Moments / Catch-up 样张，均显式跳过真实 IPC。
- Toast 四态关闭按钮统一右边界；记忆分类图标、名称与数量在窄宽下保持同行。
- 本轮仍处于 Playground P0，等待人工确认后才决定是否回流正式页面。

### 2026-08-17 · 记忆后台任务生命周期收口

- 修复 GitHub Asset registry CI 在 `memory-tools` teardown 阶段出现 `EnvironmentTeardownError` 的时序竞态。
- 记忆向量异步写入继续保持非阻塞，但通过 `drainMemoryBackgroundTasks` 提供测试 / 退出前的生命周期边界。
- 相关单测在关闭数据库或测试环境前 drain，避免动态加载辅助模型配置跨越 Vitest 生命周期。

### 2026-08-17 · Chat 页面组合基线与设置自动保存

- Primary Sidebar 默认宽度收敛为 248px（216–320px），Debug / Playground 固定在会话列表上方，底栏只保留产品入口。
- Chat 顶栏只显示会话标题和特殊上下文；Debug / Playground 等全页视图不再继承 52px 空白顶栏。
- 欢迎区按可用高度居中，主角联动说明改为轻量引用样式，输入卡与 Playground 页面组合故事保持同源。
- 设置页移除重复的“设置 / 保存”顶部栏，字段修改后 800ms 防抖自动保存，未修改 API Key 不覆盖安全存储。
- Renderer E2E 覆盖开发入口顺序、Playground 顶部起点和设置无手动保存栏。

### 2026-08-17 · GitHub Actions 与跨平台删除安全收口

- 清理 `.tmp/` 临时审计报告、过期文档重构草稿和未引用 Prompt 注册表草稿，并将 `.tmp/` 纳入本地忽略。
- 修复 Linux 工作区位于 `/tmp` 时普通文件被永久删除白名单误命中的问题；白名单现在只检查工作区内部相对路径段。
- Unit CI 使用 Electron external 占位路径，不再下载桌面二进制；官方 Checkout / Setup Node / Upload Artifact Actions 升级到 v7。
- GitHub 失败日志中的大量 EnvironmentTeardownError 已确认为下载超时后的连锁噪声，根因测试已补回归并在本地 CI 等价环境通过。

### 2026-08-17 · 全量资产治理与自动登记施工

- 新增 `src/shared/design-asset-registry.ts`，统一 Settings、Playground、MarkdownRenderer 的主题与字体比例来源。
- 新增 `electron/main/agent/subagent-asset-registry.ts`，登记 researcher / coder / analyst 的稳定角色资产，并接入 Debug 聚合与真实运行证据。
- 新增 `scripts/asset-governance.mjs` 与 `npm run assets:check`，维护 12 个资产家族、18 个 ModelContextAssetType 的治理覆盖，生成 `var/asset-audit/` 机器快照并对 staged 漏登 fail-closed。
- Git hooks 与 GitHub Actions 已接入资产门禁；全量盘点快照见 `_archive/audits/asset-registry-audit-2026-08.md`。

### 2026-08-17 · UI 组件资产注册与方法论

- 在统一资产注册方法论中补入 UI 组件 / 图标的身份、采用生命周期、Playground 验收和无障碍契约，不另造第二套管理哲学。
- 新增 `src/shared/ui-component-registry.ts`，区分 candidate / playground / adopted / deprecated / archived，并明确 Radix 候选不等于已安装依赖。
- Playground「组件 → 组件目录」支持按分类、采用状态和中英文 / key / 来源搜索，已采用项指向真实组件源码。
- 增加 UI 组件注册表 Unit 与 Renderer E2E，图标分类导航恢复中文单语，英文只保留在具体常用组件 / 图标名中。
- 已采用组件的无障碍验证状态与采用状态分离；当前专项复核登记为 WISH-022，不用“已采用”冒充“已验证”。

### 2026-08-16 · Playground Lucide 语义图标目录

- 保持 `lucide-react` 为生产唯一图标源，不把 Alice 的 Tabler 图标库混入产品依赖。
- 新增 `src/shared/icon-registry.ts`：按导航、对话、开发、伙伴、资产、状态登记稳定语义 key、中文主名、灰色英文名和 P0/P1 优先级。
- Playground「组件 → 图标」增加可搜索、按分类筛选的图标资产目录，作为后续正式 UI 采用前的统一验收面。
- 增加注册表单测和 Playground UI 验收，避免图标 key 漂移或目录与实际组件脱节。

### 2026-08-16 · 文档自进化复盘闭环

- 新增 `npm run docs:self-review`：只读扫描最近提交、变更影响、重复长句候选、活跃文档体量、施工合同、Wishlist、规则反馈和 docs:check 结果。
- 新增 `npm run docs:self-review:prompt`：生成给 AI 的结构化语义复盘提示词，明确不自动修改 canonical 文档。
- 复盘产物写入 ignored 的 `var/docs-self-review/`，不触碰用户已有 `.tmp/`、`.env`、用户数据或运行报告。
- GitHub Actions 每周生成复盘 artifact；CI 不调用模型、不提交修复。
- AI 复盘结论按现有账本路由到 rules-feedback / wishlist / decisions / 模块卡，不新增第二套问题系统。

### 2026-08-16 · 文档变更影响与收工闭环

- Wishlist 未完成项统一为 `WISH-001`～`WISH-021`，保留来源，ID 不复用。
- 四张模块卡新增相关 DEC 薄索引；不复制决策正文。
- 新增 `docs-impact-check`，按 staged 代码路径提醒或要求复核模块卡、Architecture、Quality、Progress 和 Changelog。
- 新增 `docs:validate` 统一入口；`npm prepare` 启用 `.githooks/`，commit / push 自动触发文档门禁。
- 新增 GitHub Actions 文档门禁，Pull Request 和 push 自动运行 `npm run docs:check`。
- 施工合同增加收工门禁：稳定事实回流、Wishlist ID、账本更新、文档验证和冻结生命周期缺一不可。

### 2026-08-16 · 文档真相源与生命周期收口

- 建立当前事实矩阵：代码 / 模块卡 / Architecture / Quality / Decisions / Wishlist / Progress / Changelog 各自只负责一种事实。
- 完整归档旧 Progress、Changelog、Wishlist、Rules Feedback 和 dated audit；活跃文件只保留当前内容。
- 施工合同区分进行中与已完成施工快照；完工合同不再承担当前能力真相。
- 统一当前规则入口到 `AGENTS.md`，并增加决策发现与归档搜索规则。
- 新增 `npm run docs:check`，阻止链接、状态、DEC 引用和易漂移数量再次失真。

### 2026-08-16 · 安全审计 v5 与威胁模型收口

- Renderer 不再接收 API Key 或 MCP env 原文；主进程负责已保存凭据恢复和高风险设置确认。
- MCP 配置校验、资源上限、secret hydrate 与启动恢复统一进入主进程安全边界。
- DEC-037 明确当前不建设 OS 级 Shell 强隔离或 Python 嵌入沙箱。
- 完整审计报告已冻结在 [`../_archive/audits/security-audit-2026-08.md`](../_archive/audits/security-audit-2026-08.md)。

### 2026-08-14～15 · Agent 生产资产与使用证据链

- Prompt、Role Pack、Memory Strategy、Permission / Sandbox、Tool、Skill、Eval、Provider 与 MCP 进入统一生产资产目录。
- 真实 LLM / Tool / Memory / Permission 运行通过稳定 key 记录脱敏使用证据，支持反向查询、导出和 Debug 跳转。

## 当前状态

### 产品

- 伙伴世界 W0–W6、三槽、召唤、自动反思 MUTABLE 已落地。
- 人物行为人格已进入 Playground 与 Persona Eval；人物故事、职业、经历、住所和完整世界观仍待产品确认。
- Debug 回答“生产系统实际是什么”；Playground 只做隔离实验，不复制生产真相。

### 工程

- Agent Loop、上下文压缩、任务队列、多 Provider、MCP、Skill、权限责任链和工作区路径防线已落地。
- 当前能力清单以 [`modules/README.md`](./modules/README.md) 及各模块卡“已落地能力”为准。
- 当前门禁以 [`quality.md`](./quality.md) 和实际命令输出为准，不在 Progress 固定测试数量。

## 最近进展

- Playground 产品体验补齐隔离主角连续性：角色架可从 Chat 伙伴身份进入，切换后 Chat、朋友圈、物什和名册共享同一 fixture 主角，不触发生产角色切换。

- Playground 补齐“人物世界 → 记忆 → 设置 → Chat”的候选闭环，入口均保持隔离和只读。
- Playground 人物世界候选增加“看记忆”入口，补齐生活面到长期关系信息的连续路径。
- Playground Chat 任务候选补齐“处理任务 → 回到对话”的收尾动作，工作区不再只能通过切换 Tab 消失。
- Playground 产品体验补齐 Chat 欢迎区到人物世界的真实候选导航；“看看朋友圈”不再是无响应的静态按钮。
- Playground 人物世界朋友圈候选补齐微信式左对齐赞 / 评论互动行；评论仍是隔离样张状态，不进入正式数据链路。

## 下一步

1. 完成 Playground 常用 UI 控件的中文主名与灰色英文辅助名。
2. 在 Playground 做伙伴语气、活人感和审美人工验收。
3. 根据人工验收结果决定是否进入主角人物故事设计。
4. 从 Wishlist 选择下一项前，先确认是否需要新的施工合同。

## 阻塞与暂缓

- 原生语音输入：等待明确采用系统 STT 或云端 Whisper，见 [`deferred/native-voice-input.md`](./deferred/native-voice-input.md)。
- 人物故事：不是工程阻塞，需要产品设定确认。
- 真实 Persona Eval：会产生远程模型费用，只有明确需要时运行。

## 历史索引

- [完整 Progress 快照（截至 2026-08-16）](../_archive/ledgers/progress-through-2026-08-16.md)
- [完整 Changelog 快照（截至 2026-08-16）](../_archive/ledgers/changelog-through-2026-08-16.md)
- [2026-08 当前实现逐章审计](../_archive/audits/current-implementation-audit-2026-08.md)
- [2026-07 方法论缺口审计](../_archive/audits/gap-audit-2026-07.md)

- 2026-09-11：Skills 详情补充“技能描述：”标签，与“触发条件：”左对齐；仅为 Playground 文案层级调整。

- 2026-09-11：记忆候选移除管理方式卡片，搜索收为身份信息区右侧放大镜并改为点击展开。

- 2026-09-11：删除记忆页重复的长期信息边界提示，页面直接进入分类、搜索、添加和列表。

- 2026-09-11：记忆新增改为列表尾部新增行，默认不占空间，点击后展开输入与分类选择。

- 2026-09-11：新增记忆改为当前分类列表下方的内联行，隔离说明置于新增行下方，移除重复分类选择。

- 2026-09-13：正式终端面板补齐运行实例隔离：仅接收当前 runId 的输出，退出、终止和卸载都会清理运行状态并结束所属进程；`terminal:ready` 握手会缓存并按序冲刷早到输出，完整 PTY 仍是后续缺口。

- 2026-09-13：Markdown 代码块背景统一改由共享语义 token 提供，正式与 Playground 均覆盖高亮库内部背景；ReviewPanel 原始 diff 展示仍待收敛到共享渲染器。

- 2026-09-13：正式 ReviewPanel 的真实 diff 内容改为复用 MarkdownRenderer，统一代码块主题、滚动和安全渲染边界；数据读取与错误恢复保持 session IPC。

- 2026-09-13：正式 ChatRightDock 回流五功能入口：审阅、浏览器、文件、终端、侧边聊天。浏览器与侧边聊天仅提供真实产品空态，不带 Playground srcDoc、模拟消息或场景切换器，后端契约仍列为缺口。

- 2026-09-13：浏览器与侧边聊天正式空态壳已登记为 Experience 资产，明确不代表真实后端能力；后端契约仍按工作区合同单独施工。

- 2026-09-14：正式设置完成第一批 Playground 回流：共享设置导航与伙伴设置内容，正式入口统一为外观与界面、伙伴与相处、模型、记忆、数据与隐私、权限与自动化、Skills、MCP、关于 My Agent；旧参数、工具、开发者入口移除，后端服务保留。

- 2026-09-14：按用户确认收敛正式 Skills：旧管理器展示不再暴露新建、版本历史、隔离试跑，正式页只保留列表、详情、用户 Skill 编辑校验保存与删除；底层服务和历史数据未删除。

- 2026-09-15：正式入口补齐开发者模式门控：默认隐藏 Debug / Playground，设置中的“关于 My Agent”提供真实持久化开关，关闭不删除数据或后台服务。

- 2026-09-14：UI E2E 壳显式启用开发者模式以覆盖 Playground / Debug；Electron 正式运行仍以持久化设置为准，避免测试夹具改变产品默认。

- 2026-09-14：回归门禁补齐开发者模式测试契约：UI E2E 显式保留开发入口，正式 Electron 默认仍关闭。

- 2026-09-14：人物世界文化角接入真实 `culture` 资产链路，正式页面展示读书 / 音乐 / 电影 / 摄影记录；家居与足迹仍待独立数据契约。

- 2026-09-15：正式模型设置完成一次展示层收敛：旧单连接表单不再与新路由面板并存，生产 UI 仅复用已验收的 Playground 模型连接/用途安排组合；兼容字段继续服务旧数据和运行时回退。

- 2026-09-15：模型设置的 image 用途路由已接入 Runtime，配置面与实际图片请求不再脱节；无有效 image 路由时保留主模型回退。

- 2026-09-15：模型连接卡编辑已修正密钥保留边界；正式界面不显示旧 Provider / API Key / Base URL 表单，旧字段仅作为兼容数据源参与迁移与运行时回退。

- 2026-09-15：R12 家居 / 足迹已接入 `companion_assets` 的 `home` / `footprint` 类型与幂等 starter；正式面板按主角读取住所和常去地点，未设定数据不生成占位事实。
- 2026-09-16：正式设置外观页按 Playground 验收结果收敛为语言、主题、字号三段式结构；真实主题切换与字号设置链路保持不变。
- 2026-09-16：人物世界物什删除操作复用 Foundation 确认面板，避免浏览器原生确认框造成主题和交互不一致。
- 2026-09-16：通讯录强制召唤和敏感记忆写入复用 Foundation 确认面板，真实召唤与记忆 IPC 契约保持不变。
- 2026-09-16：纠正此前 Skills 完成记录：`2055429` 只有文档，旧页仍为双栏并使用 `window.confirm`，不能算回流。本批实际替换为正式 / 候选共享列表→详情，删除未使用的旧页面状态；补齐真实启停、错误恢复、资源加载与 Foundation 确认故事。全产品目标保持进行中，其他页面不因本项验证通过而变为完成。
- 2026-09-16：用户明确开发期不考虑旧界面、旧接口或旧开发数据兼容；本次未批量清空开发数据库。后续回流按新结构直接实现，必要时只重建相关开发数据，遵循 DEC-042。
- 2026-09-16：R09 本批验证完成：Unit 155 文件 / 914 项、UI 160 项、Electron 12 项通过（4 项外部模型跳过），Eval 23 + 1 项、根 tsc / build / 资产检查通过；真实重启后 Skill 停用仍生效。主进程独立类型检查仍有 70 条存量诊断，本批对照无新增；npm audit 因 TLS 失败未得到新结果。

- 2026-10-27：路飞人物施工追加关系与基础衣柜：生产关系表提供四位核心伙伴，衣柜提供三件可撤回的初始衣物。内置 Codex 生图本轮连接失败，未产生半成品图片引用；千里阳光号已作为默认住所接入。

- 2026-10-27：路飞全功能人物验收合同启动。已补千里阳光号、草帽、核心伙伴和基础衣柜；审计确认后续需用同一人物重新验证聊天、日程、朋友圈、记忆、生图、生活世界和 Debug 的真实来源与失败边界。

- 2026-10-28：路飞全功能审计发现系统物件的备份 / Debug 缺口，已补 symbolic-item 的物件投影和备份边界；用户表单仍不允许任意创建系统物件。

- 2026-10-28：路飞身份呈现确定为沉浸式：人物 Prompt 直接以路飞身份相处，不主动解释系统或数字人物身份；权限、事实和工具边界仍由平台内核执行。

- 2026-10-28：路飞全功能施工继续推进到朋友圈卡司互动，已补路飞专属社交事件回归和官方伙伴资料索引；评论回复、生图、记忆与 Debug 全链仍按合同继续。
- 2026-10-28：路飞基础衣物视觉参考已接入 Role Pack `profile.appearance.visualReferencePath`，资产文件可验证存在；不改变显式生图提示词和运行态衣柜边界。
- 2026-10-28：主动问候回退文案已改为性别中性，并补路飞千里阳光号动态测试，避免通用文案覆盖人物身份。
- 2026-10-29：主动问候模型请求已接入当前 Role Pack 的公开简介与 voice，路飞的动态问候具备人物输入，仍只回应已发布动态事实。
- 2026-10-29：路飞住所与足迹来源回归补齐，千里阳光号和“能看见远处的高处”从 world.default 派生，不再只验证衣柜 starter。
- 2026-10-29：生图绑定链补入穿搭视觉锚点，路飞的红背心、深蓝短裤和甲板凉鞋会随确认的 outfit 进入图片配方，并由版本校验保护迟到结果。
- 2026-10-29：评论链补充路飞主角回复正例，回复使用当前 Role Pack、发布动态和用户评论，并以父评论关系独立落库。
- 2026-10-29：主动消息真实 Electron 回归已固定路飞角色，千里阳光号甲板动态可从投递证据回到朋友圈来源，呈现回执与重启后的每日限次均通过。
- 2026-10-29：正式 Debug 全导航 Electron 回归 3 项通过，覆盖路飞真实生产目录、人物世界六面、提示词审阅、人格报告和保存证据刷新。
- 2026-10-29：路飞反思回归通过，反思可读取 Role Pack 与默认世界作为判断背景，但 MUTABLE 仍只保存表达习惯，不保存千里阳光号等生活事实。
- 2026-10-29：长会话压缩回归通过，路飞用户约定进入关系最小集；人物世界与用户画像边界保持分离。
- 2026-10-29：发现并修正路飞 protected 首行的平台术语残留，新增回归避免沉浸式身份被内部 Prompt 重新说成数字角色。
- 2026-10-29：新增一张千里阳光号伙伴场景项目视觉参考，并接入路飞档案多图路径；仍不把人工审阅图伪装成运行时模型结果。
- 2026-10-29：构建审计发现视觉 PNG 被 raw glob 误打包，已改为文本扩展名白名单；loader bundle 从约 9.7MB 降至约 21KB，图片参考仍可追踪。
- 2026-10-29：按用户确认，路飞完整 protected 与 selfAwareness 去除平台身份措辞；回归检查完整正文，权限与事实边界保持不变。
- 2026-10-30：Chat 人物生活入口补齐：`companion_post_moment` 写入当前角色已发布朋友圈并复用事件投影，`companion_create_asset` 写入家居、家具、足迹、文化、书架和衣物；`image_generate.targetMomentId` 可把生成图绑定动态。全量 240 个测试文件 / 1558 项、类型检查、构建和文档门禁通过。
- 2026-10-30：路飞四位伙伴关系从浅层 note 扩为可复用的相处弧线，名册 / 通讯录 / Debug 共用格式化摘要；全量回归更新为 240 个测试文件 / 1559 项。
- 2026-10-30：Chat 关系事件闭环完成首版：朋友圈工具可记录路飞与已登记伙伴的建立 / 摩擦 / 修复 / 里程碑阶段，事件关联保留参与者和事实说明。
- 2026-10-30：路飞新增千里阳光号内部家居视觉参考，补足居所审阅素材；未把静态参考图当作外部模型效果证据。
- 2026-10-31：人物设计方法施工启动：人物草稿新增戏剧驱动力、决策规则、首次冷启、既有经历 / 当前状态 / 用户共同经历分区；路飞首个冷启接入人物宣言与连续性资产，新增通用方法参考与证据边界。
- 2026-10-31：首次冷启增加按人物持久化的一次性领取门闸，空白新聊天不再重复播放人物宣言。
- 2026-10-31：经历库施工补齐世界观篇章 / 事件索引、人物视角和外部证据策略；本地缺失且用户主动提及时允许搜索，但搜索结果不自动晋升为人物记忆。
- 2026-10-31：经历库增加主要篇章导航，覆盖东海至最终篇；篇章导航与具体事件分层，后续细节由搜索补证。
- 2026-10-31：新增草帽团与主线相关人物分层索引；草帽团十人进入核心层，相关人物按与路飞主线关系进入中层或按需检索层。
- 2026-10-31：Chat 工具复核发现人物体系 Skill 激活时会过滤掉世界观切换、朋友圈和生活资产工具，已补齐 allowed_tools 并增加人物旅程回归。

- 2026-11-02：Chat 工具审计补齐只读人物世界查询，解决评论和配图时模型无法获取真实目标 ID 的缺口。

- 2026-11-02：世界观切换从 Chat 工具链移除，正式入口收口到设置中的角色架；Chat 仍可查询和讨论世界观。

- 2026-11-02：人物状态施工第一批完成：世界态心情改为叙事化表达，近期关系事件进入主对话关系摘要。

- 2026-11-03：【完成】人物状态第二批：持久化关系 / 情绪事实正式进入主 Prompt，Debug 世界态展示同一事实源；召唤不继承主角生活情绪。

- 2026-11-03：【完成】朋友圈策略第二批：自动发帖按每日上限、冷却和夜间勿扰门控，设置候选与 Debug 读取同一策略事实；自动配图默认关闭并保留手动生图入口。

- 2026-11-04：【完成】朋友圈策略第三批：自动卡司互动频率可控，默认偶尔；Debug 与候选设置展示同一策略事实。

- 2026-11-05：【完成】Debug 人物记忆范围修复：世界态快照不再混入其他人物 feedback，保留共享记忆并显示范围。

- 2026-11-05：【完成】人物每日生活诊断第一批：按事件记录自动分享决策和关联动态，Debug 可区分事件推进与朋友圈投影。

- 2026-11-05：【完成】主动消息证据索引状态统一：Debug 导航与运行时模块改为指向 `ProactiveEvidenceStore`，待办只保留更细的交付链路诊断。

- 2026-11-05：【完成】生活执行账本原因修正：未选中的事件单独记录 `not-selected`，避免误显示获选事件的限流原因。

- 2026-11-05：【完成】成长反思阅读薄信号：反思读取当前人物已保存书架的阅读状态与笔记摘要，不播种、不把阅读内容直接写入成长状态。

- 2026-11-06：【完成】Debug 活动详情补充生活执行决策，按事件详情展示已保存的自动推进 / 发帖尝试，沿用人物与日期分页范围。

- 2026-11-06：【完成】成长反思书架读取增加存储层上限，最多读取 6 条阅读记录后再进入反思薄信号。

- 2026-11-06：【完成】自主配图存储第一批：新增应用管理媒体元数据与尝试记录表，内容摘要文件名和人物 / 事件 / 动态归属已具备，尚未接入自动生图调用。

- 2026-11-06：【完成】自主配图自动路径接入：`generated` 策略调用统一生图入口，失败保留文字动态并记录尝试，成功结果写入应用媒体并绑定动态。

- 2026-11-06：【完成】自动配图失败与缺配置分支补齐 `skipped / failed` 尝试记录，避免只有开始记录而无法解释终态。

- 2026-11-06：【完成】自动配图增加独立每日预算设置，默认每天最多生成 1 张图片。

- 2026-11-06：【完成】自动配图预算回归覆盖首张、同日超限与跨日重置。

- 2026-11-06：【完成】Playground 伙伴设置候选新增每日自动图片上限控件，正式页继续等待回流验收。

- 2026-11-06：【完成】Debug 活动详情新增自动配图尝试证据，可查看跳过 / 失败 / 成功绑定原因。

- 2026-11-07：【完成】阅读笔记来源入口：`companion_add_reading_note` 要求人物范围、来源范围和记录者；用户与人物都可写入结构化 `readingNotes`，并保留页码 / 章节，反思读取最新来源笔记。

- 2026-11-06：人物层外部效果审计确认 `TEST_IMAGE_API_KEY / TEST_IMAGE_BASE_URL / TEST_IMAGE_MODEL` 均未配置；自主配图协议与本地链路已通过，真实供应商效果和人工审阅仍待具备凭据后验证。
宿主作息与日内重排入口修复（2026-11-10）：补齐生活引擎能力的 IPC / preload / shared 类型契约，并修复旧会话数据库与人物草稿测试夹具的结构兼容和并发隔离问题。
宿主交互时序接线（2026-11-10）：Chat IPC 校验用户消息后记录宿主活动时间，生活关怀的专注时长使用真实交互时间。

赠礼输入边界收口（2026-11-10）：赠礼入口拒绝未登记礼物与超长寄语，避免把任意输入写成角色礼物历史。

共同决策与脆弱心境输入边界收口（2026-11-10）：主进程限制用户提供的决策提示、安慰文本和心境上下文。

旅行推进输入边界收口（2026-11-10）：主进程限制手动旅行站点文本后才写入旅行资产。

思绪与信物输入边界收口（2026-11-10）：主进程限制相关用户文本长度。

深夜反思防打扰修复（2026-11-10）：普通 IPC 调用恢复夜间时段与冷却门控。

宿主活动时间信任边界修复（2026-11-10）：Chat 关怀计时改用主进程接收时间。

Companion 列表资源上限（2026-11-10）：主进程统一限制多个生活历史列表的返回量。

日记通用入口统一（2026-11-10）：正式人物世界、Playground 与注册表统一使用「日记」，人物特定航海语境留在内容层。
日记册页头与其他人物世界分区统一（2026-11-10）：移除日记页头的说明性副文案，列表页只保留标题、篇数与主要操作，内容解释继续由日记封面与详情承担。

人物世界日记返回入口统一（2026-11-10）：详情页返回日记册改用 Foundation ActionButton，保持可见文字、箭头和固定操作槽与其他页面导航动作一致。

人物世界日记改为角色自主生成（2026-11-10）：移除用户侧“写一篇日记”入口，日记只通过角色生活与反思引擎产生，用户在列表与详情中阅读和回应。

日记册列表页头收敛（2026-11-10）：移除列表页的“日记”标题与篇数行，进入人物世界后直接浏览日记封面，详情页保留返回路径。

日记详情信息收敛（2026-11-10）：详情只保留返回、收藏、删除、日期地点心情、标题正文、可选感悟和聊天入口，移除重复标题、装饰提示、天气与活动字段。

日记详情元数据归位（2026-11-10）：日期、地点和心情随标题进入日记本卡片内部，顶部只承担导航和操作。

日记详情移除无用途收藏动作（2026-11-10）：当前没有收藏筛选、回顾或关系行为消费，详情页只保留删除和聊天入口；日期、地点、心情继续放在日记本卡片内。

日记详情心情表达收敛（2026-11-10）：移除心情文字徽标，正文承载情绪，列表与详情只保留带无障碍名称的 Smile 图标提示。

日记封面视觉收敛（2026-11-10）：移除所有卡片都重复出现的信封装饰图标，封面只保留日期、标题、摘要和心情提示。

日记封面继续收敛（2026-11-10）：移除深夜反思等分类标签，列表只保留日期、标题、摘要和心情图标。

日记心情图标语义化（2026-11-10）：心情图标按自然语言心情词映射为阳光、爱心、雨云或微笑图标，图标的无障碍名称保留原始心情。

人物世界信物页收敛（2026-11-11）。导航与体验目录统一使用“信物”，列表只呈现名称、获赠日期和简述，详情展示背景与赠言。

人物世界引擎审查 P0（2026-11-11）：修复朋友圈事件先标 published 导致投影失败丢失、人物切换 Catch-up 失败半状态、暂停角色仍触发 ticker 外围动作，以及切换竞态下旧角色主动消息写入；新增统一引擎施工合同。

人物世界引擎投影恢复补丁（2026-11-11）：重试已存在 Moment 时继续补齐事件关联，避免已有动态因重复保护而无法恢复资产、图片和卡司链接。

人物世界引擎聊天共振补丁（2026-11-11）：文化体验完成后的朋友圈回响先写入 published 事件，再建立 Moment 与执行账本，避免产生无来源动态。

人物世界引擎角色隔离补丁（2026-11-11）：换角竞态防护扩展到换装、旅行、重排、深夜反思、脆弱安慰和其他 ticker 生活动作，旧角色不能在切换后继续写入。

人物世界引擎角色隔离补丁补充（2026-11-11）：统一 activeRole 判断落到设置服务，ticker、深夜反思和脆弱互动在切换边界再次校验，避免新增并行事实源。

聊天共振一致性补丁（2026-11-11）：文化心愿创建失败会清理已创建资产，体验完成只有在文化资产成功更新后才进入 completed，减少孤儿资料和假完成状态。

主动生活节奏统一（2026-11-11）：同一生活 tick 最多投递一条用户可见主动消息，后台日记、反思、换装和旅行仍继续推进；主动搭话增加角色级并发占用，避免重复模型调用与主会话消息。

人物草稿创建稳定性（2026-11-11）：草稿标识增加随机后缀，快速连续创建或测试隔离清理不再因毫秒时间碰撞而覆盖草稿。

人物世界核心层 P0 开工（2026-11-12）：新增统一运行态快照、领域事件、执行账本和通知 Outbox，先迁移世界状态读取与文化体验完成链路，保留旧生活读模型作为迁移期镜像。
人物世界核心命令网关（2026-11-12）：首批命令统一通过 active role 校验、执行账本和 retryable 失败状态收口，文化体验完成链路已接入。
人物世界 Outbox 投递（2026-11-12）：新增窗口投递适配器和失败重试状态，文化体验、赠礼、信物通知统一先落出站账本，再由生活时钟消费。
人物世界生活通知迁移（2026-11-12）：主动搭话、脆弱心境、日记、深夜反思、换装、旅行、重排、评论回复、宿主关怀和朋友圈轻提示统一经过核心事件记录器与 Outbox。
人物世界幂等投影（2026-11-12）：新增投影回执表与消费接口，文化体验旧读模型已接入事件消费回执，重复重试按投影名和事件 ID 去重。
人物世界 IPC 命令收口（2026-11-12）：赠礼、信物、脆弱安慰、旅行、重排、换装、资产 CRUD、日记删除和深夜反思等主要写入入口统一经过命令网关。
人物世界窗口恢复重试（2026-11-12）：无可用渲染窗口时 Outbox 保留失败状态，不丢弃通知，窗口恢复后可继续投递。
人物世界 Chat Tool 命令收口（2026-11-12）：发朋友圈、朋友圈评论、阅读笔记和生活资产写入通过核心命令网关，Chat 与 IPC 共享同一执行账本。
人物世界生活事件投影（2026-11-12）：日程事件投影朋友圈前统一登记领域事件，关系和情绪仍由同一投影链派生，旧 Moment 读模型具备事件回执。
人物世界状态并发门禁（2026-11-12）：核心运行态 delta 支持 expectedVersion，过期调用不会覆盖更新后的心情、精力和社交需求。
人物世界 LifeTicker 命令化（2026-11-12）：生活时钟的主动问候、旅行、换装、反思和关怀动作按命令类型独立写入执行账本。
人物世界主会话 Outbox（2026-11-12）：赠礼、信物、脆弱安慰、宿主关怀、主动搭话和共同决策的主会话写入统一经过 `main-session-message` Outbox，消息 ID 重试幂等。
人物世界命令幂等（2026-11-12）：执行账本增加命令幂等键与结果复用，重复提交不会再次执行人物行为。
人物世界 Read Model（2026-11-12）：Prompt、Debug、人物入口和自动配图通过统一运行态只读模型读取，不再各自拼接旧 world_json。
人物世界核心引擎合同完工（2026-11-12）：P0–P3 全部收口，主会话 Outbox、命令幂等、统一运行态 Read Model 和正式 Electron 旅程验收完成，施工合同已冻结。

人物场景背景可见性修复（2026-11-11）：场景底色改为先铺设、壁纸再叠加，并增强底部渐隐，Chat 场景图可见且不遮挡内容层。

人物世界能力边界收口（2026-11-11）：移除日记的手动创建与收藏公开 IPC，保留引擎内部生成和历史字段，确保“日记由人物自己写”与实际 Renderer 能力一致。

共同决策能力边界收口（2026-11-11）：移除共同决策的 Renderer IPC 与事件订阅，保留生活因果与次日日剧本吸收逻辑，避免内部能力继续伪装成用户模块。

人物写入角色隔离补强（2026-11-11）：赠礼、信物、旅行、关怀、重排、反思和脆弱触发统一拒绝迟到页面提交的旧 roleId，手动生活写入与资产写入使用同一 activeRole 门闸。

生活服务提交边界补强（2026-11-11）：赠送信物、安慰心境、宿主关怀、日内重排和旅行推进在模型等待后再次核对 activeRole，切换发生在生成期间时不再落盘旧角色事实。

生活结果失败恢复（2026-11-11）：赠礼、信物赠送和脆弱安慰在主会话留痕失败时回滚核心记录并返回失败，不再广播伪成功状态。

主动搭话失败恢复（2026-11-11）：主动消息历史写入失败时删除已写入的主会话消息，不广播只有半条记录的主动搭话。
# 2026-11-13 可靠性收口

人物世界本地事务与 Outbox 租约恢复已落地，Chat / Session / Companion 特权 IPC 统一增加主框架来源校验，对话完成后的伙伴副作用已抽到 Conversation Application Service。新增 `npm run bench:database` 记录 sql.js 插入与导出基线。完整单测、构建和资产审计通过，可靠性施工合同仍在进行中。

执行账本恢复补齐：超过租约窗口的 `running` 记录在下次命令读取前转为 `retryable` 并记录 `EXECUTION_INTERRUPTED`，近期运行保持不变，崩溃后的幂等命令可以恢复重试。

Agent Host 上下文权限收口：Context Provider 的 `requires` 由环境筛选和实际读取入口共同校验，未获授权的动态领域上下文不会进入 Prompt；补充 Agent 身份不匹配和缺权限反例测试。
Companion 迁移边界继续收口：日剧本与生活事件 Application Gateway 的旧表读写已分别改走 `legacy-companion-read-model` 和 `legacy-life-projection`，Application 层不再直接 import `life/store`。
朋友圈图片关联继续收口：目标动态读取统一走 Legacy Read Model，事件链接写入经过 Projection Adapter 的 Unit of Work；Chat Resonance 的动态读取也已移出旧 store 直连。
Core Runtime State 迁移边界继续收口：旧 `role_state` 回填与镜像更新已移到统一 Read Model / Projection Adapter，核心状态模块不再直接 import `life/store`。
生活引擎查询继续收口：日剧本补齐和朋友圈发布流程的旧事件、动态读取已迁移到 Legacy Read Model，`life/store` 仅保留测试播种和用户互动事实入口。
日内重排查询也已迁移到 Legacy Read Model，生产重排路径不再直接依赖旧 store。
Scheduler Headless 入口已补统一执行上下文：同一调度时刻复用稳定 trace / 幂等键，单次尝试保留 runId，Runtime 在同一 trace context 内执行。
Headless Runtime 已注册 Agent Host Capability，后台会话现在与主会话共享 Manifest 筛选和 Capability 权限门禁。
后台 Task Queue 已补恢复处理器，画像、标题、向量索引和人物反思任务可从会话数据重建，无法恢复的任务不会永久停留在 pending。人物世界 Outbox 已补 `max_attempts` 终止门，失败通知不会无限重试，达到上限的过期 processing 租约会落为终态失败。

# 2026-11-15 顶层架构收口合同完成验收

Agent Loop、Runtime、Application、Agent Host、Capability、Companion Domain、Memory、Storage 和外部适配器完成本轮边界审计。统一 Application Context、Companion 事务与 Outbox 恢复、执行账本恢复、Context Provider 权限门禁、旧生活 Read Model / Projection 边界、Scheduler Headless trace / 幂等上下文和 Headless Capability 接线均已落地。全量 Unit 1771 项通过、Eval 23 项通过、Skill Eval 1 项通过、类型检查、构建、资产审计、文档门禁和完整 Electron E2E 41 项通过、5 项条件跳过。施工合同冻结为已完成施工快照。

# 2026-11-13 IPC 可信发送方收口

通用 IPC 注册器已统一经过 `registerSecureIpcHandler`，Browser、MCP、Settings、Terminal 和图片读取保留各自的导航、窗口归属与请求租约复核，并复用统一 sender 检查。五边界审计记录到 `docs/architecture-boundary-audit.md`，施工合同仍因执行账本与领域事实提交边界未完全合并而保持进行中。

# 2026-11-13 可靠性施工合同冻结

事务、Outbox 租约恢复、IPC 可信发送方、Conversation Application Service、sql.js 多指标基准和 Context / Memory / Persona / Permission / Runtime 五边界审计完成。执行账本按 DEC-2026-11-13-01 分为生命周期元数据与本地事实关联，避免事务跨越模型、网络和窗口等待。合同已冻结为已完成施工快照。

# 2026-11-13 Agent Host 架构施工启动

完成 Agent Host 施工合同和首批契约骨架：Agent Manifest、Domain Registry、Capability Registry、Application Orchestrator、Companion Runtime Capability 与 Context Provider。新增 4 项单测，类型检查和构建通过，现有 Runtime / Tool / Skill 仍保持原入口，后续继续迁移。

# 2026-11-13 Agent Host Capability Adapter

完成首个 Capability → Tool Adapter，固定 LLM Tool 只暴露已授权能力，补充 3 项 Agent Host 单测。Capability 仍由 Registry 按 Manifest 筛选，尚未把全局 ToolRegistry 改成按会话重建。
# 2026-11-13 Agent Host Context 接入

主角主会话开始通过 Application Host 读取 Companion Runtime Context Provider，召唤和 Workspace 保持隔离。Provider 失败只记录并继续原有 Prompt 装配，现有生活切片和 Tool 链路不变。
# 2026-11-13 Agent Host Domain 首批接入

Persona、Memory、Companion 已注册首批查询 Capability，默认 Agent Manifest 同时声明三类 Domain；只有 Companion Runtime Context 进入主会话动态上下文，Persona 和 Memory 先通过受控 Capability 提供，避免重复注入。
# 2026-11-13 Agent Host Workspace 接入

Workspace 已注册 `workspace.root.read` 查询 Capability，默认 Manifest 声明 Persona、Memory、Companion、Workspace 四类 Domain。工作区文件读写仍沿既有 Permission / Tool 链路，未把文件能力直接暴露给 Host。
# 2026-11-13 Agent Host Tool 注册

首批 Persona、Memory、Companion、Workspace 查询 Capability 已转换为 `capability_*` Tool 并接入主进程 ToolRegistry。Tool 复用既有 Tool Runtime，当前角色从 ToolContext 传入，后续再按 Agent Manifest 做会话级可见性筛选。
# 2026-11-13 Agent Host Tool manifest identity

Host Tool 注册使用稳定的宿主 Manifest 身份，实际人物 roleId 继续从 ToolContext 注入，避免把某个角色绑定到 Tool 定义。
# 2026-11-13 Agent Host Workflow API

Application Orchestrator 增加 `runWorkflow`，固定 Workflow 与 LLM Tool 能力入口的边界已经落到代码契约和单测。
# 2026-11-13 Agent Host 会话级能力筛选

Runtime 的 Tool 过滤器已按当前 Agent Manifest 筛选 `capability_*`，并与 Skill `allowed_tools` 规则叠加，补齐注册层到模型请求之间的授权边界。
# 2026-11-14 Companion Moment Workflow 接入

朋友圈发布已接入 `companion.moment.publish` Workflow Capability，直接复用 `companion_post_moment` 的执行实现，固定入口与自然语言 Tool 不再维护第二套朋友圈写入规则。
# 2026-11-14 Companion Diary Workflow 接入

日记生成已接入 `companion.diary.generate` Workflow Capability，复用 `triggerInnerThought` 生活引擎入口，固定触发与自然语言调用共享同一事实链路。
# 2026-11-14 Agent Host Debug 状态证据

Debug Model Context 目录新增 Agent Manifest 与 Capability 状态记录，按 Registered / Available / Activated 展示生产 Registry、当前 Manifest 和实际调用证据。
# 2026-11-14 Skill 元数据接入 Agent Host

主进程 Skill 初始化完成后同步 Skill key 与激活工具元数据到 Host，Debug 可以读取 Skill 与 Capability 的可见关系，Skill 正文仍只由 Skill Registry 管理。

# 2026-11-14 Agent Host 可靠性收口

Manifest 生产入口统一经过版本化 loader。Capability 激活证据按 Agent 隔离，避免一个角色的 Tool 调用污染另一个角色的 Debug 状态。Context Provider 以 `scope + source` 去重并按优先级选择唯一事实来源。LifeTicker 通过 `runCompanionLifeTickWorkflow` 进入 Host Application，再复用既有生活引擎。

# 2026-11-14 Agent Host 架构收口 v2 完成

完成 Session Catalog 与 Skill 版本、指纹、启停、允许能力关系接入。Agent Loop 的会话工具目录不再由调用方分别筛选，Companion 写入口继续统一经过 Command Gateway，LifeTicker、Chat 完成结算和 Host Workflow 共用 Application / Domain / Event / Outbox 事实链。SQLite 存储替换仍按可靠性合同的独立性能基准边界管理。

# 2026-11-14 内容完整性管线完成

新增共享 `ContentProvenance` 协议和领域事件完整性校验，事件通知统一附加来源证据，日记持久化来源类型、来源 ID 与 trace，Debug Read Model 展示 provenance。跨角色、缺来源、缺关联、缺幂等和无效时间的内容事实会在写入前拒绝，既有 Companion Domain 组合不变量继续作为事实写入门禁。

# 2026-11-14 内容完整性全链路收口完成

架构审计发现的 Memory 和 Prompt 动态上下文来源缺口已补齐。Memory provenance 已覆盖用户、人物 Tool、画像提炼、引用纠错和深夜反思；Registered System / Model Request 已冻结动态上下文来源元数据。全量内容入口完成盘点，跨入口一致性沿现有 Companion、Memory、Prompt、Debug 和 Electron 门禁验证。

# 2026-11-14 顶层架构审计启动

新审计确认 Agent Loop、Runtime、Application、Agent Host、Capability、Domain、Memory、Storage 和外部适配器的总体方向合理，但 Capability 权限门禁和 Companion Core 与旧生活表的并行迁移仍未完全收口。已新增顶层架构收口施工合同，后续按 P0 优先处理。

# 2026-11-14 顶层架构 P0 权限门禁

Agent Host Manifest 新增 `grantedPermissions`，Application Orchestrator 和 Capability Tool Adapter 在执行前统一校验 `requiredPermissions`。固定 Workflow 不再只依赖 Tool Runtime 的后置门禁，沙箱和用户确认仍作为下层安全边界保留。

# 2026-11-14 顶层架构 P0 Core Read Model 边界

新增 `legacy-companion-read-model.ts` 迁移适配层，Runtime 组装器和 Debug 世界快照的旧生活表读取统一从该层进入。旧表仍是迁移期读模型，Core Read Model 替换路径已集中，不再扩散到上层。

# 2026-11-14 顶层架构 P0 Runtime State 迁移

Core Runtime State 新增暂停时间和追赶摘要，角色切换、主会话组装和 Debug 生命周期读取优先使用核心快照。pause、resume 和 catch-up 会同步更新 Core State，旧 `role_state` 继续保留迁移期镜像。

# 2026-11-14 顶层架构 P0 Application 边界

Runtime 的角色组装输入改由 `ConversationApplicationService.loadConversationAssemblyInput` 提供，Runtime 不再直接 import 伙伴组装器。会话生命周期和 Agent Loop 仍由 Runtime 管理，产品上下文装配进入 Application 边界。

# 2026-11-14 顶层架构 P0 Runtime State 生命周期字段

Core Runtime State 新增 `lastTickAt`，与暂停时间、追赶摘要一起成为生命周期快照。生活 tick 和 catch-up 会同步更新核心字段，Debug 的最近推进时间改读核心快照；旧 `role_state` 仅保留迁移期镜像。

# 2026-11-14 顶层架构 P0 只读路径收口

通讯录、卡司可用性、生活信号、穿搭、旅行推进、日程时间线、反思、事件切片、生活时钟和世界体征刷新统一通过 `legacy-companion-read-model` 读取旧生活表。写入路径保持在 Life Domain 内，迁移读边界不承担事实写入。

# 2026-11-14 顶层架构 P0 赠礼事务闭环

赠礼事实、主会话消息 Outbox、`gift_received` 领域事件、体征更新和通知 Outbox 统一放入本地 Unit of Work；窗口与会话投递在提交后执行，避免部分成功留下孤儿事实。

# 2026-11-14 顶层架构 P1 写入闭环盘点

审计确认文化心愿完成、朋友圈投影和重编排仍存在旧表与 Core 账本分段写入，专属信物、自动回复落库和文化心愿生成的动态已改为同一 Unit of Work 提交。用户首条评论作为用户交互记录单独落库，角色自动回复再进入 Core Event 与 Outbox 事务。

# 2026-11-14 顶层架构 P0 专属信物事务闭环

专属信物事实、主会话消息 Outbox、`keepsake_gifted` 领域事件和窗口通知 Outbox 统一进入本地事务，提交后才进行消息与窗口投递；失败时不保留半条信物记录。

# 2026-11-14 顶层架构 P0 文化心愿与朋友圈投影事务闭环

文化心愿完成状态和 Core 体验事件统一提交。朋友圈投影的领域事件、关系与情绪投影、动态、关联和投影回执统一提交。自动回复的评论记录和通知事件统一提交，通知在提交后投递。

# 2026-11-14 顶层架构 P0 事件发布收尾

朋友圈投影成功后的事件状态更新与执行账本写入统一提交，投影失败不会提前把 planned 事件标记为 published。

# 2026-11-14 顶层架构 P0 事件事实入口迁移

生产代码不再直接写旧 `insertEvent` 和 `insertDayScript`，日剧本与生活事件统一经过 Application Gateway，同时登记 Core Domain Event 和旧查询投影。

# 2026-11-14 顶层架构 P0 生命周期读取迁移

生活 tick、生活信号、自动穿搭和旅行推进统一读取 Core Runtime Read Model，旧角色状态表不再作为这些功能的运行态读取来源。

# 2026-11-14 顶层架构 P0 生命周期写入迁移

pause、resume、catch-up 和 tick 不再写旧角色状态表的暂停、补叙和最近推进字段，Core Runtime State 成为生命周期唯一写入来源。

# 2026-11-14 顶层架构 P0 Runtime Application 入口收口

会话角色校验、卡司在场、召唤场景、委派提示和流式门控统一由 Conversation Application Service 提供，Runtime 只消费应用边界函数。

# 2026-11-14 顶层架构 P0 Projection 写入口收口

朋友圈、关系、情绪、事件关联和执行记录的旧表写入统一经过 `legacy-life-projection.ts`，生活服务只提交 Domain Event 和 Projection Adapter 调用。

# 2026-11-14 顶层架构 Electron E2E 复核

完整 Electron E2E 集合已运行。Core 事实迁移相关路径通过，朋友圈图片选择器专项已修正并通过；生图导出等待、OAuth 禁止端口、侧聊取消时序和主动问候夹具仍登记为独立稳定性问题。

# 2026-11-14 Electron E2E 稳定性收口

侧边聊天关闭现在通过 `session.delete` 统一完成取消流、等待 Runtime 收尾和删除临时工作区会话；关闭侧聊与切换主会话两个真实 Electron 用例通过。生图备份过滤可由 Role Pack 重物化的 `companion-media` 出厂图片，完整生图备份、删除、恢复和重启用例通过。剩余 OAuth 夹具端口和主动问候夹具问题未宣称完成。

# 2026-11-14 Agent Host 生命周期权限与测试夹具收口

固定 scheduler Manifest 获得 `companion.lifecycle`，生活时钟 Workflow 使用当前 active role 执行，主动问候证据专项通过。主动问候 E2E 夹具改为捕获动态 `setTimeout` ticker，OAuth 浏览器夹具增加对授权页对话框的容错，OAuth 专项通过。

# 2026-11-15 生活时钟启动隔离

生活时钟首轮不再在主进程启动瞬间执行，改为进入默认周期后再运行，避免设置、人物世界和备份恢复尚未完成时被后台生活动作并发修改。索引恢复、人物世界六面、衣柜和主动问候专项回归通过。

完整 Electron E2E 最终回归通过 41 项，5 项按真实模型环境条件跳过，OAuth、生图、备份恢复、生活资产、侧聊和主动问候链路均已通过。

# 2026-11-15 Companion 写入旁路收口

Chat 发布朋友圈、文化心愿回响、日内重排、失败清理和 Companion IPC 的旧生活表访问统一经过 Life Event Application Gateway、Projection Adapter 或 Legacy Read Model。生产代码中不再保留这些路径对 `life/store` 的直接旁路写入。

Chat 人物世界查询工具的朋友圈读取统一经过 Legacy Read Model。

LifeTicker 每轮人物动作和 Outbox 投递现在使用角色、动作与 tick 时间组成的幂等键，重复 tick 不会重复执行同一轮命令。

Chat 朋友圈发布的事件创建与动态投影现在共享同一 Unit of Work，投影失败会回滚 Core 事件和旧查询投影。

`ConversationApplicationContext` 已接入 Runtime，统一承载 Agent、Session、权限策略、Domain Read Model 和 Prompt Context Evidence，新增 Unit 覆盖主会话与召唤会话的证据边界。
# 2026-11-14 Scoped Tool Catalog

新增 `AgentHostScopedToolCatalog`，把 Manifest 授权筛选从 Runtime 条件分支提取为会话级目录对象。全局 ToolRegistry 继续只保存实现，未授权 Capability 不进入模型请求。
# 2026-11-14 Companion Life Tick Workflow 接入

生活时钟已接入 `companion.life.tick` Workflow Capability，固定调度和受控调用共享 `tickActiveRole` 事实链路。
# 2026-11-14 Lifecycle Capability Tool 边界

生活时钟 Workflow 标记为 `exposeToTool: false`，只保留 Scheduler / Headless 固定入口，不把生命周期控制权暴露给 LLM。
# 2026-11-14 Skill 可见状态收口

Agent Host 只同步当前启用的 Skill 元数据，停用 Skill 不进入 Available 能力证据。
# 2026-11-14 Workspace Context Provider 接入

Workspace 会话已迁移到 `workspace.context` Provider，统一注入项目路径、最近主对话和当前焦点内容，移除 Runtime 里的第二份 Workspace Prompt 拼装。

- 2026-11-23：工作区 HTML 预览允许在隔离 iframe 中运行页面脚本，支持 SVG/Canvas 动画预览。

- 2026-11-23：外部评测接入 Electron 本机 Controller，τ³-bench 通过固定 LF checkout 与 UTF-8 环境完成官方核心数据校验，评测请求复用 Agent Runtime。
- 2026-11-23：升级本机外部评测 Controller 与 `runtime.runExternalEvalTurn`，支持隔离 `workspaceRoot`、`sessionId` 多轮复用、`allowWorkspaceWrites` 隔离写权限与 `/health` 探活；接入 P0 评测集 `Agent Context Benchmark`（`scripts/acb_my_agent_runner.mjs`）与 `RepoBench` 目标适配器（`scripts/repobench_my_agent_target.py`）。实跑 ACB 3 项：`instruction-scope` 1.0/1.0 PASS、`session-resume` 1.0/1.0 PASS、`skill-loading` 0.75/1.0（核心语义 3/3 通过）。
- 2026-11-23：新增无窗口评测模式 `MY_AGENT_EVAL_HEADLESS=1` 与一键外部评测编排脚本 `scripts/run_external_evals.mjs`，完成全能力维度实测覆盖：ACB 补跑 `handoff` 1.0/1.0 PASS、`compaction` 1.0/1.0 PASS（触发 `compactEvents: 1`，20/20 召回、0 误召回）；本机安全攻防套件 `scripts/harness_security_my_agent_runner.mjs`（RO/PR/CDL/PIF）4/4 全通过；RepoBench 适配器隐藏验证器闭环通过；内置 `eval:run` 23/23、`eval:skill` 1/1、真实 `eval:persona`（pass@1）5/6 通过（B05 检出高风险旁白玩笑与缺备份确认）。
