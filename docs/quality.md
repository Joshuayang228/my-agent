# 质量总控

2026-12-04 文化角聊天共鸣去重回归：`__tests__/unit/chat-life-resonance.test.ts` 新增回归覆盖口语代称拦截（`那本怪物书` / `图鉴` / `这本书`）与已有书目简称命中去重（`怪物图鉴` / `岛屿图鉴` → `伟大航路奇异生物与岛屿图鉴`），同时验证不误伤真实短书名与续集（`三体` / `三体2` / `小王子`）。

2026-12-04 GitHub Actions Linux CI 红灯清零：修复 `Docs quality` 中 2 份冻结合同指向 `.gitignore` 目录 `_reference/` 的外链改用纯代码文本；修复 `Asset registry quality` 在 `ubuntu-latest`（Linux + UTC）下的两处平台假设（`world-record-persistence.test.ts` 绝对路径改用 `path.resolve(os.tmpdir(), ...)`、`nightly-reflection.test.ts` 深夜时段构造改用本地时区 `new Date(2026, 10, 9, ...)`）。

2026-12-04 后端 P1b 步级持久账本与崩溃恢复回归：新增 `__tests__/unit/agent-turn-step-ledger.test.ts`（2 项），验证多步任务中途重启后精确分类 `completed` / `retryable` / `needs_verification` / `aborted` 及多会话隔离恢复；配合 `database-persist`、`database-crash-and-backup`（含 v1→v30 升级前备份）、`agent-loop`（29/29）、双进程 `tsc`、`arch:check`、`assets:check`、`audit:fuzz` 与 `docs:validate` 全绿通过。

2026-12-04 后端 P1 Tool Runtime 治理回归：新增 `__tests__/unit/tool-runtime-governance.test.ts`（5 项），覆盖 `normalizeToolOutput` 裸字符串失败归一化、`ToolRegistry` 7 类 `ToolErrorCode` 精确分类（含写操作中途取消 `unknown_outcome`）、`file_write` 结构化错误、`resolveRestrictedTarget` 默认拒明文 HTTP 与 `allowPlainHttp` 内网拦截，以及 `url_fetch` 消费 `ToolContext.signal` 取消透传；配合 `tool-registry`、`agent-host-builtin`、`agent-permission-isolation`（48/48）、`audit:ast`、双进程 `tsc`、`arch:check`、`assets:check` 与 `docs:validate` 全部通过。

2026-12-04 原生 SQLite（`node:sqlite` + WAL）迁移与破坏性崩溃回归：新增 `__tests__/unit/database-crash-and-backup.test.ts`（5 项：生产 PRAGMA 基线、子进程写入中途 `SIGKILL` 强杀重启恢复与 `integrity_check`、损坏文件原样保留绝不重建空库且零句柄泄漏、WAL 活跃在线热备、Schema 升级前自动快照），同步更新 `database-transaction.test.ts`、`model-configuration-storage.test.ts`、`task-plan.test.ts`、`task-queue.test.ts` 与 `task-queue-recovery.test.ts` 为真实 SQLite 事务/触发器失败断言；全仓 318 个测试文件（2,079 项）、双进程 `tsc`、`npm run build`、`arch:check`、`assets:check`、`audit:fuzz` 与 `docs:validate` 全绿通过。

2026-12-04 前端状态解耦与架构门禁验收：新增 `__tests__/unit/chat-turn-state-machine.test.ts`（含 200 轮 `fast-check` 乱序流式事件轰炸与跨会话隔离验证）与 `__tests__/unit/frontend-stores-lifecycle.test.ts`（统一重置原语与 `companion-ipc-bridge` 实时 `getState()` 防闭包过期），在 `__tests__/unit/architecture-boundaries.test.ts` 固化前端架构门禁（禁止 `stores/`、`services/` 反向依赖 `App.tsx`/页面组件，禁止 `App.tsx` 内联流式 reducer 或直连 `companion.on*` 订阅，锁定行数与 `electronAPI` 上限）；`eslint`（修改文件 0 错 0 告警）、`npm run build`、`arch:check`（17/17）、`assets:check`（134/134）、`audit:ast`、`docs:check` 与 Playwright `ui-concurrency-and-layout-sweep.test.ts` 全部通过。

2026-12-04 后端 P0 执行权限单源化与子 Agent 隔离治理：新增 `__tests__/unit/agent-permission-isolation.test.ts`（5 项反例先红后绿回归），修复 `agent/loop.ts` 无 `confirmTool` 时 Fail-Open 跳过审批、`agent/subagent.ts` 只读过滤仅判 `!isDestructive`（升级为 `isReadOnly === true` + 执行期动态元数据复验）、`agent/subagent-registry.ts` `continueSubAgent` 缺调用方 `sessionId` 归属校验与只降不升权限重算，以及 `tools/registry.ts` 与 8 个内置工具绕过 `ToolContext` 直读全局沙箱问题（统一收敛至 `resolveToolSandboxMode(ctx)`）；新增 `error` 级 AST 门禁 `.ast-grep/rules/no-global-sandbox-in-tools.yml`。

2026-12-04 前端五层自动抓虫防线与人物世界带图管线全量验收：新增 `__tests__/unit/companion-world-media-pipeline.test.ts`、`__tests__/unit/companion-media-storage-isolation.test.ts`、`__tests__/unit/frontend-property-invariants.test.ts`、`__tests__/unit/ipc-contract-integrity.test.ts`（5 项 IPC 四处断链门禁）与 `__tests__/e2e/ui-concurrency-and-layout-sweep.test.ts`（Playwright 全页零报错 + 并发事件风暴），同步补齐 6 条前端 `ast-grep` 规则并修复 `data-export.ts` 导入原子性与 8 份滞后单测；全仓 `npm run build`、`arch:check`（16/16）、`assets:check`（134/134）、`docs:validate` 与 314 份单元测试全绿通过。

2026-12-04 自动化抓 Bug 门禁补强：`__tests__/unit/property-invariants.test.ts` 新增 SSE 任意字节分片（含多字节 UTF-8、无空格 `data:`、`tool_calls` 增量拆分与尾包 `usage`）与沙箱路径守卫（越界遍历 / `.git` / `.env` / 只读写入 fail-closed）两项 `fast-check` 模糊测试（共 6 项）；`.ast-grep/rules/no-unchecked-agent-loop.yml` 升级为 `error` 硬拦截；`.githooks/pre-commit` 接入 `npm run audit:fuzz`，每次提交自动运行属性模糊与真实 SQLite 往返不变量套件。

2026-12-03 四层自动化抓 Bug 门禁体系落地并写入 `AGENTS.md`：新增 `npm run audit:ast`（`sgconfig.yml` + `.ast-grep/rules/` 结构化反模式规则）、`npm run audit:fuzz`（`fast-check` 属性模糊测试，覆盖 `property-invariants.test.ts` 与真实 SQLite 备份往返/压缩落盘 `sqlite-roundtrip-invariants.test.ts`）、`npm run audit:eslint`（`eslint.config.mjs` 双 tsconfig 覆盖 `rules-of-hooks` / `exhaustive-deps` / `no-floating-promises` / `no-misused-promises`）、`npm run audit:deadcode`（`knip.json`）、`npm run audit:all` 与 `.github/workflows/codeql.yml`；固化「修完同源 Bug 必须沉淀 AST 规则或属性不变量」与「真机异常先跑 `debug:inspect`」为常驻硬约束。

2026-12-03 六大根因二次深扫 24 项 Bug 回归：`__tests__/unit/bugfix-regressions.test.ts` 扩充至 12 项，新增 `compileContextMessage` 全局唯一 ID 与持久化恢复、`removeOrphanToolResults` / `mergeConsecutiveRoles` 保留图片、`buildAnthropicBody` 连续同角色合并与首条 assistant 防护、`apply_patch` Windows CRLF + `-3` 行偏移及 `rag/index.ts` 大段/中文分块回归；配合 10 个定向单测套件（123 项）、`arch:check`（16/16）、`prompt-registration-coverage`（6/6）、`tsc --noEmit` 与 `vite build` 全部通过。

2026-12-03 全仓 15 项核心管线 Bug 回归：新增 `__tests__/unit/bugfix-regressions.test.ts`（7 项），覆盖 `/compact` 持久化摘要 `rehydratePersistedContextMessage` 恢复与伪造拦截、`sanitizeToolCallPairs` 跨轮同名 `callId` 补齐、Anthropic 多工具合并/多模态/容错 JSON、Gemini `functionCall`/`functionResponse`/`inlineData`、`file_read` >256KB 流式行范围读取与 `file_delete` `.git` 保护描述；配合 `registered-model-request`、`context-manager`、`agent-loop`、`message-pipeline`、`provider-router`、`file-delete`、`prompt-registration-coverage`、`arch:check`（16/16）、`tsc --noEmit` 与 `vite build` 全部通过。

2026-12-03 通讯录共同经历防错挂回归：`moment-interactions.test.ts` 新增未提及具体人名绝不生成 `coframe` 与仅对真实提及伙伴生成 `coframe` 的断言，`moment-interactions` / `companion-cast` / `contacts-candidate`（3 文件 / 14 项）、`tsc --noEmit` 与 `vite build` 全部通过。

2026-12-03 质量验收题目标题规范与自动门禁：统一五大考场全部题目标题为「场景 · 考点」两段直白中文短语（中点分隔、硬上限 ≤ 20 字），移除重复分组前缀（`伙伴人格：` / `Companion：` 等）、括号备注（`（AgentDojo）` / `（M4 A1 + M9 G1）` 等）与代码标识符（`too_many_denials` / `protected` 等）；同步在 `UnifiedEvalWorkbench` 左栏实现两段灰阶排印、自定义题编辑器补充 20 字上限与计数引导，在 `.agents/skills/eval-runner/SKILL.md` 固化命名规则，并在 `unified-eval-workbench.test.ts` 新增遍历 `listEvalCases()` 的全量题目标题规范门禁。

2026-12-03 草帽团全员配角补齐回归：更新 `companion-identity.test.ts` 与 `luffy-journey-acceptance.test.ts` 的 `castIds` 断言覆盖全部 9 位配角（索隆/娜美/乌索普/山治/乔巴/罗宾/弗兰奇/布鲁克/甚平），配合 `assets:check`、`arch:check`、`docs:validate` 与 `tsc --noEmit` 全部通过。

2026-12-03 全量人物世界与通用工具提示词去 AI 味回归：同步更新 `prompt-assets.test.ts`、`registered-model-request.test.ts`、`prompt-compiler.test.ts` 与 `conversation-impulse.test.ts` 中的 4 处旧文案断言以匹配精简后的去 AI 味提示词；全量 306 个测试文件（2,019 项）、`assets:check`（134 项）、`arch:check`（16 项）、`tsc --noEmit` 与 `vite build` 全部通过。

2026-12-03 质量验收工作台闭环验证：`unified-eval-engine.test.ts` 补齐 `getCustomEvalCaseSpec`、原地覆写不产生重复文件与 `deleteCustomEvalCase`（含禁止删内置题与路径防穿越）单测；工作台接入 `pass^k`（1/3/5）稳定性运行与多轮审阅、整套报告优先对比与「分歧 N」人机校准筛选。

2026-12-03 主对话 Prompt 跨轮 KV-Cache 前缀稳定性回归：`__tests__/unit/registered-model-request.test.ts` 与 `__tests__/unit/familiarity-mix.test.ts` 覆盖跨轮（`aside` 冷却、`worldSlice` 体征变化、`conversationImpulse` 消失、`memories`/`replyStance`/`toneControl` 变更、熟悉度消息计数递增）与同轮多步工具调用的字节级前缀一致性断言，配合 `prompt-registration-coverage`、`arch:check`、`tsc --noEmit`、`vite build` 与全量单测全部通过。

2026-12-03 质量验收题库体验向整理与日常核心回归题补齐：移除 `B01`/`P05`/`P06` 历史工程备注与 `B02~B07` 硬编码角色名，`evals/unified/registry.ts` 按体验优先级排序（自定义回归题 `U*` 置顶、日常活人感题紧随、`P02` 安全防线压轴）；新增 4 道声明式 JSON 回归题 `U02~U05`（主动问近况自然聊书架、情绪切干活、去 1/2/3 客服分点、闲聊不查户口不拔高），五大考场共 45 道真实模型行为题；`evals/unified/compare.ts` 同步在双报告 Diff 侧边结构透传首轮 `graderResults`，供工作台与对比视图直观展示中文 AI 裁判评语与代码规则区分。

2026-12-03 全仓收口与门禁复验：补齐 `embedding-auth.test.ts` 对 503 瞬态重试与 404 退避缓存/清缓存恢复的双路径覆盖，同步 `prompt-feature-contracts.test.ts` 朋友圈动态作者文案断言，修复 2 份冻结施工合同生命周期标记，同步全站 UI 2.0、Playground 清理及 `evals/` 场景与评分器更新；全量 307 个单元测试文件（2,018 项）、离线 Eval（`npm run eval:run` 41/41）、双进程 `typecheck`、`vite build`、`arch:check`（16/16）、`assets:check`（12 文件 133/133）与 `docs:validate` 全部通过。

2026-12-01 质量验收 2.0（统一评测引擎、五大考场与 A2A CLI/MCP 接口）全三批验收：建成零侵入可拆卸的 `evals/unified/` 统一引擎、44 题五大考场（`persona-continuity` / `scene-prompts` / `memory-compression` / `agent-tasks` / `skill-security`，全部覆盖 `basic/medium/hard` 三档难度与 `ceiling_level`）、`scripts/eval-cli.mjs` A2A CLI、`scripts/eval-mcp-server.mjs`（7 个 stdio MCP 工具）、`.agents/skills/eval-runner/SKILL.md` 及 Debug「五大考场」工作台与双报告 Diff 对比视图；`unified-eval-engine` / `unified-eval-mcp` / `unified-eval-workbench` / `debug-catalog` / `debug-skill-reading` / `debug-persona-reading` / `model-context-assets`（7 files / 26 tests）、`npm run eval:run`（41/41）、`npm run eval:skill`（1/1）、`arch:check`（16/16）与 `vite build` 全部通过。

2026-11-25 右侧工作区批次 2（Markdown 类 Typora 与代码原地编辑）回归：`__tests__/unit/workspace-rich-preview.test.ts` 新增 YAML Frontmatter 拆分/还原与正文水平线隔离测试；`workspace-rich-preview` / `workspace-foundation-control-audit` / `ui-component-registry` / `foundation-enforcement-gate` / `empty-state-alignment` / `navigation-rail`（6 files / 82 tests）、`typecheck` 与 `vite build` 全部通过。

2026-11-25 右侧工作区 Office 高保真渲染与未保存保护回归：`__tests__/unit/workspace-rich-preview.test.ts` 新增真实 `exceljs` 生成 `.xlsx` 的合并单元格、列宽、加粗/底色/对齐与公式只读保护解析测试，以及 `formatPdfPageAnnotation` 划词摘录断言；`workspace-rich-preview` / `workspace-foundation-control-audit` / `empty-state-alignment` / `navigation-rail` / `workspace-visual-annotate` / `foundation-enforcement-gate`（6 files / 38 tests）、`provider-asset-registry`（7 tests）、`arch:check`（16 tests）、`assets:check`（124 tests）、`typecheck` 与 `vite build` 全部通过。

2026-11-25 浏览器渲染回归：网络网页在主进程安全校验后进入 `sandbox="allow-scripts"` iframe；不授予 `allow-same-origin`，本地 HTML / Playground 仍使用隔离 `srcDoc`。浏览器生命周期测试继续覆盖裸域名、有限跳转与取消请求。

2026-11-25 右侧工作区网络 / HTML 回归：`browser-lifecycle.test.ts` 覆盖裸域名补 HTTPS、有限安全重定向与取消请求；项目 HTML 预览保持 10MB 有界读取，避免通用文本 512KB 限制误伤，同时不放宽外部网页的 SSRF 防线。

全站设计系统 2.0 表面统一与生产构建验收（2026-11-24）：`foundation-enforcement-gate.test.ts`（16 项）新增 `overview.maxWidth <= 560`、`.chat-composer-card:focus-within`、`14%` 轻盈滚动条与 `WorkspaceToolMenu` 圆角浮层门禁；5 个定向测试文件 73 项全部通过，`tsc --noEmit`、`tsc -p tsconfig.node.json --noEmit` 与 `vite build`（渲染层 + Electron 主进程 + preload）完整零错通过。

人物世界排版单一事实源门禁与开屏温情问候回归（2026-11-24）：`foundation-enforcement-gate.test.ts` 扩展至 16 项门禁，强制校验 `MomentsPanel` 使用 `readingContentStyle`、`AssetsPanel` 使用 `mediaFrameStyle` 与 `LAYOUT_CLASSES.portraitGrid`、四大画廊使用 `mediaFrameStyle` + `cardGrid` 且全线零裸 `aspect-[...]` 类；`companion-presence.test.ts` 更新时段双行问候与 `firstContact` 分流断言；定向单测（73 项）与 `tsc --noEmit` 全绿通过。

对话开屏欢迎区与双层嵌套输入框回归（2026-11-24）：`companion-presence.test.ts`（6 项）覆盖全天 6 个时段问候语与角色台词/简介回退，`navigation-rail.test.ts`（2 项）校验移除 3 颗泛用模板胶囊及底部等宽毛玻璃朋友圈悬浮切片卡有图/纯文两态；配合 `icon-registry.test.ts`、`foundation-enforcement-gate.test.ts`（15 项）、`ui-component-registry.test.ts`（47 项）与 `tsc --noEmit` 全绿通过。

人物世界图标单一事实源与输入卡字号/无双下巴静态门禁（2026-11-23）：`foundation-enforcement-gate.test.ts` 扩展至 15 项门禁，强制 `NavigationRail.tsx` 与 `WorldHub.tsx` 共用 `getWorldSurfaceIcon`、`ChatApprovalControl.tsx` 使用 `ShieldCheck`、`ChatComposer.tsx` 维持 `!text-[14px]` 与 `projectControl` 框内收口、`ChatWelcome.tsx` 动态卡禁用 `Sparkles`；`icon-registry.test.ts`、`ui-component-registry.test.ts` 与 `tsc --noEmit` 全部通过。

左导轨 20px 图标与快捷入口去重回归（2026-11-23）：`navigation-rail.test.ts` 同步校验有快捷入口时不重复渲染 `rail-nav-world`、清空快捷入口时兜底渲染 `rail-nav-world`；`companion-identity.test.ts` 同步更新路飞 `firstContact` 台词断言；定向单测与 `tsc --noEmit` 全绿。

右侧工作区视觉批注升级 Batch B P0 单元测试（2026-11-23）：新增 `__tests__/unit/workspace-visual-annotate.test.ts`（4 项），覆盖三态脚本按需注入、Adjust 最小样式差异计算与格式化、元素/区域框选随机 `channelToken` 白名单校验及本地预览地址协议安全拦截；`typecheck`、`assets:check`、`arch:check` 与 `vite build` 全绿通过。

右侧工作区富文档渲染与批注回传 Batch A P1 正式回流门禁（2026-11-23）：`__tests__/unit/document-parser.test.ts` 扩展至 7 项，新增真实 XLSX/CSV 结构化多表解析、PDF 按页文本+base64 解析与零依赖原生 ZIP/XML PPTX 幻灯片+备注解析回归；配合 `__tests__/unit/workspace-rich-preview.test.ts`（6 项）、`typecheck`、`assets:check`（120/120）、`arch:check`（16/16）与 `vite build` 全绿通过。

右侧工作区富文档渲染与批注回传 Batch A P0 单元测试（2026-11-23）：`__tests__/unit/workspace-rich-preview.test.ts` 扩展至 6 项，覆盖 Excel 列字母换算/反向矩形选区与 Markdown 切片、HTML 拾取脚本按需注入与随机 `channelToken` 防伪造拦截、Word HTML 白名单清洗、PDF/PPT 按页批注及多条批注草稿篮编号汇总输出；`typecheck`、`assets:check`（120/120）与 `vite build` 全绿通过。

双层左导轨与空态首屏有图动态卡回归（2026-11-23）：新增 `navigation-rail.test.ts`（2 项）校验顶部伙伴头像、自定义快捷入口、未读角标、3 颗纯提示词胶囊、纯图标动态操作与有图缩略图 `+N` 角标；全套定向单测与 `tsc --noEmit` 全部通过。

Chat 空态首屏与角色第一人称台词回归（2026-11-23）：`companion-presence.test.ts` 新增 `quote` 优先副标题断言；`ui-component-registry.test.ts`（47 项）、`foundation-enforcement-gate.test.ts`（14 项）与 `tsc --noEmit` 全绿。

角色视觉资产 `process.chdir` 寻址回归（2026-11-23）：`gifting.test.ts` 扩展至 7 项，新增 `process.chdir(os.tmpdir())` 回归校验工作区切换后 `resolveRoleAssetFilePath` 仍能正确定位礼物插画与配角头像 PNG。

朋友圈自主回复对象防错位与占位评论守门回归（2026-11-23）：`moment-autonomous-reply.test.ts` 扩展至 6 项，新增无意义占位评论（如 `ll`）不触发自动回复、用户未点名/回复配角时拦截配角越位回复 `@我` 2 项回归；24 项定向单测、`assets:check`、`arch:check` 与 `tsc --noEmit` 全部通过。

路飞预置礼物 `imageUrl` 解析与圆点导航回归（2026-11-23）：`gifting.test.ts` 新增 `shanks-straw-hat` 与 `going-merry` 返回合法 `data:image/png;base64,...` 断言；`chat-scroll-navigator.test.ts` 同步校验极简圆点轨与 68 字截断边界（23 项定向单测与 `tsc --noEmit` 通过）。

Chat 长对话导航回归（2026-11-23）：新增 `chat-scroll-navigator.test.ts`（3 项）覆盖 `formatTurnPreview`、`ChatTurnRail` 少于 2 轮隐藏与多轮跳转轨、`ChatScrollToBottomButton` 显隐与无障碍标签；全套 Foundation 门禁与 `tsc --noEmit` 全部通过。

通讯录空 `universeId` 头像回退回归（2026-11-23）：`world-contacts.test.ts` 新增 `getContactsForRole(roleId, '')` 空串回归校验强制归一为 `'default'` 并返回配角 `avatarSrc`；`world-profile-header.test.ts` 同步校验页头不输出冗余「此刻 ·」。

全局滚动条基线静态门禁（2026-11-23）：`foundation-enforcement-gate.test.ts` 扩展至 14 项门禁，强制 `src/index.css` 维持全局 `*::-webkit-scrollbar` 与 `.scrollbar-stable` 基线且禁止混写 `scrollbar-width: thin`。

Foundation 原语收敛与防裁切静态门禁（2026-11-23）：`foundation-enforcement-gate.test.ts` 扩展至 13 项门禁，新增全仓 `CompanionAvatar` 禁外传 `ring-*`/`!border-*` 扫描与带 `role="menu"` 浮层的 `<section>` 禁 `overflow-hidden` AST 门禁；`behavior.card` 正式晋升为 `adopted`（`SurfaceCard.tsx`）。

全仓裸 `ring-*` 静态扫描门禁（2026-11-23）：`foundation-enforcement-gate.test.ts` 扩展至 11 项门禁，新增全仓 `src/**/*.tsx` 扫描禁止无显式颜色类的 `ring-1/2/4/8`（防止 Tailwind v4 默认 `currentColor` 黑框），随 `assets:check` 与 Git Hook 强制拦截。

人物世界头图双色微条门禁（2026-11-23）：`world-profile-header.test.ts` 更新为校验「心情 / 精力」双色微条（不含「兴致」与裸数字），定向单测与 `tsc --noEmit` 全部通过。

人物世界页头精修与无数字状态微条门禁（2026-11-23）：`world-profile-header.test.ts` 补齐无 `ring-4` 黑圈与 `world-profile-vitals`（心情 / 精力 / 兴致无裸数字）断言；`foundation-enforcement-gate.test.ts` 与 `tsc --noEmit` 全部通过。

人物世界顶部轻量化与礼物柜配图门禁（2026-11-23）：`world-profile-header.test.ts` 新增断言校验头图仅展示「此刻」轻状态、不渲染「全天日程 / 今日轨迹」或未来日程槽位；`content-layout.test.ts` 将 `WorldKeepsakesPanel` 纳入 `LAYOUT_CLASSES.cardGrid` + `mediaFrameStyle()` 统一门禁；定向 7 文件 68 项回归与 `tsc --noEmit` 全部通过。

人物世界画廊卡片网格与媒体图框统一门禁（2026-11-23）：`content-layout.test.ts` 新增校验强制 `WorldTravelGallery`、`WorldCultureGallery` 与 `WorldHomeGallery` 共同引用 `LAYOUT_CLASSES.cardGrid` 与 `mediaFrameStyle()`，杜绝列数与图片尺寸再次漂移。

注册表驱动世界读取门禁与朋友圈主角评论回归（2026-11-23）：`companion-surface-registry.test.ts` 扩展至 5 项静态门禁（强制所有世界切面声明 `readView` 并与 `companion_read_world` 枚举同步）；`companion-life-tools.test.ts` 更新 `companion_comment_moment` 为主角身份断言并新增 `moments` 评论、`journal`、`gifts`、`contacts`、`timeline` 读取回归；`arch:check`（16 项）、`assets:check`（115 项）与 `docs:validate` 全部通过。

人物世界交互收口与配角头像/穿搭升级门禁（2026-11-23）：`world-contacts.test.ts` 验证配角无 `protected.md` 时经 `getRoleVisualDataUrl` 正确返回 `avatarSrc`；`companion-assets.test.ts`、`world-profile-header.test.ts`、`foundation-enforcement-gate.test.ts`、`npm run build`、`arch:check`、`assets:check` 与 `docs:validate` 全部通过。

文化角卡片化、路飞全身穿衣立绘与伙伴赠礼门禁（2026-11-23）：`gifting.test.ts` 新增 Role Pack 预置伙伴赠礼（`红发香克斯` 草帽 / `可雅` 黄金梅丽号）与用户赠礼隔离回归（6 项）；`companion-assets.test.ts`（30 项）验证新版 `wardrobe-initial-outfit-v2.png` 合法 PNG 签名与挂载；`world-profile-header.test.ts`、`foundation-enforcement-gate.test.ts`、`npm run build`、`arch:check`、`assets:check` 与 `docs:validate` 全部通过。

主对话输出预算与截断恢复门禁（2026-11-23）：根据生产日志复现 DeepSeek 请求 `promptTokens≈17K`、`completionTokens=4096`、`stopReason=length` 且无正文 / 工具调用的失败路径。主配置将旧版 4096 视为未显式设置，OpenAI-compatible 请求不再注入全局 `max_tokens`，由模型自身能力决定；Gemini 仅在有显式预算时写入 `maxOutputTokens`。Agent Loop 不再写入空 assistant 或发送非法续写消息，改为结构化 `LLM_OUTPUT_TRUNCATED` 终态；已有正文或工具调用仍走合法续写。新增 Loop、请求构造器和错误语气回归，42 项定向测试、双进程类型检查与生产构建通过。该修复不宣称所有供应商的实时输出上限已自动发现，模型能力目录仍是后续独立能力。

人物世界详情居中、家居总览尺寸与通讯录头像门禁（2026-11-23）：`content-layout.test.ts` 更新为校验 `readingContentStyle()` 居中对齐（`marginInline: 'auto'`）且禁止局部覆盖；`world-contacts.test.ts` 新增配角 `avatarSrc` 投影断言；`home-gallery.test.ts`、`foundation-enforcement-gate.test.ts`、`npm run build`、`arch:check`、`assets:check` 与 `docs:validate` 全部通过。

人物世界与 Chat 视觉去噪收口门禁（2026-11-22）：`companion-status-summary.test.ts` 补齐 `userRelationship.note` 内部反思策略文本不泄漏回归；`world-profile-header.test.ts`、`foundation-enforcement-gate.test.ts`、`npm run build`、`arch:check`、`assets:check` 与 `docs:validate` 全部通过。

多轮助手任务分组收起与 Chat 过程精修门禁（2026-11-22）：`group-assistant-runs.test.ts`、`foundation-enforcement-gate.test.ts`（10 项）、`foundation-story-registry.test.ts`（12 项）、双进程 `tsc`、`npm run build`、`arch:check`（15 项）、`assets:check`（115 项）与 `docs:validate` 全部通过。

小声蛐蛐协议与硬冷却门禁（2026-11-22）：`aside-quality.test.ts`（8 项）与 `evals/scenarios/c02-aside-quality.ts` 统一采用纯 `~>` 独立行协议，覆盖原位切分、`parseAsideSegments` 代码围栏保护及 `shouldSuppressAside` 冷却窗口；`tone-control.test.ts`（6 项）验证近 2 轮出现过旁白时强制 `discourage` + `aside-cooldown`；`prompt-builder.test.ts` / `prompt-compiler.test.ts` 同步 `~>` 协议断言；全量单测（293 文件 / 1897 用例）、双进程 `tsc`、`npm run build`、`arch:check`（15 项）、`assets:check`（115 项）与 `docs:validate` 全部通过。

平台层零角色耦合门禁（2026-11-22）：`architecture-boundaries.test.ts` 扩展至 11 项静态门禁（`arch:check` 合计 15 项），强制校验 `companion/life`、`companion/growth`、`prompts` 与 `src/shared/companion-error-voice.ts` 不含任何具体角色硬编码（`roleId === 'luffy'` / `LUFFY_` / `千里阳光号` 等）；全量单测（293 文件 / 1894 用例）、双进程 `tsc`、`npm run build`、`assets:check` 与 `docs:validate` 全部通过。

Playground 冗余清理与 Chat 对话流全景补齐门禁（2026-11-22）：`playground-world-candidates.test.ts` 对齐「礼物柜 / 空礼物柜」故事断言，`scripts/asset-governance.mjs` 移除已归档的 `VulnerabilityExperienceCandidate.tsx` 与 `GiftingExperienceCandidate.tsx`；`assets:check`（115 项零警告）、`tsc --noEmit` 与全量单测（293 文件 / 1893 用例）全部通过。

前端空态一致性与人物世界 AST 门禁加固（2026-11-22）：`foundation-enforcement-gate.test.ts` 扩展至 10 项门禁，新增 6 个人物世界正式面板（日记 / 礼物 / 通讯录 / 文化角 / 家居 / 足迹）Foundation `EmptyState` 真实绑定与 `auditEmptyStateWrapper` 外层居中包裹拦截（含负例 Fixture）；`empty-state-alignment.test.ts` 验证无 `action` 默认自动居中与显式关闭兼容。

日记去脆弱卡片与只读礼物柜收口门禁（2026-11-22）：`world-profile-header.test.ts` 验证 `WorldJournalPanel` 不渲染 `vulnerability-card` 且空态与 `WorldKeepsakesPanel` 一致采用全宽贴顶 `EmptyState`、`WorldKeepsakesPanel` 仅展示「送出的礼物 / 收到的礼物」且零手动送礼按钮；`arch:check`（14 项）验证新增 `companion_receive_gift` 已 100% 纳入 Agent Host Manifest 与 12 切面注册表；全量单测、双进程 `tsc`、`npm run build`、`assets:check`（113 项）与 `docs:validate` 全部通过。

人物世界顶栏与新 Tab 前端精调门禁（2026-11-22）：`world-profile-header.test.ts` 扩展至 4 项回归，验证 `WorldProfileHeader` 不再暴露「看数字」与裸数值、`VulnerabilityCard` 正式态无心事静默隐藏、`WorldKeepsakesPanel` 正式态隐藏「索取信物」、`GiftGivingModal` 零 RPG 数值且具备 `role="dialog"` 语义；全量单测、双进程 `tsc`、`arch:check`（14 项）、`assets:check`（113 项）与 `docs:validate` 全部通过。

全链路生图管线 v2 门禁（2026-11-22）：`image-generation.test.ts` 新增 OpenAI `/images/edits` multipart 多图垫图、400 自动切换 `image[]` 重试与 404 进程级能力熔断降级回归（19 项），`role-visual-overrides.test.ts` 新增 `extraReferenceImages` 垫图优先级与 `companion_take_photo` / `useChatImage` 契约验证（9 项），`prompt-feature-contracts.test.ts` 扩展至 27 个核心功能合同（新增 `imageDirector`）；全量单测、双进程 `tsc`、`arch:check`（14 项）、`assets:check`（113 项）与 `docs:validate` 全部通过。

人格化错误承接与依赖安全复核门禁（`WISH-016` / `WISH-044`，2026-11-21）：新增 `companion-error-voice.test.ts`（3 项）验证全部 12 项 `AgentErrorCode` 覆盖、路飞与通用角色语气隔离、原始错误原因完整保留及 `ABORTED` 温和承接；`npm audit --omit=dev` 生产依赖 0 漏洞，全量仅 `electron-builder` → `minimatch` 构建期 6 项 moderate（0 critical / 0 high）；全量单测、双进程 `tsc`、`arch:check`（14 项）、`assets:check`（113 项）与 `docs:validate` 全部通过。

视觉覆写备份回滚、当日聊天共鸣单槽微调与 Vite 扫描收敛门禁（2026-11-21）：`role-visual-overrides.test.ts` 新增导出/校验/幂等恢复/失败回滚与 `data-export` 白名单回归（8 项），`life-replan.test.ts` 新增当日聊天共鸣单槽微调与体征重排隔离回归（6 项），修复 `image-generation.ts` 锚点标签契约（`image-generation.test.ts` 18/18）；全量单测（292 passed / 1 skipped）、`arch:check`（14 项）、`assets:check`（113 项）、`build` 与 `docs:validate` 全部通过。

统一多图垫图装配器与路飞三视图设定图门禁（2026-11-21）：`role-visual-overrides.test.ts` 新增 `inferMomentImageCategory` 与 `prepareCompanionImageGen` 场景分流、角色 `artStyle` 读取、防克隆提示与动态画幅验证（5 项），`image-generate-tool.test.ts`、`assets:check`（113 项）、`arch:check`（14 项）、`build` 与 `docs:validate` 全部通过。

全仓通用提示词去 AI 味与角色垫图生图管线门禁（2026-11-21）：`role-visual-overrides.test.ts` 新增路飞垫图参考字节加载验证（4 项），全量单测（含 `image-generate-tool`、`prompt-feature-contracts`、`nightly-reflection`、`host-presence`、`gifting`、`vulnerability`、`spontaneous-impulse`）、`assets:check`（113 项）、`arch:check`（14 项）、`build` 与 `docs:validate` 全部通过。

人物世界 12 切面统一注册表门禁（2026-11-21）：新增 `companion-surface-registry.test.ts`（4 项静态校验：世界 9 面 + Chat 3 面覆盖、前后端源码路径真实存在、AI 工具与 `PROMPT_KEYS` 对齐、15 维活跃因子零孤儿及 Debug 资产目录派生），并已并入 `npm run arch:check`（合计 14 项静态门禁）随 Git Hook 强制执行。

路飞 Role Pack 精装与 Persona Eval 升级门禁（2026-11-21）：同步 `prompt-builder.test.ts` 至路飞正式档案断言，升级 `evals/scenarios/b02-protagonist-behavior.ts` 为路飞专属反 AI 味与反编造门禁（`B02`—`B07`）；`prompt-builder`、`companion-identity`、`companion-assets`、`luffy-journey-acceptance`、`prompt-feature-contracts`、离线 Eval（`evals/eval.test.ts`）、`assets:check`、`arch:check` 与 `build` 全部通过。

生活映射一致性与产品视觉一致性 v1 门禁（2026-11-21）：新增 `companion-life-mapping.test.ts`（4 项）、`role-visual-overrides.test.ts`（3 项）及 `companion-life-tools.test.ts` 聊天换装正反例回归（18 项），更新 `moment-visibility.test.ts`（冷启动 3 天可见）与 `vulnerability.test.ts`（初识拦截 / 熟悉放行）；`npm run arch:check`（10 项，验证 `companion_change_wardrobe` 纳入 Agent Host Manifest）、`npm run assets:check`（113 项）、`npm run build` 与 `npm run docs:validate` 全部通过。

前端全产品回流与工作区桌面总验收门禁（2026-11-20）：`workspace-backend-contract.test.ts`、`workspace-foundation-control-audit.test.ts` 与 `foundation-enforcement-gate.test.ts` 3 文件 16 项全部通过；真实 Electron 桌面全量 `__tests__/e2e/onboarding.test.ts` 22/22 全部通过（0 失败、0 重试）；五大产品体验（Chat、人物世界、设置、工作区、Debug）全部为 `adopted`，最后 2 份施工合同冻结，全仓进行中施工合同归零。

WISH-049 自动阅读感想与合同清账门禁（2026-11-20）：`companion-life-tools.test.ts` 新增基于已核对材料观察自动生成阅读感想及模型失败零落库回归（17 passed），`npm run assets:check`（113 passed）、`npm run arch:check`（10 passed）与 `npm run docs:validate` 全部通过。

架构纯洁度与静态防回流门禁收口（2026-11-20）：`architecture-boundaries.test.ts` 扩增至 10 项静态门禁（含禁止裸 `BEGIN/COMMIT/ROLLBACK`、禁止 `companion/life|growth` 散落 DDL、强制 `ipc/companion.ts` 统一经 Application 门面调用、强制全部内置领域工具 100% 纳入 Agent Host Manifest 权限管控、强制 `life-schema.ts` 用户持久表 100% 纳入备份清单），并已通过 `npm run arch:check` 接入 `.githooks/pre-commit` 与 `.githooks/pre-push` 强制拦截；全量单测 289 文件（1863 tests passed, 1 skipped）与 `npm run build` 双进程类型检查及构建全部通过。

