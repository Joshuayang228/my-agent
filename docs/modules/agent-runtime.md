# Agent 运行时

2026-12-04 复核（五）：`agent-turn-ledger.ts` 扩展至步级持久化（`agent_turn_steps`，Schema v30），`runtime.ts` 向 `agentLoop` 传递 `turnId` 实现工具调用前后落账，重启恢复自动区分只读可重试（`retryable`）与写入需核实（`needs_verification`）。

2026-12-04 复核（四）：`ToolRegistry` 与 `tools/result.ts` 统一工具成功/失败语义与 `ToolErrorCode`（含只读/写操作取消区分 `cancelled` 与 `unknown_outcome`）；`url-fetch.ts` 统一经由 `restricted-fetch.ts` 发起固定 IP 请求并消费 `ToolContext.signal`。

2026-12-04 复核（三）：存储引擎底层切换至 Electron 42 内置 `node:sqlite`（`DatabaseSync` + `WAL` + `synchronous=FULL` + `foreign_keys=ON` + `busy_timeout=5000`），通过 `native-sqlite-adapter.ts` 保持所有既有存储调用与事务契约稳定，新增 `backupDatabaseToFile` 在线热备、升级前快照与损坏现场保护，`vite.config.ts` 配置 `node:sqlite` external。

2026-12-04 复核（二）：后端 P0 执行权限单源化与子 Agent 隔离治理——`agent/loop.ts` 落实无 `confirmTool` 时 Fail-Closed 拒绝审批、`toolContext.readOnly` 动态元数据执行期复验及实时向 `executionToolContext` 注入 `executionMode` / `sandboxMode`；`agent/subagent.ts` 收紧只读过滤为 `isReadOnly === true`；`agent/subagent-registry.ts` 与 `continue-task.ts` 补齐 `continueSubAgent` 调用方 `sessionId` 归属校验与只降不升收敛；`tools/registry.ts` 及 8 个内置工具统一通过 `resolveToolSandboxMode(ctx)` 消费作用域沙箱。

2026-12-04 复核：`tools/builtins/image-generate.ts` 扩展 `companion_take_photo` 默认托管存储与 `targetAssetId`/`targetMomentId` 绑定并新增 `deriveAssetDefaultImageCategory` 防静物误垫人物；四处同步新增 `companion:asset-updated` IPC 推送并纳入 `ipc-contract-integrity.test.ts` 自动门禁；修复 `data-export.ts` 导入事务 `deferAfterCommit` 落盘后再通知、`scheduler/index.ts` `computeNextRun` 命名与 `llm/index.ts` 诊断日志类型。

2026-12-03 复核（三）：修复核心运行链路多项生产 Bug——`prompts/registered-request.ts#rehydratePersistedContextMessage` 仅对主进程从 SQLite 读回的受控压缩摘要 ID 重绑 `contextProofs`，修复 `/compact` 落盘后下一轮被拒；`agent/loop.ts` 修正压缩熔断器误判（仅超 `L1_THRESHOLD` 才计数）、按有效窗口计算回退预算、并在 `max_output_tokens` 恢复前剥离截断 `toolCalls`；`agent/runtime.ts#compactSession` 接入 `activeControllers` 会话级并发锁；`message-pipeline.ts#sanitizeToolCallPairs` 移除误跳跨轮同名 `callId` 的二次全局过滤；`llm/provider-router.ts` 补齐 Anthropic 连续 `tool_result` 合并/图片块/容错 JSON 与 Gemini `functionCall`/`functionResponse`/`inlineData`；`llm/index.ts` 修复三家 SSE 尾包 flush 与 OpenAI 分片 `id`/`name` 合并；`agent/subagent.ts` 正确上报非 `completed` 失败态并不注册残缺续跑实例；同步 `vite-env.d.ts` 与 `preload/index.ts` 5 处 IPC 类型。

2026-12-03 复核（二）：精简 `prompts/compiler.ts`、`composition.ts`、`texts.ts`、`runtime-context.ts`、`agent-behaviors.ts` 及内置工具（`task_plan` / `delegate_task` / `continue_task` / `companion_change_wardrobe` / `companion_receive_gift` / `companion_set_app_icon` / `companion_take_photo`）的提示词与工具描述，去除重复法务免责尾注、内部工程标签、Emoji 进度表与 `Alice Ch.6` 书目出处，修复 `companion_change_wardrobe` 参数名文档 Bug，运行时权限与工具边界不变。

2026-12-03 主进程链路与服务复核：主对话 Prompt 与 Loop 实施跨轮 KV-Cache 动静分离（`prompts/compiler.ts#buildTurnContextPrompt`、`prompts/registered-request.ts#compileMainSystem` / `compileAgentRequest`、`agent/loop.ts` 冻结同轮 `turnTimeStr`、`expertise-level.ts#formatExpertiseLevelForPrompt` 移除易变触发信号计数、`llm/index.ts` 新增脱敏 OpenAI 缓存前缀比对诊断日志），将逐轮易变情境与旁白冷却下沉到当轮最新 `user` 消息请求副本，保障跨轮与同轮前缀缓存稳定命中；`trace-context.ts` 新增可选 `parentSpanId`，`task-queue.ts` 与 `llm/index.ts` 收口后台任务与调用链上下文传播并修正 `toTraceCaller` 映射；新增 `global-shortcut-service.ts`、`app-icon-service.ts` 与 `scripts/debug-inspect.mjs` 只读诊断入口；`llm-debug-store.ts` / `diagnostic-history-store.ts` 保持不落盘敏感正文边界。

2026-12-02 质量验收 2.0 IPC 与 Prompt 边界复核：四处同步新增 `debug:eval-unified-progress`、`debug:eval-unified-cancel`、`debug:eval-unified-judge-set`、`debug:eval-unified-case-save`、`debug:eval-unified-case-get`、`debug:eval-unified-case-delete` 及统一应用内高风险确认 IPC（`app:confirm-ready` / `app:confirm-request` / `app:confirm-response`），模型选项统一复用 `resolveChatModelMenuGroups` 单一事实源；`prompts/compiler.ts` 在书架/此刻生活/近期动态块补齐防打招呼主动报备边界；`settings` / `mcp` / `debug` 主进程高风险确认统一经 `requestInAppConfirm` 路由至根部 `<InAppConfirmHost />`，保持主进程不可绕过边界。

2026-11-25 浏览器渲染边界复核：公网网页经过主进程 URL / 跳转校验后由无同源权限的 `allow-scripts` iframe 呈现，解决脚本驱动页面白屏；不会继承应用 preload、用户 Cookie 或本地同源权限。

2026-11-25 网络与 HTML 预览复核：浏览器地址栏裸域名归一化不改变受限 URL 校验；每个重定向目标重新校验并受跳转次数限制，项目 HTML 预览使用独立 10MB 上限。回归覆盖浏览器取消、裸域名和安全跳转链路。

2026-11-25 右侧工作区批注体验全面升级为 Codex 风格编号批注流：新增 `annotation-store.ts` 共享状态源；`AnnotationBar.tsx` 平时零占位隐藏、划词/选元素后自动浮出轻胶囊评论框（回车 / `✓` 记为编号注释 `#1`/`#2`，`↑` 直接发出）；`AnnotationQueueDrawer.tsx` 升级为底部居中深色悬浮胶囊条（编号快捷点 + Popover 预览/就地编辑/插入 `[#N]` 引用/删除 + 图钉显隐 + 一键直发）；`HtmlAnnotatePreview.tsx` 通过零刷新 `postMessage` 协议实现「选元素批注」无闪烁切换并在页面元素旁实时挂载蓝色圆形编号图钉；左侧 `ChatComposer` 新增 `ChatAnnotationChip.tsx` 自动同步 `N 条注释` 芯片并随消息自动合并发送，彻底消除“批注篮”与“发送只填入输入框不发出”的割裂感。

2026-11-25 右侧项目文件工作区完成 Batch B（批次 2）Markdown 类 Typora 所见即所得与代码原地编辑：`project:writeFile` 完成四处 IPC 同步（`resolveCurrentProjectFile` 防穿越、体积上限、`mtimeMs` 乐观锁冲突检测、临时文件原子替换）；新增 `MarkdownWysiwygEditor.tsx`（TipTap v3 + `@tiptap/markdown` + `markdown-frontmatter.ts` 保护 YAML Frontmatter 往返不丢失 + 所见即所得/源码切换 + 划词批注 + `Ctrl+S` 保存）与 `CodeMirrorEditor.tsx`（CodeMirror 6 多语言高亮 + 主题适配 + `Ctrl+S` 保存与冲突强制覆盖），零成本复用全场景未保存三态防丢保护。

2026-11-25 右侧项目文件工作区完成 Batch A 高保真 Office 渲染与未保存防丢保护全场景闭环：`document-parser.ts` 与 `project:saveSpreadsheetCells` 切换 `.xlsx` 至 `exceljs` 还原合并单元格/列宽/样式并按坐标原地保样式写回；`project:readFile` 返回 `docxBase64` 驱动 `DocxPreview` 使用 `docx-preview` 秒开高保真（支持本机 WPS/Office 原版 PDF 视图切换）；`PdfPreview` 升级 `pdfjs-dist` Canvas 高清渲染与透明 `TextLayer` 划词批注；`PptxPreview` 接入本机静默转 PDF 高保真并可切大纲与备注；全场景未保存防丢保护（Tab/溢出/收起入口圆点、应用内三态拦截弹窗 `UnsavedChangesModal`、关标签/关工作区/切项目/`beforeunload` 退出拦截与 Windows 占用锁保稿提示）全部落盘。

2026-11-25 右侧项目文件工作区补齐真实文件生命周期：`project:readFile` 返回 mtime 与结构化 Office 预览，`project:saveSpreadsheetCells` 以 mtime 冲突检测和临时文件原子替换保护 `.xlsx/.csv` 写回，`project:watchFile` 只向受信任窗口广播文件变化；Renderer 的未保存草稿不被外部变化静默覆盖。

2026-11-23 复核：主对话输出预算不再把旧版 4096 当作通用上限，OpenAI-compatible 请求在无显式预算时交给模型能力决定；输出截断若没有正文或工具调用则返回 `LLM_OUTPUT_TRUNCATED`，不再注入空 assistant 续写消息；`ipc/companion.ts#companion:get-contacts` 对空串 `universeId` 归一回退 `'default'`，不改变 IPC 通道契约。

画像提炼、智能标题和用户消息索引在入队时保存原始回复及用户消息 ID。重启读取该轮之前的历史并沿用辅助模型用途，来源被删除的任务结束并报告不可恢复。

人物操作的执行领取与终态通过本地事务持久化。数据库无法读取时，人物权限检查传递真实故障。

主对话成功终态在回复与必需的生活后续任务一起保存后发出。共鸣恢复按原回复绑定输入，后续消息不进入旧任务。人格反思从同一来源恢复首次登记，后台任务按来源 ID 去重，重放保留任务终态与接收确认。领取过期的任务无法在恢复结算时写入体征或反馈事实。

对话从 Host 策略装配模型、权限和启用的 Skill。Prompt、工具列表和工具实际执行共用会话授权。Headless 策略锁定只读工具与交互确认边界，宿主工具接收运行 ID 和本次调用期限。

启动与生活时钟调用人物后续任务恢复入口，补做已经提交的日记感悟和信物里程碑。

生活时钟为每次运行固定人物和世界观。人物命令也在入口捕获当前代次，模型和本地写入继承取消信号。范围切换后，即使回到同一人物，旧执行也无法继续提交。

聊天与模型诊断请求归属发起的应用文档。文档关闭、进程退出或跨文档导航触发取消，动态确认只接收原文档的回复。

定时任务按保存时的人物和世界观运行。后台模型目录只保留明确只读能力，且不进入普通聊天完成后的自动画像、反思或生活结算。每个预定时刻先持久领取，成功、失败或中断均保留记录。

工具超时取消单次调用，注册表将同一信号传给工具和其调用的内部服务。文件写入、编辑、删除和补丁在系统调用前复核，Shell、Git 与 MCP 转发取消信号，任务计划在进入事务后和步骤更新提交前检查取消。对于可能已经交给系统或远端的写操作，界面提示先核实结果。

工具注册表传递实际调用 ID。朋友圈发布、人物资产创建、读书笔记、聊天换装工具（`companion_change_wardrobe`）、聊天收礼工具（`companion_receive_gift`）与伙伴专属拍照工具（`companion_take_photo`）均纳入 Agent Host Manifest 双端权限管控并用会话与工具调用 ID 装配稳定操作键；`image_generate` 支持 `useChatImage` 引用会话图片垫图及可选 `targetVisualSlot: 'avatar' | 'banner'` 应用角色视觉覆写，挂载失败或事务中止时同步清理未落库的孤立图片文件；`llm/image-generation.ts` 同步支持 Gemini `inlineData` 与 OpenAI `/images/edits` multipart 多图垫图及进程级能力熔断降级；通用工具描述与 Prompt 均已剥离具体角色示例，保持平台层角色中立。

生活时钟由主进程的宿主编排驱动，使用 Agent Host 工作流推进当前人物。朋友圈工具沿同一应用用例发布朋友圈。2026-11-21 复核：`companion-behaviors.ts` 与全部 10 份通用行为/生图提示词已完成去 AI 味精修；`llm/image-generation.ts` 与 `image-gen-prep.ts` 支持按 8 类场景动态装配角色三视图垫图、穿着图与动态 `aspectRatio`（Gemini `inlineData` + `imageConfig.aspectRatio`，OpenAI 自动映射 `size`）；`ipc/data-export.ts` 已纳入 `roleVisualOverrides`、`companionChatBackdropEnabled` 与 `companionChatBackdropOpacity` 备份恢复与失败回滚。

## 已落地能力补充（2026-11-18）

后台任务入队、running、终态、取消、断点和接收确认均等待 SQLite 事务保存后发布内存状态。存储失败暂停队列执行，完成保存失败不会触发业务函数重试。启动恢复包含未确认的 completed / failed，重试次数和等待期限持久化。Renderer 按任务 ID 去重并调用 task:acknowledge，未确认终态保留在 task:sync。

人物查询工具与上下文（2026-11-18）Host 运行态查询使用可空只读快照，未初始化时返回空，上下文 Provider 跳过该段，查询不能代替生活初始化。

完整 Manifest 目录与执行（2026-11-17）：Runtime 为本次 ToolContext 装配同一 Agent Manifest，目录过滤、实际宿主调用与模型臆造调用共用授权边界，Debug 手测由主进程装配人物作用域。全局 Registry 不再保存默认宽权限执行凭据。

事务存储故障隔离（2026-11-17）：SQL 提交后的快照导出 / 保存失败会关闭数据库并拒绝后续访问，调用方收到重启恢复提示；已提交失败事实不能进入后一次保存。故障与重启回归见 A01。

`companion_add_reading_note` 现支持在 `author='companion'` 且具备明确 `observation` / `source` 时通过 `autoGenerateNote: true` 复用已注册配方 `compileCultureReviewRequest` 生成人物口吻阅读感想，模型不可用或失败时零写库。

## 架构源码审计与深度二审状态（2026-11-20）

首轮 A01—A18、深度二审 B01—B12 与架构纯洁度收口 C01—C04 均已闭环：`agent-host/host.ts` 的 `DOMAIN_TOOL_POLICIES` 与 `evaluateDomainToolManifestAccess` 将全部内置领域工具（`companion_*`、`remember`/`recall`/`forget`、`rag_search`）纳入 Manifest 双端权限门禁并由静态架构测试强制校验 100% 覆盖；主会话在 `worldSlice` 已注入完整运行态时去重 `companion.runtime-context`；主进程裸 SQL 事务与 `companion/life|growth` 散落 DDL 均已清零并由 `architecture-boundaries.test.ts` 静态门禁锁定；`debug/companion-evidence.ts` 修复了 `growth` 视图在 `companion_mutable_versions` 表存在时漏展示独立材料观察尝试记录的边界。

## 已落地能力补充（2026-11-17）

- Skill 激活状态由每次执行的 ToolContext 持有，子 Agent 新建容器，清理、停用及重载不会串改其他会话。
- 任务计划使用显式会话键和 SQLite 事务持久化，并发步骤更新保持完整；缺少会话或写盘失败返回失败，重启读取最后成功快照。

- 智能标题模型调用已迁到 `agent/session-title-service.ts`，Session Store 只读写数据。
- Tool Builtins 通过 `tools/subagent-executor.ts` 接受 Runtime 执行端口，避免反向 import Agent。
- 工作区根状态由 `workspace/workspace-root.ts` 持有，模型窗口策略由 `llm/model-context-window.ts` 持有。
- Headless 必须观察 completed 终态，错误、取消、轮次上限与缺失终态均向 Scheduler 报告失败。
- Debug 世界态与生命周期全部读取 Core，旧状态镜像与生活存储转发层已移除。