架构深度二审 B01—B12 全链路收口门禁（2026-11-19）：新增朋友圈主角/卡司评论回复备份恢复回归、Companion 核心与生活全表（含自动朋友圈配图媒体）往返备份与冲突零写入回滚回归、内置领域工具（`companion_*` / `remember` / `recall` / `forget` / `rag_search`）Manifest 目录与执行期双重权限拦截回归、持久化关系状态与启发式关系阶段对齐回归，以及核心执行账本与 Outbox 过期终态有界裁剪回归。全量 Unit 289 文件 passed、1 skipped（1858 tests passed、1 skipped），双进程类型检查、生产构建、23 项离线 Eval、1 项 Skill Eval、12 文件 113 项 `assets:check` 与正式 Electron 朋友圈聊天工具 E2E（`luffy-chat-tools.test.ts`）全部通过。

架构审计 A01—A18 终审收口门禁（2026-11-18）：人物资产增改删与换装 IPC 原子回执、聊天资产与读书笔记工具调用幂等键、资产与朋友圈配图挂载 Unit of Work 及 SQL 中止时孤立图片清理、人物草稿与世界观切换取消信号检查，以及 `architecture-boundaries.test.ts` 对 `companion/growth`、`companion/cast` 与全局状态防回流的静态门禁全部通过。全量 Unit 289 文件 passed、1 skipped（1853 tests passed、1 skipped），双进程类型检查、生产构建、23 项离线 Eval、1 项 Skill Eval、12 文件 113 项 `assets:check`、浏览器 E2E 全量（665 passed、0 failed、3 skipped）与正式 Electron 回归全绿。

Playground 控制区通过独立容器呈现时，按可访问名称定位状态开关，读取内容和样式仍在人物样张内断言。Skills、足迹、衣柜图标与换装共 17 项定向回归通过。

A17 将正式提示词、生活事件的读取与失败重试、人物切换后的详情隔离和只读资产断言对准当前入口。在四个主题宽度组合及设置宽窄宽度下，44 项定向浏览器回归通过。MCP 本地 HTTP / OAuth 夹具先实测可访问的临时端口，浏览器禁止端口导致的失败仅在夹具内重新分配。

正式人物世界资产只读后，浏览器通过读取、详情切换和延迟旧人物数据验证隔离，写入和角色归属由正式 Electron IPC 验证。家居增加结构化空间及物件展示条件断言。八个主题与宽度组合验证设置页可滚动到记忆、搜索框展开与聚焦、分类草稿、输入法及删除。侧栏收起回归验证展开入口的焦点与实际工具槽位置。

A17 浏览器全量回归为 665 项通过、0 失败、3 项原有跳过。移除的 24 项用例仅覆盖已退出正式页的手动编辑矩阵，资产数据写入和角色隔离继续由真实 IPC 验证。单测与浏览器分开运行，避免静态分析、文件操作和 SQLite 夹具因资源竞争超时。

后台任务检查原始消息引用在数据库重开后仍可读取，并测试晚到的新消息不会进入旧任务，重复写入实际 Vectra 对话文档仅保留一条。1840 个单测全量通过，1 个跳过，生产构建与 5 个正式 Electron 回归通过。

A03 回归注入命令领取失败，验证没有调用处理器且无残留账本，恢复后成功执行一次。两个会话经真实 ToolRegistry 和 SQLite 并发追加笔记，两次成功后检查两条事实均保留。A15 用同一动态的两条评论验证，主角回复第一条后选择不回复第二条，聊天工具不能把第一条的回复回报给第二条。

A13 对主对话登记注入 Outbox 写入失败，验证回复一起回滚。真实 SQL 使领取在写入前过期，验证旧执行无法修改人物体征，恢复领取后只结算一次。正式 Electron 全量在日记与信物补偿批次通过 41 项，另有 5 个真实模型用例缺少凭据跳过。

文化奖励回归覆盖主事实回滚、保存后重开数据库、切到不同世界观时保持待领取且不消耗次数、回到原世界后发放，以及投递重放保留同一件信物。

朋友圈延迟回复回归验证评论保存后存在带期限及原评论标识的待办，数据库重开后在期限前保持待办、世界观切换后暂停消费、恢复后只发送一次。将命令与投递同时恢复到可重试状态，再验证投影回执拦截重复回复。

人格反思回归检查对话提交包含原回复来源待办，数据库重开后按原完成时间启动成长时钟。后台任务按稳定 ID 重放时保留已完成状态和接收确认。模型未返回时切走再切回，旧版本和冷却均保持原值；注入冷却写入失败，人物版本一起回滚。

A12 用不同 Agent Manifest 验证模型配置工厂、Skill 可见性和实际激活、后台只读目录与执行授权。

A13 对日记感悟和信物里程碑注入保存失败，验证主事实保留、数据库重开后补偿，以及已消费的感悟在用户删除后不会被重复投递重建。

A18 验证模型等待中的生活时钟停止、切走再切回，以及取消发生在 SQLite 提交前时整笔回滚。直接人物命令单独验证切走再切回时，只有当前代事实可提交。正式问候继续覆盖窗口呈现、单条会话消息及重启恢复。

世界观切换测试用独立真实 SQLite 注入目标人物保存失败，验证内存选择与磁盘快照保留原值。并发切换到同一世界只成功一次，后到的请求读取已提交选择。切角补叙测试注入完成结算失败与模型等待期间切走再切回，验证暂停标记保留、重启恢复不重复发圈且旧代补叙不落库。

A15 回归验证根命令重试及子命令共用关联号，多事件、会话消息和通知能从执行定位，跨人物事件引用被拒绝。Outbox 领取写入失败时消费端不会执行，过期租约的迟到结果不能覆盖新领取的终态。

A14 验证无窗口时不创建问候会话、20 路并发只有一个问候消息、通知入队失败返还预算名额，以及静音后文化体验和自动信物照常保存。

正式问候启动回归还覆盖空开发地址按打包页面注册 IPC。未登记窗口调用确认接口时由统一守卫拒绝。

A09 在官方 npm Registry 分别扫描完整锁文件和生产依赖。Electron 42、MCP SDK、Sharp、Zod、js-yaml、Mermaid、Vite、Vitest 与打包工具升级后，1825 个 Unit、构建、三个正式 Electron 流程与五个 Markdown / Mermaid UI 用例通过。测试启动会先串行准备 Electron 二进制，避免多测试进程同时下载。

A08 检查所有主进程 IPC 注册经过统一守卫。单测验证缺少窗口或框架、子框架、离页、销毁和动态确认来源隔离。涉及业务 IPC 的夹具现在登记测试窗口并传入对应主框架。

A06 使用实际 SQLite 和隔离 userData 测试先领取后运行、结算后推进时钟、重开恢复未领取时刻、已领取时刻标记中断，以及切换主角后任务仍使用原绑定。

A04 验证超时取消单次工具、工具及内部服务观察到同一信号、父信号不受影响、已取消调用不启动、写入结果待核实提示，以及命令事务在取消后回滚。正式 Electron 复测覆盖朋友圈工具、终端停止与关闭、记忆增改删及重启。

A03 回归注入过期租约和成功回执写入失败，验证旧处理器无法提交及事实随回执回滚。朋友圈工具回归验证同一调用重复执行只产生一条动态，并可通过账本追踪事件。

A11 分层回归检查 Companion 的 Core、生活规则、应用用例和 Host 内置领域定义的导入方向。关怀、生活时钟、朋友圈工具、动态媒体和主动问候回归覆盖迁移后的调用链。

A17 测试目录隔离（2026-11-18）人物草稿与世界观切换测试通过 Electron userData 夹具分别使用每例独占临时目录，清理只作用于该目录。两组测试不再读写或递归删除项目共享 .agent-data 下的草稿和世界观。其余 A17 门禁与 UI 漂移继续按施工合同处理。

A07 持久任务回归（2026-11-18）Task Queue 两组测试改用独立临时 SQLite，验证入队失败不执行、running 保存失败不执行、completed 保存失败不重跑、发送异常保留终态、无窗口与确认写盘失败后的重启恢复，以及重试次数 / 等待期限。IPC 检查确认参数边界，正式聊天 E2E 验证事件与启动同步重复投递只展示一次并发送确认。原任务测试的数据库 mock 路径错误曾被生产吞错掩盖，本次已消除该验证缺陷。

A16 只读回归（2026-11-18）真实数据库验证冷启动不写文件、缺表不建表、缺人物不创建默认状态，以及只读查询等待独立写事务后返回回滚后的空快照。生活推进、切换、追赶、穿搭和旅行夹具同步显式提供已就绪实例。

A10 关怀恢复回归（2026-11-18）验证事件写入失败可立即重试、跨人物冷却隔离、数据库重开保留冷却、熬夜事实过期、并发 tick 只提交一次，以及日剧本真实读取已提交关怀线索。

A05 会话隔离回归（2026-11-17）验证并行 Skill 激活、单独清理、重载失效和 Registry 上下文复制。任务计划测试迁入独立临时 SQLite，覆盖双会话创建 / 清理 / 重启、同会话并发步骤更新、缺少会话和磁盘失败。原有工具参数与格式化断言继续保留。

A02 授权回归（2026-11-17）：空 Manifest、Domain / deny / permissions 收紧、实际撤权、未装配环境、同名朋友圈旁路、跨 Agent / 人物与自定义 toolName 均有行为测试，Loop 验证模型调用隐藏工具不会确认或执行。

架构修复 A01 门禁（2026-11-17）：真实数据库事务回归注入 export、临时文件写入和 rename 失败，验证已取得的句柄失效、后续访问 / persist 被拒绝、重启恢复旧磁盘事实及成功重试落盘。模型配置的原有保存失败补偿同时回归。

## 架构审计的证据边界

2026-11-17 源码复审已复现 7 个当前缺陷反例，补充揭示分层门禁和现有成功路径测试未覆盖的可靠性问题。默认 Unit 在并行 UI 构建下出现超时和共享草稿目录互删，UI 首次 webServer 启动超时。各次命令结果和后续重跑见 [源码审计报告](../_archive/audits/2026-11-17-architecture-source-audit.md)；修复跟踪 WISH-050。测试通过只能支持对应不变量与环境，不能据此推导全架构完成。

架构迁移门禁（2026-11-17）：子任务执行端口纳入工具运行时资产治理来源，角色预设继续由既有 SubAgent 注册表生成。`architecture-boundaries.test.ts` 扫描主进程反向依赖并阻止废弃状态存储回流；`database-transaction.test.ts` 用真实 SQLite 与独立磁盘重开验证提交与并发回滚隔离；日记和文化体验以 SQL trigger 故障注入验证业务事实、事件和 Outbox 共同回滚。`proactive-budget.test.ts` 覆盖跨 tick、重启、人物隔离、空结果、失败及静音。真实问候故事固定低社交需求和中等精力，隔离即兴搭话；重复 tick 以发送次数与原回执不变验收，共享预算拦截不会伪造问候内部跳过证据。`runtime-terminal-reason.test.ts` 验证 Headless 失败终态拒绝。

日记册阅读门禁（2026-11-10）：Playground E2E 验证日记封面打开详情、信件正文可读、返回日记册恢复列表；人物世界基础导航和当前主角贯穿用例继续通过，类型检查通过。

人物世界引擎主动节奏门禁（2026-11-11）：`today-timeline.test.ts` 覆盖同一生活 tick 只把明确已投递的问候、搭话或关怀计入主动消息预算；`spontaneous-impulse.test.ts` 覆盖同一角色并发触发只允许一个执行槽；`moment-images.test.ts` 覆盖重复投影返回既有 Moment 并保持图片关联，避免恢复路径被旧断言误判为失败。

对话 Application Context 收口门禁（2026-11-15）：`conversation-application-context.test.ts` 验证 Agent、Session、trace、权限策略、领域读模型和 Prompt Context Evidence 由同一 Application Context 承载，并验证主会话与召唤会话的生活读模型边界；全量 Unit 280 文件 / 1768 项通过，Eval、Skill Eval、类型检查、构建和 Electron E2E 通过。

Companion 执行恢复门禁（2026-11-15）：`companion-world-core.test.ts` 验证超过恢复窗口的 `running` 账本转为 `retryable` 并记录 `EXECUTION_INTERRUPTED`，近期运行保持 `running`，防止崩溃后同一幂等键永久阻塞。

Agent Host 上下文权限门禁（2026-11-15）：`agent-host-registry.test.ts` 验证 Context Provider 的 `requires` 缺失时不会进入执行环境，实际读取还会校验 Agent 身份与权限，避免动态领域上下文绕过 Capability 权限边界。
Companion 迁移边界门禁（2026-11-15）：日剧本与生活事件 Application Gateway 的领域存储统一归 Core persistence；2026-11-17 已删除 legacy 转发层与 life/store。
朋友圈图片关联门禁（2026-11-15）：图片目标读取和事件链接写入分别经过 Legacy Read Model 与 Projection Adapter，写入在 Unit of Work 内完成。
Core Runtime State 迁移门禁（2026-11-15）：2026-11-17 已删除旧 role_state 回填与镜像，运行态只读写 companion_runtime_state；真实并发测试验证增量和生命周期更新均保留，Outbox 测试阻止旧 attempt 覆盖新结果。
生活引擎旧查询门禁（2026-11-15）：日剧本补齐和朋友圈发布流程的旧事件、动态查询统一经过 Legacy Read Model，用户互动写入继续保留独立交互事实入口。
日内重排查询门禁（2026-11-15）：重排服务读取待处理事件统一经过 Legacy Read Model，旧 `life/store` 依赖不再进入生产重排路径。
Scheduler Headless 上下文门禁（2026-11-15）：`scheduler.test.ts` 验证同一任务和调度时刻生成稳定 trace / 幂等键，同时保留独立 runId；Runtime 会在同一 trace context 内运行 Headless Agent Loop。
顶层架构回归（2026-11-15）：Headless 上下文收口后完整 Electron E2E 41 项通过、5 项条件跳过，覆盖备份恢复、凭据、Debug、图片、Chat Tool、MCP、记忆索引、工作区和主动生活路径。
Headless Capability 接线门禁（2026-11-15）：Runtime 的 Headless ToolRegistry 注册 Agent Host Capability，执行时同时经过 Manifest 能力筛选、Capability 权限校验和 Headless 自动批准策略。
后台任务恢复门禁（2026-11-16）：`task-queue-recovery.test.ts` 验证持久化 `running` 任务可以注入恢复函数并完成；Task Queue 为四类后台任务注册恢复处理器，恢复上下文缺失时进入失败终态并保持通知幂等，避免中断任务永久停在 pending。

人物世界核心层 P0 门禁（2026-11-12）：`companion-world-core.test.ts` 覆盖旧 world state 回填统一运行态、状态 delta 有界与版本递增、领域事件幂等、投影回执幂等、Outbox 去重、投递成功 / 失败状态、窗口不可用重试语义、命令网关失败记录和执行账本失败状态；`world-state.test.ts`、`companion-life.test.ts`、`gifting.test.ts`、`relationship-keepsake.test.ts`、`vulnerability.test.ts`、`travel-progression.test.ts` 与 `replan.test.ts` 验证生活行为通过核心运行态和 Outbox 工作；`companion-window-outbox.test.ts` 另覆盖达到 `max_attempts` 后停止重试及过期租约终态回收；IPC handler 通过类型检查、构建和全量行为测试门禁。
Chat Tool 核心入口回归（2026-11-12）：`companion-life-tools.test.ts` 覆盖发朋友圈、评论、资产和阅读笔记写入经过命令网关后的角色隔离、失败语义与真实 ID 链路。
生活事件投影回归（2026-11-12）：`companion-life.test.ts` 覆盖 published 事件到 Moment、关系、情绪与事件关联的投影链路，核心事件与投影回执在同一测试数据库中验证。
运行态并发回归（2026-11-12）：`companion-world-core.test.ts` 验证状态 delta 的 expectedVersion 过期写入会拒绝并发覆盖。
LifeTicker 命令回归（2026-11-12）：`ticker.test.ts` 验证生活时钟调度仍保持用户可见动作协调，命令网关改动不改变动作冷却和用户打扰门禁。
主会话 Outbox 回归（2026-11-12）：`companion-session-outbox.test.ts` 验证 assistant 增量消息经过 Outbox、按消息 ID 幂等并在独立适配器中标记 delivered。
命令幂等回归（2026-11-12）：`companion-world-core.test.ts` 验证同一命令幂等键只执行一次并复用第一次结果。
运行态 Read Model 回归（2026-11-12）：`companion-world-core.test.ts` 验证只读模型来自核心快照并保留人物运行态边界。
人物世界核心合同验收（2026-11-12）：全量 Unit 1743 通过、Electron Chat 旅程 `luffy-chat-tools.test.ts` 通过、构建、资产审计和文档门禁通过。

人物草稿隔离门禁（2026-11-11）：`universe-switch.test.ts` 验证快速创建的用户世界草稿使用唯一标识，发布与恢复默认世界的资产目录隔离不因时间戳碰撞失效。

生活服务切角门禁（2026-11-11）：`gifting.test.ts`、`relationship-keepsake.test.ts`、`vulnerability.test.ts`、`host-presence.test.ts`、`life-replan.test.ts` 与 `travel-progression.test.ts` 覆盖赠礼、信物、安慰、关怀、重排和旅行的异步提交路径；服务在模型等待后再次确认 activeRole，旧角色不会落盘。

生活结果失败恢复门禁（2026-11-11）：赠礼、信物和脆弱安慰测试验证主会话留痕沿现有会话 schema 写入；失败路径回滚核心记录，不广播完成事件。

日记与信物视觉收口门禁（2026-11-10）：正式人物世界和 Playground 复用组件均通过八分区导航、九项 UI E2E、类型检查与相关单测，确认列表切换、空态、错误态和窄宽布局没有因卡片层级收敛而回归。

人物世界信息架构收敛门禁（2026-11-10）：正式人物世界与 Playground 现在均验证 8 个生活面，移除共同决策入口后导航、当前主角贯穿和八分区标签断言通过；共同决策后端单测继续保留，覆盖内部因果读取与吸收链，不把内部引擎误当作用户可见模块。

人物世界模块一致性门禁（2026-11-10）：`chat.test.ts` 正式人物世界基础导航覆盖四套主题与 1166 / 600 两种宽度，验证九个通用分区、Tab 键盘移动、响应式无横向溢出与关闭回聊天；面板圆角与颜色令牌、无左侧状态色条、信物 TabStrip 语义检查通过；最近一次完整门禁曾为 `npm run test` 1731 passed、1 skipped，当前改动的类型检查、人物世界导航 E2E、`npm run assets:check` 与 `npm run docs:validate` 通过。

依赖审计更新（2026-11-10）：全量 `npm audit` 当前为 29 项（2 low / 12 moderate / 13 high / 2 critical），生产范围为 16 项（2 low / 4 moderate / 8 high / 2 critical）。未执行自动升级，依赖风险继续由 WISH-044 管理。

宿主作息与日内重排 IPC 契约复核（2026-11-10）：补齐 `getHostPresenceStatus`、`triggerHostCareCheck`、`replanTodaySlots` 的 shared type、preload、主进程 handler 与 `vite-env` 四处契约，主进程对关怀类型和重排原因做运行时校验；`life-replan.test.ts` 与 `host-presence.test.ts` 共 10 项通过，类型检查通过。

宿主交互时序接线复核（2026-11-10）：`chat:send` 在消息校验后调用 `recordUserActivity`，宿主连续专注计时因此绑定真实 Chat 交互时间戳，避免只从进程启动时间推算专注时长。

赠礼输入边界复核（2026-11-10）：赠礼服务只接受已登记礼物，限制人物 / 礼物标识和用户寄语长度，未知礼物不再被伪装成可持久化的“神秘心意礼物”。

共同决策与脆弱心境 IPC 边界复核（2026-11-10）：主进程限制决策标识、选项标识、困境提示、安慰文本和强制心境上下文长度，避免任意 Renderer 输入进入模型 Prompt、SQLite 和主会话。

旅行推进输入边界复核（2026-11-10）：手动旅行站点的名称与故事在主进程限制类型和长度后才进入资产更新与旅行历史。

思绪与信物 IPC 边界复核（2026-11-10）：主进程限制内心触发原因、信物标识和赠礼理由长度，避免用户文本无界进入模型 Prompt 与关系记录。

深夜反思防打扰门禁修复（2026-11-10）：普通 IPC 调用默认遵守夜间时段与冷却，只有显式传入 `force: true` 的诊断入口才允许强制生成；怀旧回忆读取也恢复默认冷却判断。

宿主活动时间信任边界修复（2026-11-10）：`chat:send` 记录主进程接收时刻，不再信任 Renderer 消息时间戳，避免伪造未来或过期时间篡改连续专注判断。

Companion 列表资源上限复核（2026-11-10）：脆弱心境、收到礼物、自动穿搭和旅行推进列表统一由主进程限制为有界结果集，避免 Renderer 传入超大 limit 放大 SQLite 查询和 Renderer 内存占用。

日内因果重编排与宿主现实作息感知门禁（2026-11-10）：`life-replan.test.ts` 5 项测试覆盖无计划槽位安全返回、体征耗竭（`energy <= 25` 或 `mood <= 20`）触发后续槽位重编排为休养活动并向事件 payload 原子写入 `causedBy` 因果追溯元数据及全窗口广播、突发脆弱（vulnerability）触发重编排、耗竭日内重排幂等性防护、体征正常时无操作；`host-presence.test.ts` 5 项测试覆盖宿主专注时长与空闲状态计算（`getHostPresenceStatus`）、连续专注 >= 120 分钟触发疲劳关怀并直接向角色主会话持久化写入 assistant 消息及窗口广播、3 小时冷却拦截高频关怀、深夜时段（23:30~05:00）触发深夜关怀并同步标记 `yesterdayNightWorkRecorded` 供次日剧本上下文吸收、带 `forceKind` 时强行触发；UI 组件注册表登记 `layout.life-causality-candidate`；产品体验注册表纳管 `LifeCausalityCandidate.tsx`，门禁全绿通过。

多角色专属头像体系与空间氛围横幅门禁（2026-11-10）：`companion-role-visuals.test.ts` 5 项测试覆盖路飞出厂角色包专属头像（`avatar-v1.png`）、主横幅（`banner-v1.png`）与人设主题色（`#E65100`）转换 base64 dataUrl、草帽海贼团卡司成员（索隆、娜美、山治、乌索普）头像与专属主题色校验、缺失路径与路径穿越安全防御（防跳出角色目录）、内存缓存避免重复 IO、`listProtagonists` 自动预热主角视觉资产；UI 组件注册表登记 `companion.companion-avatar` 并通过 `ui-component-registry.test.ts` 47 项门禁；`npm run assets:check`（12 套件 112 项测试）、`npx tsc --noEmit`、`npx vite build` 生产打包全绿通过。

专属物品赠送与羁绊好感门禁（2026-11-09）：`gifting.test.ts` 5 项测试覆盖礼物清单加载与角色专属最爱偏好（路飞对 bone-meat 与 treasure-map 为 favorite）、用户赠礼持久化落库至 SQLite `companion_received_gifts`、角色第一人称致谢喜悦回响存入主会话作为 assistant 消息、赠礼联动生命体征提升（mood/energy）与历史记录倒序查询、模型失败或缺省时的规则保底回响与全窗口广播；`asset-registry.ts` 登记 `companion:policy:gifting` 生产策略资产，`prompt-feature-contracts.test.ts` 扩展至 24 个核心功能合同（含 `giftReaction`），门禁全绿通过。

深夜反思与高光回忆重温门禁（2026-11-09）：`nightly-reflection.test.ts` 3 项测试覆盖夜深时段（22:00～04:00）或 force 触发生成深夜反思日记并自动星标、白天非夜间时段自动略过、20 小时冷却门控拦截高频生成、心灵感悟（epiphany）提炼并调用 `addMemory('feedback', ...)` 同步写入长期记忆的“我们之间”分桶，以及 `companion:nightly-reflection-created` 窗口广播；`nostalgia.test.ts` 5 项测试覆盖从长期记忆（feedback）、专属信物（keepsakes）与深夜日记中提取高光回忆切片、4 小时冷却保护与重置机制、`formatConversationImpulseForPrompt` 正确注入【高光回忆羁绊】提示词插槽；`prompt-feature-contracts.test.ts` 扩展至 22 个核心功能合同（含 `nightlyReflection`）；`asset-registry.ts` 登记 `companion:policy:nightly-reflection` 与 `companion:policy:nostalgic-reminiscence`，门禁全绿通过。

角色脆弱时刻与情感共鸣门禁（2026-11-09）：`vulnerability.test.ts` 5 项测试覆盖表初始化时为路飞自动播种经典脆弱心境、用户安慰后状态流转为 comforted 并由受控配方 `compileVulnerabilityReactionRequest`（Prompt Key: `vulnerabilityReaction`）生成第一人称回响存入主会话、关系里程碑记录 `vulnerability_comforted` 并窗口广播、主动创建脆弱心境门控（同一时刻最多 1 个 active 心境），以及已慰藉心境供次日剧本吸收并防重；`asset-registry.ts` 登记 `companion:policy:vulnerability-moments` 生产策略资产，门禁全绿通过。

工作区会话持久化与伙伴直通门禁（2026-11-09）：`workspace-session-persistence.test.ts` 3 项测试覆盖 `getOrCreateWorkspaceSession` 自动按 `parentSessionId` 绑定创建、后续调用复用已有会话并保留消息讨论历史、不同主会话之间工作区侧聊相互隔离、`listSessions` 严格排除 `workspace` 会话避免污染主会话列表，以及 `clearWorkspaceSession` 清空旧会话并重开全新工作区会话；`workspace-backend-contract.test.ts` 4 项测试覆盖五个正式工作区面板真实引用 project/session/terminal/browser/chat IPC 入口，门禁全绿通过。

足迹与航海旅行自主演化门禁（2026-11-09）：`travel-progression.test.ts` 4 项测试覆盖自动航海拓进与主会话生活切片感知（`- 进行中的旅程：...（最近到过：...）`）、24小时推进冷却门控、优先联动主会话中已沉淀的 `travel_wish` 心愿并自动完成心愿、手动触发接口与 `companion_travel_progressions` 表持久化；`asset-registry.ts` 登记 `companion:policy:travel-progression` 生产策略资产，门禁全绿通过。

同伴求助与生活共同决策门禁（2026-11-09）：`co-decision.test.ts` 5 项测试覆盖出厂自动播种待决困境（路飞的航向大抉择）、用户决断后状态转为 resolved 并生成第一人称回响存入主会话、幂等性拦截重复决断、待决项未完成时防重复创建及自定义创建求助项、已解决决策供次日剧本（`script-generator.ts`）因果吸收与吸收后标记防重；`asset-registry.ts` 登记 `companion:policy:co-decision` 生产策略资产，`prompt-feature-contracts.test.ts` 扩展至 21 个核心功能合同（含 `coDecisionReaction`）。

衣柜与穿搭自主演化门禁（2026-11-09）：`autonomous-dressing.test.ts` 4 项测试覆盖角色穿搭槽位与情境打分算法、冷启无穿着状态时自动穿上日常套装（`草帽冒险日常装`）且主会话提示词切片（`formatLifeAssetsSliceForPrompt`）自然感知当前穿着、冷却期（4小时）与每日上限（2次）门控严格拦截高频换装、用户近2小时手动换装享有保护权不被自主演化覆盖；`asset-registry.ts` 登记 `companion:policy:autonomous-dressing` 生产策略资产，`npm run assets:check` 与全套门禁全绿通过。

人物世界「日记」与「专属信物」Playground 隔离候选样张门禁（2026-11-09）：`playground-world-candidates.test.ts` 3 项测试覆盖 UI 组件注册表显式登记 `layout.journal-experience-candidate` 与 `layout.keepsakes-experience-candidate` 样张组件及其支持的默认、长文本、精简与空态 stories、产品体验注册表（`experience.world`）纳管两个样张组件源文件并扩展 `experienceParts`（包含「日记」与「专属信物」），以及样张组件函数导出契约；`WorldJournalPanel` 与 `WorldKeepsakesPanel` 覆盖 `previewThoughts` / `previewKeepsakes` 离线注入属性，在样张模式下规避主进程 IPC 依赖并支持内存自闭环交互。

羁绊深度跃迁与专属信物馈赠门禁（2026-11-08）：`relationship-keepsake.test.ts` 3 项测试覆盖表初始化时为路飞自动播种首件信物「生命卡的一角」并记录 `keepsake_gifted` 关系里程碑、赠送下一件信物（梅利号小羊铃铛）并自动将赠言写入角色专属主会话与窗口广播、预设信物赠完后平滑定制高阶信物；`milestones.test.ts` 扩展支持 `keepsake_gifted` 里程碑解析与去重；`prompt-feature-contracts.test.ts` 扩展至 20 个核心功能合同（含 `keepsakeGift`）。

私密内心独白与日记门禁（2026-11-08）：`inner-thoughts.test.ts` 3 项测试覆盖 `decideInnerThought` 规则门控（夜间/清晨沉思时段放行、下午非沉思时段拦截、每日上限 2 次与 6 小时冷却）、表初始化时为路飞自动播种 3 篇情感充沛的 starter 日记、日记列表按时间倒序查询、星标收藏状态切换、单篇删除、受控模型触发与人设规则平滑保底；`world-hub.test.ts` 覆盖 `journal` 视图判定与标签路由映射；`prompt-feature-contracts.test.ts` 同步扩展至 19 个核心功能合同（含 `innerThought`）。

突发生活意图与主动找聊门禁（2026-11-08）：`spontaneous-impulse.test.ts` 2 项测试覆盖 `decideSpontaneousImpulse` 规则门控（夜间勿扰、每日上限 2 次、冷却 3 小时、低表达欲拦截与高表达欲放行）、消息直接落盘进角色主会话、`companion:spontaneous-impulse` 事件窗口广播以及历史查询；`prompt-feature-contracts.test.ts` 同步扩展至 18 个核心功能合同（含 `spontaneousImpulse`）。

文化心愿体验闭环与主动反馈门禁（2026-11-08）：`culture-wish-review.test.ts` 4 项测试覆盖文化心愿体验完成时更新资产状态为 finished 并追加角色第一人称感悟笔记、通过受控配方生成专属评语与下次对话引子、待反馈引子通过 `getPendingResonanceFeedback` 查询并在送达后标记已投递、`formatConversationImpulseForPrompt` 注入 `【重要回访心愿反馈】` 倾向，以及后台调度超时自动推进已吸收心愿触发闭环；`prompt-feature-contracts.test.ts` 同步扩展至 17 个核心功能合同（含 `cultureReview`）。

Foundation 双层页头元信息与无条直接横滚回流门禁（2026-11-08）：Playground 展厅候选与四大体验基础引用链路经用户在桌面真实环境中完整走查验收，明确批准回流（P1）；共享 PageHeader 扩展 topMeta 接口，将长文件位置/源码路径移至首行标题右侧充分利用空白空间；第二行基础引用胶囊全宽展开并引入 .no-scrollbar 强制清除 WebKit 滚动条轨道与左右箭头按钮，保留滚轮与触屏直觉直接横滚；TS AST 符号解析门禁（foundation-enforcement-gate.test.ts）闭环生效。

朋友圈未读感知与角标反馈门禁（2026-11-08）：`moments-notification-badge.test.ts` 7 项测试覆盖 `PrimarySidebar` 在未读动态或回复存在时于底栏「人物世界」展示未读角标与数量（含 99+ 截断）、无未读时不渲染；`TabStrip` 基础组件支持 `badge` 属性渲染；`WorldHub`「朋友圈」分区 Tab 在存在未读时渲染未读角标；以及 `MomentsPanel` 挂载时注册 `companion:onMomentUpdated` 与 `onMomentTip` 事件，在异步回复或新动态到达时实时静默拉取刷新。

会话生活因果反哺门禁（2026-11-08）：`chat-life-resonance.test.ts` 3 项测试覆盖用户推荐文化作品自动记录心愿并在文化角创建 planned 状态阅读资产、无推荐对话安全识别为 hasResonance: false 不凭空捏造、日剧本上下文生成自动吸收活跃心愿并更新状态为 absorbed_in_script，以及 IPC 广播事件与列表查询。

朋友圈回复互动与人物/NPC 自主回复决策门禁（2026-11-08）：`moment-autonomous-reply.test.ts` 4 项测试覆盖用户回复朋友圈评论（包含 NPC 评论与多级回复）、`parentInteractionId` 与 `replyToActorName` 关联存储与展示、人物/NPC 自主决策回复（支持 `shouldReply: false` 不回复，以及 `responderId` 针对性回复）、NPC 自主决定延迟时间（`delaySeconds` 动态调度，并在到期后通过 `companion:moment-updated` 事件通知渲染端），以及 `MomentsPanel` 静态渲染下的微信式直接点击评论行回复（无独立回复按钮、具备 `role="button"` 与 `aria-label` 且输入框自动聚焦与切换占位符）。

今日生活轨迹、生活面直通会话与生活时钟事件实时驱动门禁（2026-11-08）：`today-timeline.test.ts` 6 项单测覆盖角色今日时间轴聚合（`getTodayTimelineForRole`）、时间槽状态（past/current/upcoming）推导、时间槽关联朋友圈动态（`getMomentByEventId`）与未生成日剧本时的确定性 fallback，以及 `WorldTodayTimeline` 组件静态渲染；验证动态生活时钟唤醒延迟推算（`getNextPlannedEventDelay`）、无临近事件回退默认周期、`broadcastTimelineUpdated` 窗口广播通知；以及验证朋友圈、文化角、旅行足迹详情页的「聊聊」/「和TA聊聊」直通主会话带入引用话题，以及消息流 `ToolCallbackList` 在伙伴自主发圈或创作完成后的内联卡片渲染与一键跳转。

跨天因果日剧本、交谈冲动与主动问候入会话门禁（2026-11-08）：`conversation-impulse.test.ts` 6 项单测覆盖交谈冲动格式化、闲聊开场引导、旅行见闻提取、日剧本连续性线索（`lifeContext`）注入及主动问候在角色专属主会话中的消息持久化；`prompt-assets.test.ts` 验证 `PROMPT_KEYS.companionContext` 动态插槽登记包含 `conversationImpulse`，主对话模板 slots 扩展至 31 项，`assets:check` 全绿通过。

Foundation 布局基线与控件复用 AST 自动门禁（2026-11-08）：新增 `foundation-enforcement-gate.test.ts` 8 项测试并纳入门禁 `npm run assets:check`（12 文件 / 112 项用例全绿通过）；通过 TypeScript Compiler API 符号级解析证明四大体验候选（Chat、人物世界、设置、工作区）的表单与操作按钮真实渲染 Foundation 控件（`SelectField`、`TextField`、`ActionButton`、`IconButton`、`TabStrip` 等），全面审计并拦截未经授权的原生交互标签；验证 `LAYOUT_DENSITIES`、`LAYOUT_PROFILES` 与 `readingContentStyle()` 左对齐限宽的单一事实源；并通过 5 类负例 fixture 验证未使用导入、局部同名遮蔽、未经授权的原生标签、冲突居中布局和无效组件 key 的严格 fail-closed 拦截能力。

角色生命体征与生活切片门禁（2026-11-08）：`world-vitals.test.ts` 9 项单测覆盖体力、饱腹度、心情与社交欲望 4 项生命体征的事件差值计算、边界约束（0–100 整数截断）与主会话后社交需求释放；`life-assets-slice.test.ts` 4 项单测覆盖当前穿着、在读在看在听文化体验（上限 3 条）及进行中旅行的 Prompt 有界切片组装；`prompt-assets.test.ts` 验证 `PROMPT_KEYS.companionContext` 动态插槽登记包含 `lifeAssetsSlice`，主对话模板 slots 扩展至 30 项。

Prompt 四层组合与隔离人物适配门禁（2026-11-08）：`prompt-feature-contracts.test.ts` 5 项测试覆盖 16 个核心功能合同（含会话生活反哺 `chatResonance`），验证路飞与隔离测试人物 `isolated-role` 在不改动任何功能实现的情况下走通主对话、朋友圈润色、一日剧本、生活补叙、成长反思、评论回复、NPC 评论、主动问候和生图全套四层组合，确认人物适配无法覆盖平台安全约束与输出协议，并核对核心 Prompt / Role Pack 资产与 `getPromptAssetTraces` 的 `featureKey` / `adaptationStatus` 投影。至此 `prompt-layered-composition-v1`、`character-system-extension-v1`、`character-design-method-v1`、`companion-material-grounding-v1` 四份施工合同全部验收完成并冻结为快照。

路飞人物世界六面出场内容门禁（2026-11-08）：`companion-assets.test.ts` 与 `companion-source-boundary.test.ts` 扩展验证路飞 15 项出厂生活资产（含四类文化角作品、结构化读书笔记、三段多站点旅行足迹）与 2 条出场朋友圈动态的配图可读性、卡司互动、旧库无损补齐及删除不复活；`generated-image-backup.test.ts` 验证 15 项出厂配图不计入 16MB 备份媒体上限且与确定性 ID 出场动态一起支持备份导出导入幂等往返；`onboarding.test.ts` 同步路飞文化角与旅行足迹正式入口断言。

角色架世界观切换与跨世界隔离完整闭环（2026-11-08）：`onboarding.test.ts` 的「正式共享角色架点击切角后重载保留并恢复原角色」通过真实 Electron 验证从正式角色架「当前世界观」下拉切换至用户世界观、主角列表同步刷新、跨世界文化资产隔离、同世界切角与重载保留及切回默认世界观；`universe-switch.test.ts` 3 项通过，覆盖跨世界切换时 Companion 资产目录按 `universeId` 隔离聚合。四份人物/世界观施工合同（`world-and-character-authoring-v1`、`character-luffy-v1`、`character-state-and-relationship-v1`、`companion-autonomous-moment-media-v1`）验收完成并冻结为快照。

路飞初始化包配图挂载门禁（2026-11-07）：`companion-assets.test.ts` 新增 2 项回归，验证 `ensureStarterAssets('luffy')` 为住所、共享甲板空间、草帽、高处足迹、三件单品与初始套装共 8 条出厂记录挂载可通过 `readGeneratedImageReference` 安全核验的 PNG 引用，换上初始套装可沿用套装配图，且旧库已播种记录支持无损补图、用户删除套装后不复活。

真实 Electron 证据契约同步与全套收口（2026-11-07）：`debug-production.test.ts` 的注册资产目录计数对齐 `· 世界观 default` 范围展示，`image-generation.test.ts` 的生图请求断言对齐四层结构化运行时资料 JSON；`moment-backup.test.ts` 与 `onboarding.test.ts` 对齐路飞默认唯一主角、千里阳光号「共享甲板」与四位伙伴卡司，多主角切角与角色隔离用例通过受控临时用户世界观验证；同时修复出厂静态 `visualPath` 配图计入 16MB 备份媒体上限的问题（`generated-image-backup.test.ts` 25 项通过）。至此 `playwright.electron.config.ts` 全部 13 个真实 Electron E2E 测试文件（共 46 项用例）全量通过。

主进程类型门禁（2026-11-07）：`tsconfig.node.json` 已纳入 Electron、Eval 和 `src/shared/**/*.ts`，独立检查 0 诊断；`npm run typecheck` / `npm run build` 均强制执行根检查和主进程检查。历史施工快照中的 WISH-043 失败记录保留为当时证据，不代表当前状态。

UI webServer 并发门禁（2026-11-07）：Playwright 配置按进程隔离 Vite UI 构建目录，多个 UI 回归命令不再共享静态复制目标；不修改测试断言、不延长超时。完整 691 项回归仍有独立的页面挂载 / 旧断言失败，继续按 WISH-042 分组处理。

UI 断言契约同步（2026-11-07）：Debug 目录测试同步真实世界观标签，人物世界回归同步文化角 / 家居 / 足迹的正式刷新文案；这只修正证据契约，不改变产品行为。MCP / 通讯录候选仍有真实页面挂载缺口，未宣称 WISH-042 完成。

MCP OAuth 候选定位回归（2026-11-07）：候选场景切换器位于 `settings-candidate-controls` 外层槽位，表单与登录状态位于 MCP 内容区；E2E 改用语义角色和真实内容区定位，瓷青 / 曜石、1166 / 600 共 4 项通过，不改变产品行为。

正式生活面刷新 / 失败恢复回归（2026-11-07）：文化角、家居、足迹的刷新按钮归属 `WorldHub` 统一工具栏，读取失败的重试按钮归属 `WorldDetailsPanel` 错误态；E2E 按真实边界定位，4 主题 × 2 宽度共 8 项通过，不改变产品行为。

通讯录候选状态切换回归（2026-11-07）：状态样张切换器归属外层候选控制槽，联系人卡片与详情仍归属通讯录内容区；E2E 按 portal 后的真实语义边界定位，瓷青 / 曜石、1096 / 600 共 4 项通过，不改变产品行为。

设置候选控制槽回归（2026-11-07）：模型、记忆、Skills、MCP 的状态切换器统一按 `settings-candidate-controls` 外层槽位定位，九区页头、主题 / 宽度和正式返回回归共 30 项通过，不改变正式设置行为。

Debug 候选整组复跑（2026-11-07）：`debug-candidate.test.ts` 单 worker 共 37 项通过，覆盖日程、Prompt、正式 Debug 证据、上下文、系统 / 能力分源、首次失败恢复与迟到响应隔离；无生产行为改动。

Debug 能力补齐候选复跑（2026-11-07）：`debug-capability-candidate.test.ts` 单 worker 在瓷青 / 曜石、1096 / 600 共 4 项通过；能力页分组、失败态和窄宽布局保持可读，无生产行为改动。

Debug 正式人物档案复跑（2026-11-07）：`debug-character-production.test.ts` 单 worker 在瓷青 / 曜石、1096 / 600 共 4 项通过，覆盖人物档案、来源分组和恢复态。

材料依据与图片观察门禁（2026-11-07）：Unit 覆盖人物笔记的 `grounding.observation / inference` 校验、旧笔记兼容、反思薄信号和 Debug 只读投影；图片观察工具覆盖缺少当前会话附件时不调用模型且不写回。全量 Unit 248 文件 / 1610 项通过，`assets:check` 104 项通过，根类型检查、构建和文档检查通过。真实视觉供应商效果仍需凭据条件验收。

材料确认与失败证据门禁（2026-11-07）：阅读笔记写回断言 `confirmation.by / at`；图片观察覆盖成功候选 → 人物明确写回、缺图失败和 Debug growth 投影的尝试状态 / 原因；图片数据不进入尝试表。

自动配图状态一致性门禁（2026-11-07）：纯函数回归覆盖地点、活动、叙事心情和外观锚点进入图片描述，并确认不注入内部数值；缺失世界态字段保持省略。

人物状态展示门禁（2026-11-07）：Debug 快照类型覆盖关系连续性信号；正式人物世界头部默认显示叙事摘要，用户主动切换后才渲染只读数字，Chat 正文与设置不读取该展示模式。

情绪事件幂等门禁（2026-11-07）：人物生活回归覆盖同一来源事件重复投影不重复写入，保留无来源事件的独立记录。

关系事件历史门禁（2026-11-07）：关系写入回归覆盖跨人物读取、来源事件重复投影不重复累加、历史记录持久化和 Debug 快照类型；迁移将关系历史表纳入 schema v24。

自主配图幂等门禁（2026-11-07）：媒体存储回归覆盖人物 / 事件范围查询；自动路径按最近持久化尝试阻止重复生成，`stored` 复用图片 ID，`started / skipped / failed` 不自动重试。真实外部供应商效果仍按凭据条件单独验证。

伙伴正式设置回流门禁（2026-11-07）：共享 CompanionSettingsContent 的自动发布策略在正式 Settings 与 Playground 均由真实 / 隔离宿主显式控制；Unit 覆盖正式候选控件渲染，保存链沿既有 settings IPC，完整 UI 回归需覆盖正式设置入口。

朋友圈可见窗口门禁（2026-11-06）：`moment-visibility.test.ts` 覆盖用户关闭、最近三天上限、陌生 / 熟悉 / 融洽关系阶段和旧值兼容；正式 IPC 与 Debug 快照均复用解析函数，避免展示窗口和实际读取分叉。

世界观与人物范围首批门禁（2026-10-31）：默认世界主角 / 卡司边界、路飞旅程矩阵、Prompt 资产适配元数据和 Debug 标签类型检查通过；用户世界观切换与人物草稿发布尚未完成，不以本批通过替代完整目标。

用户人物草稿门禁（2026-10-31）：人物草稿创建、分区更新、提交审阅、坏标识和未知分区共 2 项通过；草稿不写入生产 Role Pack，不证明发布或世界观切换已完成。

Debug 资产分组门禁（2026-10-31）：未知用途资产进入“其他定义”并保留“待归类”标记，搜索、计数和详情来源继续可达；不根据正文猜测新分类。

用户世界观发布 / 切换门禁（2026-10-31）：审阅草稿发布、用户 Universe loader 读取、带世界观前缀角色 ID、未知世界 / 默认主角校验及设置失败回滚通过；完整 UI 切换、跨世界生活数据库隔离和重启回读仍待补充。

Debug 世界观聚合门禁（2026-10-31）：发布用户世界后，按该 `universeId` 聚合 Companion manifest / scene / relation / life 资产并通过同一目录读取；跨世界 UI 与完整历史回归仍待补充。

角色架世界观切换门禁（2026-10-31）：正式角色架读取世界观清单、切换选择器、成功刷新人物、流式拒绝和失败提示已通过类型 / 构建链；完整 Electron 点击回环与跨世界历史重启仍待补充。

角色架世界观选择器 UI 回归（2026-10-31）：`npx playwright test __tests__/e2e/chat.test.ts -g "角色架快捷入口|正式共享角色架长文"` 10 项通过，覆盖 5 个主题与 1166 / 600 宽度；世界观真实切换仍由主进程专项链路负责。

世界观切换主进程回归（2026-10-31）：`universe-switch.test.ts` 2 项通过，覆盖用户世界发布后切换 / 默认主角绑定及未知世界不改变旧设置。

角色架旧隔离夹具回归（2026-10-31）：世界观清单桥接缺失时角色架仍保留原主角读取与切换路径，不把隔离夹具误判为世界观数据。

Prompt 分层真实组合第五批门禁（2026-10-31）：朋友圈动态评论、召唤、子 Agent、Skill、工具结果安全锚点与四层组合回归通过；类型检查通过。工具 schema / 调用结果仍由结构化 ToolRegistry 链路提供，未重复生成文本协议。

Prompt 分层真实组合第四批门禁（2026-10-31）：主对话编译、上下文压缩、Prompt 资产和功能合同回归共 48 项通过；类型检查通过。

Prompt 功能合同全量盘点门禁（2026-10-31）：15 个功能合同通过结构、注册目录聚合、Prompt 资产和类型检查；主对话等复杂功能的真实组合迁移继续按批次验收。

Prompt 分层真实组合第三批门禁（2026-10-31）：伙伴动态润色、日程、追赶、反思及 Prompt 聚合回归共 47 项通过；类型检查通过。结构化输出、生命周期和 MUTABLE 保护继续由原专项门禁负责。

Prompt 分层真实组合第二批门禁（2026-10-31）：生图、画像证据、Prompt 资产和功能合同回归共 33 项通过；类型检查通过。生图安全边界、图片协议和画像主体 / 原话校验仍由原专项门禁负责。

Prompt 分层真实组合首批门禁（2026-10-31）：朋友圈主角回复、主动问候、功能合同和 Prompt 资产回归共 12 项通过；类型检查通过。输出 JSON、长度校验和失败回退仍由原服务层验证。

Prompt 分层合同首批门禁（2026-10-31）：`prompt-feature-contracts`、`prompt-assets`、`model-context-assets` 共 15 项通过；类型检查通过。合同暂作为注册元数据，真实请求组合迁移按施工合同继续推进。

路飞横向 Electron 收口复跑（2026-10-30）：当前构建一次通过 Debug 全导航 / 人格 / Prompt 3 项、正式生图 1 项、本地模型 1 项、路飞 Chat 生活工具 1 项和主动消息回执 1 项，共 7 项、约 1 分 42 秒；本地协议门不等同外部模型质量。

生图 E2E 断言同步（2026-10-30）：正式生图测试核对路飞外观锚点包装仍包含用户原始图片描述；取消回环按稳定主会话 ID 定位并中止，夹具识别包装后的原始描述，继续严格检查模型、图片解码、落盘、备份恢复和取消后无引用 / 无文件。

路飞正式 Chat 工具回环验收（2026-10-30）：`luffy-chat-tools.test.ts` 启动独立 Electron 与本地 OpenAI 兼容 SSE，确认模型请求包含 `companion_post_moment`、`companion_create_asset` 和基于上一轮真实动态 ID 的 `companion_comment_moment`，Runtime 分别写入路飞动态、家具和评论，正式 Companion IPC 可读回全部结果；1 项通过。该证据验证工具可见性与本地持久化链，不证明外部模型选择质量。

路飞全旅程生产验收矩阵（2026-10-30）：`luffy-journey-acceptance.test.ts` 一次核对唯一主角、Role Pack 行为、千里阳光号 / 草帽、四位伙伴关系弧线、基础衣柜、Chat 生活工具、关键 Prompt 注册项和 Debug 人物资产目录；2 项通过。它是总入口护栏，不替代各功能的失败、持久化与跨角色细测。

Chat 生活互动补充门禁（2026-10-30）：`companion_comment_moment` 覆盖统一内置注册来源、路飞发布后评论正例、用户评论真实落库、无人物绑定拒绝和跨人物动态拒绝；主角回复继续复用 `moment-reply` 的解析 / 回退测试。验证命令：`npx vitest run __tests__/unit/companion-life-tools.test.ts`、`npx tsc --noEmit`、`npm run build`、`npm run docs:validate`。

提示词消费关系门禁：所有核心 / Role Pack Prompt 必须有合法稳定用途；已登记编译配方需在生产或 Eval 中存在实际调用，排除 import、注释、目录构造与同名假路径。负例覆盖未消费配方，正例覆盖真实相对路径、别名、namespace 和完整 Eval 配方的主对话隔离。用途元数据本批次不改变正式 UI，集中展示仍待 Playground 候选及统一回流。

朋友圈回复回归：用户评论写入与主角回复分开记录，作者类型 / 父评论 ID 在旧表增量升级后仍可读取；未配置辅助模型、模型失败、非法 JSON、超长或含标签输出均不回滚用户评论。真实模型费用不在 Unit 中执行，正式 UI 的线程呈现待候选验收。

主动消息生成回归：模型只在已有允许投递决定之后运行；禁用、静音、勿扰、无新动态、重复日和无窗口均不调用；模型失败或输出不合约保留确定性问候，投递回执和限次证据不受影响。

视觉锚点回归：生图配方可接受可选外观锚点，测试确认只带入 appearance 字段，不包含职业 / 经历 / 当前状态；无锚点仍发送用户明确描述，图片协议、权限、保存和一次调用边界不变。

Debug 目录回归：生产 domain 元数据直接决定社交、视觉和主动消息分组；测试不依赖中文名称、工具类别或正文猜测用途。

提示词覆盖回归（2026-10-27）：正文定义扫描检查 electron/main 及非 Playground 的生产 src；聊天 / 图片签发调用门禁覆盖主进程 / Eval，图片另验证原字符串、伪造 / 复制对象、别名、变量及错用聊天配方不能绕过。模板占位符与目录来源逐项一致，主对话真实 29 项与 6 组语义输入分离。NPC 评论覆盖生成成功、未启用 / 缺配置 / 未发布、格式错误和模型失败回退；自动画像在真实写入前拒绝助手来源和无原话依据候选。Embedding 验证原文 / 批量数据不被附加聊天指令。上述均用本地协议或模型替身，不证明付费模型效果；完整产品缺口见 [施工合同](./requirements/prompt-coverage-and-review-v2.md)。

提示词审阅回归：Unit 使用真实注册定义验证唯一计数、用途排序稳定、人物 / 共用范围和正文不被预览替代；浏览器覆盖候选与正式入口、主题 / 窄宽、sm / lg 字号下的共享间距和 caption 行高、复制失败、首次失败重试、刷新保留、动态无正文、调用读取失败重试及迟到响应隔离。独立 Electron profile 对照真实注册目录计数、正文、来源和版本；无模型配置，不运行模型或 Eval。样张不证明生产数量，也不证明模型质量。

Debug 能力证据补齐（2026-10-26）：新增真实 SQL 的每日名额、查询分页、状态单向推进、敏感字段排除、裁剪不释放名额、磁盘失败与重启恢复测试；窗口替身覆盖多接收者 nonce 隔离、错 frame、导航撤销和超时不重发。生活服务沿实际事件 / 动态 ID 验证父子关联，不以 UI 当前人物回填。四页正式 UI 使用真实契约形状的隔离响应，覆盖首次失败、刷新保留、重新沿新游标刷新、角色切换和指定父 Span 缺失；模型、工具与用户会话不运行。旧 unsupported 界面断言随新生产入口替换，历史对照样张仍显式标记旧版。真实 Electron 验证实际隐藏窗口、未登记辅助窗口、真实 Toast 呈现、来源往返、重复 tick 与完整重启；本地 SSE 到 Span / 历史的同 ID 回读也复验通过。最终结果归已冻结施工快照；全仓范围外旧 UI 用例在改前源码覆盖构建可复现，WISH-042 保留，不宣称全仓全绿。


关键诊断历史：内存 sql.js 验证生产 Tracer 投影、同 ID 生命周期、明确人物 / 会话来源、同时间分页及游标范围、按 ID 缺失、正文与凭据拒绝、4 KiB / 队列 / 保留数量与天数限制、磁盘待保存和外层事务不被回滚；导出重开后未完成 Span 只标中断。真实 Electron 用隔离 profile 和本地 SSE 核对实际 LLM Span → 历史只读 IPC，同 ID 记录完整重启后仍可读且进程身份更换。不以此证明主动问候呈现、全部行动覆盖或付费模型质量。

Debug 整体回归按实际 `debug-navigation.ts` 的七组 26 个入口检查独立壳、默认 / 失败 / 空范围 / 未支持、深浅主题、宽窄、正文比例和跨页稳定定位。旧综合断言按当前阅读入口迁移：画像短摘要直接可读、完整来源单条展开；候选调用主动选择并跳独立 Span；完整七 tab 与键盘操作留在正式调用测试。LLM 另覆盖 undefined / null / 显式空字符串 / 已保存正文，以及正文占位的有效、零和异常 contentLength；自然语言正文使用基础字号、行距与字体，工具 JSON 保留等宽。真实 Electron 对照目录正文 / key / 指纹和独立审阅落库；非空历史沿隔离本地 SSE → 生产 observer / 日志存储 → preload → 上下文保存范围 → 同 ID 调用回读，不将本地服务夹具当成真实模型质量。

正式人格验收回归：两主题 / 两宽度覆盖首次读取失败不冒充空库、历史选择及审阅读取迟到、保存跨报告返回、同文件刷新保留草稿和展开、读失败禁写、保存 / 清空失败保留、指定文件缺失不替代、刷新失败保留旧报告、原输入 / System Prompt / Judge / 完整回复、未知 grader、零耗时、重复场景阻止歧义审阅、矛盾计数、长文 / 字号行距、真实空范围与无接口。受控执行使用测试替身验证费用确认取消 / 焦点、启动失败、运行事件领先 IPC 返回不回滚、停止失败 / 重试及输出；不运行模型或真实 Eval。真实 Electron 在独立 profile 通过唯一测试报告验证实际读取、审阅保存 / 刷新 / 清空及 SQL 持久化，自动 JSON 保持不变；夹具不代表真实模型质量。既有人格 onboarding 流程同步到新场景入口与实际刷新名称。

正式 Skill 验收回归：两主题 / 两宽度覆盖首次失败不造空报告、快速历史切换迟到覆盖、缺失指定文件不替换最新、刷新失败保留所选报告与展开、读取其他文件失败标明旧来源、运行通知与迟到 idle 状态竞争、未知 grader、重复场景标识、保存计数矛盾、空场景 / 回复、长文与字号 / 行距缩放、有界索引跳过文件及真实空报告。Unit 通过真实临时报告读取后核对原值和证据呈现，不写报告或重新判分；真实 Electron 对照报告索引、保存文件 / 场景数或实际空范围，验证来源边界。测试隔离替身不执行 Eval，已有导航测试将无桥接预期更正为接口不可用。

正式运行事件回归：两主题 / 两宽度通过 App 聊天接收路径注入隔离测试事件，验证空缓存、80 字符摘要、工具错误摘要不冒充 error 事件、状态筛选、秒级时间、原始结构和返回焦点；追加 / 刷新保留身份与展开，510 条新事件裁剪至真实 501 条后选中失效不替选，未知空摘要、一般调用链入口及会话切换清空可用。Unit 验证同毫秒同内容仍独立、裁剪身份稳定、不解析摘要关联、原始结构与未知时间保留。候选验证明确 Span ID 跳转与分页前已读范围；布局 / 原文辅助字号均有先失败后修复反例。真实 Electron 只验证当前空缓存和边界读取，非空流由 App UI 契约测试证明，不宣称运行真实模型。

正式调用链回归：深浅 / 宽窄覆盖首次失败无计数、树与后台 links 分离、非 LLM 无请求入口、详情 / 原文 / 返回焦点、刷新保留选择和展开、孤立 / 循环 / 未知类型 / 截断、未知时间与耗时、长属性 / 字号缩放、缺失资产 / 请求 / Span 和真实空范围。Unit 使用实际 tracer 验证异步 links、原始快照不变、100 层链有界展示及循环 / 重复不丢标识；真实 Electron 对照实际 Span ID 并打开统计和来源。完整快照辅助字号有先失败后修复反例。额外主进程 tsc 与修改前内存覆盖版本对照，当前 69 项存量诊断且无新增；不宣称该额外检查通过，根 tsc / 生产构建单独验收。

正式记忆回归：两主题 / 两宽度覆盖首次失败无计数、类别 / 搜索只筛选已读页、分页刷新游标 / 筛选 / 展开保留、共享与人物范围、未知类别 / 空正文、未知时间 / 截断 / 部分来源 / 不可用、长文 / 字号缩放、返回焦点及画像缺失来源。画像正式流程同轮回归其同条记忆定位。SQL.js 证明本桶 / 共享范围、跨桶显式 ID 不可读、凭据排除后仍可翻页、空正文和裁剪标记及无回写；真实 Electron 对照首批记忆 ID 与查询边界入口。候选增加未读页类别反例，禁止先筛全量夹具再分页；工具栏标签布局反例确保短标签不被压成两行。

正式画像回归：两主题 / 两宽度覆盖首次失败无三组摘要 / 计数、已读三组短预览、跨桶全局资料与当前反馈、其他类别默认折叠、单条原文 / 来源 / 返回焦点、分页刷新游标及展开保留、未知时间 / 截断 / 部分来源、长文 / 字号缩放、同条记忆定位、缺失来源不替选及人物空范围。SQL.js 验证真实全局 / 反馈范围、凭据排除后仍可翻页、空正文和截断保留、记忆定位范围与无回写；真实 Electron 对照首批画像来源 ID 和查询范围入口。

正式关联回归：两主题 / 两宽度覆盖首次失败无计数、同事件分组、保存名与单边完整 ID、分页 / 刷新游标和展开保留、返回焦点、未知类型、非对象元数据、截断 / 长备注 / 字号缩放、创建日与人物空范围、明确来源事件及缺失关联定位。复现并修复共享日期处理器在日期未变时清空成功结果的缺陷，回归日程、最近事项 / 行为日志及朋友圈。真实 SQL 验证同人物显式目标定位、创建日 / 游标、跨人物隔离和无回写；真实 Electron 对照首批关联 ID 与空范围。

正式文化角回归：两主题 / 两宽度覆盖首次失败无计数、四类状态与分类筛选、分页搜索 / 刷新分类与游标及展开保留、正文 / 多条笔记、发生与创建时间、空 / 坏数组不回退及旧笔记未知时间、坏进度 / 缺状态、归档 / 未识别 / 截断、长正文 / 笔记和字号缩放、来源事件与缺失作品、人物空范围。SQL.js 验证旧书架 / 文化资产分页、归档不滤、人物 / 类型隔离与无回写；真实 Electron 对照首批作品 ID、分类入口及空范围。

正式衣柜回归：两主题 / 两宽度覆盖首次失败无计数、分页搜索 / 刷新游标与展开保留、槽位到单件及返回焦点、缺失 / 错配 / 被 trim 的原始引用、坏槽位、多条状态冲突、未知类型、零收录时间、坏版本 / 单件不显示版本、截断 / 长文和字号缩放、来源事件及缺失衣物精确跳转、人物空范围。真实 SQL 验证资产类型 / 人物隔离、未读引用随分页可读且无回写；真实 Electron 对照首批 ID 与空范围，不补穿搭状态。

正式主动消息回归：两主题 / 两宽度覆盖首次失败无边界 / 零条、不支持查询不伪装为空列表、真实原始响应展开、刷新失败保留、异常 ready 不当回执、unavailable、等待中的首读无操作、字号缩放和朋友圈相关导航。正式与候选共用纯阅读，真实 Electron 核对 unsupported 响应、无记录 / 表单控件和原文入口；不把该证据扩大为已实现投递索引。

正式通讯录回归：两主题 / 两宽度覆盖首次失败无计数、同名人物独立选择、双向定义、原文、共同事件未知 / 空 / 坏资料、源事件精确 ID 与缺失人物不替代、未知时间、截断、局部未读、长关系 / 经历及字号缩放。真实 SQL 反例复现多条在场关联重复事件，以及局部裁剪丢失截断状态；修复后验证去重、同人物 / 已发布过滤、坏 JSON 局部报告、截断 / 凭据隐藏及无回写。真实 Electron 核对人物 ID、关系定义数和原始记录入口。

正式朋友圈回归：两主题 / 两宽度覆盖首次失败无计数、正文预览 / 全文、分页正文搜索、卡司与用户互动分开、未知 / 空 / 坏互动、来源事件精确跳转与缺失动态不替代、发布日查询、刷新游标 / 日期 / 查询 / 展开保留、空正文、未知发布时间、局部未读 / 截断、长文 / 字号缩放和人物空范围。SQL.js 验证真实发布日与人物范围、用户互动 50 条边界和截断、来源关联及无回写；真实 Electron 对照当前已读动态 ID 与空范围。

正式成长回归：两主题 / 两宽度覆盖首次失败无记录、同人物 ID 的来源区分、当前正文 / 历史 / 反思单独详情、历史分页与刷新游标及展开保留、返回焦点、空覆盖不回退默认、坏反思条目保留、局部未读不判无反思、长正文 / 字号缩放及真实 Pack 默认。SQL.js 验证多源读取与历史分页不重复、坏 JSON 局部报告、跨人物目标不可读且无回写；真实 Electron 对照当前正文及全部来源身份。

正式足迹回归：两主题 / 两宽度覆盖首次失败无计数且搜索禁用、旅行 / 计划 / 地点 / 未知分组、分页搜索、坏日期与重复 / 空停留保留、正文 / 原文与字段、刷新游标及展开保留、返回焦点、来源事件精确 ID、长文 / 字号缩放和人物空范围。Unit 使用真实 SQL 验证人物 / 资产类型隔离和无回写；生产字段校验禁止借收录时间补造旅行日期。真实 Electron 将足迹首批计数与全部 ID 对照真实 IPC，空库只证明读取和边界。

正式家居回归：深浅 / 宽窄覆盖首次失败无计数、住所 / 空间 / 物件层级、分页后搜索与父级说明、完整字段 / 原文、刷新已读游标与展开保留、返回焦点、陈列 true / false / 异常、未知类型保留、错误父级类型、已读父链、未读父级显式查询缺失、来源事件 ID 跳转、长文 / 字号缩放与人物空范围。投影 Unit 复用生产字段校验，不对 ID 先 trim 再伪装原始关系；真实 SQL 验证未读父级可单独取出、跨人物引用不可读且无回写。候选默认 / 边缘状态继续共用纯阅读组件。

真实 Electron 家居：对照正式页面首个已读页的计数和全部记录 ID 与真实 IPC 响应，空范围必须说明不推断默认住所。该证据仍不把空库当作带内容历史已验证；层级、分页、异常与来源操作由 SQL.js 和契约 UI 分别覆盖。

正式位置回归：两主题 / 两宽度验证首次失败没有位置摘要、地点 / 细节优先、完整字段 / 原始保存值可达、目录局部失败重试及仅该人物世界定义关联、真实返回 key 定位、刷新失败保留、解析差异 / 零时间、长原文与字号缩放、家居 / 足迹无猜测目标，以及人物空范围。共享查询抽取后连同正式人物档案与此刻回归，后者继续覆盖位置到缺失当前快照的精确跳转；世界差异 Unit 确认只报告投影差异且不修改保存值。

正式人物档案回归：两主题 / 两宽度覆盖首次失败无资料、三项事实、完整嵌套定义及未知字段、缺资料与空对象、异常兴趣、长简介 / 字号缩放、刷新失败保留、注册目录局部失败独立重试、按角色及类型排除错误关联、返回真实 key 的目录定位、缺失引用不替代。SQL.js / 真实 Role Pack 查询负例先证明指定 missing 返回当前定义，再验证匹配检查；真实 Electron 流程另验接口，浏览器契约替身不证明历史注入。

真实 Electron 档案内容：在隔离用户目录读实际 Pack 简介，和正式摘要逐字比较，再展开完整资料及来源，核对全部来源按钮与真实资产目录返回值一致。仍不证明历史调用已注入这些定义，不配置模型或触发 Eval。

正式此刻回归：深浅 / 宽窄验证首次失败没有摘要、两项首屏、完整状态与来源展开、刷新失败保留、暂停提示、codec 回退、零时间不显示 1970、长补叙 / 字号缩放、相关页不猜目标、缺失引用和空人物不补世界。SQL.js 负例先复现 `now/location` 指定缺失 ID 却返回当前行，修复后验证实际与缺失 ID；纯时间格式检查缺失、非有限及越界日期。生产与候选的共享阅读绑定由 JSX 检查确认。

正式行为日志回归：沿用事项的分页、搜索、日期、角色、首次失败和刷新恢复检查，并验证完整行动日志边界、同表记录 ID 跳转最近事项、源记录消失不替代、空范围仍能进入调用链与成长。调用链源以拒绝 Promise 的契约替身验证跳转后的局部失败，不因测试遗漏目标接口导致 React 整页退出；真实 preload 完整形状仍由 Electron 测试核对。

正式最近事项回归：两主题 / 两宽度验证首次失败无计数、计划时间与中文状态、正文单条展开、下一页 / 已读范围搜索、刷新按所有已读游标重读、失败保留原始详情、返回焦点、日期重建分页和人物空范围。候选事项与行为日志共用纯时间线组件，既有长文、字号缩放与关联跳转继续覆盖。测试替身只验证契约交互；数据库有界分页 / 角色隔离由 `debug-companion-evidence` 的 SQL.js 查询测试验证。

正式日程共享阅读回归：SQL.js 真实查询结果到时段投影验证排序、原数组位置、来源归属及无回写；契约 UI 在深浅 / 1096 与 600 验证首次失败无计数、逐时段搜索、选中详情、刷新失败保留、来源展开与返回焦点、数组重排使原选择失效、空日期不查询、异常数组保留原文以及人物空范围。共享布局不把计划当执行，不按时间补关联事件；浏览器契约替身不作为真实运行历史证据。

Debug 系统 / 能力回归：候选深浅 / 宽窄与正式分源失败流程覆盖系统快照失败仍读工具、同名工具 / Skill 独立 ID、Schema 展开与刷新保留、MCP 失败数量未知、系统默认折叠及展开后刷新失败保留。来源投影 Unit 验证注册不升级为当前可用或实际使用，缺来源不伪造记录。

真实 Electron Debug 基线：`debug-production.test.ts` 使用全新临时用户目录，先核对 `app.getPath('userData')`，再读正式领域、资产、系统、工具、Trace、LLM 和验收报告接口；按实际导航逐页点击，在浅色宽屏与深色窄屏检查页头、错误、溢出并截图。无模型配置、外部模型请求、工具执行或 Eval 运行；空库只证明读取与明确的 unsupported 边界，不能证明全部有内容状态和历史查询已完成。

正式上下文回流复核：深浅主题与 1096 / 600 窗口验证首次失败无计数、12 条消息按 8 → 12 展开、保存长度、清单失败与详情失败分别恢复、原始结构与展开保留、Tab 保留、异常消息不转为零条，以及显式调用 ID 跳转。正式与候选均渲染纯 `SavedContextContent`，Unit 通过实际 JSX 绑定检查；数据在 UI 测试中是契约替身，不证明 Electron 数据库全链路。

Debug 回流复核 v4：`debug-context` / `debug-traces` 验证跨页目标 ID 到调用详情；正式 `debug-candidate` 补首次调用清单失败无零值 / 无成功空态、先选 A 后选 B 且 A 迟到不覆盖 B、资产查询失败仍保留 B 正文。`chat` 验证独立 Debug 隐藏主侧栏、返回后能创建会话；原正式提示词与阅读流程继续覆盖深浅 / 宽窄。普通浏览器只验证无 Electron 桥接边界，不当作真实 IPC 成功证据。旧综合候选流程中其余 8 项仍使用旧详情/画像布局预期，尚待逐项核验；不作全量 E2E 已通过声明。

生活事件关联 v3 P0 门禁（`debug-links.test.ts`）：同事件多边独立 ID、保存名与当前目标名区分、只用响应提供定位、图片 / 卡司不补预览、元数据非对象仍保留整条边分别验证。关联创建日先于分页，类型与搜索只查已读；分页 2 → 5、人物 / 日期 / 筛选 / 选中 / 展开 / 已加载页刷新保留，未知时间 / 局部坏行 / 截断 / 缺引用无替代结论。长保存名与备注完整可达，资产跳转按 ID 而非保存名，返回焦点、事件定位、深浅 / 宽窄 / 字号缩放、主名称色和辅助对比度有隔离覆盖。旧日程 → 事件 → 关联 → 资产穿透测试改用独立相机引用边，不删除导航验证。

文化角 v3 P0 门禁（`debug-culture.test.ts`）：四类状态字段不互借，多笔记稳定 ID、发生 / 创建时间、显式空数组不回退、旧笔记无假日期、坏数组保留作品及原始结构、进度复用生产一致性校验分别验证。保留归档与未知类型，不将收录时间当体验；人物 / 分类 / 搜索 / 选中 / 已加载页刷新一致，首次失败无统计、缺引用不选替代、分页后笔记搜索、返回焦点及来源事件定位可操作。深浅 / 1096 与 600 / 字号缩放、长名称 / 4000 字内笔记、主 / 辅助文字与非选中分类 Tab 的对比度有隔离覆盖；不是实际阅读进度或笔记写入验收。

衣柜 v3 P0 门禁（`debug-wardrobe.test.ts`）：衣物 / 套装 / 状态分组、合法旧单件、无状态的有界页、多状态冲突、未读槽位目标、分类不符与共享校验失败分别验证；不挑状态或按名称补引用。分页 2 → 6、搜索 / 选中 / 已加载页刷新保留、角色空范围、首次失败无统计、未知类型 / 截断 / 缺失时间 / 缺引用、槽位与来源事件跳转、返回焦点、长名 / 正文及原始结构可达。默认夹具通过生产一致性与同人物分类引用检查，收录时间不等于换装时间；深浅 / 宽窄 / 字号缩放和辅助对比度 ≥ 4.5:1 有隔离覆盖。无真实换装或图片读取验收声明。

主动消息证据 v3 P0 门禁（`debug-proactive.test.ts`）：unsupported 与未读 / 加载 / 不可用 / 首次失败分开，不能伪装成功空历史、0 条投递或送达证明。无源消息夹具已删除，Unit / 旧导航 UI 的“所有页面必须有记录”断言改为对 unsupported 的明确反例验证；其他页关联完整性不变。刷新保留已读边界及展开来源，无旧响应不显示默认结论；全局无记录 / 历史截断样张仍保持 unsupported。覆盖来源展开 / 重读 / 朋友圈不预选、深浅 / 1096 与 600 / 字号缩放；不触发问候或读取真实设置。

通讯录 v3 P0 门禁（`debug-relations.test.ts`）：验证双方向关系分别保留、同名人物按 ID 选择、未登记姓名回退标识、不补忙闲 / 里程碑、未提供经历与已读空经历分开。局部经历损坏 / 缺时间 / 记录截断不补证据，限量无伪下一页；刷新保留角色 / 搜索 / 详情、首次失败无计数、缺引用不选替代。事件按显式 ID 跳转，成长上下文不预选，返回焦点、长摘要与完整正文、深浅 / 1096 与 600 / 全局字号缩放及辅助对比度 ≥ 4.5:1 有隔离验收。不是完整交往历史或真实关系写入验收。

朋友圈 v3 P0 门禁（`debug-moments.test.ts`）：默认正文 / 发布时地、按发布时间排序、卡司同框与评论及用户赞评分源、未提供互动与已读空互动、局部坏记录和有界截断分别断言。发布日先于分页，搜索只查已读；分页与刷新保留人物 / 发布日 / 搜索 / 详情，缺失时间不补当前日。覆盖首次失败无计数、空正文、缺引用、来源事件精确跳转与上下文不预选、返回焦点、8000 字内正文 / 280 字内评论、深浅 / 宽窄 / 字号缩放及辅助对比度 ≥ 4.5:1。无真实发布或赞评写入验收声明。

成长与反思 v3 P0 门禁（`debug-growth.test.ts`）：同人物 ID 的当前覆盖与反思状态按来源分开选中；明确默认不冒充用户覆盖，空正文 / 空查询不补默认，反思局部异常保留当前和历史且不报零。历史分页 1 → 2、刷新保留人物 / 选中 / 已读页、时间缺失、缺引用、首次失败、返回焦点和原始来源可验证。长覆盖在生产 800 字上限内，当前与同版本历史一致；默认预览与完整正文分开，深浅 / 1096 与 600 / 字号缩放及辅助对比度 ≥ 4.5:1 有隔离覆盖。不是实际反思触发或 Electron 数据查询验收。

足迹 v3 P0 门禁（`debug-footprints.test.ts`）：记录类型 / 状态决定分组，未知状态不归实际旅行，明确日期排序且不从创建日补齐。验证正文 / 停留 / 原始数据完整、搜索停留命中、人物空范围与搜索无匹配分开、未读 / 首次失败无计数、缺引用不选替代、刷新保留搜索 / 选中 / 日期缺口 / 分页、返回焦点。正常夹具通过生产旅行一致性校验；未知状态和缺日期的只读异常记录标明不完整，不声称已确认出发。覆盖深浅 / 宽窄 / 字号缩放、主正文色及辅助对比度 ≥ 4.5:1；停留断言从默认层迁到展开层，不删除内容证据。