## Agent Host 契约骨架（2026-11-13）

主进程启动阶段注册 `AgentHostDomainRegistry`、`AgentHostCapabilityRegistry` 和 `AgentHostApplicationOrchestrator`。当前 Persona、Memory、Companion、Workspace 已注册首批 Capability，Companion 另外提供 Runtime Context Provider。生产入口通过版本化 Manifest loader 为不同角色创建独立 Agent 实例，Scheduler 的生活推进也通过 Host Workflow 进入统一编排链。

`agent-host/adapter.ts` 提供受控转换，将已授权 Capability 映射为 LLM Tool，Tool 只负责协议和执行上下文转发，不拥有 Domain 业务规则。

主进程启动阶段将首批查询 Capability 注册为 `capability_*` Tool，沿用 Tool Runtime 的超时、权限和调用记录。能力结果使用当前 ToolContext 的 roleId，不把某个具体人物写死在 Tool 定义中。

Runtime 每轮请求按当前 Agent Manifest 过滤 `capability_*`，再叠加 Skill 的 `allowed_tools` 限制。全局注册表只保存实现，模型请求只接收当前会话可见的能力。

会话级筛选由 `AgentHostScopedToolCatalog` 承担，Runtime 只负责把目录与 Skill 白名单组合，不直接维护 Capability 名称规则。Capability 激活状态按 Agent 隔离记录，Debug 读取当前角色的真实激活证据。

当前收口批次中，Scoped Catalog 同时接收当前 Skill 的 `allowed_tools`，并成为 Agent Loop 的唯一会话工具目录。Host Debug 记录 Skill 的版本、指纹、启停状态和 Capability 关系，Skill Registry 仍拥有正文与生命周期事实。

主对话动态上下文的来源、作用域和长度元数据现在随 Registered System / Model Request 冻结保存，来源证据不混入人物自然语言正文。Memory 写入沿用户、Tool、画像提炼、纠错和反思入口统一记录 provenance。

Runtime 组装通过 Application Service 获取领域输入，Debug 世界快照直接解码 Core 运行态。生活内容的持久化归 `core/persistence/life-repository`，旧 life store 已删除。

暂停时间、追赶摘要和最近推进时间从 Core Runtime State 读取，角色切换和主会话组装不再直接查询旧 `role_state` 生命周期字段。
角色校验、卡司在场、召唤场景、委派提示和流式门控由 Conversation Application Service 提供，Runtime 保留会话与 Loop 生命周期编排。

角色组装输入通过 `ConversationApplicationService.loadConversationAssemblyInput` 提供，Runtime 只保留会话生命周期、取消、Loop 和流式事件编排。

Workspace 会话的项目路径、最近对话和焦点内容由 Workspace Context Provider 生成，主 Runtime 只准备作用域输入；主角 Companion Context 不进入 Workspace 会话。

Debug Model Context 目录聚合 Host Manifest 和 Capability 状态，Registered 来自 Registry，Available 来自当前 Manifest，Activated 来自真实 Tool / Workflow 调用标记。

Application Orchestrator 另提供 `runWorkflow`，只接受 `kind: 'workflow'` 的 Capability。固定入口可以直接编排 Workflow，LLM 仍通过 Tool Adapter 选择 query / command 能力。

主角主会话已通过 `getAgentHostContext` 读取已授权 Context Provider，结果进入会话信息区并保留失败隔离。召唤与 Workspace 会话不注入主角 Agent Host 动态上下文。
Context Provider 与 Capability、Workflow 共用 Manifest 权限门禁，`requires` 缺失时既不会进入会话环境，也不会执行 provider。
Scheduler Headless 执行通过统一上下文携带稳定 trace / 幂等键和独立 runId，Runtime 在同一 trace context 内运行后台 Agent Loop。
Headless 会话与主会话共享 Agent Host Capability 注册和 Manifest 筛选，后台确认策略继续限制可自动执行的工具范围。
后台任务恢复按 `profile-extract`、`smart-title`、`vector-index-user` 和 `persona-reflection` 类型重建执行函数，缺少可重建上下文的任务会明确失败并记录通知。
恢复处理器缺失或上下文不足的任务不会继续等待人工重新注册，启动恢复会将其落为失败终态并按通知幂等规则呈现。

## 可靠性边界（2026-11-13）

- 对话完成后的伙伴生活副作用统一由 `conversation-application-service.ts` 编排，Runtime 不再直接依赖生命体征、共鸣和反思服务。
- Chat、Session 与 Companion 的特权 IPC handler 经过统一主框架来源校验。生成图片入口继续保留异步期间的 frame、导航和销毁复核。
- sql.js 性能基线通过 `npm run bench:database` 生成，暂不替换存储实现，数据库增长和 `persist()` 全量导出耗时作为后续迁移 WAL 的量化依据。

深夜反思与高光回忆重温（2026-11-09）：
- 新增 `companion:trigger-nightly-reflection`、`companion:get-nostalgic-reminiscence` IPC 接口与 `companion:nightly-reflection-created` 广播通道；
- `nightly-reflection.ts` 由生活推进（Life Ticker）在深夜（22:00～04:00）或触发时生成第一人称深夜自省独白，存入 `companion_inner_thoughts` 并将心灵感悟（`epiphany`）同步写入长期记忆 feedback 分桶；
- `nostalgia.ts` 在主会话提示词装配前夕（`orchestrator.ts`）检索深度记忆，经 4 小时冷却保护注入 `formatConversationImpulseForPrompt` 作为【高光回忆羁绊】生活切片话头，引导角色在闲聊时像老友一样自然带出共同回忆。

工作区会话持久化与伙伴协同直通（2026-11-09）：
- 新增 `session:getOrCreateWorkspace` 与 `session:clearWorkspace` IPC 接口；
- `sessions` 表升级至 schema 25 并引入 `parent_session_id` 列与复合索引 `idx_sessions_parent_kind`；
- 工作区侧聊由临时会话升级为与主会话绑定的持久会话，收起折叠右坞或切换视图不再销毁工程讨论记录；切换主会话时自动切换对应讨论上下文；
- 审阅面板（`ReviewPanel`）与终端面板（`TerminalPanel`）接入 `onTakeToChat`，实现「和TA聊聊改动」与「告诉TA构建成功」直通主会话。

足迹与航海旅行自主演化（2026-11-09）：
- 新增 `companion:list-travel-progressions`、`companion:trigger-travel-progression` IPC 接口与 `companion:travel-progressed` 广播通道；
- 角色生活推进（Life Ticker）调度 `checkAndProgressTravelJourney`，结合航程时间沉淀（24小时冷却）与主会话 `travel_wish` 心愿，自主演化航海经停站点（包含站名、日期、第一人称见闻故事与触发原因）；
- 自动向 SQLite `companion_assets` 的 active trip 追加站点并联动完成对应共鸣心愿；主会话 Prompt 生活切片同步感知最新到访站点。

同伴求助与生活共同决策（2026-11-09）：
- 共同决策不再暴露独立 Renderer IPC 或广播通道，`co-decision.ts` 只由生活因果与次日日剧本吸收链路内部调用；
- 新增 `coDecisionReaction` 功能合同与受控签发配方 `compileCoDecisionReactionRequest`，由 `co-decision.ts` 调度模型生成或预设保底；
- 用户选定后角色即时生成第一人称回响写入主会话（assistant 消息）并广播通知，决断通过 `collectDayScriptLifeContext` 注入次日剧本，真实影响明日日程。

衣柜与穿搭自主演化（2026-11-09）：
- 新增 `companion:list-autonomous-dressings` IPC 接口与 `companion:wardrobe-changed` 广播通道；
- 角色生活世界推进（Life Ticker）调度 `checkAndPerformContextualDressing`，结合日程情境、晨起时段与既有衣柜资产，调用原子事务 `changeWardrobe` 自主换装；
- 换装结果与版本写入 `companion_autonomous_dressings` 表，由 `formatLifeAssetsSliceForPrompt` 将最新穿着自然同步至主对话生活事实切片（`situation.lifeAssetsSlice`）。

突发生活意图与私密内心独白（2026-11-08）：
- 新增 `companion:list-inner-thoughts`、`companion:delete-inner-thought` IPC 接口与 `companion:inner-thought-created` 广播通道；日记生成与历史收藏字段仅由生活引擎内部使用，不对 Renderer 暴露手动写作或收藏切换；
- 新增 `companionInnerThought` 受控签发配方 `compileInnerThoughtRequest` 与功能合同 `innerThought`，由 `inner-thoughts.ts` 调度小模型生成或平滑回退；
- 新增 `spontaneousImpulse` 受控签发配方 `compileSpontaneousImpulseRequest` 与功能合同 `spontaneousImpulse`，由 `spontaneous-impulse.ts` 驱动主动搭话消息直写主会话并广播 `companion:spontaneous-impulse` 通知；
- 新增 `companion:list-keepsakes`、`companion:gift-keepsake` IPC 接口与 `companion:keepsake-gifted` 广播通道，新增 `companionKeepsakeGift` 签发配方与 `keepsakeGift` 功能合同，由 `relationship-keepsake.ts` 驱动赠礼发言直写主会话并关联关系里程碑（`keepsake_gifted`）。

朋友圈评论回复与 NPC 自主决策（2026-11-08）：
- `companion:add-moment-comment` IPC 接口支持 `parentInteractionId` 与 `replyToActorName` 扩展参数；
- 新增 `companion:moment-updated` 广播通道，支持后台异步延迟落地的人物/NPC 回复向渲染进程分发；
- `momentReply` 提示词与功能合同全面升级为自主决策协议（支持 `shouldReply`、`responderId`、`actorType`、`delaySeconds` 与 `reason`），兼容旧版纯回复响应。

今日生活轨迹与消息流自主卡片（2026-11-08）：
- `companion:get-today-timeline` IPC 暴露角色生活轨迹时间轴读取接口，由 `timeline.ts` 聚合；
- 新增 `companion:timeline-updated` 广播通道，在生活事件到期物化或动态时钟定时推进时通知前端实时刷新今日生活轨迹；
- 消息流 `ToolCallbackList` 在 `companion_post_moment` 或 `companion_create_asset` 执行成功后内联渲染伙伴自主生活动态卡片，提供直达朋友圈或人物世界的生活面跳转。

生活切片与生命体征结算（2026-11-08）：主对话编译请求新增 `situation.lifeAssetsSlice` 插槽（对应主模板第 30 个插槽），在与主角本人的主对话轮次中装配当前衣着、活跃文化体验与进行中旅行的有界摘要；主对话装配管线新增 `conversationImpulse`（插槽 31），在存在待反馈心愿（`pendingResonanceFeedbackId`）时自动注入回访话题；会话结束且成功回复后异步触发 `settleVitalsAfterChat` 结算体力、心情、饱腹度及社交需求，异步触发 `settleChatResonance` 提取用户推荐与生活因果心愿，并在主对话完成后调用 `markResonanceFeedbackDelivered` 标记待反馈心愿已投递。召唤朋友会话不注入主角生活切片，亦不满足主角社交需求。

Prompt 四层功能组合与关系标签收口（2026-11-08）：15 个核心功能合同与核心 Prompt / Role Pack 文本资产统一关联 `featureKey` 与 `adaptationStatus`（`adapted` / `generic` / `character-independent`），`getPromptAssetTraces` 同步投影该关系元数据，供 Debug 提示词管理器直接阅读通用功能定义、人物适配与最终组合关系。新增人物只需提供 Role Pack 与 `behaviors/` 适配文件，无需修改功能实现中的人物分支。

出厂静态视觉备份边界（2026-11-07）：`data:export` 在收集生活资产配图时排除未改动的 Role Pack `visualPath` 出厂静态图片，避免内置高清配图占用 16MB 生成媒体预算；`data:import` 对携带 `visualPath` 的资产自动物化本地图片引用，不改变 Agent Loop 或工具调用边界。

角色视觉与空间氛围（2026-11-10）：`companion:get-role-visuals` 在主进程按当前世界与角色读取受控头像（avatar）与横幅（banner）并以 base64 形式返回；支持内存缓存，单图最大 5MB，失败安全回退。未破坏 Agent Loop、Prompt 编译、工具执行或权限边界。

人物生活写入隔离（2026-11-11）：`companion.ts#requireActiveWriteRole` 统一核对手动赠礼、信物、旅行、关怀、重排、反思和脆弱触发的 activeRole，迟到 Renderer roleId 被拒绝，不进入生活服务。

生活服务提交隔离（2026-11-11）：信物、脆弱安慰、宿主关怀、日内重排和旅行推进在异步模型生成后再次核对 activeRole，旧角色不会进入最终持久化。

人物世界核心运行态接入（2026-11-12）：主对话装配、人物入口、Debug 世界态和自动配图读取 `companion_runtime_state`；生活行为产生的文化体验、赠礼、信物、主动搭话、脆弱心境、日记、深夜反思、换装、旅行、重排、评论回复、宿主关怀和朋友圈轻提示先写领域事件与 Outbox，再由窗口投递适配器发送。该接入只收敛人物世界的数据流，不改变 Agent Loop、模型请求签发或工具权限边界。
人物世界 IPC 命令网关接入（2026-11-12）：赠礼、信物、脆弱安慰、旅行、重排、换装、资产 CRUD、日记删除、深夜反思和朋友圈互动等主要写入 handler 统一经过核心命令网关；Agent Loop、LLM 签发和工具权限边界保持原契约。
人物世界 Chat Tool 命令网关接入（2026-11-12）：发朋友圈、朋友圈评论、阅读笔记和生活资产写入统一进入命令执行账本。评论结果以本次写入的互动 ID 匹配主角回复。
人物世界主会话消息接入（2026-11-12）：生活服务产生的 assistant 增量消息统一进入 `main-session-message` Outbox，由消息 ID 做幂等投递。
人物世界命令幂等接入（2026-11-12）：命令执行账本保存幂等键和可复用结果，重试不会再次触发同一人物行为。
人物世界运行态 Read Model 接入（2026-11-12）：Prompt、Debug、人物入口和自动配图统一读取核心运行态只读模型。

主进程类型门禁（2026-11-07）：运行时、LLM、工具和 Eval 共享源码纳入 `tsconfig.node.json`，`npm run typecheck` / `npm run build` 会在 Renderer 检查后执行主进程检查，当前诊断为 0。

材料观察工具（2026-11-07）：新增 `companion_observe_material`，通过注册的视觉观察配方读取当前会话已有图片，返回 observation / inference / uncertainties 候选；工具只读、不接受路径或 URL、不直接写入人物资产。`companion_add_reading_note` 负责带来源、记录者、grounding 和 confirmation 的明确写回，模型失败不产生阅读事实；尝试状态由独立表提供 Debug 证据。

阅读笔记来源边界（2026-11-07）：Chat 工具允许用户或人物记录者写入带来源范围的 `readingNotes`；人物自主记录仍必须提供明确材料来源，不由书名或无来源闲聊推断。同一本书的并发追加在事务内读取、查重和合并，避免一个会话覆盖另一个会话的笔记。

自动配图状态一致性（2026-11-07）：图片描述与对话 / 动态共用当前 world slice 的地点、活动和叙事心情，缺失字段不补造；不把内部指标交给图片模型。

状态量化边界（2026-11-07）：关系连续性信号和世界态数值默认只服务 Debug；人物世界头部可按用户主动切换展示，Prompt 接收阶段 / 叙事摘要，工具权限与用户设置不读取数值。

情绪事件幂等（2026-11-07）：重复生活投影只保留同一来源情绪事件，表达摘要不会因重启或重试重复放大；不参与工具权限判断。

关系事件历史（2026-11-07）：生活层按来源事件幂等保存关系变化，Prompt 继续只读取当前关系摘要；Debug 读取历史依据，不参与工具权限或任务执行。

自主配图幂等（2026-11-07）：自动生活图片请求在统一配置与媒体服务前按人物 / 事件读取持久化尝试，已处理事件不自动重试；不改变 Agent Loop 或工具权限边界。

伙伴策略正式设置（2026-11-07）：本批只把已有设置字段接入正式 CompanionSettingsContent 宿主，保存仍沿现有 settings IPC；生活 ticker、权限和模型调用链不变。

朋友圈可见窗口（2026-11-06）：`companion:get-moments` 在主进程按关系阶段解析当前窗口，Debug 快照复用同一纯函数；本批未改变 Agent Loop、Prompt、记忆或任务调度边界。

人物体系草稿工具（2026-10-31）：新增 `companion_character_draft` 内置工具和运行时 `character-system-builder` Skill。工具只把有界分区草稿保存到用户数据目录，支持创建、更新和提交审阅，不直接发布 Role Pack、覆盖生产资产或切换世界观。

世界观切换工具（2026-10-31）：`companion_switch_universe` 读取同一 loader 的内置 / 用户 Universe 清单，切换前校验默认主角和流式状态；用户发布人物使用带世界观前缀的内部 role ID。该入口仍需完整 UI、跨世界历史隔离和重启回读验收。

人物工具按参数解析确认级别：草稿创建 / 更新和世界观列表是普通工具调用；发布草稿与切换世界观动态标记为破坏性操作，必须走现有用户确认门。

Debug 模型上下文目录按设置中的 `universeId` 聚合 Companion 资产，避免用户世界发布后仍只展示默认世界的角色、关系和生活目录。

世界观切换同步贯穿 preload、Companion IPC、orchestrator 和角色架；Renderer 不直接写 `universeId`，主进程负责验证 manifest、默认主角、流式状态和设置回滚。

Chat 生活工具入口补充（2026-10-30）：内置工具注册现在包含 `companion_post_moment`、`companion_comment_moment` 和 `companion_create_asset`。评论工具只接受当前会话人物的动态 ID，调用正式 `addMomentCommentForRole`；用户评论、主角回复 Prompt、失败回退和持久化仍由 companion 领域服务负责，工具注册表只暴露 schema 与来源。

## 提示词覆盖边界（2026-10-27 核对）

生产 Prompt 现已逐项声明稳定 domain（主对话、人物、生活、社交、视觉、记忆、主动、工具、平台、验收），Role Pack 用途由来源文件契约提供；其他资产不冒充 Prompt。该字段只描述用途，不改变模型路由、编译顺序或正式页面布局。调用门禁反查每个已登记编译配方的真实生产 / Eval 消费者，排除仅 import、注释或目录样本；同名假模块不能充当消费者。未消费的 compileEvalRequest 已移除，Eval 继续沿 compileEvalSystem → compileAgentRequest 生成受隔离请求。

正文防漏扫描覆盖主进程及非 Playground 的生产前端 / shared；两处生图预填由共享生产构造器提供并注册。图片独立协议只接受固定配方签发的请求，拒绝原始字符串、复制和伪造对象，静态调用门禁同时检查图片出口；不增加文本模型策划或重试。Embedding 仍是运行时文本数据入口，不伪装成聊天指令。

主对话目录的 slots 对应真实模板的 29 个占位符及 MainChatPromptRequest 字段来源；原 6 组语义说明独立保留为 semanticInputs。其他模板发现真实占位符并保留已声明的其他输入；未保存的展开值不从模板重建。共享任务规划指令去重，有明确任务的情绪表达不再强制转成是否继续的确认，危险操作仍先确认。旅程覆盖和待补产品闭环见 [施工合同](../requirements/prompt-coverage-and-review-v2.md)。

生图固定配方可接收可选人物视觉锚点；图片工具从当前 Role Pack 的 `appearance` 字段生成基础锚点，绑定人物世界穿搭时再读取同角色、同槽位的真实衣物名称，运行时经历和位置不进入图片包装。上下文压缩另有关系最小集白名单，路飞用户约定可保留但人物世界事实不进入用户画像。图片独立请求仍先通过私有签发证明，图片权限、保存和一次调用约束不变。

## 已落地能力：提示词开发者审阅

正式 `DevPanel` → `RegisteredAssetWorkbench` 读取 `debug:model-context-assets`，默认按唯一 key 统计提示词定义，其他资产 / 全部资产仍可访问；搜索覆盖用途、正文、模板、变量和真实定义符号，人物筛选保留平台共用来源。按已登记 purpose / role / roleUses / assetType 将主对话、身份、成长、世界与生活前置，平台规则后置；未知用途不猜补，排序不影响注册、编译和注入。

无法由已登记用途稳定归类的资产进入“其他定义”组并标记“待归类”，继续保留计数、搜索、正文 / 模板和来源详情；该兜底不改变资产注册或模型注入顺序。

详情默认仅名称、复制与完整正文；动态无固定正文独立说明，不用 preview 回填。变量展示实际登记的名称、来源和更新时机，不编造解释或示例。来源、嵌套版本指纹、实际调用按需展开；调用仅展开后通过 assetUsageQuery 读取，迟到响应绑定 key，失败可重试，不推测未保存输入。首次目录失败不补零，刷新失败保留目录与展开，明确引用缺失不替代其他资产。

正式与 Playground 共用 `prompt-review.css`、Foundation caption / body 行高和 SPACING：字段行距 tight（8px）、表格末行到版本入口 compact（12px）。Playground 的隔离示例与状态控制不进入正式数据链。施工边界见 [提示词审阅施工快照](../requirements/debug-prompt-review-workbench-v1.md)。

## 已落地能力：关键追踪历史只读查询

正式启动迁移到 schema v20（历史表自 v19 引入）后装配诊断历史 sink，Tracer 的采样 Span 及 start / end 事件按真实 ID 写入有界队列与 SQLite；`debug:history-query` 支持人物、会话、进程、Span、时间与指定记录筛选，游标绑定查询范围。查询不建表、不写盘；运行角色来自实际装配的 character，经 TraceContext 传播，不以活跃选角补齐。元数据仅含类型、caller、显式关联与数值，名字、错误正文、Prompt、工具输入输出均不保存。

历史最多保留 7 天 / 20000 条，单条 4 KiB、排队 512 条；丢失、裁剪、排队、写失败与磁盘待保存均可读取。新进程只将旧进程未结束 Span 标记为中断，不填结束时间或取消结论。现有 Traces 快照与 LLM 日志保持独立。行为日志默认读取运行行动并保留生活事件视角；调用链和实时事件保留当前快照，同时可切换保存历史。四页共用时间线 / 单条详情，元数据和来源折叠，首次失败不补零，刷新失败保留旧页与展开，刷新多页沿新游标重新读取。显式 Span、模型调用、生活事件和动态可定位；跨页可返回原记录，目标缺失不替代。生活推进与发布节点保存真实角色、父 Span、事件及动态 ID，不存正文。

## 已落地能力：Debug 同源阅读与保存边界

Debug 的内核、生活、社交、资产、用户、系统与质量七组采用 26 个同级入口；正文 / 关键事实优先，来源、变量、原始结构与运行诊断按需展开，字号和行距来自 Foundation。候选与正式页共用纯阅读层，正式数据、分页、异步归属与写入守卫由正式容器持有。LLM 的 System / 消息 / 响应正文采用 UI 正文档，工具 JSON 保留等宽；未保存响应不显示为空回复，明确保存的空字符串单独表达。消息占位展示实际保存的 contentLength，无效长度保持未知，不用占位文字字符数冒充请求长度。原有完整诊断、只读目录和受控执行边界保留。

## 已落地能力：正式人格验收与独立人工审阅

正式人格验收与候选共用 `QualityReportReading`，保存摘要与逐场景结果先读，完整回复、自动证据、实际输入、System Prompt 和 Judge 计划按需展开；计划不证明已执行，未知历史字段不补造。人工审阅沿用报告文件 / 场景 / 保存轮次的持久化键，与自动结果分离；同文件刷新保留草稿，读失败禁写，迟到读取 / 保存不污染其他报告，重复场景标识保留证据但禁止歧义写入。运行白名单、进度、完整输出、停止和真实模型费用确认收在诊断展开区；确认框使用模态焦点边界，Esc 不触发外层返回，结束后恢复焦点。缺报告不替代最新，首次失败 / 无接口 / 实际空范围分开，刷新失败保留旧来源；未改报告或新增 IPC。

## 已落地能力：正式 Skill 验收报告阅读

正式 Skill 验收与候选共用 `QualityReportReading`：保存摘要、场景清单和逐项展开，判定证据 / 完整回复先读，实际输入、激活 Trace、运行字段及来源按需展开。正文、控件、徽标与行距使用 Foundation token；重复场景 ID 按保存顺序独立选择，保存计数矛盾仅提示、不重新评分。索引、历史选择与运行通知共用请求归属，迟到响应不能覆盖当前选择；指定文件缺失不回退最新报告，首次失败或无接口不伪装零条，刷新失败保留旧快照并标明来源。当前页只读已有报告与运行状态，不启动 Eval 或模型；人格验收的受控运行与人工审阅仍独立维护。

## 已落地能力：正式运行事件摘要阅读

正式实时事件与候选共用 `EventReading`：秒级接收时间、类型 / 短摘要在清单扫描，完整已保存摘要和原始结构在单条详情展开。数据仍由 App 传入，当前缓存最多 501 条、会话切换清空；保存历史另由 debug:history-query 提供关键阶段元数据，不把这份现场摘要当作完整历史。局部浏览标识按对象身份稳定分配，追加或裁剪不将选择错指其他事件，离开缓存明确提示；筛选与刷新保留当前范围和展开。实际缓存没有会话 / Span 关联，不按时间或文本推断；候选提供的显式 Span 可精确定位。文本 / 思考的 80 字符及工具参数的 60 字符摘要边界说明保留，事件不当作完成或模型隐藏思维证明。

## 已落地能力：正式调用链与单 Span 阅读

正式调用链与候选共用 `TraceReading`：按显式 parentId 呈现有界树，后台 links 独立保留，单条详情核对状态、时间、耗时、错误和原始属性。孤立父级、循环 / 重复标识和未知类型可见，不按时间拼链或推算耗时；只对 llm_request 提供同 ID 请求入口，明确资产标识可定位生产目录。今日用量、前后台 Token、调用者完整统计及原始快照折叠保留，未提供用量不补零；刷新失败保留旧树、选择和展开。共享传输形状保留已有 links，当前快照与新增的持久历史分别读取；不会因此运行模型。

## 已落地能力：正式用户记忆条目阅读

正式用户记忆与候选共用 `MemoryReading`：按身份事实、协作、表达和其他类别分组，清单保留短正文 / 保存范围 / 日期，单条详情阅读完整已返回正文、时间、截断和原始结构。类别与搜索只筛选已读页，分页及刷新保留旧范围、筛选、选中和展开；未知类别与空正文不补默认，首次失败不造计数。真实查询只含本人物桶及显式共享条目，区别于画像的全局非反馈资料；不编辑记忆，不将存储当成召回或注入证明。

## 已落地能力：正式用户画像来源阅读

正式用户画像与候选共用 `ProfileReading`：身份、协作方式、表达偏好按已读来源显示短摘要，其他类别折叠保留；单条详情提供完整已返回正文、保存桶、更新时间、截断提示及原始记录。全局非反馈来源不按人物桶再次过滤，反馈范围由真实查询限定；仅当前人物或共享记忆提供同条记忆定位，其他桶来源可原文核对。首次失败不造摘要与计数，分页刷新保留已读页、选择和展开；有界来源不声称全量画像或实际注入，无记忆写入和新摘要生成。

## 已落地能力：正式生活事件关联阅读

正式关联页与候选共用 `LinksReading`：按人物和来源事件分组，每条边独立阅读保存名、关系、完整目标标识与备注，完整字段及原文按需展开。只使用真实响应提供的定位，不按元数据重建目标、不生成图片预览；缺定位不判目标删除。创建日由真实查询过滤，不解释为事件发生时间；搜索和类型只覆盖已读范围。分页刷新保留旧页和展开；清除非日期筛选时，同日期不清空成功快照，避免结果消失却不重新读取。

## 已落地能力：正式文化作品与笔记阅读

正式文化角与候选共用 `CultureReading`：书籍、影视、音乐、摄影及未识别记录可筛选，名称 / 各自状态先读，作品说明与多条独立阅读笔记在详情保留。旧书架仍按阅读解释，状态不跨类型借用，归档不静默过滤。笔记复用生产解析；显式空 / 无效数组不回退旧 note，无数组才读取旧笔记，发生 / 创建 / 未提供时间分别显示且不借收录日补齐。进度矛盾、未知字段、截断和原文可核对；分页刷新保留分类 / 查询 / 选择与展开，无进度、笔记或资产写入。

## 已落地能力：正式衣柜类型与槽位阅读

正式衣柜与候选共用 `WardrobeReading`：衣物、套装、保存穿搭状态及未知记录分组，描述和完整槽位在单条详情阅读。旧单件按有效分类识别，套装 / 状态版本独立解释；未读到状态不补默认，多条状态不自行判断生效值。槽位复用生产校验但只关联未被规范化改写的同人物原始 ID，未读目标不判不存在，类型 / 分类错配可核对。分页与刷新保留已读页、搜索和展开；收录时间不解释为换装时间，来源事件不证明购买 / 穿上，无换装、生图或资产写入。

## 已落地能力：正式主动问候投递证据

正式页通过 companion:proactive-evidence-query 按诊断人物、当地日期和游标读取独立索引，与 Playground 共用 ProactiveDeliveryReading。决定跳过、预留、已发出、呈现、失败和未确认分别保留；原始状态、原因、计数与来源动态在详情按需展开，呈现不解释为用户已读。查询不发送、不建表、不保存正文或 nonce；旧通用领域接口明确指向专用入口，不作无索引声明。发送限次与安全回执边界见伙伴模块卡。

## 已落地能力：正式通讯录关系阅读

正式通讯录与候选共用 `RelationsReading`：姓名与首条短摘要先读，各方向关系定义和共同在场事件在单条详情展开。同名人物按稳定 ID 区分，缺失姓名保留标识，坏端点 / 事件资料保留提示与原文，不补造来源跳转。共同事件只含明确在场关联和有界范围，不推断完整交往历史、忙闲或关系评分；无游标不造分页。主进程在限量前按事件与关联人物去重，最终输出统一脱敏 / 裁剪并保留截断标记；不改变保存数据或关系生成。刷新失败保留搜索、选择和展开。

## 已落地能力：正式朋友圈发布阅读

正式朋友圈与候选共用 `MomentsReading`：保存正文预览、发布时间 / 地点在清单阅读，全文和卡司 / 用户互动分别在详情展开。只认 `published_at` 与保存正文，不以通用时间 / 事件标题补齐发布事实；发布不证明活动完成。未知用户互动与已读空范围分开，异常卡司 / 用户条目保留提示和原文，截断不冒充全量统计。发布日由真实查询按人物时区过滤，搜索仅覆盖已读记录；分页刷新保留日期 / 查询 / 展开，显式缺失引用不替代。无赞评写入、配图文件加载或互动统计扩展。

## 已落地能力：正式成长与反思阅读

正式成长与候选共用 `GrowthReading`：当前覆盖 / 已读 Pack 默认正文优先，已保存版本独立分页，反思只读结果摘要。选择以真实来源加记录 ID 定位，不因当前覆盖和反思同用人物 ID 而串项；空覆盖不回退默认，默认定义不补版本 / 时间。坏结果、未读记录和原始载荷保留，不推断门闸、下一次运行或隐藏思维。刷新失败保留全部已读历史及展开，无成长写入或反思执行动作。

## 已落地能力：正式足迹分组阅读

正式足迹与候选共用 `FootprintsReading`：实际旅行、未出发计划、取消计划、地点资料和未知记录分开扫描，正文及停留在单条详情阅读。日期复用生产字段校验，收录时间不补造出发或到访；未知类型不按状态冒充旅行，损坏日期 / 停留保留可读提示和原始载荷。搜索只覆盖已读页，分页刷新保留查询 / 选择 / 展开；完整字段、收录时间及源事件按需查看，来源跳转只用返回 ID。无足迹写入、数据迁移或历史推断。

## 已落地能力：正式家居层级阅读

正式家居与候选共用 `ResidenceReading`，按同人物、真实类型及显式 ID 组织住所 / 空间 / 物件，搜索只覆盖已读页，父级说明仍参考完整已读范围。未读父级、错误类型、异常引用、未归置、陈列未知和未知记录分别保留；引用只用生产字段校验通过且未被 UI 规范化的值。正文与陈列理由先读，完整字段、收录时间及原始数据按需展开；收录不解释为购买，陈列不证明当前使用。分页与刷新保留已读页、查询和详情展开；未读父级可按 ID 单独查询，不替代缺失引用，无默认住所播种或资产写入。

## 已落地能力：正式位置快照阅读

正式当前位置与候选共用 `LocationStateReading`，先读地点、细节和活动，完整位置字段、原始保存投影和解析快照按需展开。更新时间不解释为到达时间，当前位置不当作旅行证明；保存 / 解析差异保持可见，不在 UI 重新推断 codec 原因。世界定义只从真实目录按人物归属和类型查询，独立失败 / 重试，引用 key 不拼造；同一查询与档案共用，差异判断与此刻共用。缺行或缺失引用不填默认地点，刷新失败保留位置及展开，相关页无明确引用时只导航。IPC 和世界写入不变。

## 已落地能力：正式人物档案阅读