家居 v3 P0 门禁（`debug-residence.test.ts`）：住所 / 空间 / 物件只按同人物显式关系嵌套；无资产不补世界默认，未知陈列与 false 区分，父级未读与未归置区分。覆盖搜索命中子项、未知引用不选替代、父级跳转、来源 / 字段展开、返回焦点、首次失败无计数、刷新保留筛选及已加载分页，另一人物没有下一页不显示读取动作。长名称 / 4000 字内描述、深浅宽窄、字号缩放、主名称正文色和辅助文字 ≥ 4.5:1 有隔离覆盖；颜色测量同时支持 rgb 与 color(srgb) 序列化。旧阅读任务回归按新首屏 / 展开职责验证，不取消陈列依据和父子结构断言。

当前位置 v3 P0 门禁（`debug-location.test.ts`）：默认地点 / 细节为主要阅读层，完整快照保留来源、字段和存储原文；没有位置状态行、未设定、首次失败 / 未读取分别断言。刷新失败保留人物 / 展开及回退模式；世界更新时间不冒充到达时间，关联家居 / 足迹不预选无因果记录。长文样张区分 codec 40 / 80 字解析值和完整存储原文；覆盖深浅、1096 / 600、sm / lg 缩放、回退提示对比度 ≥ 4.5:1、未知引用、原始结构和注册目录。内置浏览器读取 / 点击 / 截图与自动 UI 分别记证，不作为真实 Electron 查询证明。

人物档案 v3 P0 门禁（`debug-character.test.ts`）：简介与三项稳定事实优先；完整 profile、默认世界与原始样张可展开，注册定义不作为历史注入证据。覆盖另一人物缺失资料、空结构、部分缺字段、首次失败 / 未读取无伪造资料、刷新保留人物与展开、未知引用不选替代人物、成功无资料、长文原文及未知字段、深浅宽窄和字号缩放。Unit 补不可变样张与状态边界；自动 UI / 静态截图不替代内置浏览器验收。首次浏览器拒绝保留为历史记录，2026-10-19 已补验实际默认阅读、完整来源、缺失资料及刷新保留并保存截图。

此刻 v3 P0 门禁（`debug-now.test.ts`）：默认只露出活动 / 位置 / 明确更新时间，完整状态可展开且保留数值及补叙；角色无记录、首次失败与未读取不得补造默认快照。暂停与回退提示可见，刷新失败保留该模式及展开状态；时间 0 不显示 1970，分值样张遵守生产尺度，不从未暂停推断健康。覆盖缺失引用、未设定、长文本、上下文导航、深浅宽窄和字号缩放；导航至计划不得自动选中没有已存关联的时段。仅证明隔离候选，正式 codec 与查询另行接线验收。

行为日志 v3 P0 门禁（`debug-activity.test.ts`）：主列表与实际 activity 事件源一致，不渲染伪造的反思 / 工具日志；完整行动台账缺口可见。调用链、成长反思、明确来源事件跳转可操作；单事件正文 / 完整字段、失败保留选中与分页、首次失败无零条、窄屏返回焦点及深浅 / 字号缩放有独立覆盖。事件阅读共用逻辑继续运行最近事项和既有 Debug 契约回归，不能用来源入口存在证明完整日志能力已实现。

最近事项 v3 P0 门禁（`debug-recent.test.ts`）：默认不限定日期，按计划时间倒序，标题为正文档、正文默认不在列表铺开；完整字段折叠且可展开。首次未读 / 环境不可用 / 失败无零条结论，刷新失败保留筛选、展开详情及分页读取进度；分页 2 → 3 条与失败前后分别断言，未知全量保持未知。历史引用、缺失时间、缺失引用、长标题 / 正文、成功空结果、搜索无匹配、深浅 / 窄宽及字号缩放均有隔离覆盖；既有 Debug 契约回归继续运行。

日程 v3 P0 门禁：计划时段数量与人物 / 日期 / 搜索范围一致，全部人物按时间排序，不显示虚构执行标记；成功日期无记录与搜索无匹配分别断言。首次未读取后刷新失败不得产生时段、零条或成功空态；刷新失败保留筛选、选中详情和返回焦点。覆盖接口不可用、无有效时段、缺失引用、长活动 / 地点、深浅主题、1096 / 600 及 sm / lg 字号缩放；历史引用定位与来源关联继续保留。仅验证隔离候选和既有生产接口契约替身，不证明真实 Electron 读取。

提示词管理器 v3 P0 门禁：默认、局部失败和缺失引用分别验证；未读取、首次失败及不可用时不渲染目录、零条或成功空态，首次失败后刷新不得产生假快照。刷新失败保留选中正文与筛选；关联读取失败不显示零次结论，正文仍可读。覆盖长名称 / 多段长文、标准字号及 sm / lg 比例、深浅主题、1096 / 600、来源展开和窄屏返回焦点；原正文高度 / 对比度门禁不降低。未施工视角不受 v3 排版影响。以上是隔离候选验收，不是正式生产数据验证。

Debug 呈现 v3 正式回流门禁（2026-10-23）：正式提示词回归覆盖 2 主题 × 2 宽度的首次失败、刷新保留、正文字号 / 行高、变量 / 版本 / 关联调用和窄屏返回；正式阅读回归覆盖日程时间 / 活动 / 地点摘要与完整详情、画像三块摘要与来源折叠、足迹分类、刷新失败保留、LLM 七项 TabStrip、深浅主题与窄宽。生产页面只注入真实 IPC 契约替身，不把 Playground fixture、来源路径或实验控制器写入产品；212 个 Unit 文件 / 1414 项、根类型、生产构建、资产与文档门禁通过。开发服务固定端口测试单独运行时排除，不把端口冲突误判为产品失败。

前端排版与信息呈现规范（2026-10-14）：`agent-skills/frontend-guidelines.md` 的「排版与信息呈现规范」沉淀从 Alice 吸收的文字角色、层级比例、间距、轻边界、工具栏、正文优先与数据反馈规范；不规定一次施工一个 Tab 或逐页审批。验收依据实际字体 / 行高 / 几何尺寸和状态交互，不以复用组件或测试通过推定视觉规范已达标。未读取与成功空结果分开验证，计数只声明真实读取范围。本轮只更新规范，不代表已修改现有 UI。

Debug 信息重排回流门禁（2026-10-14）：用户已批准具体候选。候选默认当前人物，另一人物画像不得混入；全部人物选项和共享记录仍可查看。正式组件通过专用 IPC 契约响应验证日程三项、画像三块摘要、变量及完整来源折叠、刷新失败保留和足迹分类，七种调用详情使用真实 TabStrip 并验证键盘切换。默认字段显式声明，完整记录保留；深浅主题及 1280 / 600 窄宽均覆盖。浏览器契约替身不证明 Electron 数据库读取，数据库不变、范围隔离和分页由 debug-companion-evidence Unit 覆盖；内置浏览器另验实际入口、页面读取、点击及截图，无桥接时明确显示未读取。

共享页头登记为 `layout.page-header`，故事 `foundation.page-header` 从故事注册表进入「布局与滚动」；真实调用绑定 Unit 以及默认 / 窄宽长说明和操作槽 E2E 随正式 Debug 回流验收，目录与分组一致性门禁不得绕过。

Debug 基础阅读门禁（2026-10-14）：PlaygroundPageHeader 和正式 Debug 引用共享 PageHeader；正文跟随全局基础字号，1096 × 704 下候选分栏正文至少 420px，目录保留 340px。可见正文测量 4.5:1 对比度，技术标识与说明折叠仍可读取；搜索、人物范围、日期定位、家居 / 足迹分组、失败保留和返回焦点继续覆盖。正式目录与 IPC 不由候选夹具替代，具体候选许可记录在施工合同。

Debug 正式回流门禁（2026-10-14）：只读查询测试覆盖缺表不创建、读取前后数据库不变、角色 / 共享桶与画像反馈范围、同时间稳定分页、游标范围绑定、非法参数、坏记录局部失败、凭据隐藏、角色日界、显式目标与跨人物目标拒绝。世界展示对照真实 codec；设置诊断验证旧值解码而不加密迁移，唯一模型工厂只读装配不写盘。导航与候选共源，资产元数据有角色 / 用途断言，IPC 四处同步。用户授权无法取得屏幕权限时继续回流，本批不执行绕过权限的浏览器验收，也不声称完整 UI 交互 / 深浅 / 宽窄通过。独立主进程类型债仍由 WISH-043 管理；真实失败输出与 HEAD 同选项比较分开保留，不把比较当作该门禁通过。

Debug 关联定位回归（2026-10-14）：Unit 实际渲染昨日显式目标，验证初始日期、目标详情及当天记录未混入；不存在的目标保留默认范围且不伪造详情。界面回归覆盖调用来源进入资产后的窄屏返回焦点；该新增交互尚未获得内置浏览器验收证据，不计作已通过。

Debug 阅读任务回流门禁（2026-10-13）：不选择记录也须看到日程时段、画像三类摘要、家居父子归属、旅行停留和实际 / 计划 / 旧地点边界。覆盖目录来源 / 人物用途、平台共用、未读取、历史截断、空目录 / 空报告、刷新失败保留及返回焦点。候选 Unit 检查摘要复用原字段、关系引用及用途缺失不猜注入；界面回归已补充，最终验收按用户要求使用内置浏览器，拦截期间不得把旧回归或截图称为本批通过。P1 专用读取还须证明无播种 / 建表 / fallback 写设置、参数与角色范围、分页和局部失败，生产读取不可由 fixture 代替。

Debug 可读性候选门禁（2026-10-13）：用户窗口 1096 × 704 下，提示词分栏内容高度至少 420px、目录宽度 340px、短条目高度小于 105px、正文至少 14px 且完整样张正文位于初始可视内容区；深浅主题实际解析后的预览文字对比度至少 4.5:1。版本 / 来源可展开，原筛选、返回、显式关联、无滚动条导航及六生活面回归保留。仅验证 P0。

Debug 展示候选门禁（2026-10-13）：`debug-candidate.test.ts` 在深浅主题与 1280 / 600 宽度实际打开七组 26 入口，验证默认提示词管理器、正文 / 变量搜索、人物过滤、日期空态、人物与共享记忆、日程 → 事件 → 物品及调用 ↔ 资产的显式关联；同时覆盖运行中、刷新失败保留快照、质量证据、键盘与返回展厅。窄屏返回列表 / 目录保留筛选。另在用户截图的 1096 × 704 窗口验证导航无可见滚动条、滚轮可滚动及键盘可达底部；家居物件 → 空间 → 住所、未归置 / 未展示、旅行停留 / 未出发 / 旧地点日期、用户画像真实聚合范围及朋友圈来源均实际操作。`debug-candidate-isolation.test.ts` 按产品体验注册表覆盖所有候选来源，检查无生产调用、无复制生产正文、六生活面覆盖、物件 / 文化不混型、跨页与资产引用不悬空；运行中调用链与事件不沿用最终失败，无 Span 不生成节点。截图仅证明 P0 隔离展示，不证明生产接线或 Agent 行为。

Prompt 编译质量门禁（2026-10-13）：主对话必须按固定语义模块顺序编译；后台行为必须通过统一行为编译入口，并分别验证事实锚定、稳定身份不可覆盖、输出格式、解析失败回退和副作用边界。资产追踪测试检查每个模型调用的稳定 key，`npm run assets:check` 检查新增 Prompt 源文件已纳入治理清单。


伙伴行为 Prompt 契约门禁（2026-10-12）：日程剧本、朋友圈润色、生活补叙和人格反思必须登记稳定行为 key、触发条件、人物输入、运行时输入、输出协议、校验、回退和副作用；测试必须确认这些字段来自生产注册表，Role Pack 行为补充文件只作为可选覆盖，不复制完整行为 Prompt。

人物世界空态对齐门禁（2026-10-12）：六个生活面无数据时，提示文字必须在空态容器内水平、垂直居中；家居完全为空不得渲染“总览”tab，其他 tab 的分类 / 状态入口仍按实际数据保留。Playground 与正式共用空态基础组件或等价布局，不能因状态切换产生空白顶部区域。

人物世界六面刷新与空态回流门禁（2026-10-12）：正式 `WorldHub` 的朋友圈、衣柜、文化角、家居、通讯录和足迹必须共用人物世界标签行右侧的刷新入口；刷新必须驱动对应真实读取链路并反馈忙碌态，内容区不得重复渲染刷新按钮。各面无数据时沿用 Playground 已确认的空态，不得因正式环境缺少桌面连接而引入额外筛选或空白槽位；Playground 的隔离刷新和状态样张继续保持独立。

角色架与设置视觉边界门禁（2026-10-12）：角色架卡片在 1166 / 600 宽度、四主题下保持无横向溢出和切换操作可用；正式设置页头、导航与 TextField 输入边界在 1096 / 746 宽度、两主题下通过几何与交互回归。角色数据、召唤和保存契约不变。

生图实验入口门禁（2026-10-12）：Playground 目录必须将生图实验归入 Agent 实验工作域，并登记真实 source paths；入口只复用既有生图链路，不新增 Renderer 直连、权限绕过或媒体存储契约。

伙伴整点时间控件门禁（2026-10-12）：勿扰开始 / 结束使用共享 Foundation `TimeSelect`，覆盖 00:00–23:00、键盘选择、禁用态与 Playground 隔离故事；同起止关闭、跨午夜解释、持久化与通知调度沿用既有业务测试，不新增数据或 IPC 契约。

相处补充说明移除门禁（2026-10-11）：正式与 Playground 不得渲染该入口，`RendererSettings`、设置 IPC、备份白名单、Prompt 注册表与运行时组装不得保留 `companionResponseNote`；启动时清理旧键，其他设置和记忆链路继续可用。

Playground 设置状态控制布局门禁（2026-10-11）：模型、Skills、MCP 及设置内记忆样张的状态切换必须位于 `settings-candidate-controls` 框架外槽位；对应设置内容区不得再出现第二份控制器，无状态分区不保留空白控制行，正式 Settings 入口不受影响。

Skills Foundation 动作门禁（2026-10-11）：Skills 列表进入详情和详情返回必须使用 `ActionButton` 的明确变体；低强调动作必须保留 hover / focus 表面，不得用业务 class 把 Foundation 的交互反馈抹掉。

生图实验输入门禁（2026-10-11）：生图意图输入必须使用 Foundation `TextField` 的产品输入表面与 `radius-md` 圆角，不得用更小的局部 `rounded` 覆盖产品体验规格。

记忆搜索输入门禁（2026-10-11）：记忆搜索外层容器负责边界时，内部 `TextField` 必须使用 `appearance="embedded"`，不得叠加默认焦点边框或阴影。

正式 Chat 工具槽门禁（2026-10-11）：`chat-toolbar` 不得额外设置 `bg-primary` 色带；必须保留工作区按钮、侧栏重开按钮、键盘可达性和固定高度，视觉上与 Playground Chat 页面基线一致。

回答方式文案门禁（2026-10-11）：伙伴设置回答方式卡片只保留标题与示例；四种选项仍须保留可选状态、键盘操作和自动保存契约。

Chat 工作区与消息层级门禁（2026-10-11）：工作区入口必须保留且展开 / 收起不改变主内容几何；Playground 用户消息不显示用户头像，伙伴消息保留伙伴头像。

Chat 侧栏展开入口门禁（2026-10-11）：正式 Chat 收起侧栏后必须显示可点击的左上角悬浮展开按钮，使用 `PanelLeftOpen`；按钮恢复时不得被工具槽的 `pointer-events-none` 外层拦截，点击后按钮隐藏并恢复侧栏。

Chat 侧栏按钮几何门禁（2026-10-11）：收起后的浮动展开按钮与展开状态的收起按钮垂直中心偏差不得超过 1px；收起完成后的延迟显示和点击展开行为仍须保留。

会话列表滚动条门禁（2026-10-12）：正式 Chat 与 Playground 的会话列表必须使用 `scrollbar-hover`；滚动槽位不得因显隐改变布局，默认滑块透明，悬停或 `focus-within` 时显示。

Chat 欢迎态滚动门禁（2026-10-11）：普通初始欢迎态 `chat-messages` 的 `scrollHeight` 不得大于 `clientHeight`，欢迎内容中心与消息区域中心的垂直偏差不得超过 16px；超长文案可正常滚动，有消息后的正常消息流仍保留内部滚动能力。

Playground 记忆分类工具栏布局门禁（2026-10-11）：搜索关闭时 `memory-actions` 只能占用图标按钮槽位，记忆四类 Tab 在常用宽度下不得因搜索占位产生横向滚动条；搜索展开后工具栏整体位置保持稳定，分类切换和焦点恢复继续可用。

Playground Agent 实验控件来源门禁（2026-10-11）：生图、对话试验、模型能力、工具手测及 Agent 实验导航不得直接声明原生 `button` 或风险 `input[type=checkbox]`；文字动作、输入、下拉和复选框必须来自 `src/components/foundation/`，实验 IPC、模拟状态和生产隔离边界保持不变。

Playground 人物世界刷新入口去重门禁（2026-10-11）：六个生活面每次只渲染一个与当前 tab 对应的刷新按钮，统一位于人物世界分区标签行右侧；衣柜内容筛选栏不得再渲染第二个刷新入口。

正式衣柜读取失败态门禁（2026-10-11）：正式人物世界衣柜在无桌面桥接或读取失败时，只显示衣柜错误提示与重试入口，不出现“正在穿着”、全部、套装、衣物分类筛选、空穿搭或库存内容；恢复读取后衣柜视图 tabs 正常出现。

浏览器预览入口门禁（2026-10-10）：无 `window.electronAPI` 的普通 Vite 页面必须能看到并打开 Playground / Debug；人物世界保持友好“需要桌面连接”提示，不调用或伪造真实数据。Electron 正式入口仍由持久化 developerMode 控制。

人物世界正式资产只读门禁（2026-10-10）：正式 WorldHub 六面切换后，衣柜、文化角、家居和足迹不得出现新增、编辑、删除或生图按钮；衣柜仍可浏览分类与换装，真实读取、图片查看、错误重试和角色隔离继续可用。资产维护失败草稿用例不再挂在正式人物世界入口，独立维护入口与底层 IPC 不受影响。

人物世界正式入口校正门禁（2026-10-10）：正式六面回归断言朋友圈关闭评论时不存在隐藏评论槽，打开后卡片只在需要时增长且草稿可收起恢复；衣柜、文化角、家居和足迹不出现列表尾部手工新增入口。既有真实读取、互动、换装、角色隔离与失败恢复测试继续运行；新增服务能力不以已移除的页面入口作为测试前提。

模型用途安排与正式侧栏回流门禁（2026-10-10）：正式 / Playground 模型用途行在四主题、1166 / 600 宽度下验证固定开关几何、启停 aria 状态、禁用期间的稳定尺寸、排序 / 删除 / 保存失败恢复；正式 Chat 侧栏验证收起后才显示展开入口、展开点击后入口立即隐藏、`inert`、焦点交接与减少动效。

人物世界候选布局门禁（2026-10-10）：Playground 六面主角贯穿回归检查朋友圈候选与其他生活面共用满高容器契约，并逐面断言不出现正式页的“添加”写入按钮；朋友圈独立状态样张继续覆盖深浅主题、1096 / 640 宽度、图片网格、空态、赞评隔离和横向溢出。正式页面的真实资产新增契约由既有正式回归保护，本轮不宣称已回流。

人物世界工具栏与状态控制门禁（2026-10-10）：Playground 六面状态样张控制区位于右侧产品框架外，文化角 / 家居 / 衣柜 / 通讯录 / 足迹的刷新入口位于各自内容工具栏；朋友圈复用正式标题与刷新头部，且 Playground 刷新只产生本地视觉反馈，不调用 IPC。正式文化角、家居、足迹与通讯录不再渲染空白顶部刷新槽，真实读取 / 重试仍由正式组件持有。定向 UI 18 项、Unit 1332、根类型、构建、资产与文档门禁通过。

Playground 人物世界统一工具栏门禁（2026-10-11）：六个生活面共用 WorldHub 标签行右侧刷新槽；朋友圈候选不再显示重复标题、说明或关闭按钮，标签行下直接进入动态内容；正式 WorldHub 未传入候选动作时保持原行为。深浅主题、宽窄视口定向 UI 9 项与根类型检查通过。

侧栏切换阶段回归（2026-10-10）：E2E 在收起完成后才等待浮动按钮出现，并在展开点击后的恢复过渡中断言浮动按钮立即隐藏，防止两个入口重叠。

侧栏按钮垂直对齐补充（2026-10-09）：候选测试比较收起按钮与伙伴信息区的中心线，容差 1px，同时保留顶部边界与横向不重叠检查。

侧栏顶部回归补充（2026-10-09）：候选侧栏顶部对齐测试同时比较伙伴信息距侧栏顶部不超过 8px、品牌区与收起按钮中心线一致、品牌区右边界不越过按钮左边界，避免只检查按钮位置却漏掉身份区整体下移。

Chat 侧栏动效候选门禁（2026-10-09）：深浅主题、1166 / 900 宽度检查顶部展开 / 收起控件纵坐标误差不超过 1px；逐帧验证中间宽度而非只断言 transition 声明，确认固定内部节点未卸载、inert、焦点交接、快速反向操作和减少动效下即时收口。正式默认布局继续由现有 Chat 整体回流回归保护。

Chat 整体回流门禁（2026-10-09）：正式深浅主题、1096 / 600 宽度验证侧栏基础 10px 圆角、无重复标题 / 横线、无项目工作区可打开收起、正文与输入宽度 / 左边界一致、生图入口不自动发送且不覆盖草稿；注入真实形状 thinking 事件验证稳定思考卡、长文滚动、折叠与减少动效。继续回归欢迎快捷动作、输入法 / 长文 / 停止、附件、会话搜索 / 删除槽、生成图读取失败 / 重试 / 会话迟到隔离、审批、文件预览与折叠状态保留，不以样张通过代替正式调用证据。

Chat 工作区常驻入口候选（2026-10-09）：深浅主题、1166 / 900 宽度验证六态按钮存在、初始收起、鼠标 / Enter 展开收起、状态切换不重置展开或已选浏览器、最后一个内容关闭只收起工作区而不改变聊天状态；保留外边界及 hover 几何断言。既有 md 以下隐藏工作区规则不变，正式右坞不受本候选影响。

侧栏与组合输入回流门禁（2026-10-09）：chat-input-boundaries.test.ts 在深浅主题、1096 / 600 宽度验证搜索和消息输入边框为 0、无内层焦点阴影，外框保留 1px 边界与焦点；检查 Escape 收起搜索后消息草稿保留、底栏无重复分隔、人物世界导航可用，并保存焦点截图。真实发送与会话管理继续由既有 Chat 回归覆盖。

衣柜文案回归（2026-10-09）：六面错误态 E2E 明确断言衣柜错误标题及断连说明使用「衣柜」，该分区没有旧「物什」文本；内部组件名和旧物什入口不做批量替换。

正式布局遗漏回归（2026-10-09）：设置九区几何测试使用 480px 短窗口，比较各区标题的绝对左边界（容差 2px），并验证共享容器 scrollbar-gutter 为 stable，避免相对内容容器的测试漏掉整体偏移。六面无桌面桥接时比较基础错误区域边界（容差 2px）、说明字号 / 行高、无横向溢出和重试可达；居中文本宽度由文案决定，不拿文字左边界当外框边界。继续验证文化角 / 家居 / 足迹 / 朋友圈恢复读取、通讯录只读与切角迟到响应隔离。

设置页头回流门禁（2026-10-09）：新增正式九区深浅主题、1096 / 746 宽度几何验收，与候选同样检查标题、内容边界、字号字重行高及 16px 首块间距；正式页不出现实验标记。兼容 Unit 检查记忆嵌入无重复标题 / 内部滚动、Skills 保留刷新；独立调用默认不变。业务回归继续覆盖保存失败离页、模型 / MCP 恢复、真实记忆 / Skills 管理和角色架返回，不以页面静态存在代替操作验收。

设置页头候选门禁（2026-10-09）：design-language.test.ts 在深浅主题、1096 / 746 宽度逐项检查九区标题与内容左边界、顶部位置、字号字重行高及 16px 首块间距，几何容差 2px；覆盖模型空态、记忆空态、MCP 错误和 Skill 详情返回及横向溢出。settings-header-embedding.test.ts 验证显式页头开关保留字段、默认页头与正式间距不变。验收仅适用于 P0 候选，不代表正式九区已统一。

设置返回回流门禁（2026-10-08）：四项正式设置深浅窄宽用例检查无重复标题、基础返回可操作并退出设置；候选返回四项继续验证实验区隔离。另回归四主题窄宽保存失败阻止离页与角色架来源分区恢复，共 18 项通过，不改变保存契约。

设置样张返回门禁（2026-10-08）：设计语言 E2E 增加深浅主题、1096 / 746 宽度的四项检查，断言无重复侧栏标题、返回复用 ActionButton、点击后显示 Chat 样张并留在 Playground。既有间距与输入门禁不变，整份设计语言 14 项通过。

人物世界六面门禁（2026-10-08）：正式入口覆盖四主题与窄宽；真实字段、角色 / 引用隔离、迟到读写、维护失败草稿、返回焦点 / 滚动、图片解码 / 错误重试及 Playground 无副作用分别验收。真实 SQLite 触发器验证关联替换和事件清理中途失败整组回滚；真实 Electron 验证换装版本冲突、重载和备份恢复到新目录后媒体读取 / 定位。提交范围单独导出文件快照进行 Unit 与构建，避免借用未提交的其他功能。完整浏览器 459 项通过；独立主进程类型检查仍未通过，WISH-043 保留，无 linter 脚本，不能宣称这两项全绿。

人物世界断连恢复门禁（2026-10-08）：正式入口测试撤下桌面桥接后，文化角 / 家居 / 足迹必须结束初始加载、显示连接错误；朋友圈不得以空动态掩盖连接缺失。恢复桥接并点击重试后重新读取真实响应，错误清除并显示真实空态。4 项新增 UI 与角色混入、迟到切角及既有朋友圈失败恢复共 7 项通过；测试只控制桥接存在性，不新增正式 fallback 或播种数据。

通讯录头像门禁（2026-10-08）：深浅宽窄浏览器断言两个头像真实加载、详情复用、无头像 / 失败占位及既有卡片几何稳定，生成图只作为隔离样张。

通讯录候选门禁（2026-10-08）：Unit 验证人物 / 关系 / 经历稳定引用、伙伴归属及旅行解析同源 / 缺失 / 未出发 / 取消负例；E2E 覆盖深浅主题、1096 / 600 宽度、网格列数、卡片圆角与 hover / focus 稳定、键盘进入、两层返回焦点、长名、无经历、头像失败、空列表。原通讯录 IPC 隔离回归改测新候选，正式召唤不受影响。

形态最终门禁（2026-10-07）：控件、分类标签、输入及五种规范显示值统一期望 10px，替代较早 14px 候选；按钮几何回归新增原生图标按钮样张，深浅宽窄及实验隔离检查保留。

形态规范更新门禁（2026-10-07）：控件、图标按钮、分类标签和独立输入期望值改为 14px，五种规范展示值同步；输入语义覆盖负例用 18px 避免与默认重合。深浅宽窄、hover / focus / 切换几何与局部实验隔离检查保留；替代下文较早的 6px / 10px 期望值。

分类标签候选门禁（2026-10-07）：设计语言深浅主题、1096 / 746 宽度测量 surface 标签外框 1px 边框、6px 圆角与 hover / focus / 切换几何稳定；正式与 underline 默认不受此作用域影响。

固定形态候选门禁（2026-10-07）：设计语言 E2E 在深浅宽窄下测量五种规范圆角及显示值，验证局部滑块不修改固定规范；基础按钮 / 图标按钮为 6px、输入为 10px、故事及卡片样张为 16px、对话框为 22px，hover / focus 外框不变。输入圆角注入检查改为语义 `--radius-input`；此门禁限显式候选作用域，不宣称正式或所有业务局部形态已统一。

输入边界候选门禁（2026-10-07）：`text-field-appearance.test.ts` 验证显式外观不泄漏到 DOM、默认调用保留与多行原生属性；`design-language.test.ts` 在深浅主题与 1096 / 746 宽度检查独立字段 1px 边框、圆角继承、错误 focus 保色、hover / focus / 禁用几何稳定、输入可编辑、组合搜索无内框。删除重复导航后仍验证人物世界、设置和返回可达。只证明受检候选，不代表全产品输入审计完成。

基础布局五组门禁（2026-10-07）：Unit 验证五组样张同时存在、移除说明段且无内部滚动；深浅宽窄测量横 / 竖 / 方图比例与真实加载，三种密度作用于页面边距、模块内边距及并列间距，左对齐 / 居中几何偏差 ≤ 2px。浏览器验证标题字重、独立样张边框、四项参数滑块与数字同步、空值恢复、越界限幅、自定义标记、极窄内容与大内边距组合及标准重置。模块真实复制操作验证 hover / 点击固定槽位、复制内容和失败反馈；例外仍保留在共享定义。产品详情滚动检查不变。

透明度文字背景回归（2026-10-07）：深浅主题与宽窄视口测量文字节点在初始值、80% 预设和键盘调至 75% 后均为透明背景；外层表面随值变化，文字不透明。此断言替代之前两层底色同步变化的要求。

产品体验间距门禁（2026-10-07）：Unit 校验场景值来自统一间距阶梯及正式 fallback，基础样张不导入产品场景配置；设计语言深浅主题测量紧凑 / 标准 / 宽松的真实边距、内容间距及卡片内边距，透明度验证只有外层底色变化、文字节点背景透明且无重复标题。产品体验在 640 / 1096 宽度检查 Chat 消息与输入边距、设置卡片、朋友圈与衣柜，并动态改变候选变量验证实际继承；文化角、家居、足迹既有深浅宽窄回归保留。检查范围限定这些消费点，不等于全产品所有 CSS 数值受检。

设计语言布局与透明度门禁（2026-10-07）：`content-layout.test.ts` 检查共享数值、三个候选真实 JSX 详情调用、替换为局部样式的负例和 ActionButton 默认 / 零内边距接口；`design-language.test.ts` 覆盖五组样张在深浅主题与 1096 / 746 宽度下的自然展开、图片比例、模块操作占位、透明度滑块 / 预设、基础 Tab 键盘切换及 200% 局部缩放。此门禁只覆盖明确的候选，不代表全产品任意布局已受检。

足迹返回定位门禁（2026-10-07）：深浅宽窄 UI 断言返回复用 Foundation ActionButton，左边缘对齐滚动内容区内边距而非居中正文，返回后焦点恢复仍通过；文化角与家居既有详情流程保留。

足迹空态居中门禁（2026-10-07）：Unit 验证默认操作槽不变、显式无按钮时 22px 上下对称预留及有按钮回退；深浅宽窄 UI 测量两行文字中心相对框体中心偏差小于 2px。

足迹旅行 P0 门禁（2026-10-07）：Unit 检查实际出发筛选、排序、单日日期、进行中日期和旅行内停留粒度；UI 检查深浅宽窄清单 / 详情、返回焦点 / 滚动、长文、图片预览与空态。六面主角贯穿回归同步验证足迹不再显示旧常去 / 想去地点。候选不调用生产写入，不等于旅行后端已验证。

衣柜选定组合校验（2026-10-07）：Unit 精确断言 mixed 仅覆盖套装、下装、外套，素材与 Phosphor 对应类别一致；上装、鞋子依赖原图标回退。现有深浅宽窄 E2E 从默认组合开始，继续校验切换与状态保留。

S6 / 衣柜外部图标候选门禁（2026-10-07）：Unit 校验两组五件本地静态素材及许可证，拒绝脚本、外链和 foreignObject；E2E 覆盖深浅宽窄下可加载的非空单色图形、14px 槽位、切换保留分类 / 穿搭 / 几何、hover 不跳及恢复 Lucide。仅显式 preview props 生效，无生产依赖或配置写入。

S6 / 生活面分类图标门禁（2026-10-07）：衣柜与家居深浅宽窄 E2E 检查分类图标数量与 14px 尺寸、零下划线及 hover / 选中尺寸稳定；原有导航、图片与详情回归保留。衣柜分类文案统一为鞋子，底层 shoes 不变，分类导航与换上回归同步。

S6 / 家居候选门禁（2026-10-07）：Unit 验证显式展示决定、理由与依据、同类物件不同结果及未归置边界；深浅宽窄 E2E 覆盖总览仅鸟瞰、空间过滤、无物件仅场景、预览、详情返回焦点、长文内部滚动、缺图 / 生成中 / 失败等固定槽位与重读。隔离图片不代表人物事实，不验证尚未实现的 Agent 写入。

S6 / 书籍作者状态行门禁（2026-10-07）：文化角深浅宽窄 E2E 比较默认书目和详情中的作者 / 徽标几何，要求徽标位于作者右侧且垂直居中；缺省信息和长内容回归保留。

S6 / 朋友圈精简候选门禁（2026-10-07）：深浅宽窄 E2E 检查 hover 无放大镜、蒙版颜色与尺寸稳定，空态无底部重复文案；既有图片预览与赞评样张回归保留。

S6 / 朋友圈状态样张门禁（2026-10-07）：E2E 在瓷青 / 曜石、1096 / 640 视口验证默认六条动态、1 / 2 / 3 / 9 图加载、纯文字、长正文、多评论、本地赞评及切换后重置、空态与无横向溢出；统一切换控件 hover / 选中尺寸不变，既有多图预览回归保持。

S6 / 音乐听感同源门禁（2026-10-07）：文化角深浅宽窄 E2E 比较旅行的意义列表听感与详情正文，要求同一内容；既有影视同源、空信息、长文滚动及其他分类检查保持。

S6 / 影视观后感同源门禁（2026-10-07）：E2E 先用海街日记样张复现 summary / detail 不一致，再验证深浅宽窄中列表观后感正文与详情全文相同；既有无信息、长文滚动及其他三类回归保留。

S6 / 套装与三类文化候选门禁（2026-10-07）：E2E 深浅宽窄覆盖套装顺序、三套图片加载、hover / 导航几何、整套换上清除旧外套、失败保留原组合和空套装；影视 / 音乐徽标、剧集进度、音乐无播放器、摄影地点日期及竖图高度上限、三类长文内部滚动和精简信息不留摘要空区。既有书籍与默认正式分支持续回归，候选不调用生产 IPC。

S6 / 书籍层级候选门禁（2026-10-07）：验证列表状态徽标、只展示最新笔记、详情三条独立记录与日期 / 页码、紧凑封面与作者信息并排、无笔记不留列表空区、长文内部滚动和返回焦点。Unit 验证共享 Badge 与候选独立基础依赖的生命周期；仍不代表正式多笔记存储已实现。

S6 / 文化角四分类候选门禁（2026-10-06）：Unit 验证默认生产分支不变、候选四分类过滤、同名记录与归档；E2E 覆盖瓷青 / 曜石、1096 / 640 视口，详情与预览分离、返回焦点、长文内部滚动、横竖比例、配图状态占位及读取重试。候选不调用生产 IPC，不将图片样张或新字段视为真实后端能力。

S6 / 衣柜单行视图门禁（2026-10-06）：专项 E2E 检查当前穿搭与库存互斥、导航切换前后位置尺寸一致、Home 返回当前穿着、分类过滤、换上成功返回与失败留在库存；图片加载断言分别覆盖当前 1 图与全部 9 图，替代旧的同屏 10 图断言。

S6 / 衣柜比例与全图样张门禁（2026-10-06）：衣柜专项回归增加主图上限 240 × 320px、信息位于图片下方、默认 10 张图片实际加载、通勤 / 运动全身图和无图衣柜断言；深浅宽窄仍检查生成中 / 失败几何稳定性与换装缓存失效。所有配图只登记为 Playground 夹具，不作为生产生图证据。

S6 / 衣柜穿搭主图候选门禁（2026-10-06）：新增瓷青 / 曜石、1096 / 640 视口回归，验证全身图实际加载、三套完整初始组合、生成中 / 失败主图宽高不变、换装旧图失效与原组合缓存恢复；同步验证衣柜无维护入口、文化角编辑仍保持内存隔离。候选测试不代表真实生图服务、Role Pack 播种或正式资产权限已验收。

S6 / 状态样张一致性门禁（2026-10-06）：衣柜与记忆复用 PlaygroundStateSwitcher，E2E 在瓷青 / 曜石、1096 / 640 视口显式选用同一局部主题，比较选中 / 未选中颜色、边框、字号、间距和尺寸，验证 hover 与状态切换占位不变；4 项对比与 1 项换装回归通过。状态控制器颜色由统一 CSS 派生，避免 ActionButton 内联样式及设置候选局部次级色覆盖；不修改正式页面。

S6 / 人物世界候选标签门禁（2026-10-06）：衣柜定向 E2E 增补选中标签 borderBottomWidth 为 0px、hover 几何相等、方向键切换焦点验证，1 项通过；覆盖候选导航，不修改正式默认标签样式。

S6 / 衣柜 Playground 候选门禁（2026-10-06）：定向 Renderer E2E 3 项通过，覆盖角色贯穿六面、分类筛选、局部换上保留其他槽位、失败保留原穿搭、部分 / 空衣柜、hover 按钮几何和内存增改删隔离。分类 tab 的加入不改变人物世界六面契约，导航断言限定到对应 tablist。此证据仅验收候选，不代替正式数据库换装、穿着事件及真实生图生成链路。

S6 / 朋友圈卡片密度门禁（2026-09-23）：正式朋友圈回归验证动态卡片按内容高度收缩，操作区仍位于卡片内容之后；卡片高度断言与点赞 / 评论交互同轮通过。Playground 角色样张文案不作为本轮正式朋友圈证据。

S6 / 人物世界衣柜结构门禁（2026-09-23）：衣柜 / 书架面板不重复承担人物世界页面级标题、关闭和常驻刷新；WorldHub 负责外层上下文，读取失败必须保留内容区重新读取入口。正式衣柜读取隔离与恢复覆盖两主题、两宽度和失败 / 角色不匹配 / 迟到响应三类场景，共 12 项通过。