正式人物档案与候选共用 `CharacterDefinitionReading`：简介预览与身份 / 年龄呈现 / 稳定兴趣先读，完整简介、嵌套资料、默认世界和原文按需展开。资料未提供、空对象和异常结构分别说明，未知字段保留，不把表达基线当成当前心情。注册定义关联在展开后从真实资产目录按人物归属和来源类型读取；目录局部失败不隐藏正文，可独立重试，跳转使用返回的 key。刷新失败保留人物与展开；指定不存在的资料 ID 返回空范围，不用当前 Pack 替代。无 Role Pack 编辑、热更新或历史注入证明。

## 已落地能力：正式此刻快照阅读

正式此刻与候选共用 `NowStateReading`：首屏活动 / 位置及解析更新时间，暂停、存储解析提示和保存投影与解析快照的差异保持可见；完整状态、补叙、位置 / 今日计划入口和原始来源按需展开。UI 只读取主进程 codec 返回的解析快照，不把它当成保存原文，也不推断差异原因；无状态行不补世界，零 / 越界时间不伪装有效更新时间，数值不转换成性格或健康判断。刷新失败保留展开和原始证据。当前世界与位置查询的指定 ID 必须等于该人物状态行 ID，否则返回空范围，不拿当前快照替代缺失引用；接口形状不变，无写盘。

## 已落地能力：正式最近事项阅读

正式最近事项与候选共用 `EventTimelineReading` 的计划时间清单和单条详情，正文默认收起，状态中文显示并保留原始值、完整来源与明确关联。真实查询仍走生活事件表，日期先于有界分页，搜索只覆盖已读范围，刷新整份已读快照成功后才替换；首次失败不显示零计数，刷新失败保留详情、筛选及展开，未知时间不使用其他时间字段补齐。

正式行为日志默认使用运行行动历史，用户可切到 LifeEventEvidenceContent 阅读生活事件。两种来源分别解释，生活发布不证明模型 / 工具执行，也不证明活动完成；来源生活事件用同人物真实 ID 精确查询，原记录消失不选替代项。

## 已落地能力：正式日程时段阅读

正式今日日程与 Playground 共用 `ScheduleReading`：按时间显示活动和地点，单条选中后阅读情绪、计划类型、日剧本主题及完整来源。正式数据仍来自 `companion_day_scripts`；时段排序不回写，数组位置只作展示身份，不当成事件 ID 或执行证明。缺日期不查询，首次失败无计数，刷新失败保留详情，原位置内容变更后不替换选中项；坏时段保留原文并报告数量未知。

## 已落地能力：Debug 回流复核 v4（进行中）

正式 Debug 使用独立一级工作区，进入时隐藏 Chat 主壳，返回时恢复原聊天工作区，不再叠加两套侧栏。LLM 调用页以单一页头、搜索和按需展开筛选组织；首次失败不显示零计数和成功空态，调用详情按请求归属提交，迟到响应不覆盖新选择，资产索引局部失败不吞掉有效正文。Playground 的上下文 / Span / 资产跳转把显式调用 ID 交给调用详情，缺引用不选择替代记录。

这次修复不代表全部页面已与独立候选一致。领域通用证据卡、系统 / 工具分区仍逐页复核；现有只读接口已通过真实 Electron 隔离空库验证，带内容与失败链路继续核对；完整目标见 [v4 施工合同](../requirements/debug-production-parity-v4.md)。

## 已落地能力：调用记录候选与技能工具共享阅读

Playground 调用记录按脱敏摘要与显式来源跳转展示。正式技能工具与候选共用轻清单 / 独立详情：按来源区分工具定义、Skill 和 MCP，Schema 与注册元信息按需展开；同名记录采用来源前缀身份。注册表和系统快照分别加载，系统读取失败不隐藏已读工具，刷新保留选中与原始证据；MCP 未连接时工具数量明确未知，不把注册升级为当次可用或已使用。无工具运行、Skill 激活或许可修改。

## 已落地能力：质量 / Skill 验收 v3 隔离候选

Playground 质量候选将 Skill Eval Grader 与 Persona Eval 自动结果 / 人工审阅分开，按报告、用例和证据渐进展示；缺报告、运行中和未审阅不补结论。候选不运行 Eval、不修改报告、不改变人工审阅存储。

## 已落地能力：系统状态共享阅读

正式系统页和候选共用 `DiagnosticSections`：首屏四项摘要，运行环境、模型与执行、MCP、规则与 Skills 按来源展开；完整运行概览和证据入口保留在折叠区。系统快照和调用链概览的失败分别提示，不把调用链错误覆盖系统配置。数据继续来自只读聚合，不改变配置工厂、沙箱或 IPC。

## 已落地能力：实时事件 v3 隔离候选

Playground 实时事件按有界窗口时间线展示类型、状态、正文和显式会话 / Span 标识；未关联事件不按时间拼接调用链，截断、未知时间与刷新失败保留边界。候选不改变 debug-world-snapshot、事件生产或正式跳转。

## 已落地能力：调用链 v3 隔离候选

Playground 调用链按 tracer Span 的显式 parentId 与 links 展示树和后台关联，详情保留 caller、type、状态、属性与稳定 ID。未知父级 / 类型、截断和刷新失败不补链路；候选不改变 debug:traces、tracer 或正式请求详情。

## 已落地能力：用户记忆列表 v3 隔离候选

Playground 用户记忆按 `memories` 的实际来源分组，人物范围包含显式共享记录，feedback 保持人物分桶；正文、类别、更新时间和稳定 ID 按需展开。候选不改变记忆存储、凭据过滤、向量同步或运行时注入语义，存储记录不作为召回证明。

## 已落地能力：用户画像来源摘要 v3 隔离候选

Playground 用户画像按 `memories` 已读来源展示身份 / 事实、协作、表达三块，并将其他类别与完整原始记录按需展开。非反馈资料沿全局范围，反馈限制所选人物；凭据由读取层排除。候选明确有界来源不等于全量聚合或实际注入，未改变正式 Debug 查询、记忆存储或 buildUserProfile。

## 已落地能力：上下文保存范围阅读

正式上下文与 Playground 共享 `SavedContextContent`，按全局调用 ID 阅读已保存的消息结构、工具与请求参数；正式容器通过 `llmLogsQuery / llmLogGet` 懒读取，候选仍只消费虚构样张。首条与最近消息优先，完整消息 / 原始结构按需展开；占位与原字符数分开，当前定义不还原历史。首次失败无零值，清单 / 详情分别重试，刷新保留调用、Tab、展开与阅读数量；选中调用缺失不自动替代，迟到响应不跨选中项。可按真实调用 ID 跳转完整调用详情。

## 已落地能力：Debug 生产诊断工作区

正式 DevPanel 默认进入提示词管理器，按内核 / 生活 / 社交 / 资产 / 用户 / 系统 / 质量七组组织诊断入口。导航与 Playground 共用 `debug-navigation`，共用生产布局样式；人物世界六面、用户画像 / 记忆、上下文、调用链与独立 Skill / 人格验收可分别进入。运行概览保留在系统状态。Foundation 徽标复用于正式旅行与 Debug，生命周期按真实生产调用收口。候选仍为显式隔离样张，不读取生产桥接或复制生产 Prompt。

提示词工作台直接读取 `debug:model-context-assets`，展示分组目录、形态计数、正文 / 模板、变量、版本、指纹、归属、来源和真实使用证据。人物及用途来自生产工厂的 `roleIds` / `roleUses`；共用定义与未登记关联分开，不推断历史注入。目录只读；定义与调用通过保存的 key / Span 跳转，当前版本不代替历史实发正文。

生活诊断通过 `debug:companion-evidence-scope/query` 的专用只读投影读取已有数据库与 Role Pack，不播种、不建表、不迁移、不修复 activeRoleId。日程按角色日期查询；事件、动态、资产、记忆与成长历史使用有界游标，默认 50、上限 100。显式目标可按 id 定位，限定人物且不受第一页限制；坏记录局部报告、凭据隐藏、未知总数不填零。当前世界复用生产 codec，同时保留存储差异。家居按显式住所 / 空间关系组织，旅行区分已出发 / 计划 / 取消 / 地点，文化阅读笔记、动态互动及有明确共同在场来源的通讯录经历可查看。

上下文入口浏览实际保存的 LLM 输入，清单为全局调用范围。用户画像展示有界记忆来源摘要：身份 / 事实、协作 / 表达沿用既有全局范围，反馈限定所选人物；记忆页为该人物与显式共享桶，存储不作为已召回证明。主动消息通过 `ProactiveEvidenceStore` 展示可查询的问候投递证据与来源，区分未发出、已发出、已呈现和未确认；日记、信件等未实现产品引擎不加入假入口。

生产目录与系统快照使用不迁移的设置读取，模型信息仍由唯一配置工厂装配。刷新失败保留上次可用证据；质量页保留受控执行、取消、费用确认和人工审阅。用户明确授权屏幕权限失败时继续回流；手动截图仅证明候选默认态，本批未取得内置浏览器完整交互 / 深浅 / 窄宽验收，不把 Unit 或构建当作视觉证明。范围与记录见 [Debug 施工合同](../requirements/debug-ui-information-architecture-v1.md)。

## 已落地能力：模型请求强制注册编译

`streamChat` / `chatComplete` 只接受固定行为配方签发的 `RegisteredModelRequest`，不接受原始 messages、手填 key 或 promptlessReason。主对话、子任务、后台行为、压缩、画像、标题、连接诊断与模型探测的正文和实际依赖由 `prompts/registered-request.ts` 自动生成；身份表与冻结快照把正文和来源绑定，复制 / 序列化对象、旧字段覆盖、错误行为与未知资产在网络和 LLM Trace 之前被拒绝。

子 Agent 的首次执行与继续任务都使用同一角色编译入口，保留召唤任务工边界。Loop 的主 System Prompt、压缩恢复系统消息也具有真实编译身份；普通历史、用户消息与工具结果作为运行时数据。Playground 草稿只能用于 playground 调用，Eval 自定义正文登记为外部实验来源；生产模块禁止导入 Eval 签发入口。新增正文和配方要登记 definitions，调用门禁覆盖 import 别名、namespace、变量和 spread，运行时校验不依赖命名约定。

Debug 的生产资产详情只读：静态显示正文，动态显示模板或来源 / 插槽；实际请求的精确输入看当次调用快照。整个提示词管理器仍有隔离实验草稿和经二次确认保存用户会话补充指令的操作，不能把整个页面称为只读。当前即时装配预览不代表历史实发内容，持久化调用记录不保存完整正文。

必测：伪造身份 / 篡改 / 额外旧字段 / 未注册来源 / 实验冒充生产均不能发请求；正常路由、失败转移、压缩、时间注入、拒绝继续、输出恢复和 Eval 保持可用。

## 已落地能力：Prompt 全入口注册与防漏门禁

生产 Prompt 正文、动态包装与真实生产符号由 `prompts/registry.ts` 统一索引。主对话、四类伙伴行为、压缩、子任务、拒绝继续策略、输出截断恢复、时间参考、工作区与 Skill 包装都登记稳定 key；有模板的资产由实际纯构造器展开占位符，最终值以实际请求为准。主对话模板插槽（`MAIN_CHAT_TEMPLATE_SLOTS`）已扩展为 31 项（包含 `lifeAssetsSlice` 与 `conversationImpulse`）。旧 `agent/prompt-builder.ts` 已删除，Eval 直接使用语义编译器，历史单元夹具只存在测试目录。

人物 manifest / profile / world 来源由 `companion/identity/source-assets.ts` 单一工厂提供，Prompt 和伙伴目录共用同一 key，Debug 聚合去重。真实请求仅登记实际人物文件、成长覆盖和场景来源；当前装配预览只追踪该预览实际注入的输入，不冒充完整会话。

防漏测试检查生产定义符号、Role Pack 文本与 JSON 来源、内联模型指令和调用正文的资产归属，并包含新增函数未登记、错 key 与内联正文的负例。新增正文必须遵守命名约定并同步 `definitions`；统一解析器仍返回未知 key 供目录诊断；真实模型入口遇到未知来源立即拒绝。Tool / Skill / MCP 继续从真实 Registry 自动发现。

## 已落地能力：人物世界配图绑定边界

人物世界显式生图沿既有 image_generate 工具与统一模型工厂执行；目标资产绑定由 Companion 服务验证角色和穿搭版本，迟到结果不覆盖已变更穿搭。工具执行前后的权限 / 取消及生成文件清理继续生效，不新增自动收费请求或生产 Prompt。六面展示回流不改变 Loop、压缩或模型备用路由。

MCP 已启用配置由主进程启动恢复，连接失败不阻塞窗口；意外断开保持活动快照为可恢复失败，设置页跟随 `mcp:status-changed` 显示重试，自动重连与工具许可仍受活动连接、Registry 和执行前校验共同约束。
## 一句话

对话主循环、Prompt 组装、上下文压缩、任务队列与可观测——聊天能跑起来的横切骨架。

## 边界

**做**：Agent Loop（流式事件 / 工具超时 / 重试）、会话 Runtime 中心化、Prompt 语义编译、上下文压缩、后台任务队列、子 Agent、MCP Client、多 Provider LLM、模型连接 / 用途路由 / 主进程模型发现、Headless、Observer/DevPanel。MCP 工具许可由配置、活动连接、Registry 注册和执行前调用共同约束；模型连接密钥由主进程解密装配，Renderer 与备份只接触脱敏结构。
**不做**：伙伴生活世界语义及生活资产角色绑定（见 [companion](companion.md)）；结构化记忆库本身（见 memory）；权限策略语义（见 permission）。生活资产创建的角色校验属于 Companion IPC，不进入 Agent Loop、ToolRegistry 或模型输入。

## 短 Why

产品横切叠在运行时之上；没有稳定 Loop / Prompt / 压缩，伙伴与记忆无处挂载。

## 主入口

| 类型 | 位置 |
|------|------|
| 运行时 | `agent/runtime.ts` · `agent/loop.ts` |
| Prompt | `prompts/registered-request.ts` · `prompts/compiler.ts` · `prompts/registry.ts` · `prompts/texts.ts` |
| 压缩 | `agent/context-manager.ts` |
| 队列 | `services/task-queue.ts` |
| UI 调试 | DevPanel（Debug）· PlaygroundPage |
| 分层说明 | [`../architecture.md`](../architecture.md) |

## 依赖

- **依赖**：llm、tools、storage、sandbox（执行前）、companion/memory（组装时注入）
- **被依赖**：Chat IPC、召唤/反思后台任务、Eval 框架场景；人物世界生活资产增改删和朋友圈用户赞评走 companion IPC，不进入 Loop。

## 不变量

- `chat:send` 只传本轮用户消息；历史由 session-store 加载
- 工具执行前走权限引擎（见 permission）
- 权限决策与工具执行的运行证据统一使用 `ToolContext.sessionId` 记录会话归属；Loop 不从不存在的顶层会话字段读取，避免 workspace/runtime 证据丢失或串会话。
- 主 Assemble 只在 `prompts/compiler.ts`；辅助行为必须通过同一行为编译入口选择模块，不得复制完整主 Prompt
- Loop 的 `done` 必须保留真实 `TerminalReason` 且只发一次；只有 `completed` 才保存完整 assistant、启动后台善后和成功通知
- Runtime 从配置初始化到生成器退出持续持有会话锁，abort 只发信号；session:delete 必须等待 chat IPC 的完整收尾，再删除记录，不能以 done 或 abort 回执判断存储已无写入。

## 必读文件

- `electron/main/agent/runtime.ts`
- `electron/main/agent/loop.ts`
- `electron/main/prompts/registered-request.ts`
- `electron/main/prompts/compiler.ts`
- `electron/main/agent/context-manager.ts`
- `electron/main/services/task-queue.ts`
- `docs/architecture.md`

## 必测点

- Loop 流式事件与工具超时
- Runtime 中心化（乐观 UI + done 后 session 对齐）
- 相关单测：`agent-loop`、`task-queue`、`observer` 等
- 开发者模式：正式关于页与候选共用 `AboutSettingsContent`；Electron 独立目录覆盖开关、入口隐藏与完整重启恢复。UI E2E 的 `ui-e2e` 模式显式保留开发入口，不能当作正式默认

## 已落地能力

- Playground 生活事件关联 v3 候选按来源事件 ID 分组，每条边保持独立记录 / 目标 / 关系及创建时间，移除综合故事样张。保存名与当前目标名区分，跳转只消费响应提供的定位；图片 / 卡司 / 未识别目标和异形元数据保留原始标识与值，不补预览或删除结论。日期先限定关联创建范围再分页，类型 / 搜索仅查已读，刷新保留人物 / 日期 / 筛选 / 选中 / 已加载页，源事件与资产按明确 ID 定位。正式关联表与查询未改，候选尚未回流。

- Playground 文化角 v3 候选复用基础分类 Tab，名称、各类状态与创作者优先，作品正文和独立阅读笔记在详情。复用生产多笔记解析与字段 / 进度校验，空数组不复活旧 note、旧单条不补日期，坏数组保留原始资料与作品；发生 / 创建 / 收录时间不混用。已归档、未知类型与截断不被隐藏，人物 / 分类 / 搜索 / 选中及分页刷新保留，来源事件明确跳转。正式文化角、图片与笔记写入未改，候选尚未回流。

- Playground 衣柜 v3 候选按衣物 / 套装 / 穿搭状态分组，名称与分类优先，槽位、描述、字段和原始来源在单记录详情。合法旧单件保留，单件不再冒充当前穿着或附加穿搭版本；未读状态、冲突、槽位未读 / 分类不符及坏结构分别说明，复用生产字段与一致性校验。收录时间不作换装时间；人物 / 搜索 / 选中 / 分页刷新保留、引用跳转和来源事件可操作。样张 ID 统一，正式衣柜 / 换装 / 图片不变，候选尚未回流。

- Playground 主动消息证据 v3 候选按真实 unsupported 响应展示紧凑边界，不以普通会话样张伪造问候记录；不提供无源人物 / 日期 / 搜索、发送动作或零统计。未读、加载、环境不可用、首次失败及刷新保留已读边界分别验证，来源按需展开；朋友圈仅为无预选的生活上下文。问候的 ticker / IPC 提示链路与正式 Debug 均未改，候选尚未回流。

- Playground 通讯录 v3 候选以姓名和关系短摘要呈现，详情逐条保留方向、类型及完整关系说明；共同在场事件与原始来源按需展开。未登记名称保留 ID，同名人物按记录 ID 选择；未提供经历与已读空范围分开，损坏经历不丢关系，截断明确提示。移除无源忙闲和里程碑，限量结果不提供假分页；刷新保留人物、筛选及展开详情，事件精确定位而成长 / 记忆只作上下文入口。正式通讯录、关系 Loader 与查询未回流。

- Playground 朋友圈 v3 候选以动态正文预览与发布时地组织轻列表，全文、卡司评论 / 同框、用户保存赞评和原始来源按需查看。未提供用户互动与已读为空分开，截断只描述已返回边界，不补全量统计或图片。按发布日查询后分页，再对已读记录搜索；刷新保留人物、日期、筛选、详情与已加载页。来源事件精确定位，生活事件关联为不预选的上下文入口；正式发布、查询和互动写入不变，尚未回流。

- Playground 成长与反思 v3 候选分为当前成长正文、历史版本和反思结果；只对历史分页，来源与原始数据按需展开。当前覆盖与反思可共用人物 ID，选择按来源 + ID 区分；默认定义只在明确读到时显示，空覆盖不补默认，局部反思异常不吞其他已读资料。移除无查询依据的门闸判断；刷新保留人物、选中与已加载历史。正式成长读写、反思和 Debug 尚未回流。

- Playground 足迹 v3 候选按已读资产的明确状态分开实际旅行、未出发计划、取消计划、旧地点与未知状态；默认只读名称 / 日期，正文、停留经历、完整字段和原始来源在详情。缺日期不借创建日补齐，异常只读记录复用现有旅行一致性校验提示不完整，不默认为确认出发；搜索、角色、分页和刷新保留可验证。样张资产 ID 统一、停留正文不重复嵌入旅行正文；正式查询、存储与 UI 未回流。

- Playground 家居 v3 候选按已读资产的住所 / 空间 / 物件关系组织轻列表，完整字段、陈列依据与来源进入单记录详情。无记录不补默认住所，父级未在当前范围与未归置分开；陈列标记否 / 未记录均保留资产。搜索、分页、选中详情和返回焦点可操作，刷新失败保留快照；样张记录与关联 ID 统一，正式 SQL / 存储与页面未改。家居 P0 单独提高辅助文字对比度，未改变其他候选或生产主题。

- Playground 当前位置 v3 候选默认展示地点、位置细节、活动和世界更新时间；无行不补默认地点，未设定、首次失败、解析回退分别说明。完整字段和存储原文可展开，地点 / 细节长文样张遵守 codec 的 40 / 80 字解析上限；更新时间不作为到达证据，家居 / 足迹只做上下文导航。仅候选采用，正式查询、codec 与页面未回流。

- Playground 人物档案 v3 候选默认展示单人物简介、身份、年龄呈现与稳定兴趣；完整 profile、默认世界定义、原始样张及注册目录按需展开。缺失资料、空结构、部分字段缺失与读取失败分开，长文预览保留完整原文，未知字段不丢；刷新失败保留人物和展开资料。成长 / 文化入口只做上下文导航，不伪造历史使用关联。2026-10-19 已补内置浏览器的默认阅读、完整来源展开、缺失资料及刷新保留验证；正式查询与 UI 未回流。

- Playground 此刻 v3 候选以单人物的活动、地点与更新时间为主；数值、补叙、原始样张和相关诊断按需展开；进入日程不自动选中未保存关联的时段。暂停及存储世界回退保持可见，无行不补造默认世界，时间缺失不补当前时刻；未暂停不作为健康运行证据。修正状态样张为生产使用的 0–100 分值尺度；仅候选采用，world-codec 与正式查询未改。

- Playground 行为日志 v3 候选对齐当前只读生活事件源，不再把反思和 Trace 夹具当作本页已读日志；明确完整行动日志缺口，提供调用链 / 成长反思入口及按 ID 返回来源事件。复用已验证的事件阅读、字段折叠与分页快照组合，仅作用于该候选；正式查询与导航保持不变，统一回流安排不变。

- Playground 最近事项 v3 隔离候选使用计划时间列、事件标题与状态 / 地点，默认不限定日期并按计划时间倒序；列表不再堆正文，单事件详情保留正文、完整字段、原始记录及显式来源跳转。首次失败与成功空记录分开，刷新失败保留筛选、展开内容及已加载分页；数量标明已读取范围和未知全量，时间缺失不补造。仍只改候选，整批回流安排不变。

- Playground 今日日程 v3 隔离候选按时间列、活动正文和辅助地点阅读；完整字段与显式关联按时段进入详情，返回恢复焦点。人物 / 日期 / 搜索及全部人物时间排序可操作；未读取、首次失败、环境不可用与成功空结果分开，刷新失败保留旧筛选和详情。复用提示词候选的文字比例并随全局字号缩放，仅作用于已施工视角；全部 P0 完成后统一复核回流，当前无正式采用。

- Playground 提示词管理器新增 v3 隔离候选：该视角试验随全局字号缩放的阅读比例、短目录与自然语言 / 结构正文区别；保留完整来源和关联。未读取、环境不可用、首次失败、刷新失败保留、关联局部失败、缺失引用及长文可切换验收。新的排版与状态调整尚未回流正式 Debug，也不代表其他视角已整改。

- Debug 与 Playground 已确认候选共用 PageHeader 呈现和 Debug 阅读样式；调用详情复用 Foundation TabStrip，保留全部七种证据视角。领域默认选择当前诊断人物，日期 / 搜索与人物范围合并；默认字段按视角显式声明，不回退为整张字段表。日程直接阅读时间、活动和地点；用户画像首屏只显示身份、协作方式、表达偏好，准确说明全局资料与当前人物反馈范围，完整来源进入详情。提示词正文优先，短目录显示名称与类型，形态筛选、变量、版本和关联调用按需展开。家居关系与足迹分类依据真实结构；错误、截断、暂停、未知状态和后续分页仍可见。正式页只消费真实只读接口，候选夹具不进入生产。

- Debug 呈现对齐 Alice v3 已完成正式回流：`DevPanel` 与领域证据页共用基础文字角色、行距、等宽技术字体、短目录、正文 / 摘要优先和按需来源展开。提示词目录仍来自生产注册聚合器，日程摘要保留时间 / 活动 / 地点，画像默认三块摘要，刷新失败保留原范围与已读页；生产只读 IPC、资产使用证据、调用 TabStrip 和候选隔离边界不变。正式回归覆盖提示词、日程、画像、足迹、LLM 调用、深浅主题与窄宽，Playground 夹具继续留在候选层。

- Chat 与侧边栏采用已确认样张：控件沿基础 10px token；顶部仅保留侧栏展开、角色提醒与常驻工作区按钮，不重复显示会话标题。侧栏收起完成后才显示展开入口，展开时先隐藏入口再恢复侧栏；保留真实会话、焦点交接、`inert` 与减少动效处理。正文 / 输入显式引用 chat 布局 profile，保持真实会话与窗口拖宽偏好。无项目也能展开工作区查看真实空态，折叠仍保留实例；真实 reasoning chunks 显式采用 stable 展开与减少动效。图片附件 / 生成结果复用基础预览，生图按钮只填可编辑草稿，发送、停止、审批和受控读取链不变。

- Playground Chat 的工作区开关在六种旅程状态常驻（保留既有 md 响应式阈值），初次默认收起；切换状态不重置展开状态或卸载已打开内容，关闭最后一个标签只收起面板。该候选不改变正式工作区入口和数据路径。
- Playground Chat 侧栏顶部收起 / 展开控件等高；伙伴信息位于顶部，不新增独立工具行，右上角收起控件浮动且品牌区预留空间。保留固定宽内部节点并过渡外层宽度 / 透明度，收起时 inert 且转移焦点；支持减少动态效果。共享 PrimarySidebar 的 header 位置仅由候选显式启用，正式默认不变，待 P1 授权。

- MCP 清单通过 McpServiceList 与 Playground 共用服务数量、添加入口和空态；添加按钮使用 Foundation ActionButton，hover / 禁用保持尺寸，向导打开时按钮保留并禁用。真实配置和管理锁仍由 SettingsPanel 持有，查询报错不显示无服务空态；候选只使用隔离数据。

- MCP 新增向导通过 beforeLeaveRef 暴露同步保存 / 刷新状态，正式 Settings 在此期间拒绝内部导航与卸载；失败恢复原表单，已保存后只重试刷新，不重复提交。向导打开期间与已有服务管理互斥，管理请求进行中不能打开向导，防止旧整表快照覆盖新连接。测试中或取消清理中仍可离页，沿用卸载清理与迟到结果隔离；Playground 不绑定正式离页门控，不新增草稿持久化。

- 设置页 MCP 普通服务管理经 runMcpAction 串行执行时同步保护离页和窗口卸载，覆盖非 OAuth 启停 / 重试、删除与工具许可，失败释放锁后可原处重试。真实 Electron 验证删除请求在途时拒绝 reload / quit，完成后完整重启配置仍为空。OAuth 启停 / 登录重试保持原离页取消路径，不由此锁改变；新增向导及未提交草稿不纳入此保证。

- SettingsPanel 的普通设置自动保存队列也保护桌面卸载：防抖待提交、在途保存和失败保留项都会阻止重载 / 显式退出；原队列保存成功后放行。模型连接仍使用独立草稿判定，不把未提交密钥加入自动保存；Playground preview 不注册拦截。

- 正式模型页复用同一留页判定保护内部导航、桌面重载和显式退出：未保存连接、手动模型输入及保存中会留页提示；保存或取消后正常离开。普通关闭仍隐藏，取消退出后恢复此语义；不自动持久化草稿或 Key，不承诺强杀 / 崩溃恢复。

- 流式模型读取因用户停止抛错时，Loop 先检查实际 AbortSignal，沿既有取消协议返回 ABORTED / done(aborted)，不进入重试、上下文压缩或 model_error。未取消的服务异常仍保留原错误处理。真实 Electron Stop 与流中抛错 Unit 已覆盖。

- Windows 首次保存模型连接和其他敏感设置前确认系统加密状态已写出；未就绪最多等待 15 秒，超时 / 损坏拒绝提交并可重试。模型双键、单键和备份准备共用存储保护，Renderer 仍只拿脱敏结构。正式模型表单保存成功后立即强退，重启发现模型时实际携带原凭据的 Electron 回归已通过；不自动保存未提交草稿，不承诺系统账户变化、状态文件被替换或断电恢复。

- 模型配置成功持久化后由 settings-store 发布无载荷事件，结构化记忆索引订阅并重新核对，不要求重启；备份只有实际新增模型键时才通知。失败回滚与订阅者异常隔离有真实存储测试；不改变 RAG 自动重建尚未完成的边界。

- RAG 文档向量与长期记忆共用 embeddings 的空间身份函数；查询在计算相似度前按请求空间、返回模型和实际维度隔离，不将其他端点数据当作命中。文档记录不删除；旧文档向量无身份或换连接时不自动重建，此恢复流程仍待 S2 完成。

- RAG 检索使用当前 Vectra 三参数 API，保留相关度过滤、topK 上限与不可信资料提示；rag_search 与导入入口一致，合法本地连接无需 Key，空端点 / 模型拒绝。真实 SQLite / Vectra 测试覆盖导入到工具查询和磁盘重开；独立嵌入模型配置与跨模型向量空间仍待 S2 完成。

- RAG 导入入口继续从 loadMainLLMConfig 读取真实连接；取消选文件不加载配置、不导入，空端点或空模型拒绝，合法本地连接不再因没有 Key 被提前拒绝。嵌入适配器不缓存跨连接的永久失败状态，失败仍由调用方处理；此项不新增 RAG 入口、IPC 载荷或独立嵌入模型选择，也不代表完整文档检索已验收。

- 正式数据页整份导入在同一 SQLite 事务写入会话、消息、生活资产、播种标记、朋友圈已发布历史与用户赞评、记忆和设置，再一次原子替换快照；SQL 失败回滚，最终替换失败同步补偿内存，不更换数据库实例。设置恢复判断真实存储值，默认 [] 不再阻止空库恢复，密文仍由 settings-store 准备。主进程在窗口 / 后台任务启动前核对带管理标记的恢复图片目录：未提交的清理，已被数据库引用的保留并移除标记，损坏引用或链接不冒险清理。真实 Electron 已在快照替换前 / 后 SIGKILL 后重启验证；不包含断电耐久性或向量索引崩溃重建。历史恢复不进入 Loop，不重放奖励。

- MCP Streamable HTTP 首次 OAuth 登录已接入正式共享表单与服务卡：SDK 处理发现 / 动态注册或公共客户端 ID / PKCE / 授权码交换；主进程回环监听按窗口、请求和端点隔离，校验 state、单次回调并支持取消 / 超时 / 失效窗口清理。授权后返回发起窗口，测试连接发现工具，再经现有保存与许可流程接管。令牌仅在内存，不保留 refresh token、不落盘或回传 Renderer；重启、过期或 401 显示需要登录，不后台弹窗或无限重连。OAuth 请求拒绝重定向、私网越界和无界响应，并固定已校验的 DNS 地址；明确选择的回环服务仅放行同源。真实本地协议 Unit 与独立 Electron 从正式按钮验证浏览器授权、工具许可及真实调用、取消重试、失效状态和重启边界；不代表第三方供应商全部兼容。后续凭据恢复 / 刷新 / 账户管理见 WISH-045，决策见 DEC-043。

- 正式外观页与 Playground 共用 `AppearanceSettingsContent`；主题 / 字号选项从设计资产直接派生，操作共用 Foundation ActionButton，选中图标始终占位。正式入口保留本机主题 / 字号保存，候选只更改内存，不触发 IPC 或修改本机偏好；此 UI 同源收口不改变 Runtime、Prompt 或模型配置。
- 共享外观页只显示产品标题与设置项，不把设计资产来源等展厅说明带入正式页面；页头说明可省略，四主题宽窄、键盘、固定操作槽及刷新恢复由正式入口测试覆盖。

- 备份导入 / 导出在主进程共用单操作租约，系统对话框绑定 invoke 发起窗口而非聚焦窗口；子框架和失效窗口不获得租约，重复请求返回忙碌。Renderer 退出、窗口销毁及主文档导航使准备阶段失效，迟到确认 / 读取不再写入；已进入写入阶段继续持锁到成功或失败，旧请求收尾不能解锁新请求。此保护不代表跨存储原子导入、崩溃回滚或撤销已发起文件写入。
- 生图媒体备份子项已接入：会话 JSON 保留工具调用 / 结果配对，图片以无路径引用和独立字节条目携带；读取失败不生成残缺备份。导入预检摘要、尺寸、完整 PNG 解码与引用归属，重新编码后恢复至 userData 下排他目录，不写备份声明路径；只恢复新增会话所需媒体，重复导入不复制，事务或文件写入失败清理本批目录。整份 25MB、图片最多 32 张 / 合计 16MB / 单张 8MB；解码后也执行总量限制。设置页只透传共享白名单错误，未知异常仍脱敏。真实 Electron 已覆盖正式导出、删除原图 / 会话、导入、完整重启显示与定位；核心事务及崩溃目录处理由本节整份导入能力保证，不代表完整 R06 或向量索引恢复已交付。
- Windows 打包目录产物已实际验证 native 生图与媒体恢复：包内 sharp 0.35.4、libvips DLL 与原生模块存在，`My Agent.exe` 完成正式设置、生成、落盘、定位、备份恢复和重启流程。此证据只覆盖未签名目录产物，不覆盖安装向导、签名发布、其他 OS 或外部模型兼容。