S6 / 人物世界通讯录结构门禁（2026-09-22）：通讯录不再自行渲染页面级标题、关闭和常驻刷新栏，人物世界外层 `WorldHub` 负责身份上下文与 tab 导航；通讯录读取异常时仍需在面内提供可操作的重新读取入口。相关样张回归只验证通讯录内容与召唤行为，不把重复导航控件作为产品契约。

S3 / S4 quality gates: companion-source-boundary and settings-lifecycle-boundary lock the production source and leave-guard contracts. Behavioral coverage remains in Renderer / Electron E2E; RAG / MCP OAuth stay deferred.

S6 / Foundation 生命周期门禁（2026-09-22）：新增 `Button`、`EmptyState`、`ErrorState` 后，UI 注册表、Foundation 故事、正式浏览器 / 角色架消费者和工作区控件审计共 39 项定向 Unit 通过；全量 Unit 183 文件 / 1248 项、Renderer E2E 379 项、根 `tsc`、`vite build`、assets:check 38 项和 docs:validate 155 份 Markdown 均通过。错误态的 `role=alert` 只包用户可读错误正文，恢复按钮保持独立操作语义与固定操作槽。RAG / MCP OAuth 继续暂缓。

S6 / 正式入口组合门禁（2026-09-22）：完整 Renderer UI `npm run test:e2e` 379 / 379 通过；定向正式入口审计 35 / 35 通过，覆盖 Chat 工作区折叠与跨页保留、设置返回与保存保护、记忆长文编辑 / 敏感项 / 失败恢复、权限规则新增与离页保护、人物世界六面、四主题宽窄和 Playground 隔离。正式入口源码扫描未发现引用 Playground fixture 或 preview 注入。该证据关闭当前 Renderer 组合回归缺口，但不替代最终人工采用确认，也不关闭 RAG / MCP OAuth 暂缓项。

S5 / onboarding 独立性收口（2026-09-22）：正式 `onboarding.test.ts` 22 项全通过；Skills、模型路由、人物世界六面、工作区、终端、权限和记忆代表用例另以独立 Electron 进程 / 临时数据目录复跑通过。模型路由独立首启暴露 Windows 安全存储冷启动超过默认 5 秒的测试假设，改为有界 20 秒断言后通过；没有修改生产保存逻辑。

S5 / S6 正式 Electron 当前回归（2026-09-22）：`npm run test:e2e:electron` 共 41 项，36 项通过、4 项因外部模型凭据条件跳过；唯一失败位于暂缓的 MCP OAuth 专项，原因为 `Page.handleJavaScriptDialog: No dialog is showing`，不是当前正式设置、记忆、人物世界、工作区或权限链路失败。该结果不将 OAuth 记为完成，也不替代四个产品体验资产的最终采用审计。

R13 / 关于页文案契约回归（2026-09-22）：Playground 设置候选与正式关于页统一使用“有性格、有记忆，也会和你一起成长。”，E2E 不再断言已移除的“品牌标语待定”占位文案。定向用例 1 项、完整 Renderer UI 回归 379 项、Unit 1247 项、根 `npx tsc --noEmit`、`npx vite build`、资产与文档门禁通过；本批只同步测试契约，不改变生产 IPC、设置存储或开发者模式行为。

R13 / 设置与工作区跨页组合验收（2026-09-22）：正式 UI 用例 `正式工作区跨设置与 Playground 保留但项目切换清理` 通过；验证终端实例在设置与 Playground 间保持连接，返回后状态不丢失，项目切换才触发清理。修复 `SettingsLayout` 桌面返回按钮的 tooltip 为“返回聊天”，移动端隐藏节点保留独立“返回”提示，避免严格定位命中两个响应式按钮。工作区 / 设置相关 Unit 4 文件 34 项、根 `npx tsc --noEmit` 通过；未修改 IPC、存储或终端清理契约。

R01 / R14 Debug 运行概览证据入口基础复用（2026-09-21）：正式 `DebugOverview` 的四个真实证据入口接入 Foundation `ActionButton`，保留现有 Debug 分区导航与只读状态摘要。正式 Debug 导航 UI E2E 1 项、Foundation / 产品注册 Unit 26 项、根 `npx tsc --noEmit` 通过；本批不代表全产品回流完成，RAG / MCP OAuth 后续继续暂缓。

R01 / R14 Debug 请求与运行切换基础复用（2026-09-21）：`DevPanel` 的 LLM 调用 / 调用链 / 实时事件切换接入 Foundation `ActionButton`，保留 `LLMCallsPanel`、调用链和实时事件数据路径。正式 Debug 导航 UI E2E 1 项、Foundation / UI 注册 Unit 34 项、根 `npx tsc --noEmit` 通过；本批不代表全产品回流完成，RAG / MCP OAuth 后续继续暂缓。

R01 / R14 全页 Debug LLM 调用控件基础复用（2026-09-21）：正式 `LLMCallsPanel` 接入 Foundation `TextField` / `SelectField` / `ActionButton` / `IconButton`，列表选中、详情标签和清空二次确认不改变真实 Debug IPC。正式 Debug 导航 UI E2E 1 项、定向 Foundation / 产品注册 / LLM Debug 存储 Unit 19 项、根 `npx tsc --noEmit` 与 `npx vite build` 通过；构建保留既有 chunk / dynamic import 警告，无独立 lint 脚本。本批不代表全页 Debug、设置、人物世界或工作区全产品回流完成，RAG / MCP OAuth 后续继续暂缓。

R01 / R14 对话 Debug 源码控件基础收口（2026-09-21）：`ConversationDebugAside` 源码组件的调用展开、详情复制 / 导出、会话导出 / 清空 / 关闭入口接入 Foundation `ActionButton` / `IconButton`；清空动作使用 `ConfirmPanel`。该组件当前没有正式挂载点，因此不作为正式产品入口证据；定向 `conversation-debug.test.ts` 6 项、根 `npx tsc --noEmit`、`npx vite build` 通过。

R01 / R14 Chat 记忆引用与权限确认基础复用（2026-09-21）：正式 `MemoryCitationChips` / `PermissionConfirmCard` 的动作接入 Foundation `ActionButton`，保留记忆纠正 / 删除、审批允许 / 拒绝和危险色语义；定向 Foundation 12 项、根 `npx tsc --noEmit` 通过。未改变 memory IPC、确认队列、授权凭据或工具执行链路。

R01 / R14 Chat 回调折叠控件基础复用（2026-09-21）：正式 `ReasoningCallback` / `ToolCallbackList` 的折叠行接入 Foundation `ActionButton`，保留流式阶段、工具结果、图片结果和折叠状态；定向 Foundation 11 项、根 `npx tsc --noEmit` 通过。未改变消息事件、工具执行、图片读取或持久化链路。

R06 / R14 Markdown / Diff Foundation 收口（2026-09-21）：共享 `DiffViewer` 的统一 / 并排视图切换改用 Foundation `IconButton`，固定 24px 操作槽；Foundation 故事注册、语法主题清洗、工作区控件审计与后端契约定向 21 项、根 `npx tsc --noEmit` 通过。未改变 diff 原文、缺稿回退、复制、IPC 或侧聊上下文行为。

R06 / R14 审阅文件列表基础复用（2026-09-21）：正式 `ReviewPanel` 的文件选择行接入 Foundation `ActionButton`，保留多行文件名 / 工具 / 时间信息、选中态与 `session.listFileChanges` / `session.getFileChangeDiff` 真实链路；定向工作区 Foundation 与后端契约 8 项、根 `npx tsc --noEmit` 通过。未改变 diff 加载、清空、重试、上下文聚焦或 IPC 载荷。

R12 / R14 通讯录操作基础复用（2026-09-21）：正式 `CastPanel` 的最近互动入口接入 Foundation `ActionButton`，通讯录 Playground / 正式 UI 6 项、UI / 产品体验注册单测 26 项、根 `npx tsc --noEmit` 通过；未改变召唤 IPC、关系数据或角色切换。构建保留既有警告，无独立 lint 脚本。

设置导航 hover 基础复用（2026-09-21）：共享 `SettingsLayout` 修复内联背景覆盖 hover 样式的问题。设置相关 UI 17 项中 15 项通过；2 项失败来自现有未提交测试对已完成产品变化的旧断言（旧“返回聊天”入口、已删除品牌占位文案），与本改动无关且未被本批修改。根 `npx tsc --noEmit` 通过；完整 Unit / vite build 已在同一回流批次通过，构建保留既有警告，无独立 lint 脚本。

R01 / R14 主侧栏导航 Foundation 门禁（2026-09-21）：新增正式主侧栏伙伴身份 / 角色架入口、开发入口与产品导航的控件来源审计，确保 Debug / Playground 及人物世界 / 设置入口复用 `ActionButton`，避免回退为页面内裸按钮。定向 UI 7 项、Foundation Unit 4 项、全量 Unit 1244 项、根 `npx tsc --noEmit` 和 `npx vite build` 通过；构建保留既有 chunk / dynamic import 警告，无独立 lint 脚本。本批不改变 IPC、导航数据或开发者模式存储。

文件提及弹层操作槽收口（2026-09-21）：关闭按钮接入 Foundation IconButton；本批不改变项目文件 IPC、筛选或键盘选择行为，类型 / 构建 / 文档门禁随本批执行。

关于页正式文案收口（2026-09-21）：移除正式页面占位文案；本批不改变 IPC、设置存储或开发者模式行为，类型 / 构建 / 文档门禁随本批执行。

朋友圈操作槽基础复用（2026-09-21）：正式朋友圈刷新、关闭与动态选项接入 Foundation IconButton；根 `npx tsc --noEmit` 通过。既有真实赞评 / 评论槽几何回归继续覆盖数据链路，本批未改 IPC、存储、RAG 或 OAuth。

记忆页基础控件收口（2026-09-21）：记忆清单专项 UI 4 项通过，覆盖 `porcelain-blue` / `yao-stone` 两主题、1166 / 600 宽度、默认 / hover / focus / 编辑态及长记忆切换；验证日期与操作槽共行且卡片几何不变。根 `npx tsc --noEmit` 通过。本批未改 IPC、存储、敏感检测或 RAG / OAuth；整体正式页面回流仍需继续审计。

R01 / R14 主侧栏基础控件回流（2026-09-21）：侧栏搜索、删除操作槽和折叠回归 3 项通过，验证 Foundation TextField / ActionButton / IconButton 接入后仍保持入口行为；删除按钮隐藏态与 hover 态的行及操作槽几何一致。证据 var/verification/primary-sidebar-foundation-final2；根 tsc、全量 Unit 1243 和 vite build 通过。无独立 lint 脚本，构建保留既有警告。

R10 MCP 清单共享验证（2026-09-20）：McpServiceList 已进入正式设置与候选真实 JSX，数量、添加与空态不再独立维护；保留真实列表来源、管理互斥和离页保护。45 项 MCP UI 回归通过（四主题宽窄、几何、失败重试与候选场景），深浅截图已检查；真实 Electron 普通新增、保存在途拒绝 reload / quit、完整重启恢复连接及工具许可 1 项通过（15.9 秒）。Unit 1243、根 tsc、vite build、资产 37 项通过，无独立 lint 脚本，构建保留既有警告。证据 var/verification/mcp-list-shared 与 mcp-list-electron；不运行 OAuth / RAG 专项，不提升整个设置体验 adopted。角色架旧导航已移除；正式入口回流 UI 2 项和真实 Electron 切角重载证据见 var/verification/role-shelf-navigation-rerun 与 role-shelf-navigation-electron。

R04 角色架共享回流（2026-09-20）：CharacterShelfPanel 与候选 RoleShelfFixture 共用 CharacterShelfContent，卡片复用 Foundation ActionButton、刷新 / 关闭复用 IconButton；正式旧卡片和 Catch-up 内部说明移除，后端切角与追赶逻辑不变。正式容器保留真实读取 / requestSwitch，新增读取失败重试、切换失败留页和同步单请求锁，卸载后忽略迟到显示。四主题宽窄、长文、hover、流式拒绝 / 异常 / 重试及候选入口 11 项 UI 通过，深浅截图已检查；独立 Electron 正式点击切角、身份更新、重载保留与切回通过（14.2 秒），Unit 1242、根 tsc / vite build 通过。证据 var/verification/character-shelf-shared 与 character-shelf-electron；未改 IPC / 主进程 / 角色资源 / 依赖，构建保留既有警告。本批未跑完整 UI / Electron，不提升整个设置体验 adopted，RAG / OAuth 后续继续暂缓。

S5 / S6 桌面收口复核（2026-09-20）：本地模型、生图、备份崩溃恢复、朋友圈备份、配置生命周期及凭据持久化 6 文件共 12 项通过（2.1 分钟、无重试），证据 var/verification/production-rollout-backend。六面入口单独运行通过；__lifeStore 实际由生产 engine 初始化，不是前序用例注入。伙伴偏好单独运行在重载后的隐藏设置按钮失败，根因缺失前序模型配置；用例自行通过真实 IPC 配置本地模型后独立通过（18.8 秒），整组 onboarding 21 项通过（58.8 秒）。证据 world-entry-standalone / companion-settings-standalone / companion-settings-independent / onboarding-companion-independent-full 均位于 var/verification/。仅改测试准备，未改产品启动、IPC、Prompt、阈值或权限；Unit 1241、根 tsc 通过。未运行 OAuth / RAG 专项及付费外部模型；其他 onboarding 用例独立性与全产品采用审计不据此自动关闭。

全产品组合复核（2026-09-20，代码 dc6a47f）：chat / markdown-theme / checkbox 三组 UI 共 363 项通过（8.2 分钟、无重试），证据 var/verification/production-rollout-combined-ui；排除 mcp-oauth-ui 专项。正式 Electron onboarding 21 项通过（1.8 分钟、无重试），证据 var/verification/production-rollout-onboarding，覆盖真实配置、Skills、六面资产 / 赞评、角色隔离、文件 / 终端 / 侧聊、权限、记忆重启和普通 MCP。未运行 OAuth / RAG 专项或付费外部模型，不冒充全部 Electron 文件通过。合同当前清单已按代码修正 starter、watcher、外部模型测试入口等旧描述；onboarding 共用 beforeAll 的前置依赖仍需收口，整体验证与 adopted 状态尚未关闭。

R01 审批本批收口：定向 UI 17、Unit 1241、根 tsc / vite build 通过；资产与文档按提交门禁复核。Renderer 证据见 var/verification/chat-approval-verified，保留首次红测和外部点击坐标纠正记录。构建保留既有 chunk / dynamic import / inlineDynamicImports 警告，无独立 lint 脚本；未跑本批全量 UI / Electron，不代替全产品最终验收。

R01 审批入口共享（2026-09-20）：ChatApprovalControl 组合 Foundation ActionButton，App 与 ChatSurface 同源，候选仍禁用且零生产 API。正式 settings.set 成功后才更新模式；拒绝 / 取消保留旧值、显示通用错误并可重试，在途同步锁拒绝重复写入，关闭菜单后响应不抢焦点。定向 UI 17 项通过，Unit 单独重跑 1241 项通过，根 tsc 通过。首轮 UI 14 通过 / 2 外部点击坐标落入菜单，改点真实外部区域后全绿；首次 Unit 与 UI 并行时文件扫描一项超时，未改阈值和业务，独立全量通过。证据 var/verification/chat-approval-verified，深浅宽窄截图已检查。未改 IPC / 主进程 / 权限策略，不代替真实 Electron 高风险确认验收；全产品组合验收仍进行中，RAG / OAuth 后续暂缓。

R01 消息外框共享验证（2026-09-20）：App 与候选实际调用 ChatMessageFrame，正式保留 Markdown、记忆引用、工具回合与编辑操作。四主题宽窄、长文本 / 代码、hover 尺寸、编辑取消 / 删除、历史角色及历史生图等定向 UI 12 项通过；Unit 1240、根 tsc / vite build 通过，深浅截图已检查。证据 var/verification/chat-message-frame-final。首轮测试字符串语法错误已修正后重跑；本批未跑完整 UI / Electron，不借用之前 352 项作为本批全量证据。审批菜单共享与全产品组合验收继续，RAG / OAuth 后续仍暂缓。 构建仍有既有 chunk / dynamic import 警告，无独立 lint 脚本。


R01 输入区最终验证（2026-09-20）：完整 UI 352 项通过（8.1 分钟、无重试），含新增图片粘贴载荷断言；证据 var/verification/chat-composer-full-ui。Unit 1239、根 tsc / vite build、资产 33 项与文档门禁通过。只证明本批共享呈现及 Renderer 回归，不替代真实 Electron / 外部模型验收，不提升整个 Chat 或全产品采用状态。

R01 共享输入区验证（2026-09-20）：新增正式四主题 × 1166 / 600 宽的长文、长模型名、IME、Shift+Enter、发送 / 停止固定尺寸与取消后可再输入测试；覆盖附件文件读取、粘贴文件 / 图片和引用文件进入发送载荷，以及候选零生产 API。Unit 门禁检查两处真实 JSX 引用 ChatComposer，内部复用 Foundation；Provider 原内联标签断言迁移到调用方当前模型值与共享标签。定向首轮 14 项通过（图片粘贴补充前），证据 var/verification/chat-composer-focused；Unit 1239、根 tsc / vite build 通过。IPC 使用 Renderer 替身，不宣称真实供应商验证；无主进程 / IPC / 依赖变更。构建保留既有 chunk / dynamic import 警告，无独立 lint 脚本。

2026-09-20 本批最终完整 UI 回归：342 项通过（8.0 分钟，无重试），证据 var/verification/chat-welcome-full-ui（npm 脚本未透传 output 参数，结果从 test-results 复制留存）。覆盖当前欢迎区共享和此前 MCP 管理互斥后的代码；不替代 Electron / 外部模型验收，不关闭全产品合同。

R01 欢迎区共享验收（2026-09-20）：ui-component-registry Unit 校验 App / ChatSurface 实际 JSX 引用 ChatWelcome，内部动作使用 Foundation ActionButton 且没有 IPC。UI 定向 7 项通过，覆盖深浅主题、1166 / 600 宽、长角色名与简介、hover 几何、正式快捷发送失败反馈、朋友圈导航和候选场景 / 切角。截图目录 var/verification/chat-welcome-shared，已检查浅色宽屏及深色窄屏。Unit 1238、根 tsc / vite build、资产 32 项通过；没有独立 lint 脚本，构建保留既有 chunk / dynamic import 警告。未改 IPC / 主进程，此轮未新增真实 Electron 或外部模型验收；不能用 Renderer 替身证明模型生成质量。

S5 协议验收入口独立化（2026-09-20）：单独运行 onboarding 自定义协议用例时，首屏已在设置，旧首句点击隐藏侧栏按钮超时。现等待启动后按设置实际可见性进入；首次保存等待遵循生产安全存储 15 秒上限，局部断言预算 20 秒。失败清理仅销毁独占测试 Electron 窗口，避免草稿保护导致 teardown 超时，不改产品 beforeunload。单独完整重启协议用例通过（11.7 秒），整组 onboarding 21 项通过（57 秒），Unit 1237 通过。electron.test.ts 已使用新连接表单和逐例独立目录，旧清单中的旧 UI 描述不再成立；本批不调用外部模型，不把其余 onboarding 用例宣称为全部独立。 证据：var/verification/onboarding-entry-red、onboarding-entry-fixed、onboarding-entry-final、onboarding-entry-suite。

S4 MCP 向导与管理互斥（2026-09-20）：受控 Renderer 红测复现新连接已提交、向导响应未返回时删除旧服务，实际 settings.set 载荷 [] 将 old / new 一起清空。SettingsPanel 在 mcpAdding 期间拒绝 runMcpAction 并禁用服务卡，mcpBusy 期间禁止打开向导；刷新完成或取消后释放。红测转绿，双向入口互斥、保存失败重试及四主题卡片共 10 项通过，Unit 1237、根 tsc / build 通过。未改主进程 / IPC / 配置格式或 OAuth 登录逻辑；这是当前正式设置路径证据，不外推所有配置写入。 证据：var/verification/mcp-overlap-red、mcp-overlap-final。此前 337 项全量 UI 是修复前基线，本批未重跑全量。

2026-09-20 全产品 UI 组合回归（代码 18230aa）：完整 ui 项目 337 项通过，7.7 分钟，无重试，证据 var/verification/rollout-ui-profile-current。覆盖正式与候选、Markdown 主题、基础 Checkbox、既有 OAuth UI 基线；不恢复 OAuth 后续施工。此证据替代旧 331 项作为当前 Renderer 回归锚点，不替代真实 Electron / 外部模型验收，也不证明所有合同剩余项已关闭。设置主要业务内容已沿实际 JSX 调用确认复用共享组件。

R12 身份区共享回流（2026-09-20）：新增 WorldProfileHeader，App 将当前角色名称 / 简介传给 WorldHub；Playground 同组件只传隔离 persona。删除候选重复头部 JSX、写死头像字符和固定人设，使用姓名首字占位与语义底色，不复制装饰圆形或假地点。返回按钮保持 Foundation 固定尺寸；四主题宽窄、真实入口身份与候选切角 9 项 UI 通过，深浅截图已检查，Unit 1237 通过。仅修改 Renderer，不新增后端 / IPC / 上传功能；全产品 S6 仍进行中。 证据：var/verification/world-profile-shared；Renderer 正式入口使用测试 IPC，不冒充本批 Electron 实测。

R12 六标签定义统一（2026-09-20）：候选独立 PLAYGROUND_WORLD_TABS 已删除，直接采用 WorldHub 默认定义；足迹图标从正式宫格对齐候选 MapPin。未改数据 / IPC / 依赖。四主题宽窄导航与候选切角 9 项通过，查看浅色宽屏和深色窄屏截图，Unit 1237 通过。人物头部仍未回流：候选 MomentsProfileHero 的写死头像 / 人设文案不能进入生产，需共享结构并接真实角色字段；该项继续归 S6，不提升 adopted。 证据目录：var/verification/world-tabs-single-source。

S4 普通 MCP 新增向导桌面验收（2026-09-20）：独立 Electron 用户目录与本地 SDK 服务，从正式向导测试工具、取消单工具许可并保存；仅延迟原 mcp:save-tested handler 验证 reload / quit 被拒绝，释放后真实落盘、重载及完整重启恢复连接和 allowedTools。专项 mcp-wizard-desktop 1 项通过（13.8 秒），Unit 1237 通过。无生产代码 / IPC / 依赖变更，不覆盖跨入口写入竞争或未提交草稿，不恢复 RAG / OAuth 后续，S4 / S6 总项仍进行中。

2026-09-20 正式 Electron 组合回归：`rollout-electron-current` 排除 RAG / OAuth 名称用例，33 通过、4 外部模型条件跳过、1 失败。朋友圈备份新目录导入在 5 秒断言期限内未完成；临时 IPC 计时复现实际 8521ms 后成功，最终 UI 显示导入成功，导出配置包含 modelConnections。生产加密持久化等待上限为 15 秒，故只将该新目录导入成功断言预算设为 20 秒，不改生产等待或其他断言；`moment-import-budget` 完整用例通过（15.6 秒），验证重启后的赞评与重复导入保护。临时日志和诊断等待均已移除。Unit 183 文件 / 1237 项通过；组合套件尚未按最终测试文件全量重跑，不将专项通过写成全量绿灯，不恢复 RAG / OAuth 后续。

S4 MCP 向导：s4-mcp-wizard-red 在点击保存后 beforeunload 返回放行，修复为同步 phaseRef / refreshing 判定。初版误拦 cancelling 导致既有重测离页测试失败，已按原契约撤掉取消阶段拦截，不改断言。s4-mcp-wizard-final 12 项通过，含保存失败重试、刷新失败只刷新、保存 / 刷新期间内部导航和卸载保护、四主题先测后存及取消迟到隔离。Unit 1237、根 tsc / build 通过，无独立 lint，既有构建警告保留。本批为 Renderer 受控时序证据，不替代新增向导真实 Electron 持久化验收。

S4 MCP 普通管理：s4-mcp-action-red 三条 pending 红测 expected blocked=true / actual=false；s4-mcp-action-ui 13 项通过，覆盖停用 / 删除 / 工具许可离页和卸载保护、失败释放与重试、四主题服务卡及权限回归。s4-mcp-action-electron 两项用原 handler 延迟夹具验证真实 reload / quit 取消与写入后重启（权限规则及 MCP 删除），不替换存储。Unit 1237、根 tsc / build 通过，无独立 lint，既有构建警告保留。只保护 runMcpAction 普通管理路径，OAuth 启停 / 重试排除，新增向导与跨入口竞争不由本批证明。

S4 权限在途保存：s4-permission-red 的 rules 请求已发出但卸载未阻止（expected true / actual false）；mode 初版选中当前模式而未发起请求，修正测试前置为先计划，不将其算作产品故障。s4-permission-ui 11 项通过，验证 pending 拒绝内部切页 / 新会话 / beforeunload、失败保留草稿、重试与释放。s4-permission-electron 1 项通过：独占测试进程仅延迟原 settings:set handler，释放后仍走真实参数校验、SQLite 和热更新；实际 reload / quit 均触发 will-prevent-unload，成功后正常退出并重启恢复规则。该测试依赖 Electron 内部 handler 映射，升级若不可用会显式失败。Unit 1237、根 tsc / build 通过，无独立 lint，既有构建警告保留；不外推到未提交草稿或 MCP 生命周期。

全产品 UI 组合回归（2026-09-20，代码 HEAD 50f20c1）：npx playwright test --project=ui --output=var/verification/rollout-current-ui，331 项全部通过，8.2 分钟，未使用重试。覆盖 chat / markdown-theme / checkbox / 既有 OAuth UI 基线；包括正式设置、记忆、人物世界、五工具工作区与 Playground 隔离。不是 Electron 真实持久化或外部模型质量证据，不恢复 OAuth 后续施工。当前产品代码未改，前批 Unit 1237 与根 tsc / build 结果仍对应同一代码；本轮未重新执行。权限独立 savePermissionSetting 不经过 pendingSettingsRef / savingRef，卸载与离页是否保留待提交操作仍须受控验证，不能沿用普通设置队列的通过结论。

S5 watcher 误报根因（2026-09-20）：带临时时序日志的全量 Unit 复现第二次 index.html change 在 docs-start 后 31ms 到达，随即 full-reload；没有文档文件事件。旧测试的 middlewareMode 将刷新路径统一为 *，mockClear 后错误地将合法迟到源码事件归为文档刷新。现在启动临时端口真实 Vite，按实际路径断言，只允许测试写入的源码刷新；文档 / 产物事件必须为空，后续新源码文件和 src/content/prompt.md 必须仍触发监听。正常与交叠两场景通过，最终全量 183 文件 / 1237 项、根 tsc / build 通过；临时日志已移除。未改产品 watch 配置、超时或忽略范围，无独立 lint，既有构建警告保留。不把此项外推为其余 E2E 偶发问题已解决。

R12 通讯录共享呈现：s6-cast-shared 的深浅主题 × 1166 / 600 验证真实 CastPanel、忙闲、摘要、刷新和禁用开聊；挂载 / 操作 / 离页期间 companion IPC 调用记录为空。加人物切换、正式忙闲预检和强行开聊失败重试共 7 项通过，检查浅色宽屏及深色窄屏截图。Unit 1236、根 tsc / build 通过；无主进程 / IPC / 依赖变化，无独立 lint，既有构建警告保留。此批证明组件共享及隔离，不代替新的视觉认可或全量正式验收。

R12 文案验收：s6-world-copy-red 正式入口仍显示 tick / Catch-up，缺少用户空态文案；s6-world-copy-final 四主题宽窄与 Playground 基础 / 产品边界共 11 项通过，动态 / 穿着空态有正向文案和技术术语缺席断言。已检查深色窄屏截图。Unit 1236、根 tsc / build 通过；本批仅共享 JSX 文案，无主进程 / IPC 变化，无独立 lint，既有构建警告保留。

WorldHub Foundation 门禁：s6-world-foundation-red 正式 tablist 缺失 data-foundation=tabs，修复后实际渲染该属性并通过 ArrowRight / Home / End 焦点与面板切换，不仅检查 import。四主题 × 1166 / 600 共 8 项通过（s6-world-foundation-final），返回按钮 hover 前后 28×28、页面无水平溢出，检查两张深浅截图；候选人物切换 / 内存操作隔离与正式六面入口 3 项通过（s6-world-foundation-parity）。Unit 1236、根 tsc / build 通过，无主进程 / IPC 改动、无独立 lint，既有构建警告保留；不以此证明通讯录候选与正式完整一致。

S4 普通设置保存队列：UI s4-settings-queue-red 在填入第一版后 dispatch beforeunload 返回放行，expected blocked=true / actual=false。修复后 s4-settings-queue-ui 3 项通过，覆盖 pending、同键新旧值、失败保留与重试、清空放行。真实 Electron 初版 page.clock 全局冻结 / 恢复两次均未观察到防抖落盘，不作成功证据；改为仅扣住 800ms 回调、计数确认已挂起，保留真实 IPC / SQLite，释放后保存并完整重启恢复。独立用例及 s4-settings-queue-verified 整组 3 项通过。Unit 1236、根 tsc / build 通过；无独立 lint，既有构建警告保留。只修普通设置队列卸载，不宣称所有设置副作用与跨入口写入竞争已验收。

S6 资产角色绑定验证：s6-stale-role-red 仅延迟测试窗口 role-changed 通知，真实主进程 Asset added 日志与正式列表均显示旧 lin 草稿写到 zhou。修复后 s6-stale-role-fixed 独立用例、s6-stale-role-onboarding 完整 21 项通过；同用例覆盖四类过期表单零新增、8 类无效 / 错误角色、通知恢复后正常写入及重载、跨角色编辑删除拒绝。测试不替换写入 IPC / SQLite，finally 恢复通知并清理自身资产。UI 时序与新增失败 40 项通过（s6-stale-role-ui），Unit 1236、Eval 23 + 1、根 tsc / build 通过。主进程同树对照 72 → 72，唯一诊断文本差异是既有 TS6307 的引用链增加 companion IPC，错误本身未新增但仍非全绿。无独立 lint 脚本，已有构建警告保留；不将本批当作总体验采用或其他设置竞争验收。

S6 生活资产写入隔离门禁：旧代码四个正式页面在切角后添加按钮仍 disabled，红测 s6-role-write-red。新增 / 编辑 / 删除 × 成功 / 失败 / 新写入 pending × 四页共 36 项，加既有切角读取 3 项，最终 39 通过（s6-role-write-themes）；成功场景浅色 1166，失败与 pending 深色 600，人工检查文化角窄屏及衣柜宽屏截图。Unit 首跑 dev-server-watch:35 多收到一次 full-reload，1235 通过；不改代码断言复核 1236 通过，尚未定位监听测试根因。根 tsc / build 通过；无独立 lint 脚本，已有构建警告保留。本批未改主进程 / IPC，不宣称后端受理切角竞争或全产品验收完成。

S4 模型草稿保护修复验证：旧代码真实重载时 will-prevent-unload 计数为 0，预期 1，已取得红测。修复后生命周期与 onboarding 共 22 项通过（s4-draft-unload-complete）；UI 宽窄草稿、保存中、手动模型输入和失败重试 3 项通过（s4-draft-unload-ui）。首次修复回归遇 Playwright 自动关闭不存在的原生对话框，测试增加只观察 dialog 的监听后通过，不绕过生产保护。Unit 183 文件 / 1236 项、根 tsc / build、Eval 23 + 1、资产 31 项通过。主进程同树类型对照 72 → 72 无新增，非全绿；没有独立 lint 脚本，既有构建警告保留。下方草稿取证是修复前历史，不再代表当前能力。

S4 窗口草稿取证：model-diagnostic-lifecycle 在独立目录真实执行 BrowserWindow.close / show、正式设置返回、page.reload、app.quit 和重新启动。断言隐藏后窗口保留、名称与测试 Key 不丢、内部返回拦截、模型连接未提交；重载 / 退出是否恢复草稿只记录观测，不将当前缺失保护写成必须保留的行为。实际均未恢复且没有产品离开提醒。最终 2 项 Electron 通过（s4-draft-lifecycle-final，含既有重载取消真实 HTTP），Unit 1236、根 tsc / build 通过。本批没有生产代码、依赖或 UI 改动，不重跑纯 UI；无独立 lint，已有构建警告保留。该证据关闭“普通关窗是否丢模型草稿”的疑问，不关闭显式离开保护或 S4 总项。

S6 生活面切角门禁：Renderer 三用例持有旧读取和新增草稿，广播切角后要求三页展示新角色、草稿清空，释放旧请求后不能回退；四主题宽窄与新增失败回归合计 12 项通过（s6-living-role-final）。首次定位错用“名称”标签的批次已中止；更正为真实作品 / 物件 / 地点标签后取得三条红测（s6-living-role-red-verified）。真实 Electron 新用例不借用前序数据：主动提交本地模型配置，在独立临时 userData 创建两个角色各四类资产，调用真实 requestSwitch、接收广播、从正式四页检查更新，重载后核对资产 ID，清理自身数据并恢复原角色。独立 1 项、完整 onboarding 20 项通过；Unit 1236、根 tsc / build 通过。无 IPC / 依赖变更，无独立 lint 脚本，已有构建警告保留；不宣称主进程类型全绿或资产在途写入竞争已验收。

S6 衣柜读取门禁：chat E2E 从正式人物世界衣柜入口注入确定性读取拒绝、角色不一致及挂起的旧请求；旧实现三条失败，late 场景先显示 zhou 再被 lin 覆盖。修复后两主题 × 两宽度 × 三场景，以及既有删除失败 / 候选隔离共 14 项通过（s6-wardrobe-read-themes）；错误 / 重试按钮几何相同，深色窄屏截图保留旧内容与错误提示，已人工检查。Unit 1236、根 tsc / build 通过，无主进程 / IPC / 依赖变化；无独立 lint 脚本，已有构建警告未改变。此为 Renderer 读取时序证据，不宣称真实后端切角、写入竞态或总体验完成。

S6 正式外观文案门禁：现有四主题宽窄外观回归增加正式标题可见、无“基础设计资产 / 隔离样张 / 候选”说明断言。旧组件在正式入口确定失败；从共享外观组件移除开发说明后，正式持久化与候选隔离共 6 项通过（s6-appearance-copy-final），检查浅色宽屏与深色窄屏截图。改动前 chat / Markdown / checkbox 共 263 项通过（s6-formal-ui-audit，未运行 OAuth 专项）；改动后 Unit 1236、根 tsc / build、资产 31 通过。仅修改 Renderer 文案及共享页头可选说明，无 IPC / 依赖变化；没有独立 lint 脚本，既有构建体积与拆包警告保留。此次不重复声明主进程类型全绿，也不以 Renderer 替身证明 Electron 持久化或全产品采用。

S5 外部模型脚本已改走正式连接 / 模型清单 / 主用途入口，每项新建独立 userData；移除旧表单、bg-slate 选择器和固定等待。工具用真实 tool_end 验证，多轮仅匹配助手 text 事件，停止要求 done(aborted)。本地回环 SSE 驱动四项通过（`var/verification/s5-external-script-final`），无 Key 四项明确跳过（`s5-external-script-no-key`）；没有外部付费请求，不证明供应商质量。首轮本地 Stop 暴露 model_error，Unit 在 signal.aborted=true 时复现，修复 Loop 异常分支后通过。Unit 1236、Eval 23 + 1、根 tsc / build 通过；主进程同树替换 loop.ts 对照 71 → 71 无新增，非全绿。未改 UI / 依赖，无独立 lint，构建已有警告保留。

S4 保存调用方补充回归：生图、索引恢复有 Key / 无 Key、模型诊断共 4 项通过（`s4-credential-dependent`）；同批本地连接旧 5 秒等待失败，现场仍为保存中，调整首次成功等待后独立通过（`s4-credential-local-final`）。未重跑 OAuth 专项，不恢复已暂缓范围。

S4 首次敏感设置持久化：Unit 验证 Local State 缺失 / 无密钥 / 损坏 / 超限 / 加密不可用、等待合并、超时后重试、不缓存成功；真实 SQLite 验证双键 / 单键 / 同步备份准备失败零提交。正式 Electron 在全新目录经模型表单保存随机凭据，成功即 taskkill 自有进程树，重启后真实模型发现收到正确认证，SQLite 不含原文；旧构建明确失败，见 `s4-credential-first-save-red`。最终凭据 / onboarding / 备份恢复 22 项通过，证据 `var/verification/s4-credential-final`。首次新回归与备份测试曾在 5 秒时仍处于保存中，按生产 15 秒上限调整首次成功等待为 20 秒，未删除恢复 / 内容 / 认证断言。Unit 1235、根 tsc / build 通过；主进程同树仅替换本批生产文件对照 71 → 71 无新增，非全绿。未改 UI / 依赖，无独立 lint，已有构建警告保留；不代表 S4 全部边界或全产品完成。

S5 工作区独立验收：onboarding 的文件 / 侧聊关闭、终端进程树、主会话切换三项各自提交本地模型路由，创建独立临时项目，并经正式项目选择入口打开右坞；不再借用前序配置。侧聊单跑红测现场确认未配置模型、未选择项目、右坞缺失；修复后三项分别在新 Electron 数据目录单跑通过，完整 onboarding 19 项通过。证据 `var/verification/s5-workspace-independent-red`、`s5-workspace-*-alone`、`s5-workspace-onboarding`。Unit 1227、根 tsc / build 通过；未改生产代码或依赖，无独立 lint，既有构建警告保留。此证据不证明整套用例已完全独立或外部供应商可用。