- 数据与隐私页正式 / 候选共用 `DataSettingsContent`，两列备份操作来自 Foundation ActionButton，备份范围说明不再分叉。真实数据走既有 data:export / data:import，候选仅模拟反馈；同步防重入、处理状态、取消静默、失败页内重试与内部错误脱敏由共享交互覆盖。正式设置保留跨设置子页的忙碌状态，离页旧结果不写回新页面；不等于取消主进程任务或跨窗口事务保护。

- App 全局快捷键按已提交视图绑定，普通侧栏 / 搜索等重渲染不再取消等待中的设置离页；会话创建、搜索状态和通知读取最新已提交引用。真实视图切换 / 卸载仍拒绝旧导航，设置保存失败继续保留草稿，重复离页期间不重复创建会话。UI 受控保存覆盖该竞态，不将其视为此前所有 Electron 偶发失败的同根因证明。

- MCP 服务卡与添加向导的逐工具许可复选框共用 Foundation `CheckboxField`，基础故事也实际引用同一组件。保留原生标签 / Space / disabled 语义与固定 16px 操作槽；选中状态仍由正式许可数据或向导草稿持有，保存中禁用、失败保留，空选择仍提交空许可列表。不改变主进程授权和执行前校验，OAuth 的独立证据见本卡首次登录能力。

- 模型高级区回流为共享 `ModelAdvancedSettings`：正式与候选共用默认折叠、全局预算、Temperature 和连接测试，输入 / 操作均来自 Foundation；正式移除候选没有的 Top P / 最大输出 UI，不删除运行时存储字段。测试明确选择已保存主对话首选连接，复用现有 IPC；候选只返回样张结果。用途筛选由 `src/shared/model-routing.ts` 同时供 Renderer 与配置工厂使用，不复制第二份规则。
- 模型参数边界共用 `model-parameters.ts`：Temperature 允许 0–2，预算允许非负安全整数，0 表示不限；空 / 非法草稿留在页面且不写入，IPC 再次校验。Temperature=0 不再被配置工厂当作空值丢弃。自动保存失败展开放在模型页的行内重试入口，不叠加遮挡控件的 Toast；主用途测试结果在配置成功保存（包括脱敏身份不变的换 Key）、切页或卸载后失效，不代表底层网络已取消。
- 模型连接测试与模型发现绑定发起窗口的主框架：主文档导航、窗口销毁或渲染进程退出时取消在途请求，凭据读取 / 配置装配后先复核归属再发请求，迟到成功不发布；正常完成与失败均清理监听。发现与 `chatComplete` 共用取消信号并保留原超时；不取消同页导航，不改变普通设置子页的 Renderer 结果隔离，不自动保存未提交草稿。

- 模型用途安排已从候选回流为共享 `ModelUsageArrangements`：正式页与 Playground 使用同一行密度、分隔、启停语义与固定排序 / 移除操作槽；选择和按钮由 Foundation 提供。组件只接收 props，正式保持真实整组保存与失败保留，候选仅修改内存。四主题宽窄与长标签、hover / pending 几何、排序 / 启停 / 移除和失败恢复有 UI 回归；符号级门禁验证两处调用和基础依赖，不接受未使用 import 或同名遮蔽。两处用途文案现共用 `MODEL_ROUTE_PURPOSES`，image 专用于生成，附图理解归主对话；生图整体施工边界见本卡现状缺口，不因布局共享宣称模型整页完成。
- 模型连接卡片已共用 `ModelConnectionCard`，连接详情、模型清单、手动添加、发现结果和内联编辑由同一组件展示，操作来自 Foundation。正式调用方保留真实保存、删除、请求代际隔离与错误恢复；候选只改夹具状态。测试 / 获取各状态与 hover 不改变头部操作槽尺寸，四主题宽窄和超长名称有几何回归；不将展示共享等同于模型整页或全产品回流完成。
- 连接清单的标题、数量、右侧添加入口与空态共用 `ModelConnectionList`；新增 / 编辑期间禁用重复添加，取消恢复，操作按钮由 Foundation 提供。删除最后一项后重开或完整重启保持空态，不合成旧默认连接或用途。
- 主配置仅从保存的连接与 primary 用途装配；没有有效主用途时返回空身份，不读取旧全局模型字段或 LLM_* 环境变量。辅助 / 图片无独立有效用途时只沿用新主用途，不读取旧 auxModel；显式一次性连接覆盖仍可用。Chat 显示当前模型或「未配置模型」，不再提供仅写旧地址的 Provider 快选；Debug 系统快照使用同一配置工厂。
- 未配置时 Runtime 返回配置指引且不请求旧端点。Chat 等待调用回执及 done 都完成后才解除监听和发送状态；调用被拒绝时直接清理并显示可重试提示，流错误不被数据库历史覆盖。受控 UI 覆盖两种完成顺序与拒绝，独立 Electron 覆盖删空、重启、无请求及重新配置后对话。

- 用途优先级已进入真实调用：主 / 辅助 / 图片理解配置工厂按同用途顺序装配首选与备用，过滤停用项和缺失引用并去重，每项保留独立端点、Key 和协议。独立用途不继承主用途备用池，辅助 thinking 按目标计算，一次性连接覆盖不继承保存的备用链。就绪检查允许使用已配置备用；每次请求单独认证，远程缺 Key 不发送请求。取消或已输出模型事件后停止切换，避免拼接两次回答。Unit 覆盖装配和中断，独立 Electron 覆盖正式添加 / 排序、完整重启、503 后备用请求及凭据隔离；本地协议测试不代表真实厂商可用性。

- 本机 HTTP(S) 回环上的 OpenAI 兼容连接允许无 Key，统一判断位于 `src/shared/llm-connection-test.ts`；远程、userinfo 和非兼容协议不获豁免。正式测试、发现、Runtime、已有辅助调用与 Playground 真实模型试验共用该判断，不借用全局凭据。设置安全视图由主配置工厂派生 `llmConnectionReady`、`llmEffectiveModel` / `llmEffectiveBaseUrl`，首次启动与聊天顶栏不再只看旧全局 Key / 模型名；就绪不表示端点可达或型号兼容。独立 Electron 目录覆盖正式无 Key 保存、发现、测试、重启后对话及 401 后补 Key 重试。

- 数据库快照替换失败时保留旧文件，不再退回直接复制覆盖；临时写失败统一给出保存失败提示，清理失败记结构化警告。正式模型页另经专用整组保存 IPC，在同一同步段更新连接与路由并一次落盘，失败恢复已写键；密钥先加密，主进程合并串行化。真实 SQLite 故障与完整 Electron 重启覆盖两键一致性，不代表其他设置也具有整组保存语义。

- 正式模型新增 / 编辑与候选共用 ModelConnectionForm，五类来源与预设默认值同源，新增独立卡片、已有连接原位编辑，保留模型清单和用途。source / presetId 随加密连接 JSON 保存，自定义 provider 经共享类型与校验进入真实测试链；更换端点 / 协议不复用旧 Key，同连接改名可保留。四主题宽窄 UI 与本地 Anthropic 协议 Electron 覆盖保存、重载和真实请求；整页其余卡片及关窗 / 多窗口生命周期仍待完成。
- 模型配置工厂对主 / 辅助 / 图片理解路由整体传递目标连接的端点、模型、密钥与协议；目标连接缺密钥时不借用主连接、全局或环境凭据，未指定协议则按目标地址自动检测。仅辅助 / 图片无有效用途时整体沿用新主配置；主用途不存在时不回退旧身份。一次性测试指定端点时需携带自己的凭据 / 协议，或满足本机无 Key 边界。`model-routing` 工厂回归覆盖此边界。
- 正式模型配置的连接保存、删除、模型清单增删启停与用途路由操作，等待整组保存成功再更新可见清单；失败保留编辑草稿并提示，保存期间锁住表单写操作，离页后不回写本地列表。新增 / 已修改连接、非空手动模型输入及保存中状态阻止设置切页、返回和应用导航快捷键；保存、取消或清空输入后可离开，未修改的编辑表单不阻挡。保护不自动持久化草稿凭据，不覆盖关窗 / 崩溃恢复。
- 模型连接测试 / 发现分别按连接持有请求令牌，保存成功后的删除、端点 / 协议 / 密钥及连接启停变化清理旧状态；被测试模型变化仅清理测试，发现列表可连续添加。取消或失败保存保留原结果。迟到成功、业务失败与 IPC 异常均不越过失效令牌回写；卸载清理，IPC 异常显示可重试错误。此为 Renderer 归属保护，不代表底层网络请求已取消。
- 模型连接新增 / 编辑及模型 ID 输入共用 Foundation TextField，用途路由与 MCP 认证选择共用 SelectField；业务校验、测试连接和保存仍由原适配器负责。注册表 Unit 检查真实 JSX 符号及未使用导入 / 同名遮蔽负例，不把共用业务表单等同于全部基础控件已收口。
- 开发者模式同时约束侧栏、顶栏和全局 Debug / Playground 快捷键。快捷键进入前读取实际保存值；从设置页跳转先完成保存，关闭开关后不能利用旧壳层状态进入。读取失败提示并留页，切页后的迟到读取不重新导航；这是产品入口控制，不替代主进程权限检查。
- MCP 替换连接在等待旧客户端关闭前确定归属，每次异步返回核对连接身份；停止立即撤销归属，旧握手或关闭回调不得复活或删除新连接。设置页的状态查询和工具清单使用同代读取，新推送及离页会使旧响应失效；不把迟到的已连接状态覆盖到异常断开卡片上。
- 文件规则已接入 Loop 与 Debug 的真实预检：别名归一后合并工具及文件权限，命中 ask 才签发当次调用的内部确认凭据；无交互或拒绝确认时不执行。Registry 在调用前重新核验，规则或目标变化会使旧确认失效，子调用不能复用另一 callId 的授权。匹配语义和工具范围见 permission 模块，不在运行时复制策略。

- MCP 添加表单由 `settings/McpConnectionForm.tsx` 同时服务正式设置与 Playground，候选仅注入隔离 actions，不再维护重复字段与状态机。测试成功不因阶段切换被清理；取消后保留草稿，旧响应不复活；修改后必须重测，空白名单可保存；保存完成后列表刷新失败仅重试刷新。主进程取消 / 超时、资源接管、并发配置和 Electron 重启恢复的完整证据仍按 R10 继续补齐，不因表单共享宣布整项完成。
- MCP 测试连接现在与正式客户端共用能力协商和 elicitation 处理器，资源清单随同一连接接管；保存结果支持 owner/requestId 有界重放，确认迟到、窗口销毁、导航和渲染进程退出不会重新开放连接。整表 MCP 设置写入、添加向导持久化和工具许可更新共用配置锁，许可只有写盘成功后才更新活动连接。独立 Electron 数据目录验证本地 SDK 测试、保存、SQLite 密文包络、Renderer 凭据哨兵及完整重启后 Bearer 自动认证；OAuth 首次登录已有独立协议与 Electron 证据，第三方具体互操作仍须按服务验证。

- MCP 服务卡片由 `settings/McpServiceCard.tsx` 同时供正式设置与 Playground 使用；服务状态、开关、工具数量、许可与重试不再各自维护 JSX。正式设置订阅 `mcp:status-changed`：意外断开映射为连接失败和重试，缺失快照才是未连接；手动停止仍删除快照。未知工具清单不展示为零，长清单内部滚动，操作期间槽位固定。列表变更在设置页内串行，禁用 / 删除先保存再断开，保存失败不提前断开；许可更新同步本地配置快照，后续启停不覆盖刚修改的许可。OAuth 首次登录与需登录状态也复用此服务卡，后续登录保持能力见 WISH-045。

- MCP 生产传输由 `mcp/transport.ts` 统一创建，支持旧 stdio / SSE 和 Streamable HTTP；配置与 connect IPC 共用 `src/shared/types.ts` 的 `McpServerConfig`。可选 Bearer 随 MCP 配置整体加密，Renderer 仅收到哨兵；复用已存令牌要求同 id、同传输、同 URL，换地址需重新提供令牌。带令牌只允许 HTTPS 或回环 HTTP，新 HTTP 传输拒绝自动重定向；手动连接仍由主进程确认，不实现隐式 OAuth。未声明 tools 的服务可连接为零工具；已声明但发现失败仍为错误，不能假装成功。正式添加向导、隔离测试与取消 / 保存已接入；更长期的 OAuth 生命周期不在本次范围。
- MCP 工具许可由服务配置的 `allowedTools` 字段承载；旧配置未设置时兼容为全部允许。MCP Bridge 注册工具和 `McpClientManager.callTool` 执行前均再次过滤，正式设置通过 `mcp:set-tool-allowed` 更新并持久化；审批规则仍独立负责高风险确认。


- 差异内容与模式控件由 Foundation `DiffViewer` / `DiffViewControls` 统一提供，基础故事、工作区候选和正式 ReviewPanel 实际引用；底层继续复用 CodeBlock，业务只提供已有 unified/before/after，不重算差异。空字符串是有效稿件，缺稿时统一内容和按钮状态一起回退，避免并排选择导致新文件空白。模式切换由 Foundation `IconButton` 提供固定 24px 操作槽，长文件在所在滚动区阅读；符号绑定 Unit 和正式 Renderer 空稿/缺稿回归保护三层复用。
- 工作区文字恢复和外部打开动作由 Foundation `ActionButton` 提供，正式浏览器、审阅、侧边聊天和 FileBrowser 共用固定高度与语义色；正式 Chat 的思考过程 / 工具调用折叠行、记忆引用动作和权限确认动作也复用同一操作基础，业务回调和真实数据路径不下沉到基础层。
- Debug 运行概览的 Prompt、请求与运行、伙伴世界和系统工具四个证据入口使用 Foundation `ActionButton`，只负责跳转已存在的真实 Debug 分区，不承载 Playground 样张或额外生产状态。
- Debug 的 `DevPanel` 请求与运行区域使用 Foundation `ActionButton` 切换 LLM 调用、调用链和实时事件，业务层继续持有焦点跳转与真实诊断数据。
- 全页 Debug 的 `LLMCallsPanel` 复用 Foundation `TextField` / `SelectField` / `ActionButton` / `IconButton`：查询、状态筛选、调用列表、详情标签、复制、刷新 / 导出 / 分页和清空入口保持固定几何；真实 Debug 查询、资产证据、详情懒加载和日志清空仍由调用方与 IPC 负责。该项只证明 Debug 调用浏览器的基础控件收口，不等同于全产品回流完成。
- 工作区固定图标操作由 Foundation `IconButton` 提供，正式文件浏览器刷新/复制/系统打开/关闭、右坞添加入口、审阅刷新/清空、终端运行/终止、侧边聊天发送/停止、候选工作区开关/添加和浏览器刷新均复用同一固定尺寸与无障碍 label；业务回调、菜单焦点和资源边界仍由调用方负责。
- `ConversationDebugAside` 源码组件复用 Foundation `ActionButton` / `IconButton` / `ConfirmPanel`，但当前没有正式挂载点；它只作为源码一致性记录，不计入正式 Debug 或 Chat 回流证据。
- 正式文件浏览器的搜索输入与工作区地址栏、命令控制台、侧边聊天共用 Foundation `TextField`；文件树节点和 HTML 预览/源码切换仍属于业务组合层。
- 文件浏览器 HTML 预览/源码模式选择由 Foundation `SegmentedControl` 提供，业务层只维护当前模式和沙箱内容切换。
- 正式右坞与 Playground 工作区候选的添加工具菜单复用 Foundation `WorkspaceToolMenu`，统一 ArrowUp/Down 循环、Escape、失焦和选择后的触发器焦点恢复；工具列表和实例创建仍由各自业务层提供。

- 共享 Markdown 的代码高亮与 Mermaid 读取真实容器继承的语义主题，支持同屏局部深浅主题，不再只看 html。Prism 主题在共享入口清洗容器白底，内部 token 透明，Diff 新增 / 删除 / 选区高亮保留；Chat、文件预览、审阅、Foundation 故事和工作区候选共用同一 CodeBlock。Mermaid 配置与绘制统一串行，保留 strict 与资源上限；失败显示可读提示和原文，取消或卸载不发布旧结果，测量节点始终释放。四个正式产品体验已完成 adopted 登记；后续控件继续遵守 Foundation 注册与故事门禁。

- 受限浏览器由主进程执行 URL/DNS 校验和抓取，Renderer 只接收文档文本放入无脚本 sandbox；每次加载有 sender/requestId 归属，组件卸载会取消未完成请求。它仍不是登录、脚本或任意导航浏览器。
- 正式 workspace 侧聊已通过本地 SSE + 独立数据目录的 Electron 流程：真实项目文件读取、首段流式回复、流中关闭、服务端断连、存储删除和重开正常回复。无长期记忆召回时不再对 undefined 调用 trim；组装异常不会因 span 尚未创建而再次报错。主进程统一取消/等待/删除，删除期间拒绝新发送，工具确认校验窗口并在关闭/销毁时拒绝和清理；初始化阶段可取消且退出前保持运行锁。创建会话失败时重试重新调用 createWorkspace，未创建成功不能发送；父会话变化时整体重建侧聊，正文、草稿、确认和旧发送错误不进入新实例。同父会话切换标签/折叠保留实例；创建失败与旧状态隔离有 Renderer 故障注入回归，切换主会话后的旧流断开/存储删除及新侧聊发送有真实 Electron 证据。

- 原始代码共享渲染：`MarkdownRenderer.tsx` 导出的 `CodeBlock` 接收原文而不进行 Markdown／aside／Mermaid 解释；基础 Markdown／Diff 故事、候选工作区、正式文件代码预览和 ReviewPanel 共用它。代码块主题底色同源、复制保留原文，复制操作槽固定；剪贴板失败可重试。正式五功能菜单顺序已对齐；浏览器是真实受限只读查看器，侧聊真实链路与验收见上条，不再是未接入壳。
- 小声蛐蛐（内心独白）渲染与频控：`MarkdownRenderer.tsx` 通过 `parseAsideSegments` 原位渲染 `~>` 独立行为 `.ququ-line`（`💭 ` 前缀、12px 正体、`user-select: none` + `onCopy` 自动剔除，不误切代码围栏）；运行时在 `runtime.ts` → `resolveToneControl` → `compileMainSystem(suppressAside)` 实施 2 轮硬冷却与紧绷态不注入。

- Playground 场景控制器统一为 MCP 风格独立选项；Chat 主旅程/宽度、记忆分类/场景、模型/Skills/MCP、工作区功能/形态/宽度与公共故事选择共享尺寸、间距和主题选中态。动效样张兼容构建压缩的秒单位，统一换算毫秒展示与放慢演示；产品内容标签与正式 UI 不受影响。

- 正式 ChatRightDock 接入 PanelRight 同页折叠保留和 Foundation TabStrip：标签内常驻固定关闭槽、左右/Home/End 切换、Delete 关闭后恢复焦点，关闭后台标签不切换内容或重编号。WorkspaceFilesPanel 提供左树右多预览、去重、关闭重开与异步读取隔离；审阅真实 `before/after` 支持 unified／并排、错误重试和过期结果丢弃。文件与终端切换标签、折叠及设置／Playground 导航时保留，切换项目重建；审阅按 sessionId 重建。终端支持 pending 取消、迟到响应清理与失败重试；主进程校验窗口归属，Windows 使用 taskkill `/t` 回收进程树，终止等到 close 才成功，失败保留记录供重试。握手前输出有界缓存，未握手到期与窗口销毁清理运行；普通大块输出分包且不插入换行，累计上限仍为 2MB 字符。Windows Electron 已验证权限拒绝后重试、2 万字符输出及停止/关闭后的父子进程退出；Unix 进程组尚无实机证据。完整 PTY 已按 2026-09-14 产品决策暂缓，不作为当前工作区回流阻塞项；现阶段正式能力称为 Agent 命令控制台。浏览器是主进程校验 + sandbox/CSP 的受限只读查看器，不支持脚本、登录或任意站内交互；侧聊已接上下文、确认隔离与消息失败重试，真实关闭验证见上条。
- 工作区文件 / 审阅上下文按右坞标签实例保存，侧聊使用最近选中的来源；正式发送载荷回归覆盖文件乱序读取、缓存切换、关闭来源，以及审阅多实例、主会话切换、读取失败、清空失败重试和清空后迟到 diff。浏览器地址栏不重复渲染标签栏已有的图标；地址栏、文件树和侧聊仍共用 Foundation 输入与操作控件。R13 的完整门禁与跨页面采用核验仍在施工中。

- 工作区候选标签默认无描边，各标签内常驻关闭图标，关闭非当前标签保持当前选择；右端仅保留添加入口，收起由 Chat 侧控制。浏览器地址居中可编辑，Enter 校验并切换本地样张，Esc 恢复，未知地址明确显示无样张，不导航外站。

- MCP 添加正式流程已接入独立测试会话：远程 Streamable HTTP / Bearer 与本地 stdio 均先经主进程风险确认和真实发现，再由用户选择工具后保存；未保存连接不进 Registry、不写设置、不自动重连。测试按窗口绑定、30 秒超时、5 分钟保留，取消 / 页面销毁清理，工具发现限制 1000 项 / 2MiB / 100 页；保存失败保留测试结果可重试，保存成功后接管同一连接避免重复启动。正式表单采用 Foundation 输入、分段选择和固定动作槽。候选 17 个场景仍使用隔离夹具，未读写真实生产配置。

- 工作区 Playground 固定为审阅、浏览器、文件、终端、侧边聊天五个入口，共 21 种形态与展开/窄栏切换；不再以任务阶段组织工作区。文件使用正式 FileBrowser 的只读夹具；网页、终端和聊天仅为隔离交互，正式 ChatRightDock 与执行链路未变。 Chat 处理中组合态在对话与工作区之间使用明确分隔线，并在对话右上角提供 PanelRight 开关；收起仅隐藏工作区，保留标签和任务状态。

- Skills 详情候选由一张 SettingCard 包裹，“返回 Skills”图标与文字独占一行，下方名称与启用开关同行；不改变 Skill 状态或生产管理行为。

- MCP Playground 候选：顶部场景 Tab 直达未添加、1/2 服务、连接中、待确认、1/2/3 工具、无工具、已停用、连接失败和待登录。每个服务独立卡片，未知工具数不当作零；确认、启停、取消和重试仅改变隔离夹具。生产 Streamable HTTP / Bearer 已具协议链路，候选仍不调用真实服务；OAuth 与添加向导不能凭夹具认定完成。

- Skills Playground 候选：每个 Skill 独立名称与开关卡片，详情先显示源 `when_to_use` 与 `description`，再显示元信息和完整文件；文件区沿用正式只读页的 48vh 高度上限，内部独立滚动、键盘可达，滚动到底不传递到外层页面。仅选取内置 `code-review`、`content-creator` 的 SKILL.md 作为只读样张，独立启用状态只保存在 Renderer，不修改正式 Skill 管理。

状态：`已落地` · `部分` · `缺口`。能力增删或行为变了 → **同轮改本表**。

| 能力 | 状态 | 入口 / 落点 |
|------|------|-------------|
| Agent Loop（流式事件 · 工具超时 · 重试） | 已落地 | `agent/loop.ts` |
| 用户主动生图与媒体恢复 | 已落地 | `tools/builtins/image-generate.ts`、`llm/image-generation.ts`、`storage/generated-images.ts` / `generated-image-backup.ts`；独立生图用途、Images / Gemini 单次请求、审批与项目安全落盘、共享图片卡、定位 / 重启 / 备份恢复；正式 Electron 及 Windows 打包应用验证，外部厂商互操作未验证 |
| 人物世界生活资产 IPC | 部分 | `ipc/companion.ts` · `life/assets.ts` · `companion:create-asset` / `update-asset` / `delete-asset`；用户创建白名单由 createAsset 校验，不进入 Loop |
| 生活资产备份 IPC | 已落地 | `ipc/data-export.ts` · `data:export` / `data:import`；覆盖 `companion_assets` 与 `companion_asset_seeds`，按 id / 播种键合并，会话与资产同一事务失败回滚。旧备份缺字段仍可导入。整份预检共用记忆存储正文断言，非法记忆不得在会话 / 资产写入后才被拒绝；通过后记忆继续走 `memoryStore.addMemory`，不进入 Loop；合法输入的跨存储原子导入仍未实现 |
| 会话 Runtime 中心化（chat:send 只传本轮） | 已落地 | `agent/runtime.ts` · `ipc/chat` |
| TerminalReason 终态传递与 Runtime 去重 | 已落地 | `agent/loop.ts` · `agent/runtime.ts` · `runtime-terminal-reason.test.ts` |
| Prompt 语义编译 | 已落地 | `prompts/compiler.ts` |
| 自有模型提示词统一中文 + 自动语言门禁 | 已落地 | 主 Assemble / 压缩 / 画像 / 子 Agent / 内置工具 schema；`prompt-language.test.ts` |
| 上下文压缩 L1–L4 | 已落地 | `context-manager` |
| 任务队列（后处理 / 反思等） | 已落地 | `services/task-queue` 等 |
| 子 Agent | 部分 | `subagent`；召唤下任务工边界（M26-G2）；Swarm 见 wishlist |
| SubAgent 角色生产资产 | 已落地 | `agent/subagent-asset-registry.ts`；Debug 资产目录登记三个内置角色，真实运行通过 `subagent-role` usage evidence 关联 |
| MCP Client（stdio / SSE / Streamable HTTP） | 协议与异常断开 UI 已落地，OAuth 待回流 | `mcp/` · 设置页 |
| 多 Provider LLM + Failover | 已落地 | `llm/`；OpenAI Compatible / Anthropic / Gemini；配置唯一经 `loadMainLLMConfig` / `loadAuxLLMConfig` |
| Provider 能力生产资产 | 已落地 | `provider-presets.ts` 唯一预设源；依据 Alice 本地 Provider 清单登记海外直连、国内服务商、编程套餐、聚合与代理、本地 / 自定义五组共 24 个 Provider 入口；模型 ID 不写入入口预设，由用户按账户实际可用列表填写；`provider-asset-registry.ts` 派生 Provider 资产，Debug「提示词管理器 → 模型 Provider」只读展示；ListenHub / CLIProxy 不冒充普通聊天入口 |
| 首次模型配置旅程 | 已落地 | 无 Key 自动进入设置「模型」；Provider / Key / Base URL / 模型修改后防抖自动保存，当前配置可独立测试连接；未修改 API Key 不会用空值覆盖安全存储 |
| 设置离开保存门控 | 已落地 | 返回按钮与全局离开快捷键共用 SettingsPanel 增量保存队列；保存失败留页并保留草稿，成功才切页或新建会话，并刷新外层模型 / 伙伴 / 开发者模式状态；处理中重复快捷键不重复执行。不涵盖窗口强制退出及独立编辑器草稿 |
| 正式模型发现 | 已落地 | `settings:fetch-models` 只走主进程；OpenAI Compatible / Anthropic 读 `/v1/models`，Gemini 明确不支持。无 Key 不发请求；已存 Key 按 `connectionId` 注入，草稿 Key 不读已存密钥。成功列表点选后才写入连接清单，手动添加去重；有清单时路由只选已启用模型 |
| Headless 运行（定时/后台） | 已落地 | `runtime.runHeadless`；无交互时只自动批准明确只读工具 |
| Observer / DevPanel 可观测 | 已落地 | tracer / observer / DevPanel |
| LLM Debug 安全元数据持久化 | 已落地 | tracer sink · `llm_debug_logs` · Debug IPC；只保留结构元数据、正文长度和资产证据，不持久化 Prompt / 响应 / hidden reasoning |
| Chat Callback 三通道 UI | 已落地 | `src/components/chat/callbacks/` |
| Chat 页面组合基线 | 已落地 | Sidebar 默认 248px、开发入口固定在底部产品区上方、底栏只保留外层分界；搜索与消息输入复用 TextField embedded，无内框、外层承载焦点。Chat 专属 52px 会话顶栏、居中欢迎区、引用式主角提示与紧凑输入卡；Playground 复用正式组件验收标准 / 窄宽，搜索关闭与消息草稿不丢失 |
| Chat 右侧工作坞正式 Tab | 部分 | `ChatRightDock`；正式文件工具已收进 `WorkspaceFilesPanel`，内部左树右多预览；审阅 / 终端保持真实面板与 IPC，终端事件按实例 runId 过滤并在终止／卸载时清理 |
| 工具卡行内附着 assistant（Alice Phase B） | 已落地 | `resolve-tools-for-message.ts` · 历史 `toolCalls`+`role=tool`；进行中挂 live host |
| Dev Playground（无 Assemble 试跑） | 已落地 | PlaygroundPage · `debug:playground-run` |
| Debug / Playground 独立全页 | 已落地 | 入口固定在 Primary Sidebar 底部开发区；各自页面壳直接占满主区，不继承 Chat 顶栏；非双 tab / 非抽屉；记忆与 Skills 不再通过 SecondaryNav 进入 |
| 开发者模式门控 | 已落地 | 正式关于页与 Playground 共用 `AboutSettingsContent` / `SettingSwitch`；`settings.developerMode` 真实持久化；普通模式隐藏侧栏 Debug / Playground 整组入口和 Chat 顶栏 Debug 按钮；关闭只收回入口，不删除诊断数据。UI E2E 的 `ui-e2e` 模式仍显式保留开发入口 |
| 工具手测（权限门闸） | 已落地 | `debug:tool-run` · confirmRisk |
| Prompt 会话覆盖（不写 settings） | 已落地 | 载入实装 → playgroundRun |
| 设计语言场 | 已落地 | Playground「基础 → 设计语言」；颜色 / 主题 / 圆角动效三组 Tab，不混入业务组合 |
| Playground 基础 / 产品体验工作台 | 已落地 | `src/components/playground/` · 基础 → 产品体验 → Agent 实验；统一内容宽度、单一一级入口、基础故事筛选和当前体验基础引用；图标尺寸 / 搜索 / 动效均有可见样张，边界见施工合同 | Playground Chat 已覆盖初次进入、聊天、处理中、确认、完成、失败六态；处理中嵌入五功能工作区，确认 / 结果 / 失败留在对话里，不再使用旧任务进度卡或预览坞。人物世界样张收敛为朋友圈 / 物什 / 名册，角色架改在设置样张查看；记忆作为设置中的独立入口，业务状态不再作为独立入口。
| Playground UI 矩阵加厚（确认/芯片/状态条/反馈/独白） | 已落地 | M32-G9 Phase 1 · Toast 关闭位统一、MarkdownRenderer 等正式组件故事格 |
| Playground 模型连接与编程套餐候选 | 部分 | `SettingsExperienceCandidate.tsx` 读取六个套餐预设，名称 / 专用地址联动；官方、套餐、聚合、本地与自定义入口分离，适配器仅自定义可选。连接详情常驻，右上获取 / 测试；获取成功后展示可直接加入的候选项，模型状态只用勾选 / 空心圆表达，草稿与候选按连接隔离、重复模型不可添加。保存连接、添加模型、上方用途引用均为隔离状态；普通 Ark 的聚合分类只作用于候选。正式多连接 / 用途路由 / 主进程发现已回流，Playground 获取仍是隔离 fixture；套餐真实调用见 `WISH-027` |
| Playground 单项采用标记与主题对照 | 已落地 | `AdoptionMark` 只挂具体 token / 组件 / 故事证据，不再给目录批量标记或提供全局开关；七主题同页审计 |
| UI 组件 / 图标语义资产注册 | 已落地 | `ui-component-registry.ts` 继续承担组件资产身份与生命周期；`foundation-story-registry.ts` 负责 Foundation Playground 故事的 story key、assetKey、分组和 renderer 关系；基础组件工作台按 13 个任务入口展示全部已建故事，并补齐 Select / Form Field / Checkbox / Switch / Diff Viewer 及 IconButton / Card / Badge / Tag / Divider 隔离故事，完整候选登记由注册表 / Debug 承担；业务结构由产品体验注册表的 `experienceParts` 登记；图标目录仅显示紧凑的图标 + 中英文名，具体 adopted 小勾位于对应图标卡右上角并来自真实证据 |
| 全局 Debug 诊断 | 已落地 | `DevPanel` 全页工作区；七组 26 入口，默认提示词管理器；运行概览融入系统状态，Skill 与人格验收分别进入；Chat 不再叠加 Debug 半屏 |
| 项目文件预览 | 已落地 | `FileBrowser` + `chat/right-dock/preview/*` · text/image/spreadsheet/docx/pdf/pptx/unsupported；Excel/CSV（`exceljs` 还原合并单元格/列宽/样式 + 双击/Enter 轻编辑 + 公式保护 + 原地原子写回 + 框选批注）、Word（`docx-preview` 秒开高保真 + 可选本机原版 PDF 视图 + 划词批注）、PDF（`pdfjs-dist` Canvas 高清渲染 + 透明文字层划词/按页批注）、PPT（优先本机静默转 PDF 高保真 + 降级大纲卡片与备注）、HTML 沙箱零刷新选元素批注与蓝色编号图钉，并配 Codex 风格就地轻胶囊评论、底部深色悬浮批注胶囊（编号 Popover 预览/编辑/引用/直发）、左侧 Chat `N 条注释` 自动引用芯片与全场景未保存三态防丢保护 |
| Chat 右侧能力坞 | 部分 | `ChatRightDock` · 五入口顺序为审阅/浏览器/文件/终端/侧边聊天；五工具已有真实 IPC；侧聊支持受控上下文、确认隔离、创建/发送失败重试及父会话切换清理；四主题/Mermaid 与 Foundation 全量复用仍待验收，浏览器受限只读、终端非 PTY |
| Agent 生产资产目录与运行证据链 | 已落地 | Debug「提示词管理器」聚合 Prompt / 伙伴人格 / 记忆策略 / 权限与沙箱 / Tool schema / Skill / Eval Case 与 Grader / Eval Judge / 模型 Provider / MCP；真实 LLM / Tool / Memory / Permission 运行通过稳定 key 写入脱敏证据，支持调用级分组、资产最近使用、跨面板跳转与 JSON / JSONL 导出；前端按 Alice 参考收口为生产证据页头、资产摘要、分类计数和左右分栏详情 |
| GitHub Actions 质量门禁 | 已落地 | Docs / Asset 工作流；Unit 在无界面 Runner 使用 Electron external 占位路径，不下载桌面二进制；官方 Actions 使用 v7 |
| Skills 管理 | 已落地 | 正式 Settings 与 Playground 共用 `settings/SkillViews.tsx` 的列表 / 独立详情 / 限高全文；内置正文只读，用户正文校验保存、取消与页内确认删除，失败可重试，离页迟到响应不覆盖新页面。`skills:set-enabled` 经 registry 串行持久化到 `skill-state-store`；停用从新摘要和工具注册移除，旧工具引用执行前再次校验。版本 / 回滚 / 隔离试跑后端仍供其既有调用者使用，不再是正式 Skills 页入口 |
| Skill Eval 证据闭环 | 已落地 | `npm run eval:skill`；S01–S03 覆盖应触发 / 不触发 / `allowed_tools`；JSON + Markdown 报告；Debug「Skill 验收」展示输入、Trace、工具、回复与四类 Grader |
| Prompt 受控编辑 | 已落地 | 生产资产只读；实验副本可隔离试跑；二次确认后复用 `settings.systemPrompt` 保存为行为模块的自定义补充指令 |
| Playground 多轮隔离对话 | 已落地 | `playgroundRun.history` · PromptLab transcript |
| Playground 模型测试（烟测 + thinking.disabled 探测） | 已落地 | `基础 → 设计语言`、`Agent 实验 → 模型能力` 等一级入口 · `debug:model-smoke` / `model-probe-thinking`；能力缓存供辅助调用 |
| Debug 世界态透视 | 已落地 | `debug:world-snapshot` · DevPanel 伙伴状态域 |
| Debug 诊断闭环 | 已落地 | 提示词管理器 / 请求与运行 / 伙伴状态 / 质量·Eval / 系统；LLM 调用、Span 与实时事件收进请求与运行内部视图 |
| Debug 真实请求元数据 | 已落地 | `LLMCallsPanel` 在请求与运行域读取真实调用的角色 / 计数 / 长度 / 资产证据；正文不落盘，装配预览不声明为实发内容 |
| Debug 全量 LLM 调用浏览 | 已落地 | 请求与运行域提供元数据筛选、最新优先分页、详情、JSONL 导出、两步清空；查询与导出共用过滤语义，并附带对应 span 的资产证据 |
| Debug Persona Eval 验收台 | 已落地 | 报告读取 + `debug:eval-run-*` · `PersonaEvalPanel`；逐 Trial 展示实际 messages / System Prompt / 工具 / 配置、一次性 Judge checks、回复与 evidence；兼容旧报告 |
| Persona Eval 真人格人工审阅 | 已落地 | `persona_eval_human_reviews` · `debug:persona-eval-human-review-*`；独立保存正向体验、风险信号、结论与备注，不改自动 Eval |