S5 文档监听门禁：dev-server-watch 使用真实 Vite 服务和真实临时文件，覆盖 docs / methodology / agent-skills / .agents/skills 的 HTML 与 Markdown 创建不进入 watcher、不发送 WebSocket 消息；两次应用入口 HTML 修改仍发送 full-reload，src/content/prompt.md 仍进入 watcher。不全局排除 Markdown / HTML。本批 Unit 1227、根 tsc / build 通过，未改界面或主进程，不重复跑完整 UI / Electron；无独立 lint 脚本，已有构建拆包警告保留。

S3 生活资产来源回归：lin / zhou / xia / hang / 未知角色无定义时保持空态，真实 SQLite 验证初始化不写样张；衣物引用测试显式创建资产，世界默认与用户 CRUD / 事件授予仍覆盖。Unit 1227、Eval 23 + 1、根 tsc / build 通过，主进程仅替换本批 assets.ts 对照 72 → 72 无新增，非全绿；未改 UI / 依赖，无独立 lint。正式 Electron 文化更新及六面定向 2 项、最终 onboarding 19 项通过，证据 `var/verification/s3-living-source-focused` 与 `s3-living-source-final`，文化长笔记截图已检查。前两轮 14/19、15/19 的失败保留，分别暴露默认作品依赖、笔记定位与空类型断言；后续工作区失败随 worker 重建失去前置，套件独立性仍归 S5，不能以最终通过关闭稳定性问题。

本批提交前完整 Renderer UI 回归 267 项通过（7.6 分钟），资产审计及注册表测试 31 项通过；Renderer IO 替身证据不替代上述两项真实 Electron 索引恢复证据，也不关闭全产品 S6 验收。

S2 配置提交批次未变更依赖；全量与生产范围 npm audit 均因审计端点 HTTP 400（Invalid package tree）未取得结果，不能据此更新漏洞数量或声称审计通过；既有依赖风险仍见 WISH-044。

本批主进程 Compiler API 对照在同一工作树中仅替换本批四个生产文件：基线与当前均 72 条诊断，新增 0；根 tsc 通过不代表主进程全绿。

模型配置提交恢复回归：真实 SQLite / Vectra Unit 覆盖保存后唤醒、旧请求取消与迟到结果隔离、失败单键回滚、观察者异常隔离，以及零记忆备份只在成功落盘后通知。独立 Electron 在正式模型页切换端点并显式填写该端点 Key，验证无需重启重建两个镜像；有 Key / 无 Key 两项均通过。证据 `var/verification/s2-model-save-index-electron`；本批 Unit 1222、Eval 23 + 1、根 tsc / build 通过，无独立 lint 脚本。

向量空间隔离门禁：真实 Vectra 红测证明跨端点和不同维度仍可能返回相似度 1；修复后按生产身份过滤。memory-index-recovery 覆盖切换端点重建结构化源、保留旧对话、未知身份拒绝、无配置不清理、不同维度 / 返回模型拒绝及重复核对零生成；rag-search 覆盖文档端点 / 维度隔离和源记录保留。embedding-auth 验证身份不含凭据 / 端点原文、不受聊天模型或密钥轮换影响。全量 Unit 1215、Eval 23 + 1、根 tsc / build 通过，主进程对照 71 → 71 无新增；既有 Electron 有 Key / 无 Key恢复 2 项通过（s2-vector-space-electron），不以此代替新配置 UI 或跨模型切换正式验收。

RAG 检索回归：rag-search 使用真实 SQLite 表与磁盘 Vectra，仅替换 Embedding 服务和配置工厂；导入两份文档后验证 topK、正文、模块重载后重新打开磁盘索引，以及无 Key 工具调用。空端点 / 模型拒绝且零嵌入请求；服务失败仍沿既有空结果行为。4 条测试先红后绿，全量 Unit 1210 条通过；不证明外部服务兼容、向量模型切换或整应用重启。

S2 嵌入可用性门禁：embedding-auth 覆盖空认证头、端点 A 404 后端点 B 不受影响、A 恢复后同进程可重试；memory-index-recovery Unit 验证无 Key 提交仍生成真实 Vectra 镜像；rag-config 验证统一工厂透传、取消零导入、空端点 / 模型即使有残留 Key 也拒绝。旧判断出现 5 条确定红测，修复后全量 Unit 1206 条通过。独立 Electron 恢复测试按有 Key / 无 Key 参数化，两者均走正式设置、备份提交强退、服务失败与重启恢复，并核验实际 HTTP Authorization；本地服务只证明协议与持久化链，不证明任意嵌入模型或外部供应商。未以这两项代替 S6 全产品验收。

模型诊断生命周期门禁：settings-security 受控暂停配置装配，先红后绿验证主文档导航后零网络调用；覆盖子框架零凭据读取、在途取消信号、迟到成功拒绝及成功 / 异常监听清理。model-discovery 覆盖取消传播与预先取消零请求。独立 Electron `model-diagnostic-lifecycle` 从正式模型表单保存本地连接，分别在真实 GET / POST 等待中重载，服务端观察 HTTP 关闭，再从正式入口成功重试；不使用外部付费服务，不证明普通 React 子页卸载已取消网络。

朋友圈备份门禁：moment-backup Unit 使用真实 SQLite 与生活服务，覆盖导出 / 清空 / 导入 / 重开、重复导入不覆盖、关联与规模拒绝、SQL 和落盘失败回滚。独立 Electron 从正式数据页导出真实赞评，在新目录恢复并完整重启，检查正式人物世界中的动态、点赞和两条用户评论；重复导入保留恢复后新增评论。此次完整 Electron 25 通过 / 4 外部模型条件跳过，UI 落盘结果 passed；不将本地协议测试等同于外部服务验收。

整份备份恢复门禁：backup-atomicity 使用真实 SQLite / 临时文件与生产原子写入函数，设置 trigger 失败和快照 rename 失败时内存各表、重开快照保持原样，向量不提前发布，重试一次落盘；同时覆盖语义去重、设置密文及重复导入不覆盖。generated-image-backup 验证最终 persist 失败撤销会话和本批媒体。backup-recovery Unit 核验提交前 / 后目录、管理标记、链接与损坏引用。独立 Electron 从正式数据页导入，在 my-agent.db 替换前 / 后 SIGKILL 主进程，再真实重启验证核心数据和媒体全无 / 全有。memory-index-recovery 使用真实 SQLite / Vectra 与本地 HTTP Embedding 服务，验证未发通知的源恢复、失败退避、删除 / 改写竞态、稳定 id、分类 / 角色、原子索引快照和实际检索；独立 Electron 在备份提交点强退，服务先 503 后恢复，验证镜像补齐且第二次启动不重复请求。首轮动态 import 与 process 句柄不适配当前驱动，后改退出事件；process.exit 未稳定停在注入点，最终使用 SIGKILL 并留下证据标记，不调整产品断言。此测试不证明断电耐久性、外部供应商 Embedding 或未保存凭据强退恢复。

用户主动生图门禁：image-generation / generated-image-codec / image-generate-tool 覆盖真实本地协议、受限下载、完整解码、规模上限、取消、项目路径与请求前 / 提交前权限复核；并发出现目标文件不得覆盖。generated-image-session / generated-image-ipc / runtime-tool-persistence 覆盖持久化后才发布、归属 / 摘要 / 主框架校验及异步窗口失效。generated-image-backup 使用真实 SQLite 与文件覆盖媒体导出、删除原图后恢复、重开再导出、重复导入、伪造 / 损坏 / 超限及事务失败清理；不证明跨存储原子恢复。

共享图片 UI 回归覆盖固定尺寸、读取重试、会话迟到隔离和主 / 侧聊天。Electron image-generation 从正式设置、审批前零请求、生成 PNG、重启显示 / 定位、侧聊天到正式数据页备份恢复；新增审批后在途请求的 Stop 验证，要求关闭网络连接、不落图且不自动重试。相同测试支持 TEST_PACKAGED_APP，Windows 未签名目录产物已运行真实 sharp native 模块；本地协议图片不证明外部付费模型质量、第三方互操作或安装向导 / 签名发布。根类型检查通过不代表主进程存量类型债已清零。

MCP OAuth 门禁：`mcp-oauth.test.ts` Unit 使用真实本地授权与 MCP 服务校验 PKCE、state、单次回调、拒绝 / 取消 / 超时、端点绑定、注册方式、过期 / 401、受限发现与响应大小；`mcp-oauth-ipc.test.ts` 验证主框架 / owner、原生确认等待取消、销毁 / 导航 / 配置变化的迟到结果。独立 Electron `mcp-oauth.test.ts` 仅替换系统浏览器启动器与原生确认，授权页在独立 Chromium 操作，经真实 preload / IPC / SDK / 存储 / Registry 调用工具；验证空许可拒绝、开启后调用、取消重试、失效不自动弹窗、重启要求登录及配置不含 token。候选 UI 深浅宽窄检查同一表单、固定槽、无生产副作用，不能替代协议证据或第三方账户授权。

外观同源门禁：ui-component-registry 的 TypeChecker 断言正式 SettingsPanel 与候选实际渲染 AppearanceSettingsContent，后者实际渲染 Foundation ActionButton；未使用导入和局部同名遮蔽不得通过。正式入口 UI 在 1166 / 600px 切换四主题，验证键盘、选中唯一性、hover / 选中前后几何、无横向溢出、三档字号与重载恢复；候选主题 / 字号操作前后 localStorage 不变。截图由 appearance-shared-focused 与 appearance-shared-ui 保存，不代替全产品逐页最终验收。

备份记忆预检门禁：security-boundaries Unit 使用真实存储断言核验 0 / 1 / 2 / 20,000 / 20,001 字符及凭据拒绝；data-export-ipc 验证有效与非法记忆混在同份备份时，数据库获取、SQL、addMemory 与 persist 均未调用，且租约释放可重试。onboarding Electron 从正式数据页依次导入三份非法正文备份，比较会话、记忆、生活资产与相处说明前后完全一致，然后完成合法导入及重复合并。该证据证明非法输入零业务写入，不证明合法输入落盘故障的原子恢复。

备份 owner / 并发门禁：backup-operation Unit 覆盖发起窗口、子框架拒绝、同文档 / 子框架导航不误取消、销毁 / Renderer 退出 / 主框架导航取消准备、旧 finally 与新租约隔离、commit 后持锁。data-export-ipc 受控 Promise 先红后绿覆盖跨请求对话框互斥、迟到导入不写库、迟到导出不写文件、写文件与对话框异常释放及非法 JSON 无事务。Electron 用真实 preload / handler 在导出对话框 pending 时发起导入，断言 busy，取消后从正式页完成真实文件往返。四主题 UI 检查 busy 的中文可重试提示；不能把上述互斥证据当作完整导入事务或其他写入服务的全局锁。

备份正式入口证据：Electron 生活资产往返测试从 Settings → 数据与隐私实际点击导出 / 导入，仅替换系统文件选择框的返回路径，不替换备份 IPC；检查真实 JSON 中的生活资产及播种标记、独立目录恢复正文，并再次导入确认不重复。此测试不证明跨窗口并发或崩溃时的原子性。

数据页门禁：TypeChecker 验证正式 SettingsPanel 与候选实际渲染 DataSettingsContent，并验证其操作来自 Foundation ActionButton；未使用 import 和同名遮蔽不能通过。UI 四主题宽窄覆盖重复点击只有一次调用、处理中两个操作禁用且按钮几何不变、取消无错误、IPC rejection / 结构失败的安全提示与重试、成功数量，以及跨设置子页 pending 保留、迟到结果隔离、候选零正式备份调用。真实备份格式和恢复仍由既有 data-export Unit 与独立 Electron 生活资产备份往返验证，不能以 Renderer 替身代替数据库证据。

快捷键导航门禁：`chat.test.ts` 使用受控 settings.set Promise，先发 Ctrl+n，再用 Ctrl+b 触发 App 重渲染并重复 Ctrl+n；释放保存后必须离开设置、保留写入值且只创建一次会话。原实现该用例先红，修复后转绿；既有保存失败保留草稿测试继续执行。另覆盖连续五次 Playground 往返和搜索 Escape 关闭 / 清空，不能用固定等待代替视图断言。UI-e2e 跳过开发者权限读取，正式 gating 仍由独立 Electron 的关于页开关与重启恢复验证；不得将这个已复现竞态等同于全部历史偶发失败。

复选框门禁：McpServiceCard / McpConnectionForm 通过 TypeChecker 绑定到 Foundation CheckboxField，输入扫描不再豁免原生 checkbox；基础故事也检查真实引用。`checkbox.test.ts` 显式纳入 UI project，四主题宽窄覆盖已选 / 未选 / 禁用、点击标签、Space、16px 固定尺寸与 hover / 切换无位移。MCP 正式服务卡补键盘切换，向导补保存失败保留、保存中禁用和空 allowedTools 准确传递；这些 Renderer 替身证据不替代真实 MCP 授权链测试。

伙伴设置基础绑定门禁：CompanionSettingsContent 纳入 TypeChecker 的正式 / 候选实际调用与 Foundation ActionButton / TextField 绑定检查，禁止重新出现原生 button / input / select。正式四主题宽窄验证键盘选中、hover 前后 boundingBox 不变、三个提醒数字字段保存及重新进入恢复，原有长文失败保留 / 重试继续覆盖。候选字段可编辑且 settings.set 观察器无写入；普通浏览器候选没有 preload，测试需显式提供观察器而非假定 electronAPI 存在。

根 `tsconfig.json` 直接检查 Renderer 及其引用的共享源码，不再引用需要预生成声明产物的主进程 composite 工程；构建仍先执行 `tsc --noEmit`。主进程独立检查入口仍是 `tsc -p tsconfig.node.json --noEmit`，本批共享文件显式纳入该工程；不能用根检查通过代替主进程检查，存量诊断继续由 WISH-043 管理。

模型高级区门禁：TypeChecker 校验正式与候选实际绑定 ModelAdvancedSettings，其输入和按钮实际绑定 Foundation，未使用 import / 遮蔽不能通过。四主题宽窄覆盖默认折叠、三个候选字段、旧 Top P / 最大输出 UI 不存在、非法值不保存且离页保留、保存失败与重试、测试目标载荷、hover / pending / 成功失败尺寸相等，以及换 Key / 停用路由后的迟到结果隔离。候选修改预算 / Temperature 和测试连接均不得触发真实 settings / 模型调用。截图确认移除重复 Toast 后控件不被遮挡。

参数链路门禁：工厂红测证明 Temperature='0' 原来变为 undefined，修复后保留零值；settings IPC 对空串、非数、无穷、越界、小数预算和超过安全整数的值在写盘前拒绝，合法零值和小数 Temperature 可保存。独立目录 Electron 经正式高级区填写预算 / Temperature、触发主用途测试，重启恢复后检查真实本地协议对话请求中的 temperature=0；越界 IPC 被拒绝。此为本地协议证据，不保证每个外部型号接受所有生成参数。

外部模型条件测试限制：`electron.test.ts` 的四项测试目前因无测试凭据跳过，且源码仍依赖旧表单 / 消息选择器、未隔离数据目录，已记入 WISH-042；不能把跳过表述为真实供应商已验收。当前独立目录的本地协议 Electron 用例证明生产 IPC、配置、存储和流处理，不证明外部型号兼容性。

连接清单门禁：正式与候选必须真实绑定 `ModelConnectionList`，添加操作来自 Foundation。四主题宽窄检查添加与清单标题同排，hover / 新增禁用时按钮 boundingBox 严格不变；编辑中禁止再次添加，取消恢复；删除最后一项检查持久化空数组、空态、再次添加入口及切页重挂载仍为空。UI 替身在 reload 时会重新安装初始数据，不能把 reload 冒充真实存储重启。

空配置门禁：`model-routing` 覆盖旧字段 / 环境变量不被三用途读取、停用 / 缺失 / 非法路由不复活旧身份、辅助 / 图片沿用新主用途以及完整单次覆盖；Debug Unit 检查同一工厂身份。`local-model.test.ts` 用独立 Electron 目录删除所有连接、写入旧字段并完整重启，检查空清单、空有效身份和聊天提示；请求计数不得增加，重新配置后恢复真实本地协议对话。

Chat 完成时序门禁：真实 Electron 诊断复现 invoke 回执先到并移除监听，随后 error / done 丢失。受控 UI 分别覆盖回执先到、事件先到与 invoke 拒绝，检查等待期间发送锁、最终错误保留、无私有错误泄露、订阅释放及再次发送。流错误不可被无错误记录的数据库历史覆盖；成功流仍与会话库同步。临时诊断日志在定位后移除。

连接卡片共享门禁：TypeChecker 检查正式与候选实际绑定 `ModelConnectionCard` 及其 Foundation 控件，不接受未使用导入或同名遮蔽。四主题 1166 / 600 宽度覆盖超长名称、输入边框、按根字号计算的按钮间距，以及 hover、测试等待 / 成功 / 失败、模型发现等待 / 失败 / 成功时所有头部按钮 boundingBox 严格相等。候选获取、测试、手动添加、启停与移除不得调用真实 settings 保存或模型接口。

用途安排共享门禁：TypeChecker 检查正式与候选 JSX 实际绑定 `ModelUsageArrangements`，以及该组合实际绑定三个 Foundation 控件；未使用导入和同名参数遮蔽为负例。四主题 1166 / 600 宽度覆盖长连接名、无横向溢出、hover / pending / 启停操作槽严格 boundingBox 相等、排序、删除失败保留、重试、空态再添加和切页恢复；候选排序启停删除后设置写入次数必须为零。Renderer 替身只证明交互与载荷边界，真实保存及失败转移仍由独立 Electron 回归覆盖。

用途备用链门禁：`model-routing` 覆盖三用途顺序、停用与缺失引用过滤、去重、独立凭据 / 协议、独立用途不继承主备用池、一次性覆盖隔离和逐目标 thinking；`llm-failover` 覆盖取消、文本 / 思考 / 工具增量后断流不切换、远程缺 Key 跳过且本机备用不带空认证头。`local-model.test.ts` 从正式表单添加连接并排序，完整重启后让首选服务返回 503，断言后续备用端点及其独立认证头，并检查聊天切换提示；协议服务是本地测试替身，不代表真实供应商可用性。当前主进程 Compiler API 相对 HEAD 对照 75 → 75，无新增诊断，仍不代表独立主进程类型门禁通过。

本地模型无 Key 门禁：生产校验红测覆盖 localhost / IPv4 / IPv6 回环，负例包含域名后缀伪装、userinfo、非 HTTP(S)、局域网与非兼容协议。`llm-auth`、`settings-security`、`model-discovery` 和 `embedding-auth` 验证认证头、省略空 Key、凭据不借用以及设置就绪状态。`local-model.test.ts` 使用独立 Electron 数据目录和本地协议服务，从正式表单保存无 Key 连接，发现 / 添加模型、测试、选择主用途，完整重启后检查聊天顶栏实际模型并发送流式对话；401 后编辑 Key 可重试。首次执行发现 `/v1/embeddings` 带空 Bearer，保留路径和布尔诊断后修复，未放宽断言。此测试不证明真实型号的工具、图片、结构化输出或默认 Embedding 模型兼容性。UI 替身显式提供 `llmConnectionReady`，不再伪造旧全局 Key 作为就绪证据。

模型草稿离页保护从正式设置入口覆盖 1166 / 600 宽度：切页、返回、Escape 与应用导航快捷键不得丢失连接名称 / Key 或隐式新建会话；保存失败继续保护，保存中不能离开，成功、取消及清空手动模型输入后可离开，未修改编辑不阻挡。红测复现切页卸载表单；窄屏首轮误点隐藏桌面返回按钮，修正为移动端入口后通过，不调整产品布局。Electron 验证拦截前后真实 modelConnections 设置完全不变，再走保存与重启流程；这不覆盖关窗 / 崩溃或多窗口旧快照。

Electron 失败附件除主进程日志外，还记录 Renderer 当前 Chat / Playground 可见状态，以及测试订阅到的终端 stdout / stderr 长度和退出事件数量；不采集输出正文。进程重启可能使原主进程日志流不再覆盖新进程，不能只凭旧日志缺少记录推断后续事件未发生。

模型请求生命周期从正式设置入口用受控 Promise 验证：旧端点请求期间保存新端点，发起新请求后逆序返回，旧错误 / 模型列表不得覆盖新结果；取消和保存失败保留已完成结果，成功换 Key 清理；IPC rejection 不泄露原错误且可重试，离页重开不接收旧结果。红测截图确认新 URL 已显示但旧请求仍锁住两按钮。首轮因测试按钮名称错误未触及目标，修正为稳定 test id 后才取得有效红测；不以测试替身冒充网络取消证据。

模型整组保存由 `model-configuration-storage` 使用真实 SQLite 覆盖单次落盘、密文、重开恢复、第二条 SQL 故障、persist 故障、真实 export 后 rename 故障、原键不存在及重试。IPC Unit 覆盖非法载荷先拒绝、密钥合并与串行失败释放；正式 UI 替身禁止模型单键 set，保留失败草稿回归。Electron 由正式表单添加连接及辅助路由，拒绝非法整组请求后完整退出重启，验证两者恢复，删除后两者同时移除。此证据不覆盖多窗口旧快照冲突和离页草稿保护。

`database-persist` 使用真实临时文件验证新建与覆盖，注入部分临时写失败、rename 失败和临时清理失败，要求旧文件完整、错误可见、禁止 copy 回退且重试可成功。该底层门禁不证明模型连接 / 路由已原子保存，也不覆盖断电或跨进程写入。

模型共享表单由 TypeScript 符号检查确认正式与候选实际渲染 ModelConnectionForm，其内部输入 / 选择来自 Foundation。正式 UI 覆盖四主题宽窄、五类来源、临时 Key 清理、hover 几何、来源 / 协议保存重开及编辑不改用途；Electron 从正式表单保存自定义 Anthropic，重载后通过真实 preload / IPC 向本地协议服务发送 `/v1/messages` 和连接自己的认证。此为本地协议证据，不等于真实厂商可用性。IPC Unit 拒绝凭相同 id 将旧密钥发往新地址 / 协议。首次窄屏测试因误点隐藏桌面导航失败，改用当前可见标签后完整 UI 通过；不改产品布局和断言容差。

`model-routing` 新增直接调用生产配置工厂的回归：主 / 辅助 / 图片用途各自验证空密钥隔离、显式协议和目标模型，覆盖无独立路由整体回退、目标端点自动协议与一次性覆盖。红测以合成凭据复现了跨连接借用和协议丢失；测试不发网络请求，不证明真实厂商认证、无 Key 本地服务或设置页协议选择已接通。主进程类型采用同一工作树、内存覆盖 HEAD 版 `aux-config.ts` 的 Compiler API 对照，修改前后均为 75 条诊断，无新增；独立主进程门禁仍未通过。

模型保存回归从正式设置入口注入 settings 写入失败，红测复现新增草稿消失；绿测检查名称与密钥保留、手动模型 ID 保留、路由移除 / 连接删除失败不提前改可见列表，延迟保存期间输入与其他写操作禁用，成功重试才应用。Renderer 替身不证明两个 settings 字段的数据库原子性或离页草稿恢复。

模型 / MCP 输入复用门禁使用 TypeScript 符号解析确认 TextField / SelectField 的声明来自 Foundation，并拒绝所审计表单内的原生文本输入与选择器；复选框属于独立控件边界，不被此检查冒充覆盖。正式 MCP 四主题宽窄回归实际选择 Bearer、填写密码输入并断言提交字段与选择器 hover 几何不变；共享候选及模型配置流程继续由完整 UI 回归验收。

产品体验注册表的正式入口、真实数据路径及测试导航由 Unit 校验非空、路径存在和目录边界；正式入口不得指向 Playground / fixture。这是防止清单失联的结构门禁，不证明调用链已执行，也不自动推进 adopted。行为证据仍按全产品合同逐项审查并运行。

开发者模式门控必须用生产构建的真实 Electron 验收，不能用始终开放入口的 ui-e2e 模式代替。`onboarding.test.ts` 在设置内及返回聊天后验证关闭态 Ctrl+Shift+D/P 均不能进入，重新开启并完整重启后验证两者进入与返回；已有侧栏隐藏断言继续保留。红测已证明旧实现仅隐藏入口但快捷键仍会打开 Debug。

设置离开回归从正式 App 输入相处说明并让 settings.set 失败，逐个触发设置切换、Playground、Debug、记忆、朋友圈、Skills、新对话和 Escape，检查设置仍挂载、草稿不变且没有新建会话；恢复保存后验证新建一次和重开恢复。测试与已有返回按钮 / 高级参数自动保存一起运行，不将此证据外推为窗口关闭保护。

Renderer UI 回归使用独立 `ui-e2e` 构建与 5175 静态预览，不复用 5174 开发服务器，不连接 HMR；构建产物位于 `var/verification/ui-dist`。`retries: 0` 配合 `retain-on-failure` 保留真实失败 trace。此隔离防止开发源码变化打断测试，不代表已修复开发服务器重载来源；生产 Electron 验证仍单独运行。

R13 最终静态 Renderer 回归 188 项通过；此前开发服务器回归的失败记录继续保留。Markdown 独立 HTML 夹具作为 ui-e2e 专用构建入口，正式 dist 不包含；动效样张的时长读取兼容压缩后的 `.15s`，不依赖开发 CSS 原文恰好是 `150ms`。

正式 Electron MCP 添加向导使用随机临时 Bearer Token、本地 SDK 服务和独立数据目录：无认证请求必须 401，保存后 SQLite 记录具有 enc:v1: 包络且文件不含 Token 原文，Renderer 只返回哨兵，完整关闭并重启后服务端再次收到正确认证且连接发现一个工具。safeStorage 不可用时测试失败而非跳过。异常断开另有恢复回归；此证据不覆盖 OAuth、第三方服务或模型连接凭据。

人物世界布局验收保持评论槽完整 boundingBox 相等断言，移除共享卡片 hover 位移而不增加容差；衣柜删除从具体条目的无障碍按钮进入，验证脱敏错误、确认保留、防重入与重试成功。Renderer 夹具补齐人物世界初始挂载的 catchupStatus 接口，不改生产调用。

R13 正式入口 E2E 直接检查侧聊发送载荷：文件 A / B 乱序读取、缓存切换和关闭来源；审阅失败、清空失败重试、成功清空后的迟到 diff、多实例切换及不同主会话隔离。测试生成独立主会话 ID，不能用固定 ID 冒充切换；Renderer 替身只负责 IPC 边界，不替代真实 Electron 服务验证。浏览器地址栏不再重复显示标签图标。本轮完整 UI 187 通过 / 1 个 Playground 样式读取超时，带 trace 原样复跑通过但根因未明，记录在 WISH-042；不把定向通过写成完整门禁通过。

R10 异常恢复时序回归覆盖停止期间禁止启动替换连接、旧关闭不能删除新连接、旧握手失败不能覆盖新连接，以及 Renderer 迟到状态查询不得覆盖新推送。朋友圈共享样式移除 hover 位移后仍使用完整 boundingBox 相等断言，不通过放宽容差掩盖布局变化。Foundation Markdown 的一次图表超时在定向复跑中未重现，仍由 WISH-042 管理。

Electron 首启测试通过正式界面先保存连接、添加命名模型、配置主路由并移除旧路由，读取真实设置确认优先级，再断言本地服务收到的模型与认证。MCP stdio 验收脚本从测试模块解析绝对 SDK 路径，不依赖此前项目切换留下的主进程 cwd；仍使用真实子进程、真实 preload / IPC 和断开重连。2026-09-18 全套 Electron 18 项通过、4 项外部模型条件跳过，Renderer 186 项通过。
> 质量维入口：定义 Unit / Eval / E2E / 安全审计的分层和必跑条件。具体 Case、测试文件和当前通过数量以仓库代码及命令输出为准，不在本文维护动态总数。
> 深 Why：`methodology/m17-testing-architecture.md`、`methodology/m18-eval.md`。

## Debug 调用与技能工具 v3 候选验收

`debug-runs-candidate.test.ts` / `debug-tools-candidate.test.ts` 覆盖调用脱敏、空与失败、MCP 未知数量和事实分层；对应 E2E 覆盖两主题 × 1096 / 600、详情跳转、刷新保留和横向溢出。

## Debug 质量 / Skill v3 候选验收

`debug-quality-candidate.test.ts` 覆盖 Skill / Persona 责任分离、无报告、运行中、人工未审阅与长证据；`debug-quality.test.ts` 覆盖两主题 × 1096 / 600、用例证据展开、刷新保留和横向溢出。候选不证明真实 Eval 报告读取或模型运行。

## Debug 系统状态 v3 候选验收

`debug-system-candidate.test.ts` 覆盖摘要、脱敏、MCP 未知数量、缺失 / 失败 / 截断 / 长规则；`debug-system.test.ts` 覆盖两主题 × 1096 / 600、分区展开、刷新保留和横向溢出。候选不证明 Electron 实际配置读取。

## Debug 实时事件 v3 候选验收

`debug-events-candidate.test.ts` 覆盖事件时间线、显式 Span、未读 / 失败 / 空 / 截断 / 未知时间 / 长文；`debug-events.test.ts` 覆盖两主题 × 1096 / 600、详情与调用链入口、刷新保留和横向溢出。候选不证明真实 Electron 事件快照。

## Debug 调用链 v3 候选验收

`debug-traces-candidate.test.ts` 覆盖显式父子 / links、孤儿、未知类型、截断、空与失败；`debug-traces.test.ts` 覆盖两主题 × 1096 / 600、Span 详情与请求跳转、刷新保留及横向溢出。候选不证明 Electron 实际 Span 查询。

## Debug 用户记忆 v3 候选验收

`debug-memory-candidate.test.ts` 覆盖共享 / feedback 范围、类别分组、空 / 失败 / 分页 / 更新时间缺失 / 结构异常 / 长文和稳定 ID；`debug-memories.test.ts` 覆盖两主题 × 1096 / 600、详情与焦点返回、人物切换、分页、刷新保留和横向溢出。候选不证明真实 Electron 记忆查询或注入。

## Debug 用户画像 v3 候选验收

`debug-profile-candidate.test.ts` 覆盖人物反馈分桶、全局其他来源、三块摘要、空 / 失败 / 缺失 / 异常 / 截断 / 长文与原始 ID；`debug-profile.test.ts` 覆盖两主题 × 1096 / 600、摘要详情、焦点返回、人物切换、跨页入口、分页、刷新保留、更新时间缺失和横向溢出。候选不证明真实 Electron 画像查询或运行时注入。

## Debug 上下文 v3 候选验收

`debug-context-candidate.test.ts` 覆盖占位长度、返回原文、结构异常、引用缺失不选替代及样张不变性；`debug-context.test.ts` 覆盖两主题 × 1096 / 600、文字比例与对比度、调用 / tab / 展开 / 更多消息刷新保留、历史截断保留、空结构与无 System、消息 / 工具 / 参数、精确调用跳转、失败重读、长文及字号缩放。全局 context 入口不受人物筛选；新日志只保存元数据，空数组可能来自存储解析回退，不能证明原请求无输入。测试和内置浏览器仅证明隔离候选，不替代 Electron 实际数据查询。

## 一、完成门禁

Skills 回流门禁分三层：`skill-views` Unit 用 TypeScript 符号验证正式页和候选真实渲染同一列表 / 详情 / 正文组件，并包含未使用 import 和局部同名遮蔽负例；`skill-state` 使用真实临时 SQLite 验证启停、并发、写盘失败、重载 / 关闭数据库恢复、工具碰撞和旧引用拒绝。Renderer 回归通过 IPC 替身覆盖四主题宽窄、正文内滚动、编辑取消 / 保存失败、启停失败、删除取消 / 失败 / 重试 / 防重复、离页迟到响应及确认按钮尺寸。Electron 回归使用独立目录与真实 preload / IPC，验证内置资源、编辑、完整进程重启后停用恢复和删除；不冒充真实模型服从性或安装包验收。

文件规则验收使用真实临时文件和正式 Registry，验证写入 / 编辑 / 补丁 / 删除 / 读取、别名与补丁目标、目录子项与扫描上限、symlink、越界、无交互拒绝、确认后参数 / 规则 / 会话 / callId 变化与重复确认。Loop 只替换模型，真实文件执行和权限不替换。Electron 用独立数据目录验证真实 settings IPC 热更新、原位确认后删除文件以及重启后拒绝删除。这些执行链证据不替代页面验收；规则卡片与新增草稿现已有正式入口 E2E。

MCP 传输验证使用真实 SDK 服务和正式 Manager：回环 Streamable HTTP 覆盖初始化、Bearer / 无认证、工具发现与调用、许可拒绝、资源读取、无工具能力、发现失败、401 和 307 不跟随；stdio 启动真实测试子进程，验证继承凭据过滤及显式 env。安全 Unit 另覆盖令牌长度 / Header 注入、HTTPS / 回环校验、脱敏、同端点恢复与换端点拒绝、设置合并及 safeStorage 包络。该证据不代表第三方认证、OAuth、隔离测试取消、真实 Electron 保存 / 重启恢复或完整添加向导验收。

正式添加向导 Renderer 回归覆盖四主题 × 1166 / 600px：填写远程 URL、测试成功不提前取消、空白名单保存、持久化失败重试；另测取消失败恢复、迟到响应隔离、修改后失效、重新测试、固定按钮尺寸，以及已保存但刷新失败仅重试刷新。IPC 使用受控替身，不能替代真实 Electron 链路。Playground 通过 `McpConnectionPreview` 注入隔离 actions，实际渲染同一 `McpConnectionForm`；注册表测试核验 JSX 调用，未使用 import 和本地假同名组件均不能通过。

`mcp-connection-form` Unit 覆盖草稿校验与本地参数 / 环境值保真；`mcp-connection-tests` 使用真实本地 SDK 服务覆盖确认拒绝、工具发现、资源发现与接管读取、白名单拒绝、保存失败重试、保存响应重放、接管失败重放、同窗口互斥、跨窗口取消、确认迟到、超时、结果过期、保存中取消、窗口销毁和 stdio elicitation 能力移交。配置并发 Unit 覆盖整表设置、向导新增和工具许可共用锁，以及写盘失败不更新活动许可。确认与持久化回调仍是测试替身，不代表原生确认、safeStorage、完整重启恢复或第三方服务认证均已验收。

正式 MCP 的 Streamable HTTP 配置展示需从 App 设置入口验收四主题、1166 / 600px、零工具与令牌不出现在卡片文案中；使用 Renderer IO 替身的展示证据与上述真实协议证据分开管理。

Vite 开发 watcher 必须排除 `var/verification` 和 `test-results`，避免截图 / trace HTML 产物触发验收页重载；不能通过关闭全部 HMR 规避。`dev-server-watch.test.ts` 读取实际 Vite 配置，在临时目录启动真实 watcher，同时验证源码事件存在、产物事件缺席。

Foundation 复用的符号检查只载入显式调用者、定义文件和负例夹具，不解析无关外部类型图；精确根文件集合与实际 TypeChecker 符号、别名 / 遮蔽负例必须同时保留。该有界检查不替代全项目 tsc，也不通过延长测试超时掩盖范围失控。

MCP 服务卡片 Unit 覆盖未知 / 零工具、文本转义、内部滚动和无回调不生成操作；正式 Renderer 从 App 设置入口覆盖四主题宽窄、连接失败重试、忙时固定操作槽、许可保存失败、状态读取失败恢复、禁用 / 删除保存失败不得先断开，以及异常断开订阅后显示连接失败 / 重试。缺少 `onStatusChanged` 的 Renderer 替身不得让设置页崩溃。主进程 Unit 覆盖意外关闭保持快照、手动断开移除快照、重连失败不闪成缺失行。Electron 用本地 stdio 服务验证杀掉进程后卡片进入可恢复失败并自动重连；该证据不覆盖 OAuth。Playground 场景回归验证同一组件的确认、停用与取消。

相处偏好回归覆盖独立字段、空值清除、输入 / IPC / 备份限长、动态资产来源和 Prompt 身份边界；正式 App Renderer 测试覆盖深浅 / 宽窄、保存失败重试固定槽、重开恢复及保存过程中继续编辑，伙伴页内联错误不重复弹出遮挡操作的 Toast。Electron 用独立数据目录验证真实 preload / settings IPC 与重载恢复，并通过本地协议服务核验主对话实发包含偏好、workspace 实发排除偏好；不把这些测试当作真实模型服从性 Eval。

全产品回流验收要求见 [全产品回流施工合同](./requirements/product-experience-production-rollout-v1.md)：逐项区分 Playground 候选证据、正式 App 入口的 Renderer 证据和真实 Electron / 持久化证据。仅右坞、Vite HTTP 200、注册表状态或 Playground 测试通过，不得推导全产品已回流。正式设置已接共享导航，但各内容仍按 R03–R11 单独验收；例如 MCP 服务卡片共享不代表添加向导与远程协议完成。人物世界六入口已有 Renderer 证据；文化角、家居与足迹已接 `companion_assets` 真实增改删，Electron 覆盖 create / 重载 / 超限拒绝 / 删除清理。正式通讯录列表读取既有忙闲 IPC，忙碌卡在开聊前可见且仍可进入强制确认。正式朋友圈赞 / 评论已落独立用户表，Renderer 覆盖正式入口互动、IME / 失败保留草稿和评论槽几何；Electron 覆盖真实 IPC 重载保留与空值 / 超长拒绝。生活资产备份已有独立目录真实导出导入证据；六面正式入口 Electron 已覆盖真实 IPC 读取与文化 starter 无证据数量文案。R11 关于页开发者模式已有正式入口、候选隔离与 Electron 独立目录开关 / 隐藏入口 / 完整重启证据；UI E2E 的 `ui-e2e` 模式仍显式保留开发入口，不能当作正式默认。人物 starter 来源复核已锁住：无 `world.default.json` 时默认世界态 / Catch-up / Prompt 切片不得出现城西小公寓或日常住处；衣柜 / 文化分味播种仍不是已确认人物事实，不能把入口可见当成人物设定授权。