## 相关决策

- `DEC-010`：主进程分层与 import 方向约束。
- `DEC-013` / `DEC-014`：多 Provider 路由与辅助模型配置分离。
- `DEC-024`：基础设施对齐 Claude Code，差异化集中在人格层。
- `DEC-029` / `DEC-030`：工具与服务边界、Loop 状态机。
- `DEC-032` / `DEC-033`：413 压缩重试与输出截断恢复。

## 现状 / 缺口

- R06 主动生图子项已接通：`image_generate` 使用独立用途与 Images / Gemini 单次请求，不借主模型、不自动重试；附图理解归主对话。结构化结果经 schema v17 保存后发布，共享 `GeneratedImageResult` 覆盖主 / 侧聊天与隔离故事，支持有界预览、原图、读取重试和文件定位。生成等待中点击停止会关闭 HTTP 请求且不落新图；目标被其他操作创建时不覆盖。会话引用、摘要、主框架及迟到结果隔离保护读取 / 定位。连续工具批次不覆盖前批结果。媒体备份恢复和 Windows 打包应用 native 流程已有真实证据，边界见上方能力及备份说明；未验证外部供应商、安装向导、签名发布或其他 OS。模型页关窗 / 多窗口生命周期与全产品清单仍未完成，不因本子项收口把整项标 adopted。

- 工作区侧边聊天 IPC 会话在活动期间绑定发起 Renderer，并以请求令牌释放归属；跨窗口发送／中断被拒绝，缺省会话 ID 不触发全局 Runtime 中断。

**现状**：Loop / Runtime / Prompt / 压缩 / 队列 / MCP / Skill 管理 / 可观测主线已落地；Prompt 由生产注册表统一登记稳定 key、用途 / 角色、来源、版本、自动指纹、locale 和动态插槽；核心 key 已类型化，生产 LLM 调用只接受固定配方签发的请求，自动携带来源，禁止原始消息 / 手填 key / promptless 覆盖。Debug 提示词管理器已扩展为生产资产统一目录，覆盖 Prompt、伙伴人格、记忆策略、权限与沙箱、Tool schema、Skill、Eval Case / Grader、Eval Judge、模型 Provider 和 MCP；真实 LLM / Tool / Memory / Permission 路径写入 `available / used / triggered / matched` 四类脱敏关联，调用详情逐次展示资产证据，资产详情可反查最近使用，未知 key 不静默入库；LLM Debug 只通过现有 observer → tracer Span sink 持久化结构元数据、正文长度和资产证据；schema v14 会清理历史正文，侧栏不再读取 Prompt / 响应 / hidden reasoning；全页 Debug 是与聊天并列的独立工作区，七组 26 个入口分别阅读内核、生活、社交、资产、用户、系统和质量证据；默认提示词管理器，运行概览融入系统状态。各页使用与已批准候选共源的纯阅读结构，正式容器仍持有真实只读查询、分页、刷新和稳定 ID 定位。来源、变量、完整字段和原始结构按需展开，未读 / 失败 / 空范围 / 不支持分别表达；Skill 报告只读，Persona 人工审阅独立保存且保留受控运行。Playground 当前有基础、产品体验与 Agent 实验三个工作域；Debug 候选使用隔离样张，不复制生产目录或触发真实会话 / 审阅写入。

**缺口**：Swarm（wishlist）；更完整的子 Agent 产品化；真实 HTTP/SSE replay 与操作系统级 Shell 隔离仍未纳入默认门禁；外部 MCP 工具描述已标记为不受信任数据，超大 schema fail-closed。

- 2026-10-30：内置工具注册链新增 `companion_post_moment` 与 `companion_create_asset`，Chat 可通过当前会话人物写入朋友圈和生活资产；图片工具支持 `targetMomentId`。工具 schema、来源和输入示例随 `builtinTools` 自动进入 Debug 生产资产目录，执行仍经过现有权限、中间件与会话角色绑定。
- 2026-10-30：关系摘要格式化抽为 companion cast 共享服务，工具 / Runtime Prompt 只消费短摘要，不读取 NPC protected 全文；关系弧线仅作为角色生活上下文，不改变工具权限边界。
- 2026-10-30：`companion_post_moment` 的关系阶段和参与者输入在工具层完成白名单校验，Runtime 继续通过既有事件投影与工具中间件执行，不新增跨层写入口。
- 2026-10-31：人物首次冷启和连续性资料继续走 Role Pack / Prompt 注册目录；`canon`、`current` 与 `interaction` 只按场景作为人物适配或运行时资料注入，不改变平台约束、工具权限和输出协议。角色资产新增文件由 Prompt 防漏门禁检查。
- 2026-10-31：首次冷启展示资格由 companion 生活存储按人物原子领取并持久化，Renderer 只读取领取结果，不直接写入关系状态。
- 2026-10-31：经历库按世界观篇章 / 事件与人物视角分层登记；外部搜索仍走只读工具，搜索结果标为候选资料，不进入 Prompt 稳定身份或用户记忆。
- 2026-10-31：Runtime 的 Skill `filterTools` 仍按激活 Skill 的 `allowed_tools` 收窄模型可见工具；人物体系 Skill 已声明其共创所需的 companion 世界观 / 生活工具，避免注册存在但当前请求不可见。

- 2026-09-17：复核生活资产备份 IPC。`data:export` / `data:import` 覆盖生活资产与播种标记，失败与会话同一事务回滚；记忆导入仍走 `memoryStore.addMemory`。该链路不进入 Loop，也不把朋友圈互动、MCP、权限、凭据或项目路径纳入备份。

- 2026-09-17：复核开发者模式门控。正式关于页与候选共用同一内容组件；Electron 独立目录覆盖开关、入口隐藏和完整重启恢复。该证据不把全产品回流标为 adopted。

- 模型设置的正式展示已收敛到多连接、用途路由与连接清单面板；正式获取走主进程，Playground 仍用隔离 fixture。旧全局身份不参与配置工厂装配；独立嵌入配置等存量字段的物理清理不在本批范围。

- 主对话 Runtime 根据用户消息是否携带图片选择 primary 或 image 配置；image 路由无效时回退主配置，辅助任务仍走 auxiliary。
# Chat 生活工具入口补充

Chat 内置工具注册现在包含 `companion_post_moment`、`companion_comment_moment` 和 `companion_create_asset`。评论工具只接受当前会话人物的动态 ID，调用正式 `addMomentCommentForRole`，因此用户评论、主角回复 Prompt、失败回退和持久化仍由 companion 领域服务负责；工具注册表只暴露 schema 与来源，不复制生活事实或 Prompt 正文。


- 2026-11-02：Chat 查询工具复用 companion 领域存储并进入 builtinTools；人物 Skill 保留 companion_read_world，模型可先查真实目标再调用评论或配图工具。

- 2026-11-02：companion_switch_universe 不进入 Chat builtinTools；世界观切换只由设置 / 角色架 IPC 发起，避免模型把应用级状态变更当作普通对话工具。

- 2026-11-02：主 Prompt 当前状态切片补充叙事化心情和近期关系事件，来源仍是 companion world state / published events；情绪与关系不进入工具权限决策。

- 2026-11-03：主 Prompt 在重启后继续读取持久化关系与情绪摘要；召唤会话不继承主角生活情绪线索。

- 2026-11-03：生活 tick 在发布前读取朋友圈策略，按当前人物最近动态计算每日上限与冷却；夜间自动发帖暂停，生活事件照常推进，分享受限时跳过朋友圈投影。

- 2026-11-04：生活事件投影在自动路径读取互动策略，按关系变化和同框事件决定是否生成卡司评论；用户互动不经过该门控。

- 2026-11-05：Debug 世界态记忆薄片现在沿 roleId 过滤人物反馈，显式标记共享 / 人物范围，避免快照与实际人物上下文不一致。

- 2026-11-05：LifeEngine / Catch-up 的事件投影现在写入只读执行证据，Debug 可区分生活事实已推进与朋友圈分享被策略跳过。
<!-- 2026-11-06：自动配图每日预算由 settings-store 提供，媒体尝试写入人物生活存储，不进入用户记忆或 LLM 历史正文。 -->
<!-- 2026-11-06：companion_add_reading_note 复用内置工具注册链和资产层校验，写入人物生活资产。 -->
### 2026-11-10 IPC 契约复核

伙伴生活引擎新增的作息和计划能力由主进程 handler 统一校验后暴露给 Renderer，保持 preload 白名单和 shared 类型同步。
Chat IPC 在用户消息通过校验后记录宿主活动时间，供生活关怀服务计算连续专注时长。

赠礼 IPC 在进入 companion service 前完成寄语长度和礼物标识边界校验。

共同决策和脆弱心境 IPC 对用户输入执行长度与标识校验。

旅行推进 IPC 对自定义站点执行结构与长度校验。

思绪与信物 IPC 对用户文本执行边界校验。

主动反思 IPC 默认不绕过生活引擎防打扰门控。

Chat IPC 的现实锚点时间由主进程生成。

Companion 列表 IPC 统一执行结果数量上限。
# IPC 统一门禁补充（2026-11-13）

通用 IPC handler 通过 `registerSecureIpcHandler` 统一校验 sender。MCP、Settings、Terminal、Browser 和生成图片入口保留已有请求租约、导航、主框架或凭据隔离逻辑，并在入口复用 `assertTrustedIpcSender`。业务参数、权限引擎和会话 / 人物归属校验仍由各自应用层负责。

# 可靠性施工完成（2026-11-13）

Runtime、IPC、Context、Memory、Persona 和 Permission 边界审计完成。Conversation Application Service 接管对话完成后的伙伴副作用，执行账本生命周期与本地事实事务边界按 DEC-2026-11-13-01 固定。

侧边聊天关闭时由 Renderer 调用既有 `session.delete` 应用入口，主进程先取消对应 Runtime 流并等待收尾，再删除临时工作区会话；Runtime 不接收 UI 关闭语义。

固定生活时钟由 scheduler Manifest 调用 Agent Host Workflow，并显式携带 active role 上下文与 `companion.lifecycle` 权限，保持调度入口和人物领域执行边界一致。

主进程启动时生活时钟首轮按默认周期等待，避免恢复阶段与人物世界初始化产生并发生活写入。

Companion 的 Chat 发布、文化回响和重排写入通过 Application Gateway 与 Projection Adapter 收口，Runtime 与 IPC 不再直接调用旧生活写表函数。

人物世界查询工具的动态读取经过 Core Repository，工具实现不再直接 import 旧生活存储。

LifeTicker 每轮命令使用稳定幂等键接入 Companion Execution Ledger，重复调度会复用已完成结果。

Chat 朋友圈 Tool 的事件创建和投影共用本地 Unit of Work，避免投影失败留下不可见的孤立生活事实。

Runtime 的主会话与召唤会话都通过 `ConversationApplicationContext` 进入 Prompt 编译，权限策略、领域读取和上下文证据由 Application 边界统一组织。

Skill Registry 初始化完成后同步 Skill key 与激活工具元数据到 Host，Skill 正文和实际激活继续由既有 Skill Registry 管理。


#### Harness 可靠性收口（2026-11-23）
运行时已接入 durable turn ledger、会话级 execution mode、工具结果历史裁剪、模型能力预算与流式 failover 过程事件。上下文预算优先使用当前模型探测能力，缺失时回退模型家族启发式。主系统 Prompt 编译层（`prompts/compiler.ts`）按 `executionMode` 区分工作方法：`auto` 模式允许常规工作区文件落盘与验证命令直通并由宿主权限引擎统一把关，仅对不可逆高风险破坏性操作要求先暂停确认备份/恢复；`plan-first` 与 `confirm-all` 保持显式执行前确认。语气收放控制器（`agent/tone-control.ts`）识别显式严格格式约束信号（`strict-format`）时自动切换 `tight`、抑制 `~>` 旁白并注入格式守约指引，避免人格化过渡语破坏精确格式输出。用户消息附带的图片（`images`）经 `session-store.ts`（`messages.images` 列，DB v29）持久化并在读取与分支复制时完整还原，确保当轮与多轮历史均可送入视觉模型请求体，纯文本模型降级时通过明确占位提示告知无识图能力；办公文档附件（PDF/DOCX/XLSX/XLS）通过 `chat:parseAttachment` IPC 与 `utils/document-parser.ts` 在主进程提取有界纯文本后并入对话。

外部评测 Controller 在显式环境变量开启时绑定本机端口（`GET /health` 与 `POST /run`），支持叠加 `MY_AGENT_EVAL_HEADLESS=1` 以无窗口模式独立运行而不冲突桌面单实例；提交任务后调用 `runtime.runExternalEvalTurn`：支持隔离 `workspaceRoot`、多轮 `sessionId` 复用、显式绑定隔离目录时的受控工作区写权限以及 turn 级临时 stdio `mcpServers` 挂载与结束回收（零污染全局 `mcpManager`），返回统一终态、工具调用摘要、Token 用量与压缩事件计数；生产定时任务 `runHeadless` 仍保持只读约束不变。