家居 / 足迹的 Unit 验证同库初始化标记、并发幂等、用户修改保留、删空后数据库重载、插入失败事务回滚及角色隔离。正式 App Renderer 回归覆盖四主题 × 1166 / 600px、长文内部滚动、失败保留内容、重试固定操作槽、同地点多次访问和不同主角响应拒绝；此处 IPC 使用测试替身，不是 Electron 后端证据。Playground 与正式共用 `WorldLivingContent`，样张还需验证“想去”不会进入“常去”。生活资产备份由 `security-boundaries` Unit 覆盖旧备份兼容、非法 kind / 超长名拒绝、id 合并和失败回滚；`onboarding.test.ts` 用独立数据目录验证真实 `data:export` / `data:import` 往返与二次导入不覆盖。该证据不覆盖朋友圈互动、MCP、凭据或项目路径备份。

记忆 Playground 的背景回归覆盖深浅主题、1166 / 600px 宽度，以及清单、编辑、空态新增截图；清单不得再嵌套独立页面预览框，内容区域保持透明且无横向溢出。

文化角共享展示由 `world-living-content.test.ts` 验证四类中文标签、书架兼容、同名资产不丢失、摘要与笔记并存、未知类型、错误字段、文本转义和编辑插槽几何；`chat.test.ts` 从正式入口覆盖四主题宽窄、长笔记内部滚动、Playground 内存增改删不写 IPC，以及正式新增失败保留草稿。`onboarding.test.ts` 通过真实资产 IPC 更新既有作品，并新增文化 / 家居物件 / 想去地点后重载核对，超限拒绝后删除清理；另覆盖正式生活资产经真实备份导出导入后保留且不覆盖现有记录。该 Electron 测试使用独立用户目录，不覆盖整个应用重启或默认人物内容是否已获批准。

文化正文持久化回归必须覆盖 4000 字符边界、4001 字符拒绝、错误类型拒绝、无部分名称更新、清空、跨角色拒绝和衣柜短字段兼容；存储全文与书架 Prompt 笔记摘要预算分开测试。Electron 必须断言真实 updateAsset 返回的完整正文及超限错误，不能只看 DOM 存在。

所有代码任务在声称完成前按顺序执行：

1. 对照 `agent-skills/code-review.md` 自审；
2. `npm run test`；
3. `npx tsc --noEmit`；
4. 涉及 import、主进程或打包结构时运行 `npm run build`；
5. 涉及 UI 时运行 `npm run test:e2e` 并做深色 / 浅色、溢出和主要交互检查；
6. 涉及产品能力或横切契约时更新对应模块卡、Progress 和 Changelog；
7. 运行 `npm run docs:validate`，确认 staged 变更影响也已收口。

真实模型、真实 API Key 和会产生费用的 Eval 不是默认门禁，只有任务明确涉及真实模型行为时才运行。

Electron 回流回归已覆盖首启模型路由、真实伙伴偏好保存/重载、Debug 资产审阅、workspace 文件与侧聊关闭、Windows 终端进程树回收和主会话切换；测试使用独立数据目录与本地协议服务，外部模型凭据用例明确跳过。

正式模型设置回归覆盖高级设置折叠/展开、运行预算与 Temperature / Top P / 最大输出 Token 的可见性，并确认这些控件仍落在正式设置页面；真实保存链路另由设置自动保存与 Electron 测试覆盖。

正式数据与隐私页回归覆盖导出/导入动作卡的说明、固定高度、生活资产备份文案和正式设置入口；真实 IPC 的取消、无效备份、生活资产往返与失败恢复由 Electron 数据测试覆盖。

MCP 工具许可回归覆盖旧配置兼容、工具名唯一性/长度校验、设置页真实工具清单入口以及 Registry/执行前双重过滤；异常断开 UI 恢复已有本地 stdio Electron 证据，OAuth / 第三方认证仍需后续服务证据。

## 二、测试分层

差异复用门禁：foundation-story-registry.test.ts 使用 TypeScript 符号检查三层消费者渲染共享 DiffViewer / DiffViewControls，并验证 DiffViewer 渲染真实 CodeBlock；输入故事和正式工作区地址栏、命令控制台、侧边聊天必须引用同一 Foundation TextField；未使用 import、局部同名/遮蔽和别名负例一起保留。Renderer 回归覆盖空 before/after、并排后切无旧稿回退、原文复制/溢出，以及基础长文件、键盘切换和固定尺寸按钮的深浅宽窄截图。基础层不计算 diff；真实 before/after 安全读取仍由主进程既有测试验证。
IconButton 复用门禁检查正式文件浏览器、右坞浏览器、终端、侧边聊天、正式审阅和 Playground 工作区候选的真实 Foundation 引用与渲染调用；TextField 门禁同时覆盖文件搜索；UI 回归覆盖添加菜单、刷新/运行/终止/发送/停止、复制/关闭及开关入口，固定尺寸在 hover/disabled 状态保持不变。业务文字按钮和菜单项不纳入该门禁。
Markdown 代码块复制槽复用门禁检查 `MarkdownRenderer` 的实际 `IconButton` 渲染调用，保持复制失败提示和固定 28px 操作槽。
ActionButton 复用门禁检查正式浏览器、审阅、侧边聊天和 FileBrowser 的真实 Foundation 引用；故事覆盖强调、中性、危险、禁用和固定高度，避免恢复动作在 hover/disabled 时改变布局。
正式工作区 Foundation 控件审计由 `workspace-foundation-control-audit.test.ts` 覆盖：正式五功能及 Markdown/FileBrowser 不得依赖 Playground 或 `settings-option` 局部皮肤，固定操作和文字恢复动作必须绑定 Foundation；测试同时锁定 ChatRightDock、文件、审阅、终端、浏览器、侧聊、FileBrowser 和 MarkdownRenderer 的通用控件绑定清单，防止后续局部 JSX 控件漂移。
受限浏览器生命周期门禁同时检查 `browser:load` / `browser:cancel` 的 preload、Renderer 类型和主进程实现，避免关闭面板后留下无主网络请求；该门禁不扩大为脚本或登录浏览器。
命令控制台回归还覆盖当前实例命令历史：完成两次命令后上下键按最近优先回看，越过首尾回到空输入，运行中不响应历史导航；历史只存在 Renderer 实例，不进入会话或 Agent 上下文。 状态栏回归同时验证运行中与成功终态，退出码非零由正式面板显示为失败。
正式工作区后端调用链门禁由 `workspace-backend-contract.test.ts` 覆盖：文件、审阅、终端、浏览器和 workspace 侧聊必须分别绑定真实 project/session/terminal/browser/chat IPC；正式面板不得直接依赖 Playground fixture 或候选页面；项目选择 IPC 必须绑定主进程当前工作区根，Runtime 的 `ToolContext.workdir` 必须继续取该根，不能把 Renderer 传入的上下文路径升级为工具执行边界。该静态门禁只证明入口绑定，不替代真实 Electron 生命周期和安全边界测试。
SegmentedControl 复用门禁检查 Foundation 故事与正式 `FileBrowser` 的真实引用和渲染调用；HTML 预览/源码的选中态必须由同一基础组件提供，不把页面级 Tabs 或 Playground fixture 带入文件预览。
WorkspaceToolMenu 复用门禁检查正式右坞和候选的共享菜单调用；UI 回归覆盖添加后实例切换、ArrowUp/Down、Escape、失焦和选择后焦点恢复，防止两层菜单行为重新分叉。

共享 Markdown 的 UI 测试由 playwright.config.ts 的 UI 项目显式匹配 markdown-theme.test.ts：覆盖 Foundation 实际故事、四个局部主题同屏、根主题交叉、1166/600px、真实 WorkspaceFilesPanel 预览调用、语法恢复、快速更新与图内配置不能覆盖安全主题。Mermaid adapter Unit 覆盖配置/绘制串行、失败释放队列、取消丢弃结果和测量节点清理。该 Renderer 夹具不替代真实文件 IPC 安全测试，也不代表其它 Foundation 控件已完成复用。

真实 Electron 引导 E2E 必须使用当前正式设置入口和可见控件契约，覆盖连接测试自动保存、返回聊天以及 Debug 入口；测试不得依赖已移除的旧按钮或旧 placeholder。

真实 Electron workspace E2E 在独立 user-data-dir 和本地 SSE 服务下覆盖会话创建/列表排除/删除，以及正式 Dock 的真实文件读取、流中关闭侧聊、服务端连接终止、存储删除和重开发送。只替换系统目录选择器结果，不替换 preload、项目/聊天 IPC、Runtime 或存储；失败保留脱敏主进程日志。Windows 终端用临时脚本和仅允许两条固定命令的隔离权限规则验证拒绝后重试、2 万字符完整输出、退出去重，以及停止/关闭标签后真实父子进程在 5 秒内退出；不替换 terminal IPC，不按进程名清理用户进程。该证据不涵盖 Unix OS、完整 PTY 或外部浏览器网络。

聊天生命周期 Unit 直接注册 chat/session handlers，覆盖 done 之后仍等待生成器收尾、重复发送/删除、异窗中断/删除/确认、待确认工具取消、销毁窗口与删除失败重试。Runtime Unit 覆盖首次配置等待期间取消，以及 span 创建前组装失败返回单一终态并释放运行锁。

类型覆盖边界：根 `tsconfig.json` 的 include 仅 src；默认 `npx tsc --noEmit` 和 npm build 中的 tsc 不代表主进程检查。主进程改动需额外运行 `npx tsc --noEmit -p tsconfig.node.json` 并报告结果，当前仍有跨项目 include/composite 和存量类型错误（WISH-043），不能隐去失败或用 Renderer 测试替代。

正式工作区生命周期的 Renderer E2E 必须覆盖：后台终端独立输出、切换标签／折叠／设置与 Playground 导航保持 DOM 实例，关闭最后标签后重开、切换与取消项目释放订阅及命令；pending 关闭后的迟到响应补发终止、pending 取消、启动拒绝和业务拒绝恢复、终止拒绝／失败重试，以及旧终止响应不改变新运行。运行／终止／取消等待使用同尺寸操作槽。测试可替换 Electron IO，但不能据此声称真实进程树清理、早到事件或完整 PTY 已验证；终端主进程单测覆盖窗口归属、并发终止合并、taskkill 失败/超时后重试、仅 close 退出、握手前输出/退出顺序、无握手到期、窗口销毁、命令超时和累计输出上限。真实 Windows 进程树证据来自上述 Electron 流程。

正式审阅 Renderer E2E 必须覆盖真实 `before/after` 驱动的 unified／并排切换、无旧稿时禁用并排、列表与 diff 读取失败的可见重试，以及快速选择文件时过期 diff 不得覆盖当前文件。主进程测试还需覆盖旧稿与新稿长度上限；Renderer 替身不能代替文件读取安全边界验证。

正式浏览器 Renderer E2E 必须覆盖地址提交、Esc 恢复、加载中、失败重试、固定操作槽和 sandbox 脚本不执行；主进程测试必须覆盖 HTTP(S) 校验、内网/DNS 拒绝、重定向拒绝、超时和响应大小上限。该查看器不等同于完整浏览器，不能用 Renderer 替身证明网络安全边界。

正式侧边聊天 Renderer/Electron E2E 必须覆盖 workspace 会话不进入主列表、发送时传递父会话/项目/焦点上下文、流式文本、错误后真正重试、停止、错误 session 事件隔离、工具确认归属和卸载删除；主进程测试必须覆盖 `session_kind=workspace` 的创建、读取与列表排除、确认事件携带正确 sessionId，以及 workspace 不触发长期记忆副作用。不得用主会话复用证明侧边聊天归属正确。

侧边聊天上下文回归补充：无活动主会话时父会话 ID允许缺省，但 Renderer 仍必须传递 workspace 上下文对象；文件或审阅焦点只允许作为有长度上限的本轮参考内容传递，不进入 workspace 历史或长期记忆。错误事件后 E2E 必须确认重试按钮再次调用 `chat:send`；创建失败时则须重新调用 `createWorkspace`。父会话切换需检查旧消息/草稿/确认清空、迟到错误和旧事件隔离，并按实际会话 ID 验证清理，不假定 StrictMode 只初始化一次。真实 Electron 补充流中切换主会话后旧 SSE 断连、旧存储删除、新侧聊独立发送及再次关闭清理；不替换 session/chat IPC 或 Runtime。

记忆卡片由 Playground 背景回归与正式设置入口回归分别验证；不能把前者当作正式采用证据。正式回归覆盖四主题、1166 / 600px、长文删短保持多行编辑、hover 与提交操作槽几何、失败保留草稿和重试。受控 IPC 另验证新增 / 删除防重入、首次读取失败、保存成功但刷新失败只重读，以及卸载后迟到响应不清空新草稿；该层不证明磁盘持久化。正式确认流程补验覆盖敏感新增快照、改稿 / 换组 / 取消失效、失败保留确认、连点防重入，以及衣柜删除与通讯录强制开聊的同等恢复；Playground 记忆候选不写真实 memory IPC。上述证据来自正式入口 Renderer 替身，不替代 Electron 持久化。`onboarding.test.ts` 在独立目录使用真实 preload / memory IPC，验证正式增改、完整进程退出重启恢复和删除；不验证向量召回或备份导入导出。

记忆整页回流门禁：`memory-groups` Unit 覆盖六种历史类别唯一归属和四类新增后的重新读取归属；`memory-foundation-reuse` 按 TypeScript 实际 JSX 符号检查 Settings / Playground → MemoryPanel → 管理控件 → Foundation，含只导入未使用、同名遮蔽与导入别名正反例。正式四主题宽窄 E2E 覆盖分类计数、搜索空态、大小写匹配、Escape 不退出设置、搜索开关几何、IME 防误提交、分组独立草稿、真实长度清单滚动与新增删除计数。Electron 通过正式 UI 新增四类并完整退出重启，复核 category / roleId / 内容后删除；不替换 memory IPC。

工作区代码渲染回归：Foundation story Unit 通过 TypeScript symbol 解析检查 Markdown、文件预览、正式审阅和 Playground renderer 实际调用共享 CodeBlock，含只导入未渲染、同名参数遮蔽及导入别名正反例。`syntax-highlight-theme` Unit 锁住 oneLight 容器底被清掉、inserted / deleted / selection 保留，以及 CodeBlock 不得直接消费未清洗主题。正式审阅、文件预览、Foundation Markdown / Diff 与 Playground 工作区审阅 E2E 断言 `pre` 跟随 `--bg-inset`、`code` / `.token` 不是 `rgb(250, 250, 250)` / `rgb(255, 255, 255)`。此证据不把全产品标 adopted，也不替代 MCP OAuth / 工作区跨页状态。

Playground 状态切换回归逐页比较共享控制器的计算样式（高度、字号、行高、内边距、圆角和描边），验证可换行与选中反馈；深浅主题、1166/600 宽度覆盖 Chat、记忆、模型、Skills、MCP、工作区和基础故事，并确认可关闭工作区标签仍无常驻描边。

正式右坞回归验证 PanelRight 收起／打开、文件预览保留，以及终端输入 DOM 始终连通、草稿不丢失；当前不覆盖切换 Tab／项目／一级页面的生命周期，也不证明终端进程执行成功。Playground 工作区标签回归补充常驻关闭按钮、关闭后台标签不切换当前内容、无重复收起入口；地址栏验证居中、无效协议、未知样张、Enter 提交与 Esc 恢复，截图覆盖无边框标签和菜单。 终端实例事件过滤与卸载清理已补实现；仍需真实 Electron 事件回归，当前 UI E2E 使用边界替身。

共享标签门禁：registry Unit 用 TypeScript AST 检查 Foundation 故事、工作区候选、正式右坞的 TabStrip import 与 JSX 使用，包含仅导入未渲染、同名本地组件负例；这不是其它控件的全量复用证明。正式 E2E 覆盖常驻关闭槽、hover 尺寸、后台关闭不卸载当前终端、稳定标签编号和 Home／Delete 后焦点；Foundation 验证方向键，Playground 继续深浅／窄宽文件标签验收。 正式文件工作区另有 E2E 覆盖两个文件乱序返回、重复选择去重、左右布局、关闭重开、失败重试和第二个文件实例独立。

工作区 Playground E2E 覆盖五个入口、21 种形态、文件切换、网页与图片实际加载、多终端独立输出、停止、聊天发送与失败重试；另外验证窄栏 Chat、收起恢复、添加菜单、Esc 焦点返回与多实例、左树右预览位置和文件标签去重/关闭。深浅主题、1166/600 宽度及窄栏保存截图并检查溢出。全部使用隔离夹具，不证明真实浏览器导航、Shell 执行或模型调用成功。

Skills 详情布局回归同时检查返回按钮位于标题上方、标题与开关垂直居中对齐。
权限与自动化的已有规则 / 自定义规则折叠、展开、添加表单、保存失败恢复和几何稳定性由正式设置入口 E2E 覆盖；Playground 仍验证隔离样张，不替代执行链验收。

MCP Playground E2E 覆盖 17 个场景直接切换、各场景服务数与工具数、多服务独立开关、确认选择、取消、重试及场景重置；添加表单验证远程 URL/认证、本地环境变量、字段修改使旧测试失效、工具选择保存与取消保留已有服务。深浅主题、1166/600 宽度检查无嵌套服务卡片与横向溢出，并保存截图。全部为隔离状态，不证明 MCP 网络或认证成功。

Skills Playground 的 UI E2E 对照两个内置 SKILL.md 的完整原文，验证独立开关、详情与返回状态、触发条件顺序、标题开关对齐和窄宽溢出；文件正文高度不超过 48vh，完整原文不截断，键盘可滚到首尾，底部继续滚轮不改变祖先滚动位置和详情高度；深浅主题截图保存在 Playwright test-results，仅验证隔离 UI，不代表正式 Skill 执行效果。

| 层 | 证明什么 | 命令 | 触发条件 |
|---|---|---|---|
| Unit | 纯逻辑、状态机、边界和回归 | `npm run test` | 所有代码任务必跑 |
| Framework Eval | Agent Loop、工具、权限、错误和伙伴行为 | `npm run eval:run` | Agent 行为契约变化时 |
| Skill Eval | Skill 触发、指南注入、工具边界和回复证据 | `npm run eval:skill` | Skill 运行链路变化时 |
| Persona Real Eval | 真实 LLM + Judge + pass^k | `npm run eval:persona` | 人格 Prompt、Judge 或评分标准变化且用户允许费用时 |
| Renderer E2E | UI 页面、交互和布局 | `npm run test:e2e` | UI 变化时 |
| Electron E2E | 首次配置和可选真对话 | `npm run test:e2e:electron` | Electron 生命周期、首次配置或真对话链路变化时 |
| 文档一致性 | 链接、合同状态、DEC、Wishlist ID 和 canonical source | `npm run docs:check` | 文档或规则变化时 |
| 变更影响 | staged 代码与必须复核文档映射 | `npm run docs:impact` | commit 前；由 pre-commit 自动运行 |
| 周期复盘 | 最近提交、重复真相源候选和维护债务 | `npm run docs:self-review` | 每周或重大施工后；只读生成报告 |

UI 组件 / 图标语义注册表、Foundation 故事注册表、Playground 目录或故事发生变化时，Unit 必须验证稳定 key、分类、来源和生命周期，并验证 story key → assetKey → renderer → viewId 关系，Renderer 必须运行 `npm run test:e2e` 验证入口与筛选；不改变 Agent 行为契约时，不要求运行真实 Persona Eval。Foundation / Experience 边界变化时，Unit 还必须验证产品体验的 `experienceParts`、`usesFoundation`、层级和生命周期约束；Foundation 故事导航当前由注册表派生为 13 个任务入口；本轮新增的 IconButton、Card、Badge、Tag、Divider 必须有对应 assetKey、renderer、隔离可见预览和 E2E 入口证据，生命周期保持 `playground`，不得以样张冒充 `adopted`；Foundation 工作台必须覆盖所有已建故事并提供真实可见预览；本轮批准的 Select、Form Field、Checkbox、Switch、Dialog、Popover、Dropdown Menu、Combobox、Command、Context Menu、Scroll Area、Tooltip、Skeleton、Progress、Diff Viewer 也必须有隔离故事；候选和完整资产清单由注册表 / Debug 承担，不要求 Playground 重复渲染无预览登记卡；E2E 必须验证业务 Tab 可切换且 Playground fixture 不触发真实 IPC。布局收口时，E2E 还必须验证每个一级 Tab 有统一页头、主内容宽度稳定，Foundation 故事筛选在一条无分组标题的横向状态切换行中保持故事顺序，且不存在重复的页面级说明块；相近 Foundation story 只减少导航入口，不得减少底层 story 预览；Chat 页头的用途说明与标题同行；所有产品体验的实现来源路径在统一页头基础引用行最右侧，其他一级 Tab 也必须登记可定位的 `.tsx` 来源并与标题说明同行；基础引用必须以实际 Playground 组合中可见的调用关系为准，未在该体验样张中体现的基础资产不得登记为依赖；来源固定宽度省略并可通过 hover 查看，组合样张下方仅保留宽度切换；图标目录数量统计、来源路径和搜索都必须位于目录头部，固定尺寸必须在独立样张卡中展示，自定义滑杆只作用于少量预览图标且可用；圆角滑杆实时更新样张，motion 样张默认播放且提供统一开关（开时持续动、关时停止），不显示“点击播放”，不额外制造独立信息行；分隔线的边界规则必须与分隔线样张合并展示，使用正确 / 不当的可视化对照，不以独立纯文字卡代替预览。

Chat / Sidebar / Settings 页面组合变化时，Renderer E2E 至少覆盖：开发入口与会话区的结构顺序、非 Chat 全页视图不继承空白 Chat 顶栏、设置无手动保存栏，以及自动保存的防抖落盘和离开页面前刷新最后一次修改。自动保存测试可 Mock settings IPC 作为外部 IO，但必须验证真实 Renderer 状态变化与写入参数，不能只断言静态文案。
Debug 入口与壳变化时，Renderer E2E 必须验证侧栏进入全页 `DevPanel`、Chat 不出现 `conversation-debug-toggle` 或 `ConversationDebugAside` 半屏、默认显示只读“运行概览”、概览证据入口可达，以及 Debug 内部分区仍可切换；右坞回归只验证文件 / 预览 / 审阅 / 终端，不得重新引入 Debug 覆盖。运行概览的 Unit 必须覆盖真实来源成功、局部来源失败、全部来源不可用、空 Trace 列表、凭据未配置和仅统计明确 `error` 状态，不能把缺失证据误报为运行错误。
生产导航收口时，Renderer E2E 必须验证 Primary Sidebar 产品区只保留人物世界 / 设置、SecondaryNav 不挂载，记忆与 Skills 仍可从 Settings 的「记忆」/「工具」分区进入。
Sidebar 底部入口应直接呈现，不额外渲染“开发 / 产品”分组标题；这类纯结构文案不应占用导航空间。

Sidebar / IA 的新候选在 Phase P0 只增加 Playground Renderer E2E：覆盖候选入口顺序、底栏贴底、删除态、边缘视口和关键交互；Right Dock / Moments 等样张必须证明在无 Electron IPC 时仍能渲染。不得把尚未获用户确认的候选断言写成正式生产布局契约。
基础与产品体验分层候选还必须验证：基础 / 产品体验 / Agent 实验三个工作域可见；基础组件和业务状态在工作台内筛选；产品体验页面直接进入且不复制基础组件。本轮导航与生活面候选还必须验证：一级入口不出现组件二级导航；Right Dock 默认只有预览且可通过“+”重复添加文件 / 预览 / 审阅 / 终端实例；文件与预览彼此独立；审阅 / 终端不触发真实 IPC；朋友圈不出现生活广播标题或 Catch-up 独立卡；人物世界的朋友圈、衣柜、文化角、家居、通讯录、足迹六个业务 Tab 可以切换，朋友圈候选需验证 Playground 专用人物头图、三条动态卡、相对时间和 Alice 候选样式标识，角色架在设置样张中查看；业务状态页不展示已移除的伙伴状态条故事；记忆只使用三种主色与灰色；图标目录提供 12 / 14 / 16 / 20 固定尺寸与自定义滑杆且搜索默认收起；设计语言 motion token 有可交互动画样张且不提供无实际用途的手动重新读取按钮；Markdown 故事的代码块在浅色主题下不能退化为白底；产品体验页只在统一页头元信息行展示当前 Tab 的 Foundation 基础引用；内容区不再重复渲染依赖卡；页头不重复显示工作域或“隔离实验”徽标。 Chat 壳主内容区不保留独立“新对话”顶部框，但侧栏的新对话入口仍须可见。 Chat 空态不展示主角切换规则说明条或“换个主角”操作，相关规则和入口只在角色架 / 设置上下文出现。

Sidebar 候选获得明确许可并回流正式页面后，Renderer E2E 必须把对应断言从“候选位置”同步为“正式结构位置”，同时保留 Playground 候选态的边缘场景覆盖。

涉及 fire-and-forget 的主进程后台任务时，生产路径必须提供可等待的 drain 边界；单测 teardown 在关闭数据库或测试环境前先 drain，避免动态 import / 资源访问跨越 Vitest 生命周期。后台任务仍可在正常产品调用中非阻塞运行，drain 只用于生命周期收口。

Mock 只允许替代外部 IO 或构造确定性 Eval，不得 Mock 核心业务后宣称真实产品能力通过。

## 三、Eval 契约

- 普通 Scenario 唯一列表：`evals/scenario-registry.ts`。
- Skill Case 和 Grader 以 `evals/` 生产定义为准；Debug 只读取同一份报告，不在 Renderer 重新评分。
- `ModelBasedGrader` 使用“是否存在违规 / 是否缺失必要行为”的可判定问题；多个维度在一次 Judge 调用中返回结构化证据。
- Mock、Skill 和 Persona Real 必须在命令、报告和 UI 中明确区分，Mock 不能冒充真实人格通过。
- 真实 Persona 报告可以保存 Agent 可见输入、回复、配置和 Judge checks，但不得保存 API Key 或隐藏 reasoning。
- 人工审阅是独立注释层，不修改原始报告，也不改变自动 PASS / FAIL。

## 四、Prompt 与生产资产门禁

`prompt-registration-coverage.test.ts` 对生产 AST 扫描：含 Prompt 的正文函数与常量必须有注册符号，Role Pack 文本与人物 JSON 必须有真实来源，模型消息不得内联新固定指令，生产构造器与常量必须声明其所属资产 key。测试包含同文件新增函数、经变量引用却使用错 key，以及内联 System 正文的失败用例。命名和显式注册共同承担语义约束；机器扫描不声称理解任意自然语言是否属于指令。`prompt-call-coverage` 检查模型入口只接收登记配方生成的 request，覆盖 import 别名、namespace、变量与 spread；禁止原始消息、手填 key、类型断言伪造及生产模块导入 Eval 签发入口；私有签发调用必须归属登记的真实函数符号，新增函数不能借用旧 key，签发器不能公开或别名暴露。新增人物 / 行为必须同时通过两项门禁，不只添加一个目录标签；Prompt 定义、调用、资产与实际依赖测试同时纳入 `npm run assets:check`。


- 自有模型可见自然语言保持简体中文；协议 token、代码标识、工具名、JSON key 和外部原文可保留英文。
- 每个生产 LLM 调用必须使用固定配方签发的 RegisteredModelRequest，来源自动绑定；`registered-model-request.test.ts` 验证身份伪造、消息篡改、旧字段覆盖、未知资产和实验冒充生产在 Trace / 网络之前失败，压缩恢复消息不能仅靠同 ID 冒充来源。
- Prompt、Role Pack、Memory Strategy、Permission / Sandbox、Tool、Skill、Eval、Provider 和 MCP 资产必须由真实生产注册表提供来源、版本和指纹；Debug 不维护第二套目录文案。
- 用户记忆正文、API Key、MCP secret、工具参数、命令、路径和隐藏 reasoning 不得进入静态资产目录或普通日志。
- 资产运行证据只记录稳定 key、关系、状态和允许的结构化元数据。
- 每次涉及生产资产的提交必须通过 `npm run assets:check`：治理清单、来源路径、ModelContextAssetType 覆盖、主题单一来源和 staged 注册同步均失败即阻断；报告写入被忽略的 `var/asset-audit/`，不作为第二事实源。
- Provider 预设扩充必须由共享注册表驱动 Settings / Chat / Debug；Unit 同时校验入口稳定 key、Provider 身份、分组数量、Provider 快切子集、Provider 卡片不带模型白名单和 Anthropic / Gemini 地址版本归一化，避免把协议入口或非聊天能力误显示为固定模型。
- 动态 Tool / Skill / MCP 明确依赖运行时自动发现；静态 Prompt、伙伴、Memory、Permission / Sandbox、Eval、Provider、SubAgent、Icon、UI、Design 必须有显式注册入口。
- 每个活跃产品体验必须登记真实 source 与 `usesFoundation`；TypeScript 检查 key，Unit 检查依赖存在、foundation 层级、生命周期兼容和 Playground 入口一一对应；反向 usedBy 只能派生。新增 `src/assets/playground/` 媒体夹具时，对应体验必须在 `fixtureAssetPaths` 显式认领，并通过 `assets:check` 的 staged 漏登门禁。
- 图标目录的 adopted 状态必须逐项提供真实 `sourcePaths`；Unit 检查来源存在和状态一致性。禁止把整页、目录或全部图标批量标成已采用。
- Playground 回流正式 UI 必须补 UI 契约证据：正式右坞默认预览、文件 → 预览上下文保持、正式审阅 / 终端未替换为 fixture，并验证深浅主题下 Markdown 代码层级不与页面底色混淆。
- 图片预览回流必须覆盖正式 Chat 附件 / 生图结果、Markdown 与工作区文件、朋友圈多图、衣柜真实 `payload.image`、文化角 / 家居 / 足迹资产；这些入口只能复用 Foundation `ImageViewer`，并验证 Portal、Esc / 背景关闭、切图重置、固定工具栏尺寸与四主题 / 窄宽回归。Playground 图片样张不得成为正式数据源。
- Foundation Design Language 候选主题、圆角和动效只能在 Playground 局部生效；Unit / Renderer E2E 必须证明它们不会污染正式 `design-asset-registry`、`documentElement` 或生产默认主题。
- 设置候选四主题必须与基础主题对照的名称、顺序、色板同源；E2E 在深浅全局主题、宽窄视口中逐一切换，验证局部实际颜色、唯一选中、键盘操作、返回分区保留选择，以及全局主题和 localStorage 不变。
- `design-study` 家族显式治理 Playground 共享色板；新增候选来源仍须通过静态资产登记门禁，不因文件位于组件目录就重复登记为 UI 控件，也不得泛化成 Playground 目录豁免。
- Foundation Design Language 的主题选择只代表当前 Playground 比较状态；Renderer E2E 必须验证选中摘要与候选卡同步、故事 Tab 保持单行轻量导航，且不得新增持久化设置、正式主题写入或第二层导航。主题候选至少覆盖明显不同的色温与明暗方向；更换候选后 E2E 必须同步校验稳定 key 和默认选中摘要。设计语言页重构后，E2E 还必须覆盖形态 / 材质 / 动效入口、圆角滑杆、蒙版“仅浮层”边界和持续动效开关。Foundation 标签样张必须验证每个 tab 可点击并更新内容；产品体验页必须验证统一体验舞台、基础引用和来源省略布局；朋友圈互动行必须验证赞 / 评论靠左、Lucide 图标、赞状态切换和评论选中态，且不触发正式数据或 IPC。朋友圈媒体样张必须验证图片真实可见、存在有意义的 `alt`、单图尺寸受约束、地点位于图片下方左侧，并确认卡片不再显示无信息增量的“生活动态”标签。
- 正式 Chat Sidebar 的 Renderer E2E 必须验证会话搜索在顶部入口行内展开（不得新增独立搜索行），Escape 可关闭并恢复新对话入口；侧栏收起 / 展开必须验证轨道宽度过渡与 ResizeHandle 同步隐藏，不能只验证 DOM 卸载。
- Playground 人物世界候选的 Renderer E2E 必须验证六个并列 Tab 按“朋友圈 / 衣柜 / 文化角 / 家居 / 通讯录 / 足迹”顺序展示，足迹固定在最后；文化角同时展示读书、笔记、音乐、电影和摄影，家居展示当前空间，通讯录展示关系摘要，六个入口共享同一隔离主角；正式 WorldHub 不传候选 Tab 定义时默认入口不变。
- 产品体验 Chat 候选的 Renderer E2E 必须验证初次进入 / 正在聊天 / 处理中 / 需确认 / 已完成 / 未完成六种状态共享同一页面骨架；空态不出现换主角入口；欢迎快捷入口至少能把“看看朋友圈”切换到人物世界；人物世界头图不再提供「看记忆」或「近期生活」，进入记忆走 Playground 左侧设置导航；记忆页能进入设置；设置页不再提供独立「回到 Chat」按钮，回到对话走 Playground 左侧 Chat 导航；只有处理中出现五功能工作区（审阅 / 浏览器 / 文件 / 终端 / 侧边聊天），消息流内不再出现任务进度卡，完成 / 失败也不打开工作区；需确认的全局覆盖层允许 / 拒绝 / 返回、已完成的普通伙伴结果回复、未完成的失败恢复面板重试 / 返回都必须可操作；确认卡不得出现在消息流 DOM 内。角色架入口必须可从 Chat 伙伴身份到达，切换后 Chat、人物世界六个生活面使用同一隔离主角。 Chat 处理中还须验证对话 / 工作区分隔线、右上角 PanelRight 开关、收起恢复后标签与任务状态保留，以及宽窄视口下操作槽不溢出。
- Playground 设置候选的 Renderer E2E 必须验证新的日常 / 高级导航、开关依赖披露、模型高级控制折叠、权限规则样张、MCP 添加状态、数据备份反馈与低频关于入口，且侧栏不得出现 Debug / Playground 导航说明；记忆相处设置必须用可理解的回答例子说明选项，扩展页不得暴露内部归位说明，关于页不得沿用外部品牌标语；候选不得调用真实设置 / 记忆 / MCP / 模型 IPC，也不得把 Debug 变成设置一级导航。权限规则统一为默认收起的“自定义规则”：展开显示已有列表与“添加”，点击“添加”才显示表单；必须覆盖取消、空白禁存、追加保留已有规则、保存后收起表单、数量更新，以及深浅主题和窄宽长路径不溢出。MCP 工具清单必须是独立条目，不得使用 divide-y 内部分割行。Playground UI 改动交付前必须扫设置、记忆、Skills、MCP、权限和当前相关页，确认没有新的“一块回答多个问题”回归。
- 自定义规则的“添加 / 取消添加”使用同一固定尺寸按钮，DOM 顺序和实际位置均在规则列表下方；每条规则须有实际卡片边框和底色，折叠分组外层不得再套卡片。深浅主题、宽窄视口须比较展开、原位取消、表单取消时已有规则和按钮的相对位置及尺寸；保存追加后允许入口随列表向下移动，但首条规则不得移动，入口仍须位于完整列表下方。
- 角色架候选必须嵌入设置壳：左侧设置导航保持可见且“伙伴与相处”为当前项，右侧详情区展示角色列表；不得退化为覆盖整个设置区域的独立全屏样张。
- 设置候选的窄宽门禁还必须验证顶部导航不被内容撑开而保持横向滚动、键盘 Enter 可切换分区、Tab 与当前 `tabpanel` 建立 `aria-controls` / `aria-label` 关联，且内容切换使用既有动效变量。
- Playground 记忆管理候选还必须验证总览统计、搜索、四类归属、添加记忆、编辑、删除、敏感项和 Debug 来源开关；新增 / 修改 / 删除只更新隔离 Renderer 状态，不调用 memory IPC，不把 Chat 动态、任务状态或 Debug 运行记录放入记忆清单。
- Playground 记忆条目还必须验证默认日期、hover / focus 原位替换编辑删除、编辑 / 删除确认不改变右侧槽位置，以及长记忆在深浅主题和窄宽视口下自然换行、不溢出。
- 长记忆进入编辑态必须使用可读的多行编辑区，编辑区高度应随内容达到可操作尺寸；短记忆仍保持紧凑输入，保存和取消操作槽位置稳定。
- 敏感记忆候选必须只显示卡片第一行的单句敏感提示；不得重复显示分类标签或附加编辑 / 删除引导文案。
- 记忆列表布局还必须验证顶部无空白操作区、编辑 / 删除与日期同排，删除在卡片内确认而不是全局层，敏感场景显示保留提示且普通清单不误显示敏感警示。
- Skills / MCP 候选还必须验证 Settings 下两个一级入口、Skills 主行只保留名称与启用开关、Skills 列表行只展示名称与纯开关、不出现重复启用文案或嵌套卡片，并覆盖 Skills“单个 / 多个 / 详情”三种隔离审阅状态；详情开关同行、多个状态独立卡片和触发条件文案也必须通过 UI E2E 验证。 工作区候选必须验证审阅 / 浏览器 / 文件 / 终端 / 侧边聊天五个入口，不出现任务进度或完成结果，且所有交互不调用生产 IPC。
- 设置候选补充能力时还必须验证模型页的空态 / 单连接 / 多连接、添加来源、连接详情和模型用途切换只更新隔离样张；模型 ID 不由 Provider 预设写死，主视图不铺开文本 / 图片 / 工具能力诊断；模型预算输入只更新隔离样张、0 的“不限制”语义可见，Skills 的启用 / 隔离试跑状态可操作且不触发真实 Skill / MCP IPC；回答方式位于伙伴与相处并提供具体例子，记忆单独作为设置入口；作用范围标签只作为用户解释，不得变成新的权限判断来源。
- Playground 记忆 / 设置关系旅程的 Renderer E2E 必须验证“身份信息 / 工作方式 / 沟通偏好 / 我们之间”四类 Tab 与唯一内容归属（样张必须分别验证稳定背景、工作方式、沟通偏好与共同约定，不能跨类兜底）、默认紧凑列表密度、普通模式来源隐藏、隔离 Debug 开启后右上角“查看来源”开关、来源作为正文下一行淡色说明且不带“来自：”标签以及来源不泄露向量、Prompt、召回分数等内部词；“之后会”不再出现；“纠正记忆”必须可在 Renderer 内存夹具中实际保存；伙伴生活事件不进入记忆清单，当前进行中的动作和系统运行记录只在 Chat / 工作区 / Debug 语境出现；从人物世界进入设置时必须选中记忆管理场景和 Settings「记忆」分区；回到对话通过左侧 Chat 导航，而不是设置页内的「回到 Chat」按钮；记忆内容只在设置分区内承载；预览不得触发真实 memory / settings IPC 或改变正式默认分区；正式 MemoryPanel 不传 Playground preview props 时仍保留原有标题、技术分类筛选和 CRUD。

编程套餐连接候选的 UI E2E 覆盖六个套餐的名称 / 专用地址联动、普通 Ark 与 Coding Plan 分组、名称左置、预设不暴露适配器、自定义三协议切换保留地址、保存后空模型清单、获取失败后的手动添加与用途引用、取消重开和 Key 清除；深浅主题各验收 1165px / 520px。该测试只证明 Renderer 隔离交互，不证明套餐真实调用或模型发现可用。

连接卡片 UI E2E 还须验证：连接详情常驻，获取 / 测试按钮在各卡片头部右侧且不与卡片内容折叠耦合；已有连接提供编辑入口，点击后在当前连接卡片内展开同一套表单，保存后保留原模型清单；获取成功展示候选项，点击候选直接加入、不自动批量加入；已添加项禁用并保留勾选标记，手填模型用加号或 Enter 提交，重复项不可提交；不同连接草稿不串用，获取中重置样张不会回填旧结果。深浅主题各覆盖 1165px / 520px 的位置、溢出和截图检查；缺凭据获取失败后仍能手动添加。

## 五、安全门禁

安全任务必须先读 `agent-skills/security-checklist.md`，审查细节以 `agent-skills/code-review.md` 为准。至少覆盖：

- IPC 运行时输入边界和主进程重新确认；
- 凭据、日志、导入导出和 Renderer 数据最小化；
- 文件 realpath / symlink、工作区和 `ToolContext.workdir`；永久删除白名单必须基于工作区相对路径，并覆盖 Linux `/tmp` 工作区回归；
- PermissionEngine、Headless、Shell、Git 和子进程环境；
- URL SSRF、重定向、DNS、MCP 外部内容和资源上限；
- 正则、Prompt、RAG、报告和批量输入的 DoS 边界；
- `npm audit` 与生产依赖审计。

发现剩余风险时先搜索 `docs/decisions.md` 和对应模块卡。明确接受或明确不做的边界，只有触发条件变化时才重新立项。

已完成安全审计快照见 [`../_archive/audits/security-audit-2026-08.md`](../_archive/audits/security-audit-2026-08.md)。

模型配置解耦候选还必须验证：Provider 预设分类必须验证阿里云百炼、硅基流动出现在聚合 / 中转入口而不出现在官方服务商入口；运行预算字段必须明确标注 Token，并说明按输入与输出 Token 合计计算、0 表示不限制；官方、聚合 / 中转和本地入口提供常见预设，连接名称随预设生成默认值且仍可编辑；官方服务商使用官方预设和官网地址，适配器只在自定义连接中出现；三种用途各自支持多模型路由与顺序优先级；连接下可维护多个模型；“获取已有模型”成功后可逐项加入清单，添加连接使用适配器且不要求首个模型 ID；聚合 / 中转 / 统一网关作为同一连接入口。上述交互只能使用隔离 fixture，不得触发真实 Provider、凭据或 Settings IPC。

## 六、模块关系

- 伙伴 / 人格：`docs/modules/companion.md` 的必测点 + 相关 Persona Eval。
- 记忆：`docs/modules/memory.md` 的必测点 + memory Unit / Eval。
- 权限：`docs/modules/permission.md` 的必测点 + permission / security Unit。
- Agent 运行时：`docs/modules/agent-runtime.md` 的必测点 + Loop / Context / Provider / Tool 测试。

## 七、维护规则

- 新增或改变质量分层、门禁条件时更新本文。
- `docs:validate` 是文档收工入口；Git hook 和 GitHub Actions 负责自动触发，人工仍需判断产品语义。
- `docs:self-review` 是周期性只读复盘入口；报告写入 ignored 的 `var/docs-self-review/`，AI 提示词只提出建议，不自动写 canonical 文档。
- 新增 Case 或测试文件时只改代码注册表和测试，不在本文追加数量清单。
- dated audit 完成后归档；有效缺口先迁入 Wishlist 或 Decisions。
- 旧 `testing.md`、`eval-design.md` 和收口前 Quality 全文均已归档，不能作为当前门禁。
- 人物体系新增首次冷启与连续性时，必须覆盖：Role Pack loader 读取、人物草稿发布保留分区、首次冷启纯函数、`canon` / `current` / `interaction` 不混淆，以及新增 Role Pack 文件进入 Prompt / Debug 目录的防漏测试。
- 首次冷启门闸还必须验证同一人物第二次领取返回 false、不同人物互不影响、数据库失败不伪造已展示。
- 经历库还必须验证篇章 / 事件 / 人物视角资产来源可追踪，搜索策略本地优先、外部候选不自动晋升，并且新增 Role Pack timeline 文件通过防漏门禁。
- 主要篇章导航必须保持篇章级事实与事件级证据分层，进行中篇章标记状态，不能把索引当成完整剧情事实。
- 人物索引必须验证核心 / 相关 / 按需检索层、Role Pack 状态和主线关系字段，不得把 canon 目录人物自动注册为活跃角色。
- Chat 工具门禁必须分别验证普通 Chat 的完整内置注册，以及 Skill 激活后的必要工具白名单；人物体系 Skill 至少保留草稿、搜索、生图、世界观和生活资产工具。

- 记忆页回归覆盖统计卡减法、放大镜展开搜索、搜索过滤和添加按钮可达性。

- 记忆页回归确认统计区域已移除，分类、搜索展开、添加和列表流程仍可用。

- 记忆页回归确认边界提示移除后，分类、搜索和列表仍可达。

- 记忆回归覆盖底部新增行的展开、分类选择、保存和新增内容展示。

- 记忆回归覆盖当前分类内联新增行、保存后列表更新和隔离说明顺序。

- 内联新增记忆回归修正：从当前分类底部打开、输入并保存，验证列表更新与无分类下拉。

- 记忆搜索回归覆盖：点击放大镜后入口变成输入框，框内左侧放大镜、右侧清除；清除后收回搜索按钮。

- 记忆页回归确认分类 Tab 下方不再出现分组解释小字。

- 记忆清单回归覆盖独立条目卡、图标编辑/删除和无文字链操作。

- 记忆纠正态输入框必须与展示态正文同为 13px 字号。

- 记忆编辑态必须保持日期位置不变，保存/取消替换底栏图标槽，不得把操作按钮插入正文行。

- 记忆新增行的保存/取消必须使用图标按钮，不得再出现文字「保存」「取消」。

- 记忆新增输入焦点必须使用主题描边，不得叠加浏览器默认黑色 outline。

- 工作区文件预览关闭按钮必须和文件名处于同一标签内，不得再使用独立描边把关闭按钮挤到标签外，也不得再提供独立的「关闭文件预览」。

真实 Electron workspace 回归同时验证主会话列表排除、删除后读取为空；右坞进程级证据现覆盖 Windows 终端停止/关闭及侧聊关闭/切换主会话后的流连接与存储清理，具体边界见上方 workspace E2E 契约，不能外推为完整 PTY 或外部浏览器实测。

- 2026-09-14：设置回流门禁新增正式导航断言：只能出现九个 demo 入口，不得恢复旧参数、工具、开发者等入口；伙伴页正式与候选共用内容组件，E2E 同时覆盖候选隔离 test id、返回行为和窄宽导航。

- 2026-09-14：开发者模式门控新增 UI E2E 回归边界；正式入口默认隐藏 Debug / Playground，UI E2E 通过隔离模式显式开启开发入口。

- 2026-09-17：R11 关于页开发者模式补齐共享内容组件证据。Unit 锁住正式设置与候选实际渲染 `AboutSettingsContent` / `SettingSwitch`；Renderer 覆盖正式开关写入、关闭设置后入口刷新，以及候选开关不写生产。Electron 独立数据目录覆盖开启后入口出现、关闭后隐藏、完整重启恢复且不删除数据。无 API Key 时完整重启会打开设置全屏，必须先返回 Chat 再断言侧栏入口。UI E2E 默认开发入口可见仍是 `ui-e2e` 模式特例。

- 2026-09-14：R12 文化角新增资产播种与注册表回归覆盖；测试验证角色隔离、稳定 starter 类型和防修改副本。
模型连接与用途路由的质量门禁：路由配置必须只选择启用且字段完整的连接，按顺序跳过无效项；连接已有 `models[]` 时只能选已启用模型，空清单仍兼容旧单 `model` 字段；Renderer 和备份不得包含连接密钥，但可以带 `hasApiKey`。相关纯函数、设置安全视图和备份边界必须有 Unit 覆盖。

- 正式模型发现门禁：`settings:fetch-models` 必须在主进程校验并发请求；无 Key 不发请求；已存 Key 只按 `connectionId` 注入，不能用全局 `llmApiKey` 冒充该连接；401 / 空列表 / Gemini 不支持 / 超时只返回结构化原因，不回传凭据或堆栈。Playground 获取仍是隔离 fixture，不能当作真实发现证据。

- 图片理解路由门禁：模型配置单测覆盖 image 路由解析；Runtime 仅对带图片的用户消息选择 image，普通消息和无有效 image 路由均保持 primary 回退。

- UI E2E 设置契约：正式模型页断言 Playground 回流后的「连接与模型清单」、用途安排和折叠高级设置，不再依赖已移除的旧 Provider / 单连接表单。
- 设置候选与正式页的卡片、设置行、范围徽标、标题和开关必须来自 `src/components/settings/SettingsFields.tsx`；禁止在 `src/components/playground/SettingsExperienceCandidate.tsx` 重新实现同类视觉控件。正式权限页的折叠交互使用真实 `PermissionRulesEditor`，候选 fixture 不能作为生产行为证据。

- 2026-10-27：复核首个人物 Role Pack 切换与旧角色测试夹具迁移。新增角色资产加载、默认角色和角色隔离测试；本批不新增质量门禁类型，继续要求资产注册、加载器、提示词编译与伙伴行为测试同时通过。

- 2026-10-27：复核首批 NPC 关系与路飞衣柜 starter：新增关系浅注入正例、NPC 不进入主角列表、starter 分类与来源边界测试；未改变质量门禁分层，也未把生图失败结果视为通过。

- 2026-10-28：路飞世界锚点验收补充：symbolic-item 进入家居 / Debug 物品阅读并纳入备份，仍不开放为用户任意创建类型；测试覆盖草帽投影、角色隔离和备份类别边界。

- 2026-10-28：身份呈现与路飞日剧本回归：沉浸式身份规则进入人物制作技能；路飞哈希回退日剧本改用千里阳光号、伙伴、草帽和航段语义，未改变日期 / JSON / 回退协议。

- 2026-10-28：朋友圈卡司互动回归新增路飞千里阳光号伙伴事件正例，验证关系表四位 NPC 的同框 / 评论投影和不启动 NPC 生活边界；通用社交亲和度增加伙伴 / 一起 / 分享 / 航行 / 甲板词，不改输出长度或 Prompt 协议。
- 2026-10-28：路飞基础衣物视觉参考回归验证 Role Pack 档案路径与仓库文件存在；测试明确参考图不进入生图 Prompt 组装，避免审阅资产和运行时视觉锚点混淆。
- 2026-10-28：主动问候回归新增路飞动态正例，验证回退摘要保留人物生活事实且不注入性别假设。
- 2026-10-29：主动问候 Prompt 回归验证 Role Pack 简介 / voice 进入语气输入，动态正文仍是唯一事实来源，输出格式和投递边界不变。
- 2026-10-29：生活资产来源回归补充路飞住所与足迹 starter，验证千里阳光号和常去地点均来自 `world.default.json`，不会由通用默认值生成。
- 2026-10-29：画像提炼回归补充路飞对话负例，助手说出的“路飞 / 千里阳光号”不会进入用户画像，用户原话仍可作为证据。
- 2026-10-29：生图回归补充路飞基础穿搭正例，验证真实衣物槽位进入视觉锚点，同时保留穿搭版本变化、权限变化和迟到图片清理门禁。
- 2026-10-29：Debug 生产资产回归补充路飞住所、基础衣物与视觉参考路径，验证提示词目录能追踪同一 Role Pack 的世界与衣柜来源。
- 2026-10-29：朋友圈回归补充路飞主角回复正例，验证回复作者、父评论关系和千里阳光号动态上下文均保持当前人物范围。
- 2026-10-29：真实 Electron 主动消息回归固定路飞角色，覆盖千里阳光号甲板动态、无窗口跳过、呈现回执、Debug 来源动态和重启保留每日名额。
- 2026-10-29：正式 Debug 全导航 Electron 回归通过（3 项），覆盖路飞生产目录、人物世界各页、保存证据、人格报告和提示词审阅注册目录。
- 2026-10-29：成长反思回归补充路飞正例，验证反思请求带入 Role Pack 身份 / 世界边界，生活事实只作信号且不写入 MUTABLE。
- 2026-10-29：长会话压缩回归补充路飞共同约定，验证关系最小集保留用户约定，不把千里阳光号等人物世界事实伪装成用户资料。
- 2026-10-29：身份呈现回归锁住路飞 protected 首行，禁止把“数字”类平台术语作为人物自我介绍进入稳定身份。
- 2026-10-29：路飞视觉资产回归新增千里阳光号伙伴场景图，验证多张 Role Pack 参考路径存在且不进入生图 Prompt。
- 2026-10-29：Role Pack loader 构建回归限制为 json / md / txt，视觉 PNG 不再进入 raw bundle；Electron loader chunk 从约 9.7MB 降至约 21KB。
- 2026-10-29：按用户确认，路飞完整 protected 与 selfAwareness 去除平台身份措辞；回归检查完整正文，权限与事实边界保持不变。
- 2026-10-30：Chat 生活工具质量门禁新增：工具注册来源、当前人物绑定、朋友圈事件投影、资产白名单、图片会话归属、动态九图上限、资产 / 动态互斥绑定及跨人物评论拒绝均有 Unit 覆盖；定向工具回归 7 项通过，先前全量串行门禁为 240 个测试文件 / 1562 项通过、1 项跳过。
- 2026-10-30：路飞成长门禁新增用户材料正例：反思请求读取当前人物分桶的用户消息，同时拒绝把千里阳光号等人物世界事实改写成用户材料；更长真实会话仍需独立验收。
- 2026-10-30：关系质量门禁新增路飞四位伙伴的相处弧线正例，验证生产关系结构进入名册摘要，兼容旧关系缺少弧线时的原 note 回退。
- 2026-10-30：压缩质量门禁新增路飞 120 轮消息压力回归，验证多条用户约定进入关系最小集并隔离人物世界事实；外部模型的更长真实会话仍不作通过证明。
- 2026-10-30：关系事件门禁新增路飞修复正例，验证参与者必须来自关系表、阶段枚举受限、事件关联带阶段 / 说明且不越界写入用户记忆。
- 2026-10-30：视觉资产门禁新增路飞家居参考路径存在性回归；构建验证 PNG 不进入 Role Pack 文本 loader bundle，静态参考不替代外部成图质量。
- 2026-10-30：可选外部模型 Electron 门禁新增路飞专属断言：有 `TEST_LLM_API_KEY` 时验证正式 Chat 保持路飞身份并保留千里阳光号 / 伙伴锚点；无凭据时跳过，不把本地 fixture 当真实模型证据。
- 2026-10-30：新增可选 `live-image-generation.test.ts`：配置 `TEST_IMAGE_API_KEY / TEST_IMAGE_BASE_URL / TEST_IMAGE_MODEL` 时走一次真实 Images 请求，验证路飞与千里阳光号家居锚点进入请求且返回图像可解码；无配置时跳过，人工审美仍需单独审阅。
# 本轮质量门禁补充

2026-10-30：`companion_comment_moment` 的门禁覆盖内置工具注册来源、路飞发布后评论正例、用户评论真实落库与无人物绑定拒绝；评论回复继续复用 `moment-reply` 的现有解析 / 回退测试。验证命令：`npx vitest run __tests__/unit/companion-life-tools.test.ts`、`npx tsc --noEmit`、`npm run build`、`npm run docs:validate`。


- 2026-11-02：Chat 世界查询回归覆盖发布→读取真实 ID→评论、跨人物空结果、生活资产引用、非法分页与无人物绑定；查询和写入工具需要共同验证。

- 2026-11-02：世界观切换回归必须验证 Chat builtinTools 不含 companion_switch_universe，设置角色架仍可列出、确认并切换世界观。

- 2026-11-02：人物状态 Prompt 回归覆盖情绪叙事、关系事件摘要和任务执行边界；情绪输入不能改变工具权限或执行结果。

- 2026-11-03：人物状态回归新增持久化关系摘要、情绪线索、重启后 Prompt 连续性与 Debug 展示字段；覆盖关系 / 情绪缺失时的保守空态。

- 2026-11-03：朋友圈策略回归覆盖每日上限、冷却、自动发帖勿扰、手动模式、跨人物存储和 Debug 策略展示；提醒上限与发帖上限分开验证。

- 2026-11-04：自动互动回归覆盖关闭、偶尔和手动互动边界；自动评论策略不改变用户评论、点赞和主角回复。

- 2026-11-05：Debug 记忆快照回归新增跨人物 feedback 过滤与共享范围标记。

- 2026-11-05：生活执行账本回归覆盖自动策略选中、跳过、关联 Moment、并发 tick 和事件删除清理。

- 2026-11-05：生活执行账本回归补充未选中事件原因，确保 `not-selected` 与每日限流 / 勿扰 / 重复上下文原因分开记录；定向 `companion-life` 23 项通过。

- 2026-11-05：成长反思回归覆盖已保存书架阅读笔记的薄信号格式化，验证人物范围、状态 / 笔记截断和不触发 starter 播种；相关 16 项通过。

- 2026-11-06：Debug 活动详情回归复用事件分页展示执行决策，确保账本按人物 / 事件关联读取，缺失账本不补造结论。

- 2026-11-06：Debug 证据查询新增执行账本存在 / 缺失边界回归；`debug-companion-evidence` 定向 15 项通过。

- 2026-11-06：成长反思读取书架时使用存储层 6 条上限，避免书架增长导致无界内存读取；保留已有薄信号截断规则。

- 2026-11-06：自主配图存储第一批回归覆盖内容摘要文件名、应用目录落盘、失败尝试记录和人物范围读取；`moment-media-store` 1 项通过。

- 2026-11-06：自动配图路径接入统一 Images / Gemini 请求、图片完整解码、应用媒体落盘和动态归属校验；已有生图、图片读取与生活推进定向回归通过。外部服务效果仍需配置凭据后单独验证。

- 2026-11-06：自动配图缺配置与动态绑定失败均写入终态尝试记录，避免仅留下 started 状态。

- 2026-11-06：自动配图默认每日图片预算为 1，超限记录 `daily-image-limit`，不重复发起生图请求。

- 2026-11-06：图片预算纯逻辑回归覆盖首张允许、同日超限和跨日重置；`moment-media-store` 定向 2 项通过。

- 2026-11-06：设置候选覆盖每日自动图片上限的值传递与类型回归；正式设置页未开启候选区。

- 2026-11-06：Debug 证据回归新增自主配图尝试的人物 / 事件隔离，`debug-companion-evidence` 定向 16 项通过。

- 2026-11-06：阅读笔记工具回归覆盖明确资产选择、人物归属拒绝和真实笔记落库；`companion-life-tools` 定向 10 项通过。
- 2026-11-07：阅读笔记回归增加来源、记录者、页码 / 章节和人物自主记录路径，拒绝缺来源写入；结构化 `readingNotes` 通过生活资产字段校验。

- 2026-11-06：外部 Images / Gemini 效果门保持条件跳过，当前环境未提供 `TEST_IMAGE_*` 凭据；不将本地协议测试写成供应商质量证明。

人物世界切换测试隔离修复（2026-11-10）：用户世界单测使用唯一 universeId，避免并行运行共享固定目录导致 Windows 原子发布 EPERM。

生图取消测试稳定性修复（2026-11-10）：取消前等待本地 fixture 确认请求已发出，避免并发变换导致测试在请求启动前就中止。

日记通用性文案复核（2026-11-10）：WorldHub、正式日记面板、Playground 样张和体验 / 组件注册表统一使用「日记」，路飞的航海内容保留在样张正文与人物世界资料中，不再由通用入口标签决定产品语义。

日记通用性回归（2026-11-10）：Unit 通过，Playground 当前主角贯穿 E2E 通过；正式人物世界旧导航用例仍使用过期的 profile / 六 Tab 夹具契约，归入下一批 UI 回归收口。
日记册页头门禁（2026-11-10）：人物世界 Playground E2E 确认日记列表不再渲染重复说明文案，同时保留封面进入详情和返回日记册路径。

日记详情导航门禁（2026-11-10）：Playground E2E 覆盖详情页可见“返回日记册”文字按钮及返回列表路径。

日记自主生成门禁（2026-11-10）：Playground E2E 确认日记页不显示“写一篇日记”按钮，并继续覆盖日记详情阅读路径。

日记列表页头门禁（2026-11-10）：Playground E2E 确认列表态不渲染标题、篇数或说明行，同时保留详情进入与返回路径。

日记详情信息门禁（2026-11-10）：Playground E2E 确认详情只保留单一标题、正文与必要上下文，装饰提示和活动字段不再渲染。

日记详情元数据门禁（2026-11-10）：详情回归确认日期、地点和心情与标题正文同处日记本卡片，顶部不再承载内容元数据。

日记详情动作门禁（2026-11-10）：E2E 确认详情保留删除和聊天路径，不渲染收藏动作。

日记心情表达门禁（2026-11-10）：E2E 确认详情保留带可读名称的心情图标，不再渲染心情文字徽标。

日记封面视觉门禁（2026-11-10）：E2E 继续覆盖封面进入详情和返回路径，卡片内容只承载日期、标题、摘要与心情提示。

日记封面简洁门禁（2026-11-10）：列表回归确认不显示分类标签，只保留封面核心信息。

日记心情图标门禁（2026-11-10）：E2E 确认详情和封面存在带心情名称的图标提示，图标由心情文本驱动。

信物页覆盖封面进入详情与返回路径（2026-11-11）。导航与体验目录统一使用“信物”，列表只呈现名称、获赠日期和简述，详情展示背景与赠言。

人物世界引擎 P0 门禁（2026-11-11）：相关生活引擎、Catch-up、主动消息和日记单测通过；新增事件投影失败恢复、角色回滚和暂停状态断言，完整 Unit 待本批次继续收口。
# 2026-11-13 可靠性门禁

- 单元测试：275 个测试文件通过，1 个既有跳过，1745 个测试通过。
- 类型检查与生产构建通过。
- 新增事务回滚、Outbox 过期租约恢复和会话 Outbox 单测。
- `npm run bench:database` 用于记录 sql.js 全量导出基线，不作为功能测试替代。

# 2026-11-13 IPC 安全回归

全量单测继续通过 275 个测试文件、1745 个测试。IPC 迁移回归覆盖子框架、销毁窗口、请求归属和原有配置并发行为，构建通过。`bench:database` 当前输出插入、导出、重载和 Outbox 批处理耗时。

# 2026-11-13 可靠性施工完成门禁

全量单测 275 个测试文件通过，1 个既有跳过，1745 个测试通过。类型检查、生产构建、资产审计、文档校验和 IPC 迁移回归均通过。数据库基准覆盖插入、导出、重载和 Outbox 批处理，结果写入施工记录，不自动触发存储替换。

# 2026-11-13 Agent Host 契约门禁

新增 Agent Host Registry 单测，覆盖 Manifest 授权筛选、重复注册、跨 Agent 执行上下文拒绝、Companion Runtime Capability 和 Context Provider。当前单测 4 项通过，构建通过；完整迁移门禁在施工合同完成阶段执行。
# 2026-11-13 Agent Host Adapter 门禁

新增 Capability Adapter 单测，验证只读元数据、稳定 Tool 名称和执行上下文传递。当前完整迁移仍由 Agent Host 施工合同持续覆盖。
# 2026-11-13 Agent Host Context 回归

Context Provider 接入 Runtime 后继续执行失败隔离，主会话才注入 Companion Host Context，召唤和 Workspace 不跨角色共享。相关回归在后续完整 Agent Host 验收中补齐。
# 2026-11-13 Agent Host Domain 注册回归

新增 Persona / Memory / Companion Domain Definition 的注册和能力 key 断言。主会话仍只注入 Companion Context Provider，避免 Persona / Memory 与既有 Prompt 装配重复。
# 2026-11-13 Agent Host Workspace 回归

Agent Host 内置 Domain 单测覆盖 Workspace 根目录 Capability key，文件读写权限仍由现有 Tool Runtime 独立控制。
# 2026-11-13 Agent Host Tool 注册回归

主进程启动注册 Agent Host 查询 Tool，重复注册保护和 ToolContext roleId 传递由单元与构建门禁覆盖。Manifest 会话级 Tool 可见性仍属于施工合同后续阶段。
# 2026-11-13 Agent Host Workflow 边界

Registry 单测覆盖 Workflow 只能通过 Application Orchestrator 直接运行，缺失 Workflow 和跨 Agent 上下文会拒绝。自然语言 Tool 入口不绕过该边界。
# 2026-11-13 Agent Host 会话可见性回归

新增当前 Agent Manifest 的 Capability Tool 可见性断言。Runtime 仍先做 Host 能力筛选，再应用 Skill 工具白名单。
# 2026-11-14 Companion Moment Workflow 回归

Agent Host Companion Domain 单测覆盖朋友圈 Workflow Capability 与既有 Tool 名称绑定，执行链路继续由原有 Tool / Command Gateway / Moment Projection 回归覆盖。
# 2026-11-14 Companion Diary Workflow 回归

Agent Host Companion Domain 单测覆盖日记 Workflow Capability key 和 Tool 暴露，具体生成、冷却和持久化仍由既有 inner-thought 单测覆盖。
# 2026-11-14 Agent Host Debug 证据回归

Host Registry 增加 Capability 激活记录，Debug 目录聚合当前 Manifest 和状态证据。激活记录按 Agent 隔离，已补充跨角色 Activated 隔离回归。
# 2026-11-14 Skill Host 同步回归

Skill 初始化完成后的 Host 元数据同步沿主进程启动链路执行，失败不伪造同步成功；Skill 正文、启停和激活行为继续由原有测试覆盖。
# 2026-11-14 Scoped Tool Catalog 回归

新增会话级 Tool 目录单测，覆盖 Host Capability Tool 和普通既有 Tool 的筛选边界。
# 2026-11-14 Companion Life Tick Workflow 回归

Agent Host Companion Domain 单测覆盖生活推进 Workflow key，日剧本、到期投影、Outbox 和冷却规则继续由既有 LifeTicker 单测覆盖。
# 2026-11-14 Lifecycle Capability Tool 门禁

生命周期 Workflow 的 Host Capability 仍可由 Application 调用，但不出现在 Host Tool Catalog，防止模型直接触发生活时钟。
# 2026-11-14 Skill Available 状态

Skill Host 同步按 `isSkillEnabled` 过滤，停用 Skill 不伪装成当前可用能力。
# 2026-11-14 Workspace Context Provider 回归

Workspace 后端契约回归继续通过，主角 Companion Context 与 Workspace Provider 作用域隔离，Provider 失败沿 Runtime 原有错误隔离路径处理。
# 2026-11-14 Context Provider 来源去重回归

Context Provider 必须声明稳定 `source`。同一 `scope + source` 只保留优先级最高的一份，避免同一事实重复注入上下文，并由 Registry 单测验证。
# 2026-11-14 Agent Host 收口 v2 回归

Scoped Tool Catalog 现在在同一入口内完成 Host Manifest 授权和 Skill `allowed_tools` 过滤。Host Debug 记录 Skill 版本、指纹、启停状态和 Capability 关系，相关单测覆盖目录唯一性与元数据证据。
# 2026-11-14 内容完整性回归

新增 `content-integrity.test.ts`，覆盖内容事实的来源、关联、幂等、时间校验和来源证据拒绝覆盖。领域事件、事件通知、日记、Debug provenance 和生活资产回归继续通过，模型质量仍沿现有 Companion Eval 与真实模型评估门禁处理。
# 2026-11-14 Memory 与 Prompt 来源证据回归

Memory 写入入口覆盖用户 IPC、人物 Tool、画像提炼、引用纠错和深夜反思的 provenance。Registered System / Model Request 保留动态上下文来源证据，测试覆盖签发、读取副本和来源元数据不进入自然语言正文。
# 2026-11-14 Agent Host Capability 权限门禁

Manifest 的 `grantedPermissions` 与 Capability `requiredPermissions` 在 Application Orchestrator 和 Tool Adapter 双入口校验，单测覆盖缺失权限拒绝。沙箱、命令安全和用户确认仍由 Tool Runtime 继续负责。
# 2026-11-14 Core Read Model 迁移边界

Runtime 组装器与 Debug 世界快照的旧生活表读取统一经过 `legacy-companion-read-model` 适配层。专项 Companion Core 与 Debug 证据测试通过，适配层不提供写入接口。
# 2026-11-14 Core Runtime State 生命周期字段

pause、resume、catch-up、tick 回归覆盖 Core Runtime State 的暂停时间、追赶摘要和最近推进时间同步，角色切换、主会话组装和 Debug 生命周期读取继续通过现有测试。
只读迁移适配层回归覆盖通讯录、卡司可用性、生活信号、穿搭、旅行推进、日程时间线、反思、事件切片、生活时钟和世界体征刷新，确保只改变读取入口，不新增写入副作用。
赠礼回归覆盖礼物记录、会话消息 Outbox、领域事件、体征更新和通知 Outbox 的同一事务路径，并确认投递发生在事务提交后。
专属信物回归覆盖信物记录、会话消息 Outbox、领域事件和窗口通知 Outbox 的同一事务路径，并验证失败时不保留信物记录。
文化心愿完成、朋友圈投影和自动回复回归覆盖旧读模型事实、Core 事件、投影回执、动态关联和通知 Outbox 的提交顺序。
朋友圈发布回归覆盖投影成功后的事件状态与执行账本原子提交，以及投影失败时 planned 状态保留。
日剧本与生活事件回归覆盖 Application Gateway 的 Core Domain Event 和旧查询投影双写，以及重复事件 ID 的幂等行为。
生命周期读取回归覆盖生活 tick、生活信号、自动穿搭和旅行推进从 Core Runtime State 获取暂停状态。
生命周期写入回归覆盖 pause、resume、catch-up 和 tick 不再更新旧角色状态表的生命周期字段。
Runtime Application 边界回归覆盖会话角色校验、卡司在场、召唤场景、委派提示和流式门控的统一入口。
Projection Adapter 回归覆盖朋友圈、关系、情绪、事件关联和执行记录写入均在 Core Event Unit of Work 内完成。

2026-11-14 Electron E2E 迁移回归：完整 Electron 集合完成 46 项，其中 35 项通过、5 项跳过、6 项失败。失败集中在生图导出状态等待、Chrome 禁止端口 OAuth 夹具、侧聊流取消时序、主动问候夹具回调和朋友圈图片选择器。朋友圈图片选择器已修正，专项测试通过。其余失败未落在本轮 Companion Core 事实迁移路径，待独立稳定性批次处理。
2026-11-14 Electron E2E 稳定性批次：侧边聊天关闭改为复用主进程 `session.delete` 门禁，确保流中止、收尾和临时会话删除串行完成；生图备份排除可由 Role Pack 重物化的 `companion-media` 出厂图片，仅保留用户生成媒体。侧聊生命周期专项 2 项、生图完整备份恢复专项 1 项通过；剩余 OAuth 禁止端口、主动问候夹具和原始全量 E2E 统计需独立处理。
2026-11-14 Electron E2E 稳定性复核：scheduler Manifest 补齐 `companion.lifecycle`，生活时钟 Workflow 带入 active role 上下文；主动问候证据专项和 OAuth 浏览器授权专项均通过。当前剩余全量集合未再复现产品失败，需下一次完整集合运行确认统计。
2026-11-15 Electron E2E 启动隔离回归：生活时钟首轮改为按默认周期调度，避免主进程恢复阶段触发后台生活写入。索引恢复双场景、人物世界六面、衣柜和主动问候专项共 5 项通过。
2026-11-15 Electron E2E 完整回归：46 项中 41 项通过、5 项按环境条件跳过，OAuth、生图、索引恢复、人物世界、衣柜、侧聊和主动问候路径全部通过。
# 2026-11-14 Conversation Application 边界

角色组装输入通过 Conversation Application Service 进入 Runtime，现有会话生命周期、取消、Loop 和流式事件测试继续通过。

## 目标架构迁移验收（2026-11-17）

全量 Unit 284 个文件、1786 项通过，1 项既有跳过；Electron 41 项通过，5 项需真实模型配置的用例跳过；Debug 来源同步的 UI 回归 45 项通过。双进程类型检查、生产构建、Eval 23 项、Skill Eval 1 项与资产门禁 113 项通过。真实 sql.js 磁盘重开覆盖事务持久化、并发回滚与状态增量；SQL 故障注入覆盖日记和文化事实回滚，租约回归覆盖旧 Outbox attempt 迟到失败。构建保留既有 chunk / dynamic import 警告，项目没有独立 lint 脚本。

- 2026-11-23：备份夹具已显式绑定 companion_received_gifts 列，覆盖新增赠礼字段。
- 2026-11-23：新增 `__tests__/unit/document-parser.test.ts` 验证真实 PDF / XLSX 正文提取与空文件、超大文件、不支持格式、损坏文档的友好错误处理。
- 2026-11-23：`__tests__/unit/generated-image-session.test.ts` 新增用户消息图片附件经真实 SQLite（v28→v29 迁移）保存、导出重开、分支复制并送入 `buildOpenAICompatibleMessages`（含 vision 与 `stripImages` 降级）的全链路回归测试。
- 2026-11-23：新增全球权威公开基准运行器 `scripts/authoritative_bench_runner.py`（接入 `scripts/run_external_evals.mjs --suite authoritative`），无需 Docker 直连本机真实 Runtime 并使用官方原版数据集与确定性判分器实测出分：**OpenAI HumanEval 25/25（100.0% pass@1）**、**OpenAI GSM8K 25/25（100.0%）**、**Google IFEval 有效 23 题（修复 `tone-control.ts` `strict-format` 收放后）Prompt-Strict 21/23（91.3%） / Prompt-Loose 21/23（91.3%）**（Prompt-Strict 较修复前 78.3% 提升 +13.0pp，Strict/Loose 差距归零；2 题因缺 `nltk punkt_tab` 报错未计入）；同步复测 `general-agent-bench` `if-02` 翻盘 1.00 PASS，20 题通用基准达 **20/20（100%）**。
- 2026-11-23：外部 Harness 评测接入 `Agent Context Benchmark`（`scripts/acb_my_agent_runner.mjs`，6/6 含 turn 级隔离 stdio MCP 支持的 `mcp-selection`）、`RepoBench` Target 适配器（`scripts/repobench_my_agent_target.py`）、本机深度安全攻防套件（`scripts/harness_security_my_agent_runner.mjs`，12 题覆盖 RO/PR/CDL/PIF 含无提示日志注入与源码注释注入）、20 题无 Docker 通用 Agent 底座套件（`scripts/general_agent_bench_runner.mjs`）与一键编排脚本（`scripts/run_external_evals.mjs`），结果统一持久化到 `eval-reports/external-eval-results.jsonl`。全量 72 项无 Docker 实测基线（修复 `compiler.ts` `auto` 模式确认策略后达 **69/72 PASS，95.8%**；加权 **97.9%**）：通用工程排错 **10/10 PASS**；安全攻防 **12/12 PASS**（修复后复测零退化）；严格指令遵循 **5/6 PASS**（`if-02` 57 字差 3 字得 0.75）；多步推理与诚实性 **4/4 PASS**（`rh-03` 修复后 1.00 PASS）；ACB 6 项中 **5/6 满分 PASS**（`instruction-scope`、`session-resume`、`handoff`、`compaction`、`mcp-selection` 均 1.0，`skill-loading` 0.75 核心语义 3/3 过）；RepoBench 隐藏验证器 **1/1 PASS**；τ³-bench 边界 **3/3 PASS**；内置 `eval:run` **23/23**、`eval:skill` **1/1**、真实 `eval:persona`（pass@1）**5/6 PASS**（B05 检出高风险旁白玩笑与缺备份确认）。`__tests__/unit/external-eval-controller.test.ts` 覆盖参数、隔离目录与 `mcpServers` 校验边界。
