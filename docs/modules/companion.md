# 伙伴世界（Companion）

2026-12-04 复核（二）：修复 `life/chat-resonance.ts` 在聊起角色已有书籍时重复创建克隆书目（「怪物图鉴」「图鉴」「那本怪物书」）的 Bug——结算前注入 `existingCultureTitles` 给 Prompt，并在落库前增加 `isVagueCultureTargetName` 与 `matchesExistingCultureTitle` 硬去重守卫。

2026-12-04 复核：完成人物世界带图管线收口（`assets.ts#getCurrentWearingSummary` 唯一 `wear-state` 读模型、`image-gen-prep.ts` 运行时头像/房间/同框配角垫图、`adapters/media-broadcast.ts` 实时刷新广播、`companion_take_photo` 默认写入 `userData/companion-media/images/` 与 `targetAssetId`/`targetMomentId` 闭环、`companion_moment_media` 复合主键迁移、`visual-overrides.ts` 多宇宙隔离、`automatic-moment-media.ts` 10 分钟陈旧 `started` 释放及 `MomentImageGrid` 单图自然画幅）。

2026-12-03 复核（五）：修复 `life/moment-interactions.ts` 随机 `coframe` 污染与 `cast/contacts.ts` 历史脏链接展示，确保通讯录「共同经历」仅归属真实提及或显式参与的伙伴；同步修复 `cast/relation-summary.ts` 的 `。；` 双标点。

2026-12-03 复核（四）：在默认宇宙补齐乔巴、罗宾、弗兰奇、布鲁克、甚平 5 位草帽团配角的 Role Pack、时间线、关系边与 512×512 阳光甲板头像（`castIds` 共 9 位配角），通讯录、朋友圈互动与召唤会话零代码改动自动接管。

2026-12-03 复核（三）：完成其余 11 份人物世界功能提示词与 4 位草帽团配角（索隆/娜美/乌索普/山治）Role Pack 的去 AI 味清理，消除单世界观硬编码、样板台词、重复 `voiceHint` 拼接与内部架构词外露；同步修正 `companion_change_wardrobe` 工具说明中 `companion_read_world` 的 `view` 参数名，不改变人物世界读写边界与事务契约。

2026-12-03 复核（二）：精修路飞 Role Pack 7 个文件去除 AI 腔、心理侧写与对称兜底套话；在 `prompts/compiler.ts` 为内心独白（`~>`）补齐「不写时直接省略、严禁输出本轮不写等占位说明」硬约束并为 `世界状态切片` 增加寒暄禁机械报备约束；在 `prompts/inner-thought.ts` 禁止日记公式化治愈系总结收尾，人物世界读写边界与事务契约不变。

2026-12-03 复核：主对话 Prompt 实施跨轮 KV-Cache 动静分离（`prompts/compiler.ts#buildTurnContextPrompt` + `prompts/registered-request.ts#compileMainSystem` / `compileAgentRequest` + `agent/loop.ts`）：`asideStyle` 永久保留在 `[PROTECTED]` 不再随冷却删改，`worldSlice` / `conversationImpulse` / `memories` / `replyStance` / `toneControl` 与旁白冷却指令剥离出 System Prompt 并附着到当轮最新 `user` 消息请求副本，同时移除 `composeFeaturePrompt('mainChat', ...)` 对 `situation` 的重复 JSON 序列化与 `familiarity-mix.ts#formatFamiliarityMixForPrompt` 中逐轮递增的原始消息计数（`交心/任务/中性`），同轮多步工具调用冻结 `turnTimeStr`，保障跨轮与同轮前缀缓存稳定命中；`moments.ts` 在 `projectMomentFromEvent` 注入 `parentSpanId` 使润色/生图/评论归属同一生活事件链路；新增 `app-icon-service.ts` 与 `companion_set_app_icon` 联动当前伙伴头像同步窗口、任务栏与系统托盘图标，不改变人物世界读写边界与事务契约。

命令领取确认保存后才执行。点赞、日记删除及朋友圈发布在本地事务中提交事实与成功回执，事务在写入前复核主角与运行所有者。

主对话回复与生命体征、心愿共鸣和反馈收讫任务在同一事务登记。恢复共鸣使用原回复及其之前的会话消息，结算已提交后重投复用记录。2026-11-21 新增当日聊天共鸣单槽微调（`adaptNextUpcomingSlotForResonance`）：刚沉淀的美食/文化/日常活动心愿会即时轻度编入当日首个未改写的未来 `planned` 槽位并同步标记 `absorbed_in_script`，跳过已因体征透支重排的槽位与跨日 `travel_wish`；角色自定义头像/封面覆写（`visual-overrides.ts`）已纳入 `data:export` / `data:import` 备份恢复与失败回滚链。2026-11-22 新增伙伴专属拍照工具 `companion_take_photo`、聊天收礼工具 `companion_receive_gift`（对应只读礼物柜「送出的礼物 / 收到的礼物」）与受控「绘画导演」扩写层（`companionImageDirector`），并纳入 12 切面投影注册表；日记面移除 `VulnerabilityCard` 保持纯净阅读；新增 `identity/life-presets.ts` 将全部角色专属预设（衣柜/文化角/朋友圈/日记/信物/共同决策/脆弱心境/日剧本/重排/礼物/旅途奇遇/宿主关怀/聊天共鸣/深夜反思/即兴搭话）下沉至 `universes/<id>/roles/<roleId>/life-presets.json`，平台层实现零角色硬编码。

日记感悟、信物里程碑和文化体验奖励有持久后续任务。已提交的日记、信物与体验可以立即读取，后续动作由应用启动及生活时钟恢复。文化奖励只在来源人物和世界观下领取，领取后再次确认执行权，已有同一件信物时复用原记录。通过人物命令入口的在途生成随人物或世界观切换失效。

人格反思的触发与主对话回复一起保存。恢复保留原回复、人物和世界观来源，仍需通过既有成长时钟、冷却和消息量门槛才启动反思。执行期间切换人物或世界观会使旧结果失效，版本与冷却同时提交。人物世界页头状态摘要（`formatCompanionStatusSummary`）只展示自然语言心情、精力、社交倾向与关系阶段，不向外暴露 `userRelationship.note` 中的内部反思策略备忘。

切角和切换世界观按顺序处理。换世界的两项选择及新旧人物暂停状态同库提交，切角的选择与暂停边界同样原子提交，保存失败保留原选择和暂停状态。已暂停人物的补叙由切角、启动和生活时钟共用恢复，摘要与暂停清除在补叙末尾一起提交，摘要等待期间切换人物或世界观会中止旧补叙。

生活时钟从一次运行的起点绑定主角和世界观。停止时钟、切换主角或世界观会取消旧代模型请求，人物事务在提交前复查信号，窗口消费按人物选择记录。每日剧本与计划事件同一次提交。

领域事件和 Outbox 保存人物命令的执行与关联标识。一个执行可定位多个事件，命令重试保留关联号，未附事件的出站消息仍可按执行查询。出站消费先事务化领取，消费结束后按同一次领取事务化结算。

人物世界读写接口统一验证当前应用窗口及主文档，全量校验发生在领域调用前。通讯录投影（`companion/cast/contacts.ts#getContactsForRole`）通过 `getRoleVisuals` 及配角直读 `getRoleVisualDataUrl`（均对空 `universeId` 归一回退 `'default'`）一并返回关联配角的 `avatarSrc`，缺失时由前端自然降级为首字徽标。礼物柜（`companion/life/gifting.ts` 与 `companion/growth/relationship-keepsake.ts`）支持 `giverName`、`imageUrl`（Role Pack 静态 `visualPath` 解析 + 运行时新礼物非阻塞异步生图）与 `starterReceivedGifts` 幂等播种，可同时展示用户与角色小伙伴赠送的珍藏礼物；顶部页头（`WorldProfileHeader.tsx`）仅在头图内展示轻量「此刻」状态胶囊，不再在前台展开剧透未来槽位的「全天日程」。

朋友圈发布、资产工具与评论接入取消信号。已保存的评论继续保留，回复生成接收取消信号。人物选定的延迟回复连同到期时间写入 Outbox，重启后按原人物、世界观及评论归属恢复，同一条回复只提交一次。Role Pack 磁盘视觉资产寻址（`loader.ts#resolveUniversesRoot`）优先按 `dist-electron/..`、`APP_ROOT`、`app.getAppPath()` 与 `resourcesPath` 定位内置 `universes/`，不受 `ProjectIPC` 切换 `process.cwd()` 影响；通讯录 4 位配角（索隆/娜美/乌索普/山治）头像已统一为晴朗日光满画幅日漫风格，路飞 `manifest.json#firstContact.quote` 统一为「我是要成为海贼王的男人！」。朋友圈自主回复（`moment-reply.ts` + `moments.ts`）显式区分动态作者与评论用户，跳过无意义占位输入（如 `ll`、`...`），且仅在用户明确回复或点名某位配角时才放行该配角以「回复 `@我`」落库，杜绝配角越位截胡或把用户错当成动态作者。Chat 评论工具（`companion_comment_moment`）经 `addProtagonistMomentCommentForRole` 以当前主角本人身份（`actorType='protagonist'`）评论或回复，不冒充用户账号；`companion_read_world` 的可读视图枚举直接派生自 `surface-registry.ts#COMPANION_WORLD_READ_VIEWS`，覆盖全部 9 个人物世界切面（含朋友圈点赞与评论、日记、双边礼物、通讯录、今日轨迹与生活资产）。

朋友圈发布与人物生活资产增改删、换装均在一个本地事务中保存业务事实、领域事件和成功回执；聊天工具创建资产与追加阅读笔记携带 (sessionId, toolCallId) 幂等键，资产配图与朋友圈配图挂载均在本地 Unit of Work 内原子提交并在 SQL 中止时清理已写出的孤立图片文件。命令失去租约后，原处理器进入本地事实事务时会被拒绝。

生活规则接收宿主注入的空闲时间。窗口投递和媒体文件访问通过 Companion 适配器执行，朋友圈工具和工作流共用发布用例。

反思后台任务入队（2026-11-18）等待队列持久化，入队失败释放人物的排队标记并上报错误。任务终态与通知接收确认沿统一 Task Queue 保存和恢复。

人物只读状态查询（2026-11-18）Core Read Model 只读取已初始化数据库中的已提交人物快照，冷启动、缺表或缺人物返回空。生活写入口负责显式初始化，Debug、查询工具和上下文 Provider 不再因读取创建人物状态。

## 已落地能力补充（2026-11-18）

宿主关怀的冷却和熬夜线索从当前人物、当前世界观的已提交事件读取，事务失败可以立即重试，重启保留冷却。并发 tick 在本地事务中复核，关怀会话消息写入失败会使整个关怀回滚。最近 36 小时的熬夜事实已接入日剧本上下文。

朋友圈宿主授权（2026-11-17）：companion_post_moment 的内置同名注册由 Capability 协议适配器接管，Workflow 继续调用原应用逻辑，实际 Tool 执行必须具备当前人物的完整 Manifest 授权。

事务存储故障隔离（2026-11-17）：SQL 提交后的快照导出 / 保存失败会关闭数据库并拒绝后续访问，调用方收到重启恢复提示；已提交失败事实不能进入后一次保存。故障与重启回归见 A01。

图片观察与阅读感想闭环（2026-11-20，`WISH-049`）：`companion_observe_material`（观察/推测分离与失败审计）与 `companion_add_reading_note`（支持 `autoGenerateNote` 复用 `compileCultureReviewRequest` 生成人物口吻感想、失败零落库）已打通闭环，`prompt-coverage-and-review-v2.md` 已冻结。

生活引擎映射一致性与产品视觉一致性收口（2026-11-21）：新增 `life-gating.ts` 统一生命体征节流与关系梯度门控（精疲力竭/低落低社交欲暂缓普通发圈与远行、初识阶段抑制深夜脆弱倾诉、关系里程碑放行）；新增 `life-context-snapshot.ts` 汇聚 15 维活人感因子接入朋友圈润色与日剧本上下文（含天气/星期、关系阶段、用户近期眼色与最近动态避重）；修复冷启动默认 3 天可见并在 `MomentsPanel` 顶部轻量展示关系与可见范围；新增 `companion_change_wardrobe` 聊天换装工具并纳入 Agent Host Manifest 双端权限管控；新增 `visual-overrides.ts` 角色头像/封面安全覆写与重置、`companionChatBackdropEnabled` Chat 氛围壁纸开关、`WorldProfileHeader` 换图入口、`image_generate` 支持 `targetVisualSlot: 'avatar' | 'banner'` 及自主朋友圈配图当前穿着锚点注入。

路飞 Role Pack 去 AI 味精装与专属 Persona Eval（2026-11-21）：全面重写 `universes/default/roles/luffy/` 下 `protected.md`、`voice.md`、`mutable.default.md`、`summary.txt`、`profile.json`、`world.default.json`、`behaviors/*.md`、`scenes/*.md` 与 `LUFFY_ACTIVITIES`，彻底清除开发期元台词与机械工具腔（如“参与人物共创”“最小可逆步骤”“把大目标拆成下一步”），补全 19 岁新世界篇档案与千里阳光号 4 大经典空间（草坪甲板、狮子船头特等席、山治的厨房餐厅、船顶瞭望台）；修复 `companion-behaviors.ts` 日剧本硬编码“工位/咖啡馆”限制；将 `evals/scenarios/b02-protagonist-behavior.ts` 从废弃 `hang` 全面升级为路飞专属人格与反 AI 味 Eval（`B02`—`B07`）。

人物世界 12 切面与 15 维因子统一注册表（2026-11-21）：在 `companion/core/projections/surface-registry.ts` 建立单一事实源 `COMPANION_PROJECTION_SURFACES` 与 `LIFE_FACTOR_CATALOG`，统一登记全部 12 个受生活引擎影响的投影切面（世界 9 面 + Chat 3 面：氛围壁纸、语气与小声蛐蛐 `aside`、主动消息）及其消费因子、门控策略、AI 工具、Prompt Key 与前后端源码落点；经 `companion-facade.ts` 暴露并自动派生至 `asset-registry.ts`（`companion:registry:projection-surfaces`）供 Debug 资产目录可视化，且纳入 `npm run arch:check` 静态门禁。

通用提示词去 AI 味精修与角色垫图生图管线（2026-11-21）：全量重写 10 份通用提示词（`image-generation`、`proactive-greeting`、`spontaneous-impulse`、`inner-thought`、`nightly-reflection`、`host-care`、`gift-reaction`、`vulnerability-reaction`、`culture-review`、`moment-reply`），彻底剥离通用层的硬编码角色名与 AI 抒情套话；新增 `loadRoleReferenceImages` 并在 `llm/image-generation.ts`、`image_generate` 工具与 `automatic-moment-media.ts` 打通角色垫图（Gemini 多模态生图原生携带 `inlineData` 参考图，纯文生图模型平滑降级为文字外观锚点）。

统一多图垫图装配器与路飞三视图设定图（2026-11-21）：新增 `life/image-gen-prep.ts`（`prepareCompanionImageGen`），按 8 类构图场景（`selfie` / `outing` / `food` / `gift` / `hangout` / `scenery` / `mood` / `cover`）动态组装角色多角度设定图（`visual/ref-sheet-<role>.png`）+ 当前穿着衣物图 + 房间场景图（最多 3 张），纯食物/风景/静物自动跳过人物垫图；自动选择 `aspectRatio`（3:4 / 4:3 / 16:9 / 9:16 / 1:1）并注入防多胞胎克隆与防呆板视线提示；画风锚点解耦至 `RoleProfile.appearance.artStyle`（角色未声明时回退平台中性风格）；落地路飞三视图设定图 `roles/luffy/visual/ref-sheet-luffy.png` 并登记 `companion:policy:image-gen-prep`。

## 架构源码审计与深度二审状态（2026-11-20）

首轮 2026-11-17 审计列出的 A01—A18 缺口、2026-11-19 零信任深度二审列出的 B01—B12 断点以及 2026-11-20 架构纯洁度收口（C01—C04）均已全部闭环：朋友圈主角/卡司评论回复与全部 Companion 核心与生活状态表均已纳入单事务备份恢复（`B01`）；可变人格 `setMutable` / `rollbackMutable` 接入命令边界、事务与 `universeId`（`B05`）；读路径剥离无条件 `persist()` 与读接口 LLM 写副作用，日剧本心愿延迟至落库事务吸收（`B06`、`B11`）；`switchUniverse` 保留暂停状态并触发补叙（`B07`）；`deleteInnerThought` 校验 `role_id` 与 `completeCultureResonance` 命令层级修正（`B08`）；双关系阶段系统统一事实源（`B09`）；全部生活与成长领域表 DDL 统一收拢到 `core/persistence/life-schema.ts`（`WeakSet<Database>` 守卫，`B10` / `C02`）；`ipc/companion.ts` 统一经 `application/companion-facade.ts` 调用伙伴领域（`C03`）；高频终态账本与任务表启用有界裁剪（`B12`），并由 `architecture-boundaries.test.ts` 的 9 项静态架构门禁锁死防回流（`C04`）。

## Agent Host 能力接入（2026-11-13）

Companion 首个 Agent Host Domain Definition 已注册，提供 `companion.runtime.read` 查询能力和 `companion.runtime-context` Context Provider。两者通过核心 Runtime Read Model 取得状态，沿用角色作用域和现有权限边界，不复制人物状态或 Prompt 正文。缺失快照返回空，初始化由生活写入口负责。

朋友圈发布新增 `companion.moment.publish` Workflow Capability，与 `companion_post_moment` 工具共用朋友圈发布应用用例。固定 Workflow 与自然语言 Tool 共享角色校验、命令网关、领域事件和 Moment 投影链路。

日记生成新增 `companion.diary.generate` Workflow Capability，复用 `triggerInnerThought` 的生活引擎实现，AI 触发与生活时钟触发共享日记持久化和 Outbox 链路。

生活推进新增 `companion.life.tick` Workflow Capability，复用 `tickActiveRole` 的日剧本、到期事件、投影和 Outbox 链路。

LifeTicker 通过 `runCompanionLifeTickWorkflow` 进入 Agent Host Application，固定调度入口与受控 Workflow 共用同一生活引擎。Agent Host 只保存能力定义和授权结果，人物运行态仍由 Companion Core 与既有存储、事件和投影链路维护。

内容完整性现在由共享 `ContentProvenance` 和领域事件校验器收口。朋友圈、关系、生活资产和通知事件沿既有来源 ID / `sourceEventId` 追踪，日记记录额外保存来源类型、来源 ID 和调用链；模型生成的内容先经过 Application / Domain 校验，再进入事实、事件和 Outbox。

Memory 反思和 Prompt 动态上下文也沿同一来源协议记录。深夜反思写入反馈记忆时保留来源，主会话只接收带作用域和长度证据的动态切片。

Core 独立持有人物运行态和生活持久化。`core/state/runtime-state.ts` 只读写 `companion_runtime_state`，新人物从 Role Pack 初始化；旧状态回填与镜像已删除。日程、事件、动态、关系、情绪和用户互动统一由 `core/persistence/life-repository.ts` 保存，原 life store 与 legacy 转发层已移除。

赠礼、信物、文化完成、日记、深夜反思、自动穿搭、旅行、脆弱心境、主动搭话、宿主关怀与共同决策的本地提交沿 Unit of Work 组织。`commitLifeAction` 在事务后投递会话与窗口 Outbox。文化资产、心愿、感悟和可选动态在同一提交中完成，任何失败一起回滚。

自动生活提醒共用角色级持久预算，读取现有每日提醒上限、勿扰与最短间隔。预算在生成前预留，跨 tick 与重启保留，空结果释放预留。固定生活 Workflow 使用调度传入时间，人物归属从已登记世界解析。

Debug 此刻与位置直接查询 Core 运行态，保留数据库原字段和解析投影，不初始化状态或读取废弃镜像。

主会话角色组装由 Conversation Application Service 作为入口，Companion 负责提供人物资料和生活 Read Model，Runtime 不再直接拥有角色组装业务流程。

## 核心一致性与恢复（2026-11-13）

- `withCompanionUnitOfWork` 将人物世界领域事件和 Outbox 写入置于同一数据库事务，建表初始化不参与业务回滚。
- Outbox 记录带处理租约、重试时间和最大尝试次数。进程在 processing 阶段崩溃后，过期租约可恢复，失败投递按退避时间再次领取。
- 执行账本在读取幂等命令前回收超过租约窗口的 `running` 记录为 `retryable`，允许进程崩溃后的命令恢复重试，不把未完成执行伪装成成功。
- 主会话通知通过 `main-session-message` Outbox 进入 session store，窗口通知与会话落盘分离，二者都能在重启后按幂等键恢复。

## 核心引擎重构已完成收口

人物世界已经收口到模块化单体内的领域核心。当前核心层统一保存人物运行态、领域事件、执行账本、幂等投影回执和通知 Outbox，文化体验、赠礼、信物、主动搭话、脆弱心境、日记、深夜反思、换装、旅行、重排、评论回复、宿主关怀和朋友圈轻提示完成链路已接入核心记录。命令网关统一 active role 校验、执行账本和 retryable 失败状态，窗口通知统一经过 Outbox 投递适配器。人物入口、Debug 世界态和自动配图读取核心运行态。生活领域表只承担登记过的 Read Model 和 Projection 镜像职责。
主要人物世界 IPC 写入入口也通过命令网关进入核心执行账本，避免 Renderer handler 直接调用生活服务形成旁路。
窗口暂不可用时通知保持在 Outbox 中，恢复后由适配器继续投递；每条消息受 `max_attempts` 限制，达到上限后进入终态失败，避免后台无限重试。
Chat Tool 与 IPC 共用人物世界命令网关，生活写入的角色校验、执行状态和失败语义保持一致。
日程事件在生成朋友圈投影前先登记核心领域事件，朋友圈、关系、情绪和关联导航读取同一条投影链。
运行态状态变化采用版本校验，过期生活推进不会覆盖最新人物状态。
生活时钟动作通过命令网关进入执行账本，再调用各领域服务。
生活服务产生的主会话消息通过独立 Outbox 适配器写入，窗口通知和会话留痕分开重试。
命令网关保存幂等键与第一次结果，重复提交直接复用结果。
人物入口、Prompt、Debug 和自动配图共用运行态 Read Model。
人物世界核心引擎施工合同已完成，后续扩展沿命令、事件、投影、执行账本和 Outbox 边界接入。

## 已落地能力：多角色专属头像体系与空间氛围横幅（Companion Avatars & Atmospheric Banners）

- **多角色专属头像（Companion Avatars）**：角色包（Role Pack）在 `manifest.json` 中配置 `avatarVisualPath` 与 `themeColor`，主进程加载器 `loader.ts` 结合 `resolveRoleAssetFilePath` 将角色头像物化或转换为 base64 dataUrl 供前端消费；为路飞（`luffy`）、索隆（`zoro`）、娜美（`nami`）、山治（`sanji`）、乌索普（`usopp`）出厂落地 1:1 高清专属立绘头像，并为小林（`lin`）补齐展厅候选头像。
- **全场景高频触点贯通（Omni-Touchpoint Avatar Integration）**：彻底取代冰冷的 `<Bot />` 机器人图标与单调单字方块：
  1. **Chat 欢迎屏（`ChatWelcome`）**：居中展示主角大尺寸专属头像与人设光晕；
  2. **Chat 消息气泡（`ChatMessageFrame`）**：各角色（含主对话伙伴与被召唤 NPC）回复气泡带专属圆形头像；
  3. **人物世界顶部（`WorldProfileHeader`）**：大尺寸圆角专属头像半浮于封面横幅边缘；
  4. **主侧栏顶栏（`PrimarySidebar`）**：专属头像彰显当前同行伙伴身份；
  5. **朋友圈动态（`MomentsPanel`）**：动态卡片展示作者头像。
- **优雅降级（Graceful Fallbacks）**：统一封装 `CompanionAvatar` 组件，支持图片未配置或加载失败时优雅平滑回退至角色首字艺术字与人设主题色渐变。
- **人物世界生活场景封面（World Profile Cover Banner）**：`WorldProfileHeader` 支持宽幅生活场景背景（如路飞万里阳光号甲板出航 `thousand-sunny-crew-scene-v1.png`），配合顶部半透明暗角渐变与磨砂边缘，形成温馨沉浸的角色个人主页。
- **Chat 会话区弱场景氛围壁纸（Ambient Chat Scene Wallpaper）**：`CompanionSceneBackdrop` 支持弱场景壁纸层（透光度 ~9%、轻度微模糊与暗角），在不干扰气泡对比度与文本可读性的前提下营造伙伴所在场景的陪伴空间感。
- **IPC 同步与单测覆盖**：`companion:get-role-visuals` 通道四处同步；新增 `companion-role-visuals.test.ts` 5 项单测，门禁全绿。

## 已落地能力：日内因果状态机与动态重编排（Intra-day Causality & Dynamic Re-planning）

- **因果驱动日内重编排**：当角色遭遇体力/心境耗竭（`energy <= 25` 或 `mood <= 20`）、突发脆弱（vulnerability）或重大共同抉择（co-decision）时，打破预设日剧本的静态按部就班推进；
- **剩余计划槽位弹性调整**：`replanRemainingSlots` 提取今日尚未开始的 `planned` 事件，通过 Prompt 合同 `replanSlots` 与 `compileReplanSlotsRequest`（或规则兜底）将其调整为休息、骨头肉汤调养、深呼吸放空等疗愈性活动；
- **因果可追溯性**：`updateEventPayload` 向重编排后的事件 payload 写入 `causedBy: { causeType, reason, timestamp }` 元数据，让每个生活变化具备明确的前因后果；
- **多端实时同步**：重排后触发 `companion:slots-replanned` 与 `companion:timeline-updated` 广播，驱动生活时间线与人物世界无缝刷新。单测覆盖见 `life-replan.test.ts`（5 项）。

## 已落地能力：宿主现实作息感知与双向关怀锚点（Host Presence Perception & Real-world Care Anchor）

- **无感宿主作息与专注感知**：`host-presence.ts` 结合系统原生 `powerMonitor.getSystemIdleTime()` 与会话收发事件，精细化识别用户的专注工作时长与空闲状态；
- **长专注疲劳与深夜作息触发**：
  1. 连续专注工作 >= 120 分钟触发疲劳关怀（`fatigue_break`，3 小时冷却保护）；
  2. 深夜（23:30~05:00）仍处于高频活跃工作触发深夜睡眠关怀（`late_night_sleep`，6 小时冷却保护）；
- **伙伴温情关怀直达主会话**：通过 Prompt 合同 `hostCare` 与 `compileHostCareRequest` 签发，以 `assistant` 角色消息直接持久化写入角色主会话（`sessionKind: 'main'`），并广播 `companion:host-care-triggered`；
- **虚实双向锚定闭环（Reality-to-Script Resonance）**：记录用户昨夜加班事实并在状态中打标，次日清晨生成剧本时由 `collectDayScriptLifeContext` 吸收进日剧本 Prompt，使伙伴次日能自然关心“昨晚熬夜很辛苦吧，今天特地给你留了补给”，彻底打破虚拟与现实之间的单向割裂。单测覆盖见 `host-presence.test.ts`（5 项）。

## 已落地能力：世界观主角与卡司边界

默认世界观 manifest 显式区分 `protagonistIds` 与 `castIds`：路飞是当前唯一主角，索隆、娜美、乌索普、山治是朋友角色。朋友角色可以进入名册、关系、召唤和 Debug 资产目录，但不能因此自动成为 `activeRoleId`。背景与当时决策保留在已冻结的 [世界观套装与人物生成施工合同](../requirements/world-and-character-authoring-v1.md)。

## 已落地能力：用户人物体系草稿与世界观切换

运行时 `character-system-builder` Skill 通过 `companion_character_draft` 把世界观、身份、关系、外观、行为和材料保存为用户数据目录中的分区草稿。模型只能整理和提交审阅，不能直接发布 Role Pack、覆盖内置资产或切换世界观。

审阅草稿可由受控工具发布为用户 Universe / Role Pack；发布生成带世界观前缀的内部人物 ID，避免现有按 `roleId` 分桶的生活数据碰撞。切换世界观只允许在已加载且默认主角有效的套装上执行，流式会话期间拒绝，设置写入失败时尽力恢复旧组合。

草稿标识由世界观前缀、时间片和随机后缀组成，快速连续创建不会覆盖待审阅草稿，发布仍只接受当前草稿文件中的 `review` 状态。

手动与 ticker 生活服务在模型生成后再次确认 activeRole，信物、脆弱安慰、宿主关怀、日内重排和旅行推进不会在切角竞态中写入旧人物。

赠礼、信物和脆弱安慰把主会话留痕作为用户可见完成条件，留痕失败时回滚核心记录，不广播完成事件。

主动搭话把主会话消息与主动行为历史视为同一结果，历史写入失败时回滚消息并停止广播。

角色架正式入口读取 `companion:list-universes`，显示当前世界观并通过 `companion:switch-universe` 切换；切换成功后同步更新宿主活跃主角、刷新主角列表并保持跨世界生活资产隔离，重载后保留当前世界观与主角。

## 已落地能力：动态 NPC 评论生成

已发布动态在现有 preferLlm 路径中，按原规则选择评论者，再用公开关系摘要和动态正文生成 2–80 字评论，每条选中评论最多新增一次辅助模型请求。Prompt、固定签发配方及共享的输入 / 输出长度与生成预算策略已注册；不改变同框、选人和用户评论存储，不启动其他角色生活。未启用模型、缺配置、请求失败或输出不合约时保留原短句，不重试。用户手工评论与点赞不经过模型；主角回复和 Chat 评论入口由下一节统一说明，自主配图发布、阅读感想及识图回填仍缺独立产品闭环，详见 [旅程补齐施工合同](../requirements/prompt-coverage-and-review-v2.md)。

## 已落地能力：Chat 朋友圈互动工具

Chat 的内置工具注册链现在包含 `companion_post_moment`、`companion_comment_moment` 和 `companion_create_asset`。评论工具复用正式 `addMomentCommentForRole` 服务：动态归属当前人物、评论长度、用户评论持久化、`moment-reply` 主角回复 Prompt、回复失败回退均沿既有链路执行；工具不接受外部 `roleId`，跨人物动态只能返回友好错误。发布动态与创建家居 / 家具 / 足迹 / 文化资料 / 书架 / 衣物继续复用生活事件和资产白名单，Debug 与人物世界读取同一事实源。

## 已落地能力：会话到生活的因果反哺（Chat to Life Resonance）

- **对话生活心愿识别**：
  - 主对话结束时异步启动 `settleChatResonance`，由受控小模型分析近轮对话；
  - 识别用户推荐的具体文化作品（书/影/音）、美食、地点或行动向往；无明确意向或寻常闲聊时返回 `hasResonance: false`，绝不凭空编造；
  - 自动查重，避免 7 天内重复添加同一实体心愿。
- **文化资产自动播种与状态联通**：
  - 若为文化心愿（书/影/音），自动调用 `createAsset` 在文化角创建 `planned`（待读/待看）或 `queued`（待听）资产，并附带引用用户对话出处的摘要与动机；
  - 用户推荐的书籍直接进入书架想读列表，打通“聊天 → 角色生活物什”真实路径。
- **次日剧本吸收（因果闭环）**：
  - `collectDayScriptLifeContext` 在生成次日剧本时，自动拉取活跃生活心愿作为日程提示词输入，并标记为 `absorbed_in_script`；
  - 角色次日的一日活动与朋友圈自然提及昨天聊到的美食或约定，形成真实可感的活人感。
- **实时反馈与跳转**：
  - 心愿产生时向桌面窗口广播 `companion:life-resonance-created`，桌面端弹出温馨通知横幅，点击一键跳转至人物世界文化角。
- **文化心愿体验闭环与主动反馈（Culture Progression & Review Loop）**：
  - 角色将用户推荐的书籍/影视/音乐记录为文化资产并被日剧本吸收（`absorbed_in_script`）后，在体验时间达到（或由后台动态生活时钟唤醒）时，自动触发 `completeCultureResonance`；
  - 受控模型以第一人称人设口吻生成专属评语（`reviewText`），文化资产状态推进为 `finished`，评语沉淀为第一人称感悟笔记追加进 `readingNotes`；
  - 同步生成下次对话的话头引子（`chatOpener`）与可选朋友圈文案（`shouldPostMoment`）；
  - 主对话装配管线在 `formatConversationImpulseForPrompt` 中注入 `【重要回访心愿反馈】`，角色在后续对话或打招呼中会主动向用户倾诉体验感悟；
  - 心愿反馈在主会话中带出后立即自动标记为已投递（`markResonanceFeedbackDelivered`），避免重复纠缠；
  - 心愿完成时广播 `companion:resonance-completed`，桌面端弹出通知横幅，点击支持一键直达文化角。

## 已落地能力：突发生活意图与主动找聊（Spontaneous Impulse & Outreach）

- **即兴生活表达冲动**：
  - 角色不再仅仅是被动等待提问或发朋友圈后的单一问候；当处于特定生活状态、生命体征高涨（`socialNeed >= 70` 或 `energy >= 80`）或正在进行特别的活动时，生命调度器（`ticker.ts`）自动触发突发找聊意向评估；
  - 具有严格的防打扰与频次约束：每日上限 2 次、触发间隔至少 3 小时，且严格遵守夜间勿扰时段（安静时间段不打扰）；
- **第一人称生活化即兴搭话**：
  - 由受控模型配方 `compileSpontaneousImpulseRequest`（或规则保底）生成生动的第一人称即兴话头，话题自然围绕当前活动（`activity`）、身体状况（`vitals`）、探险所见（`adventure`）或日常随想（`casual`）；
  - 路飞会热情直接地喊“喂！我刚在甲板上发现了一只超大的海鸥，你要不要来看看！”或者碎碎念山治的烤肉与大海上的风浪；
- **主会话直接落盘与桌面即时呈现**：
  - 角色主动发起的消息直接写入该角色的专属主会话（`sessionKind: 'main'`），并广播 `companion:spontaneous-impulse`；
  - 桌面端 Toast 提醒点击可一键切换至该会话并聚焦输入框；若用户当前正处于该聊天页面，新消息无感平滑推入，让用户真切体验到“伙伴忽然发来了一条消息”的真人伙伴陪伴感。

## 已落地能力：私密内心独白与日记（Inner Thoughts & Private Journal Stream）

- **私密内心世界与情感沉淀**：
  - 角色活人感不仅有公开展览的朋友圈和面对面的即时聊天，更有属于个人独处时的私密内心独白与随笔（存储于 `companion_inner_thoughts` 表）；
  - 独立于朋友圈和会话，在夜间（20:00-02:00）、清晨（05:00-09:00）或独处看海放空时，生活时钟（`ticker.ts`）结合生活状态自主触发，经 6 小时冷却与每日上限 2 次门控；
  - 由受控模型配方 `compileInnerThoughtRequest`（或规则保底）生成坦诚细腻的第一人称记录，包含标题、正文、心情、天气、地点和动作等生动元数据。
- **出厂温度播种（Starter Journal）**：
  - 为路飞预先播种 3 篇极具角色特色与情感羁绊的 starter 日记（关于香克斯借给他的草帽、空岛敲响黄金钟的夜晚、昨晚和你在甲板上聊起海贼王），保证首次打开即具备充沛生命感与共同回忆。
- **人物世界独立分区与羁绊回引**：
  - 人物世界（`WorldHub`）新增 `journal` 分区，统一显示为「日记」，具体人物世界观只出现在日记内容中；
  - 面板支持实时接收新日记广播和删除；日记由角色生活与反思引擎自主生成，用户不直接创建日记；
  - 列表使用封面、标题和摘要，详情展开完整正文，日期、地点和心情收纳在日记本内容中；每篇日记保留「与TA聊聊这篇日记」动作，点击将日记契机自然带入主聊天会话。

## 已落地能力：深夜反思与心灵领悟（Nightly Reflection & Heartfelt Epiphany）

- **深夜静谧沉淀与第一人称独白**：
  - 在夜深人静时段（22:00～04:00），角色回顾白天的生活事件、近期与用户的对话沟通，由生活调度器（`ticker.ts`）自主触发，经 20 小时冷却（每日上限 1 篇）门控；
  - 由受控模型配方 `compileNightlyReflectionRequest` 生成深情私密的深夜反思，落盘至 `companion_inner_thoughts` 并标记 `thought_type: 'nightly_reflection'` 与自动星标收藏；
  - 角色提炼出一句直击心灵的羁绊感悟（`epiphany`），展示在日记高光卡片中；
  - 感悟同步写入长期记忆库的 `feedback` 分桶（“我们之间”），使角色的情感认知因与用户的真实相处而持久留存；
  - 日记面板不额外展示反思分类标签，情绪由正文语气与低干扰心情图标表达，详情保留「与TA聊聊这篇日记」入口。

## 已落地能力：高光回忆重温（Nostalgic Reminiscence in Main Chat）

- **主动触景生情与老友回忆**：
  - 长期记忆（`memories` 中带有 `[深夜感悟]` 或默契记录）、专属信物（`keepsakes`）与深夜反思日记不再是沉睡底层的死数据；
  - 主会话提示词装配管线（`orchestrator.ts`）在对话前夕调用高光回忆引擎（`pickNostalgicReminiscence`），经 4 小时冷却保护，挑选一条历史沉淀回忆；
  - 注入 `formatConversationImpulseForPrompt` 作为【高光回忆羁绊】生活切片话头，引导角色在闲聊开场或合适契机自然带出“对了，想起之前你说的……”或“前几天夜里我想起……”，展现老友般的长久陪伴感。

## 已落地能力：衣柜与穿搭自主演化（Autonomous Contextual Dressing）

- **生活情境与晨起自主换装**：
  - 角色穿搭状态不仅支持用户在衣柜面板手动选择，在生活推进调度（Life Ticker）中结合日程活动（日剧本 theme/slots）、当日时段（清晨 06:00~10:00 起床 routine）以及当前衣柜资产，挑选适宜的套装或单品；
  - 冷启或初始无穿着状态时，角色自主穿戴好整齐的日常套装（例如路飞穿上经典的《草帽冒险日常装》），消除未穿着空白；
  - 严格调用既有 `changeWardrobe` 原子换装核心方法，保证槽位校验、穿搭版本递增以及受控图片同步继承；
  - 健全的门控防线：每日频次上限（2 次）、冷却时间（4 小时）以及用户手动换装保护（近 2 小时用户手动选择绝不覆盖）；
  - 换装成功后广播 `companion:timeline-updated` 与 `companion:wardrobe-changed`，前端人物世界衣柜画廊即时刷新，主会话提示词（`formatLifeAssetsSliceForPrompt`）自然体现 `- 当前穿着：...`。

## 已落地能力：羁绊深度跃迁与专属信物馈赠（Relationship Progression & Keepsake Gifts）

- **专属信物承载与同伴誓约**：
  - 角色活人感与亲密度超越简单的积分或进度条，而是体现在关键人生与相处里程碑时刻由角色主动赠予用户的专属实体信物（存储于 `companion_keepsakes` 表）；
  - 信物携带专属背景设定（`lore`）、获赠契机（`giftReason`）与角色赠礼寄语（`giftMessage`）；
  - 赠礼时，角色第一人称真情实感的赠礼发言直接推入角色主会话（`sessionKind: 'main'`）作为 `assistant` 消息，同时向全窗口广播 `companion:keepsake-gifted` 桌面提示；
  - 触发并记录关系里程碑 `keepsake_gifted`（`tryRecordMilestone`），建立不可替代的同伴誓约。
- **出厂信物播种与共同心愿回响**：
  - 出厂自动为路飞播种第一件羁绊信物——「生命卡的一角」（“这是从我自己的生命卡上撕下来的一小片！不管相隔多远，它都会慢慢指向我这里。收下它吧，因为我们可是同伴啊！”），让新用户进入系统即可感受到深厚信赖；
  - 当完成用户推荐的文化心愿（`completeCultureResonance`）时，自动触发馈赠第二件信物「梅利号的小羊金色铃铛」（“遇到困难晃一晃它，我们大家就都在你身边！”），形成“心愿实现 -> 专属信物馈赠”的情感闭环；
  - 储备第三件初心信物「风车村的麦穗编织绳」，并在预设信物全部获得后支持受控小模型定制生成后续进阶纪念随身符。
- **人物世界「信物」独立生活面**：
  - 人物世界（`WorldHub`）新增 `keepsakes`（信物）分区（`WorldKeepsakesPanel`）；
  - 信物采用列表与详情两层阅读。封面显示名称、获赠日期和简述，点击进入详情阅读背景、赠言与获赠缘由，返回入口使用 Foundation ActionButton。
  - 底部提供「触摸信物·与TA聊聊」快捷动作，一键带入主会话开启关于信物的深情交流。

## 已落地能力：共同决策引擎（内部因果能力）

共同决策不再作为人物世界或 Playground 的独立产品模块展示。现存 `co-decision.ts` 与相关数据仍作为生活因果链的内部能力，供已有的次日日剧本吸收逻辑读取，不新增用户可见入口。日记与专属信物继续作为独立的人物世界生活面保留。

## 已落地能力：心境波动与突发小情绪（Mood Swings & Vulnerability Moments）

- **角色多面真实情感自白（Vulnerability Moments）**：
  - 角色不再只是永远 100% 元气的口号机器，在航海风暴过后、夜深独处或遇到挫折迷茫时，会流露出脆弱自白与真实心事；
  - 心境分类覆盖 `melancholy`（忧郁）、`exhausted`（疲惫）、`anxious`（焦虑）、`nostalgic`（怀旧思念）、`doubt`（自我怀疑）；
  - 出厂为路飞自动播种极具情感共鸣的深夜思念草帽与艾斯自白（Starter Vulnerability）；
  - 配套多套人设模板库（草帽誓言、雨夜疲惫、风暴后脱力、前路迷茫等），支持 Life Ticker 动态调度与时钟扫描；
- **严格的主动节奏与冷却机制**：
  - 同一时刻最多 1 个未安抚的 active 脆弱心境，避免无休止的负面情绪宣泄；
  - 具备 12 小时冷却时间限制，默认结合深夜时段（22:00–03:00）或严重精力透支时触发；
- **温柔抚慰与第一人称回暖反馈**：
  - 交互卡片（`VulnerabilityCard`）提供心境情绪胶囊、引语自白卡、快捷安抚预设句（「一直都在这里呢」「好好睡一觉吧」等）与自定义深情留言输入；
  - 用户给予安慰后，由受控 Prompt 配方 `compileVulnerabilityReactionRequest`（或规则保底）生成第一人称真诚释怀与力量重燃的回暖反馈；
  - 抚慰反馈即刻写入角色主会话（`sessionKind: 'main'`）作为 `assistant` 消息，促使主聊天上下文直接接续此段温情互动；
  - 自动记录关系成长里程碑（`vulnerability_comforted`），全窗口广播 `companion:vulnerability-comforted`；
- **人物世界无缝接入与 Playground 隔离候选**：
  - 整合至人物世界手账日志面（`WorldJournalPanel`），在顶部突显当前伙伴的脆弱心境与求抚慰状态，抚慰后展现感谢暖流卡；
  - 同步落地 `VulnerabilityExperienceCandidate` 展厅候选与离线 fixtures，在 Playground 隔离验收路飞深夜思念、风暴后疲惫、抚慰完成态、林雨夜疲惫及空态，不依赖 Electron IPC。

## 已落地能力：专属物品赠送与羁绊好感（Companion Gifting & Bond Progression）

- **双向互赠情感连接（Gifting & Heartfelt Exchange）**：
  - 同伴关系不仅包含角色主动赠予用户信物（`relationship-keepsake`），用户更能在日常相伴中主动向伙伴挑选、定制并馈赠心意礼物；
  - 独立持久化于 SQLite `companion_received_gifts` 表，完整保存礼物名称、分类、用户留言、角色回声与赠送时间；
  - 提供涵盖美食（特制带骨烤肉、山治风特制便当）、收藏（泛黄神秘海图）、实用（星光探险罗盘、随身急救草药包）与情感（手织温暖围巾、阳光号海景明信片）的多样礼物库，具备鲜明的角色偏好标记（如带骨大肉与神秘海图为路飞专属最爱）；
- **第一人称鲜活回声与即刻主会话留痕**：
  - 用户赠礼时可选择快捷祝福或输入自定义心里话寄语；
  - 角色依据礼物偏好、人设口吻与用户留言，由受控 Prompt 配方 `compileGiftReactionRequest`（或高质量人设规则保底）生成充满活人感的第一人称即时致谢与喜悦回响（路飞收到大肉狂喜两眼放光迫不及待开动并大声宣告同伴情谊）；
  - 角色致谢即刻写入主会话（`sessionKind: 'main'`）作为 `assistant` 消息留痕，促成主聊天上下文的顺畅接续；
- **生命体征恢复与关系里程碑**：
  - 礼物直接联动角色生命体征数值增益（饱腹度/心情/体力恢复提升），并通过 `companion:timeline-updated` 实时推移世界状态；
  - 自动记录关系成长里程碑 `gift_received`，向全窗口广播 `companion:gift-received` 事件；
- **生活面双模呈现与 Playground 展厅样张**：
  - 人物世界信物面（`WorldKeepsakesPanel`）升级为双模视图：一键切换【伙伴信物】与【心意手账】，卡片完整展示曾经送出的礼物明细、寄语与角色当时的开箱回响，支持一键「与TA聊聊这份礼物」；
  - 弹出式心意赠礼窗口（`GiftGivingModal`）提供礼物网格、体征恢复说明、寄语快捷选择器与开箱回声卡；
  - 同步落地 `GiftingExperienceCandidate` 离线候选样张，在 Playground 隔离验收货架选择态、心意手账流、开箱回响与空手账态，完全零主进程 IPC 依赖。

## 已落地能力：朋友圈评论回复与人物/NPC 自主决策

- **微信式评论区回复交互**：
  - 用户不仅能给朋友圈动态发表顶级评论，还可以点击任意评论行（包括在场 NPC 评论、主角回复或其他用户评论）直接进入针对性回复；
  - 对齐微信自然交互，不设多余的独立「回复」按钮；点击评论条目自动打开并聚焦输入框，占位符自动切换为 `回复 @某某：`，支持退格或点击评论图标重置为动态直评；
  - 评论展示格式支持 `张三 回复 @李四：内容`，数据模型支持 `parentInteractionId` 与 `replyToActorName`，并在读取与合并时保留清晰的对话线索。
- **人物/NPC 自主决定是否回复与延迟时长（非写死）**：
  - 用户评论落库后立即向前端响应，并在后台启动自主回复决策评估；
  - 辅助模型接收当前动态、在场卡司名册、最新评论内容及被回复者信息，由人物性格与忙闲自主决定：
    1. 是否回复（`shouldReply`: true/false，如纯标点或无意义内容可不回复）；
    2. 由谁来回复（主角回复或在场 NPC 如索隆、山治等插话回应）；
    3. 延迟多长时间回复（`delaySeconds`: 5 到 60 秒，急性子秒回，思考或慢热人物多隔数十秒，拒绝写死固定时间）；
  - 延迟到达后自动持久化为 `actorType=protagonist` 或 `actorType=cast` 的独立互动，并通过 `companion:moment-updated` 事件广播，前端朋友圈面板无感增量刷新；
  - 主应用在非朋友圈视图下弹出轻量回复提示，支持点击一键跳转至朋友圈；
  - PrimarySidebar 底栏「人物世界」入口与 WorldHub「朋友圈」分区 TabStrip 实时展示未读角标计数，进入朋友圈后自动清零。

## 已落地能力：主角回复用户评论

用户评论先以 `actorType=user` 独立保存；已有辅助模型配置且通过身份校验后，`moment-reply` 配方以主角公开简介、动态正文和评论为输入生成短回复。回复以 `actorType=protagonist`、主角名称和 `parentInteractionId` 单独落库，展示不会冒充“我”；模型缺失、失败或输出不合约时保留用户评论，不回滚用户输入，也不自动重试。旧数据库由生活存储在首次读取时补齐作者类型、作者名和父评论列。

## 已落地能力：个性化主动问候

既有启用、静音、勿扰、每日限次、近期动态、窗口和回执门闸不变；允许投递时，辅助模型可用则由 `proactive-greeting` 根据已发布动态生成短问候，失败回退原确定性提醒。模型不能改变投递决定、收件人、频率或回执状态；没有新动态或门闸拒绝时不调用模型。

## 已落地能力：人物视觉锚点进入显式生图

生图工具在绑定人物的会话中读取 Role Profile 的 `appearance` 字段，只注入外观、发型、眼睛、体态、服装风格和特征；职业、经历、当前位置等不会被带入视觉锚点。Role Pack 可以额外关联 `visualReferencePath` 作为人工审阅用的项目内参考图，但该文件不自动进入模型提示词，也不改变图片权限、保存位置或一次调用约束。没有人物上下文时保持用户明确描述的原路径。

## 已落地能力：主动问候限次与呈现回执

既有 ticker 问候保留默认关闭、静音、勿扰与近期动态门闸；以真实运行主角和当地日期同步预留名额并落盘后，才向显式登记且可见的主窗口发送。无窗口只记未发出，不消费名额；预留后发送失败、回执超时或重启都不自动重发。不同人物独立，重复检查按人物 / 日期 / 原因聚合，不每次新增一行。

回执绑定 attempt、接收窗口、主 frame 和一次性 nonce；辅助窗口、导航后的旧凭据、伪造与重复回执被拒绝。Toast 仅在真实可见 DOM 提交后报告呈现，隐藏、卸载或 Playground 静态预览不报告；呈现不证明已读。索引保留最近 7 天 / 20000 条元数据，正文与 nonce 不落盘；查询与发送相互独立。策略从 PROACTIVE_DELIVERY_POLICY 直接进入统一生产资产目录，带来源、版本与指纹。

生活推进及实际发布保存独立 Span、真实 roleId、parentId、sourceEventId 与 momentId；发布失败保留失败结果，不用时间邻近补关联。不增加主动聊天生成、系统通知或自动重试。必测：无窗口 / 并发 / 多窗口 / 错 frame / 导航 / 超时 / 磁盘失败 / 重启，以及来源同 ID 与正文排除。

## 已落地能力：伙伴 Debug 只读证据

Debug 的诊断选角独立于活跃主角，专用读取只消费已初始化数据库和登记的 Role Pack，不调用会播种、建表或修复角色设置的生活 getter。历史按人物、日期、游标有界读取，当前世界采用生产 codec；显式事件 / 资产关联只在同人物目标存在时提供跳转。文本资产与人物 JSON 工厂登记人物 / 用途元数据，目录归属不作为当次注入证明。界面能力与验收边界统一见 [Agent 运行时模块卡](./agent-runtime.md)。

## 已落地能力：人物体系共创开发技能

仓库 `.agents/skills/character-system-builder/SKILL.md` 提供人物全体系写作规程，覆盖身份、故事、表达、关系、专业协作、生活世界、媒体、记忆成长及四类后台行为。用户决定重要设定与材料采纳，技能维护已确认 / 待决策 / 待材料等状态，再按真实 loader 和语义编译器映射 Role Pack；未支持行为明确列为框架缺口。

共创记录通过决策、材料与反馈编号关联，恢复时沿用已确认结论；首个人物反馈区分人物专属选择与可复用写作方法，持续修订技能。此技能面向开发 Agent，不是运行时人物 Skill、群聊或热更新功能；本次不修改任何人物资产。详见 [施工快照](../requirements/character-system-builder-skill-v1.md)。

## 已落地能力：人物设计方法与连续性承接

人物共创新增通用设计方法：世界位置、稳定身份、欲望与需要、恐惧与核心矛盾、触发式行为规则、双向关系、日常生活、首次冷启和成长证据。既有角色显式区分 `canon`、`current` 与 `interaction` 三条连续性，避免把原有经历、当前状态和用户共同经历混成一份背景。

人物草稿支持戏剧驱动力、决策规则、连续性、首次冷启与证据分区；审阅发布时会保留首次冷启场景和连续性材料。Role Pack 的 Debug 目录登记这些来源，首次冷启使用人物自己的自我介绍与名言，普通功能 Prompt 仍按平台约束 → 功能协议 → 人物适配 → 运行时资料 → 输出协议装配。通用方法与边界见已冻结的 [施工合同](../requirements/character-design-method-v1.md) 和 [人物设计参考](../../.agents/skills/character-system-builder/references/character-design-method.md)。

## 已落地能力：材料依据、图片观察与阅读感想闭环

人物阅读笔记在 `bookshelf` 资产的 `readingNotes` 中支持结构化 `grounding`（`observation` 可直接核对的材料观察与 `inference` 人物推断分离）以及 `confirmation`（记录 `user` 或 `companion` 确认主体与确认时间）。旧笔记保持兼容可读；新的人物自主阅读笔记必须提供 `source` 和 `grounding.observation`，不得仅凭书名或无来源闲聊写回。

`companion_observe_material` 只读取当前会话已有的图片附件，通过注册配方生成 `observation / inference / uncertainties` 候选，不自动写入人物资产；开始、成功、失败与缺图尝试写入有界表 `companion_material_observation_attempts`（不保存图片二进制），供 Debug 成长证据追溯。成长反思只消费已确认写回的阅读笔记。背景见已冻结的 [人物材料依据与阅读感想闭环施工合同](../requirements/companion-material-grounding-v1.md)。

## 已落地能力：首个人物体系扩展与四层 Prompt 适配

人物扩展仅提供 Role Pack（`manifest.json`、`protected.md`、`mutable.default.md`、`voice.md`、`summary.txt`、可选 `profile.json` / `world.default.json`、`scenes/*.md`、`timeline/*` 与 `behaviors/*.md`），主对话、日程、朋友圈、补叙、评论、主动问候、生图、记忆提炼、反思、压缩、召唤、子代理、Skill 与工具协作统一由 `composeFeaturePrompt` 按「平台约束 → 功能协议 → 人物适配 → 运行时资料 → 输出协议」四层顺序组合。新增人物无需修改功能实现中的人物分支，且人物适配层无法覆盖平台安全约束或输出校验协议。背景见已冻结的 [Prompt 分层组合合同](../requirements/prompt-layered-composition-v1.md) 与 [首个人物体系扩展契约](../requirements/character-system-extension-v1.md)。

首次冷启的展示资格按人物独立持久化，只在第一次空白关系入口领取；后续新聊天不重复播放宣言，切换到另一个人物仍可独立领取。

人物经历库已增加世界观篇章 / 事件索引和人物视角资产，当前包含“艾尼路篇章”高层结构化样本，以及路飞、索隆、娜美、乌索普、山治的不同记忆视角。人物 Skill 规定本地经历缺失且用户主动提及时可调用 `web_search` / `url_fetch`；结果标为 `external_candidate`，只用于当前回答或待确认提案，未经用户确认不写入人物记忆。

经历库同时维护主要篇章导航：东海、阿拉巴斯坦、空岛、水之都、恐怖三桅帆船、顶上战争、鱼人岛、德雷斯罗萨、万国、和之国和最终篇。导航只保存篇章级主题与检索入口，具体事件由搜索补证后再形成候选提案。

人物目录按主线关系分层：草帽团十人进入核心层；薇薇、香克斯、艾斯、萨博、卡普、罗、汉库克、雷利、艾尼路、黑胡子等进入相关人物层；更远的篇章人物先进入索引层。详细度由关系层级决定，未建立 Role Pack 的人物不会伪装成当前可召唤角色。

Chat 工具入口复核：普通 Chat 注册全部内置工具；人物体系 Skill 激活时额外保留世界观切换、朋友圈发布 / 评论和人物生活资产创建工具，避免 Skill 过滤器把人物共创所需的真实能力隐藏掉。

## 已落地能力：主对话生活事实切片与生命体征动态演化

- 主对话装配（`orchestrator.ts#loadRoleAssembleInput`）除原有书架摘要外，新增当前生活事实薄切片（`lifeAssetsSlice`）：将当前穿搭（衣柜 `wear-state` 槽位引用的衣物名）、文化角进行中的阅读 / 观影 / 听歌进度与笔记（`readingStatus: 'reading'`, `watchStatus: 'watching'`, `listeningStatus: in ['listening', 'revisiting']`），以及当前进行中的旅行（`status: 'active'` 的最新站点）压缩为有界切片并注入主对话，解决角色不知道自己穿什么、在看什么或正在哪段航线的问题。
- 角色生命体征（`world.mood`, `world.energy`, `world.socialNeed`）接入动态演化引擎（`world-vitals.ts`）：
  - 5 分钟心跳推进并发布生活事件时，以 `world.updatedAt` 为水位线，按事件活动内容结算生命体征（午睡小憩恢复精力、大宴会大烤肉涨心情并消耗精力、普通日常微耗精力并累加社交渴望），并向基准值自然回归，避免数值崩塌或长期死值。
  - 用户与主角主会话完成一轮交互后，触发 `settleVitalsAfterChat` 释放社交渴望（`socialNeed` 回落至健康区间并微升心情），且不改变结算水位线，实现「有人陪聊后得到满足」的自然呼吸感。

## 已落地能力：跨天因果日剧本、交谈冲动与主动问候入会话

- **跨天因果日剧本生成**：
  - 日剧本规划（`script-generator.ts#generateDayScriptViaLlm`）在提示词（`buildLlmPrompt`）中接入 `lifeContext`（近期生活与现实连续性线索）：包含前一日已发布生活事件、当前未完结的旅行路线与最新站点、当前生命体征（心情/精力/社交欲望），以及近 24 小时内用户在主会话中留下的聊天话题与诉求（`listRecentUserMessagesForRole`），使每日生活安排具备承上启下的因果连续性。
- **主对话交谈冲动（Conversation Impulse）**：
  - 主对话装配管线（`orchestrator.ts#loadRoleAssembleInput`）基于近期生活事件、旅行见闻、未决话题与高社交渴望，有界萃取一条角色自身的「交谈冲动」（`conversationImpulse`，插槽 31）；
  - 当本轮对话属于用户随口问候或闲聊开场时，提示词引导角色在回应之余自然引出自身当下的生活见闻或未决思考，打破「用户不问角色就不提生活」的纯被动问答模式；而在用户有明确严肃任务或指令时保持克制，不强行转移话题。
- **主动问候落地真实会话**：
  - 问候确认有可见窗口且已保存人物当天的发送预留后，才取得角色主会话，以发送尝试 ID 去重写入问候，并在投递载荷中携带 `sessionId`；
  - 文化体验完成和自动获赠信物的通知也纳入同一角色的静音、勿扰、最短间隔和每日上限。提醒受限时，体验与信物记录仍照常保存，用户主动请求赠礼按原方式反馈。
  - 前端主动问候 Toast 气泡绑定点击事件，用户点击 Toast 即可一键平滑跳转至对应角色的主会话并自动载入上下文，使主动问候真正成为一次可延续的对话起点，消除「气泡看完即消失」的割裂感。

## 已落地能力：今日生活轨迹、生活面双向连通与消息流生活卡片

- **今日生活轨迹服务与组件（Today Timeline）**：
  - 新增 `timeline.ts#getTodayTimelineForRole` 与 IPC 通道 `companion:get-today-timeline`，以角色今日日剧本（主题、全天时段）、已发布/计划事件与朋友圈动态为依据，计算各时段状态（`past` 已完成 / `current` 进行中 / `upcoming` 未开始）与当前进行中索引；
  - `WorldTodayTimeline` 基础组件接入人物世界头栏（`WorldProfileHeader`），常态展示今日主题与当前进行中活动（带呼吸光点），展开可查阅全天日程分布、心情与地点，让用户清晰感受伙伴在另一时空的时间流动；
  - **生活时钟事件实时驱动（Timeline Dynamic Clock Trigger）**：`ticker.ts` 定时调度由固定 5 分钟轮询升级为计划事件动态对齐：若当前活跃角色接下来有 planned 计划事件（如午餐或动态节点），下一次 tick 唤醒延迟自动对齐至事件 scheduledAt 时刻（带 500ms slack 容差），消除高达 5 分钟的感知滞后；推进事件落盘或定时 tick 完成后，主进程向渲染窗口广播 `companion:timeline-updated`，前端 `WorldTodayTimeline` 监听事件并结合每分钟心跳自动刷新当前时段状态（past/current/upcoming）与高亮索引。
- **生活面与主会话双向连通（和TA聊聊）**：
  - 朋友圈（`MomentsPanel`）、文化角（`WorldCultureGallery`）和旅行足迹（`WorldTravelGallery`）卡片与详情页全面接入「和TA聊聊」快捷动作；
  - 点击后平滑返回主对话输入框，并根据对应生活切片自动预填上下文引导话题（如：`关于动态「...」：`、`关于作品《...》：`、`关于旅行「...」：`）并聚焦输入框，使生活面内容天然成为对话切入点。
- **对话消息流自主生活卡片（Inline Life Activity Card）**：
  - `ToolCallbackList` 针对模型自主调用的伙伴生活工具（`companion_post_moment` 动态发布、`companion_create_asset` 生活物什与文化创作）接入行内生活卡片，完成时展示带图标的通知横幅并提供「去朋友圈查看」/「去人物世界查看」一键跳转，消解纯机械式 JSON 回显。

## 已落地能力：伙伴行为请求自动绑定来源

主对话和四种后台行为通过 `prompts/registered-request.ts` 的固定配方生成模型请求，服务不再手填来源 key。角色文件、成长覆盖、行为增量与可选语气回退依赖随实际编译自动推导；新增角色仍复用 Role Pack 与行为协议，新增行为需同步配方、注册定义和边界测试。Debug 生产详情只读，动态正文以模板 / 插槽及真实调用区分展示。

## 已落地能力：伙伴 Prompt 正文与人物来源统一收口

四个后台行为的生产正文和输出协议集中在 `prompts/companion-behaviors.ts`，服务只负责读取事实、调用模型、校验和回退；Debug 模板由同一构造器生成。角色通过 `protected.md`、可选 profile / world / voice 和 `behaviors/<行为>.md` 塑造身份与行为增量，不复制通用任务协议；运行时成长覆盖单独标源。结构化人物来源复用 `identity/source-assets.ts` 的 canonical key；召唤场景按实际文件或派生默认追踪，不推进对方生活世界。

必测：四种协议与既有解析器 / 回退一致、人物增量不能改变模块排列、缺失可选文件不虚构来源、新增 Role Pack 文本未登记时门禁失败。行为合同已按实际输入和回退修正；Prompt 指令不等于解析器能证明全部语义。

## 已落地能力：整点时间选择回流

伙伴设置的勿扰开始 / 结束改用 Foundation `TimeSelect`，显示 24 小时制整点选项（00:00–23:00）。控件只负责选择小时并保留键盘 / 禁用态；同起止表示关闭、跨午夜解释和真实保存仍由业务层负责，正式与 Playground 共用同一控件。

## 已落地能力：伙伴补充说明候选入口收口

伙伴设置已移除“相处补充说明”入口及其独立业务能力；该能力与记忆重复，正式和 Playground 都不再保存、备份或注入提示词。

## 已落地能力：正式布局遗漏校正

人物世界正式入口与 Playground 的展示规则已对齐：WorldHub 默认不为关闭的朋友圈评论保留隐藏输入槽，衣柜、文化角、家居和足迹不暴露手工新增、编辑、删除或生图入口。正式页保留真实读取、图片查看、换装和失败恢复；资产维护能力继续由底层 IPC 与独立维护入口承载。

衣柜画廊的读取错误标题、桌面连接缺失和加载失败提示使用「衣柜」，不沿用旧的「物什」名称；共享旧物什入口保持自身语义，内部组件和资产 key 不改。

设置与 Playground 共用的 SettingsLayout 固定滚动条占位，长短分区切换不再改变居中内容的绝对左边界。正式 1096×480 窗口复现外观与记忆相差 5px，校正后均为 258px；页头、保存队列和角色架契约不变。

人物世界六面的读取失败复用 Foundation ErrorState，外边距读取 world 布局参数，错误说明使用同一字体与行高，恢复操作位于提示内。通讯录不再把重试工具栏与错误文字拆开；刷新失败仍保留已读取资料，写入错误和维护草稿不改。此项是用户指出的正式回流遗漏修正，不扩展 IPC、数据或生活事实，也不修改基础错误组件默认值。

## 已落地能力：设置页头与间距统一

正式设置与 Playground 九区使用同源业务页头文案、SettingsPageHeader 和 settings 布局参数，标题 / 说明左对齐，首块间距 16px；控件与卡片继续读取既有基础 token。外观、伙伴、数据、关于和 Skills 嵌入时关闭独立页头；记忆嵌入时由设置壳提供标题与页面滚动，独立调用保留原布局。角色架维持独立结构，保存队列、离页检查和各分区真实 IPC 不变。「仅供预览」、状态样张与主题夹具只留在 Playground，正式不依赖实验目录。

## 已落地能力：设置返回导航

正式设置与 Playground 样张复用 SettingsLayout 的基础返回按钮，侧栏不再重复显示「设置」标题。正式返回保留未保存检查与原页面恢复；样张的宽屏侧栏和窄屏顶部返回均切到 Chat 样张，不退出实验区、不读写正式设置。

## 已落地能力：人物世界六面正式采用

- 正式 WorldHub 读取当前伙伴真实资料，采用共享分类、布局与形态；实验状态切换、头像和场景样张仍仅属于 Playground，不自动写入伙伴资料。
- 朋友圈支持真实多图预览、点赞评论及失败重试；切角清空旧草稿、图片与在途展示，迟到结果不能回写新伙伴。图片 hover 仅保留蒙版，无生活动态尾注。
- 衣柜同行展示正在穿着、全部、套装与衣物分类。单件 / 整套换上同步校验角色、槽位和版本，重载保留完整穿搭；过期换装及配图绑定拒绝覆盖新记录。正式人物世界只保留浏览与换装，增改删和生图由独立维护入口沿真实服务执行。
- 文化角分书籍、影视、音乐、摄影；作者 / 创作者与状态分层，多条笔记拥有稳定 ID，列表摘要从详情同一正文派生。家居按住所总览、空间与有故事 / 意义 / 习惯依据的物件展示，失效归属进入未归置，不把场景图当库存。
- 通讯录分人物、关系与多条共同经历，只读同角色已发布事件和有效旅行 / 动态关联；不显示开聊或忙闲，不读取召唤会话冒充共同经历。足迹只记已出发旅行，不收日常地点流水账；详情返回恢复焦点与位置。
- 新结构化字段由共享 world-records 校验，用户与内部发放入口共同校验引用；保存失败保留草稿，跨角色请求拒绝。事件关联整体替换与事件投影清理使用 SAVEPOINT，失败保留原记录。
- 真实图片只接受角色资产 / 动态和图片 ID，经受控文件校验读取，不依赖当前项目、不接受 Renderer 路径；备份恢复重新映射摘要，重启可读取新目录媒体，重复导入不覆盖既存内容。

生产路径：WorldHub → MomentsPanel / AssetsPanel / WorldDetailsPanel / WorldContactsPanel → companion IPC → 生活存储与关系服务。深浅窄宽、异步隔离、维护失败、真实 SQLite、Electron 重载及新目录媒体恢复均有测试。主进程独立类型门禁已纳入 `npm run typecheck` / `npm run build`，伙伴运行时改动与根类型检查、主进程检查一起验证。

## 六面施工验证记录（历史）

以下是本轮分项施工时的验证记录，其“施工中 / 待收口”描述不再代表当前能力；当前事实以上节为准。

桌面连接不可用时，文化角 / 家居 / 足迹结束加载并显示可重试错误；朋友圈明确提示连接缺失，不把未读取的资料显示成真实空动态。恢复连接后沿原读取链重试，仍校验当前角色。4 项新增正式入口 UI 先复现失败再验证恢复成功，连同既有归属 / 读取失败共 7 项通过；无新增数据、IPC 或样张回退。

人物世界资产图片按活跃角色的持久化资产引用读取与定位，不依赖当前打开项目，不接受 Renderer 路径；异步完成后复核角色、资产存在性及图片引用未变化。安全读取保留真实路径 / 符号链接、8MB 上限、长度、PNG 与摘要检查。真实 Electron 备份恢复到新目录并重启后，朋友圈、摄影列表及详情均解码图片，旧摘要拒绝。六面专项 UI 144 项、真实桌面 onboarding 23 项与全量 Unit 1324 项通过；最终提交依赖归属与整体门禁尚未收口，不将过程证据视为整体 adopted。

正式通讯录解析关联动态时同时复核整批响应与每条动态的角色归属；跨角色或缺失目标不展示链接。关联详情复用朋友圈 MomentImageGrid，通过既有受控图片 IPC 读取、解码与预览，不采纳样张 URL，不增加召唤或维护动作。4 项深浅窄宽正式关联回归验证跨角色拒绝、原图解码与返回焦点；该证据属于六面施工过程，不代表整体 adopted。旧版地点 / 开聊测试已按合同迁移，64 项选定正式 UI 通过；真实 Electron 六面入口及文化 / 家居 / 旅行持久化、迟到通知新增拒绝和四类资产切角重载共 5 项通过，完整门禁仍在收口。

生活资产内部写入约束（2026-10-08，施工中）：addAsset 对新结构化字段、家居 / 套装引用和穿搭入口复用正式校验，合法旧长正文不截断；无效显式 grant 不落库、不破坏事件发布，数据库失败仍上抛，发放幂等只接受同角色既存资产。42 项定向 Unit 通过。文化 / 家居 / 足迹读取在批次完成后再次确认活跃角色，并逐条过滤动态与资产归属；2 项正式 UI 验证跨角色混入与迟到切角通知，拒绝旧批次后可重试。

旧回归迁移证据（2026-10-08）：四类生活资产的新增 / 编辑 / 删除在旧请求成功、失败或仍在途时均不覆盖新角色草稿；文化 / 家居 / 足迹切角清空旧内容，迟到读取不恢复旧资料。使用真实字段结构和已确认浏览入口后，连同候选身份与基础引用共 41 项 UI 通过。完整 UI 首轮尚有范围外工作区边框断言失败，不能将定向通过称为全量通过。

朋友圈展示接线施工态（2026-10-08）：正式 WorldHub 显式采用已确认的精简装饰，保留图片 hover 蒙版，移除放大镜和生活动态尾注；Debug 生活切片入口不变。读取失败提供友好提示与重试，读取完成复核活跃角色与全部动态归属；角色切换立即清除动态、评论草稿、图片预览与待处理状态，迟到赞评结果不回写新角色。发送异常保留评论草稿，现有真实赞评链继续使用。4 项正式 UI 回归通过，包含角色切换中迟到评论、异常草稿、读取失败恢复和归属拒绝；媒体真实来源与完整六面 / 备份验收仍待收口，不标记整体 adopted。

衣柜展示接线施工态（2026-10-08）：WorldHub 显式采用共享 wardrobe-gallery，只显示衣柜分类；当前穿搭仅读 wear-state，不从动态猜测。真实衣物 / 套装和受控图片均按角色投影，单件与整套换上走 changeWardrobe，分类、套装选择与真实增改删走共用表单；保存失败保留草稿。正式与候选的选定图标组合共用本地 Phosphor 素材与许可证，正式不读样张 URL。4 项深浅窄宽换装 / 重载、17 项候选与读取隔离 / 删除、维护失败及生图入口回归通过；截图复查修正 fieldset 的最小内容宽度，几何断言包含屏幕边界。完整六面与备份 / Electron 验收仍未完成。

衣柜换装接口施工态（2026-10-08）：changeWardrobe 已同步四处，以 wardrobe / wear-state 和版本保存完整穿搭；同步验证角色、槽位分类和引用，拒绝过期并发，整套不遗留上一套外套。套装改槽位提升版本并使旧图失效，生成图片绑定前重读真实资产版本，迟到结果清理且不覆盖新穿搭。真实数据库重载及工具图片链 16 项定向测试通过，六面整体不标记 adopted。

通讯录展示接线施工态（2026-10-08）：正式入口和 Playground 共用 WorldContactsGallery，独立展示人物介绍、关系与多条共同经历，移除正式世界面的召唤入口但保留底层服务。关联仅读取同角色真实旅行 / 动态，失效目标不显示操作，返回恢复原链接或人物卡焦点与位置；两条经历关联同一目标也按经历 ID 区分。8 项候选 / 正式深浅窄宽 UI 检查及重复目标返回回归通过，整体六面仍在施工，不标记最终 adopted。

文化维护接线施工态（2026-10-08）：正式表单按书籍、影视、音乐、摄影提供真实字段。书籍支持状态、数字页数与多条稳定 ID 笔记，保留已有时间 / 页码 / 章节，可增改删；旧单笔记显式转入数组，不补造原日期。影视 / 音乐维护列表详情同源感想，旧摘要 / 作者转换为对应正文 / 创作者字段，保存清除旧回退字段以允许真正清空。失败保留草稿与重试已通过 UI 检查，尚待编辑 / 删除全链与整体门禁。

通讯录数据接线施工态（2026-10-08）：新增只读 getContacts，按当前角色返回浅层人物、独立关系和已发布共同在场事件投影。共同经历复用 event_links 与原事件正文 / 动态，不取召唤会话；重复在场目标按人物去重，旅行引用必须属于同角色，重载后稳定 ID 保持。IPC 读取完成复核当前人物，错误只返回友好提示。真实数据库测试已验证多经历、角色隔离、计划事件排除及引用。

足迹回流施工态（2026-10-08）：正式入口与 Playground 共用 WorldTravelGallery。正式只读取本角色有效 recordType=trip 的已出发旅行，旅行中优先，不将常去地点或生活动态投影为旅行；详情保留旅途经历、受控媒体和真实维护入口，返回恢复列表焦点 / 滚动。旅行表单支持状态、起止日期、故事及多条稳定 ID 经历，进行中解除结束日期；8 项候选 / 正式深浅窄宽 UI 回归通过。新增 / 更新失败流程与备份、关联路由及整体六面门禁仍需继续。

家居维护施工态（2026-10-08）：正式家居可新增住所、空间与物件，空间 / 物件归属下拉只接收当前角色的真实资产；编辑复用同一表单。空间草稿保留 recordType，物件表单维护来历、展示开关、理由及多条依据；保存失败保留草稿，服务仍校验角色和引用。5 项正式家居 UI 回归通过，包含失败重试和空间物件创建；全部六面仍在施工，不能据此宣称整体完成。

家居引用写入施工态（2026-10-08）：用户资产 create / update 对新增或修改的 residenceId / spaceId 检查同角色、引用存在及住所 / 房间类型，校验与 SQL 写入间无异步间隙；失败拒绝整次改动。可取消物件归属，存量失效引用允许修订正文并按未归置读取；内部 grant / 播种和完整维护 UI 仍待整体收口。

家居回流施工态（2026-10-08）：正式 WorldHomeContent 显式进入共享 WorldHomeGallery，以真实资产 ID 和角色归属投影住所、空间和物件；不从场景图推断库存。物件仅在 displayInHome、展示理由和非空依据同时成立时显示；空间引用失效归入未归置。固定比例媒体使用 WorldRecordImage，详情保留真实维护操作。结构化维护表单与服务层空间引用校验尚未收口，不标记整体 adopted。

六面回流施工进展（2026-10-08）：正式文化角已接共享 WorldCultureGallery，按书籍 / 影视 / 音乐 / 摄影浏览，读取真实 readingNotes，单笔记兼容源不补造日期；影视和音乐列表摘要与详情同源。WorldRecordImage 通过受控 assetId / imageId 接口读取与定位，不访问本地路径，也不读取样张 URL；支持失败重试、固定尺寸与预览。正式身份壳限定采用已确认的分类、形态与间距，其他产品默认不变。六面整体尚未完成，文档和资产生命周期待最终门禁收口。

六面回流施工态（2026-10-08）：正式资产 create / update 已复用 `src/shared/world-records.ts` 的结构化字段校验，支持多条完整读书笔记、穿搭槽位、空间展示依据与旅行停留记录；无效字段 / 日期 / 进度拒绝整次保存。六面 UI 和跨实体引用服务仍在施工，不能视为已采用候选；当前合同见 `world-six-surfaces-production-rollout-v1.md`。

通讯录头像样张（2026-10-08）：阿遥与许叔使用实际生成的同风格人像，列表 / 详情共享图片来源；无头像和加载失败保留稳定姓名占位。头像仅属于 Playground，不写入正式角色资料。

通讯录 P0 候选（2026-10-08）：人物网格展示头像占位、姓名、关系与简介，整卡进入介绍 / 关系 / 多条共同经历详情；旅行引用直接读取足迹样张，返回恢复人物详情或原卡焦点 / 列表位置。覆盖长姓名、无经历、头像失败和空列表，无开聊、忙闲、增改删与生产 IPC；正式 CastPanel 召唤行为不变。朋友圈关联路由及生产 Schema / Agent 写入尚未回流。

形态最终确认（2026-10-07）：Playground 控件、图标按钮、分类标签与独立输入统一 10px，共同引用 medium 基础值；替代较早 14px 候选。原生图标按钮样张也已接入语义 class，卡片与弹层不变，正式默认不自动回流。

形态规范更新（2026-10-07）：控件与独立输入统一 14px，共用 `--radius-interactive` 来源；替代下文较早的 6px / 10px 候选值。卡片、弹层与胶囊不变，正式默认仍不自动回流。

Playground 分类标签边界（2026-10-07）：基础 TabStrip 的 surface 外框常驻 1px 语义边框，选中底色保留，圆角引用控件规范；hover、focus 与切换尺寸稳定，正式默认和 underline 内容标签不变。

## 已落地能力：固定形态候选（2026-10-07）

设计语言「形态与动效」展示 CSS 唯一来源的语义圆角：控件 6px、输入 10px、卡片 16px、弹层 22px、胶囊全圆角。Playground 作用域让共享文字按钮 / 图标按钮、独立输入、故事外壳 / 卡片样张及对话框引用相同别名；圆角滑块仅调局部实验，不修改规范。正式默认与其他未审计的局部控件不自动改变，后续候选优先引用语义别名。

## 已落地能力：输入边界候选（2026-10-07）

Playground 独立输入、表单名称 / 错误字段、搜索、实验参数及布局数字样张显式引用 TextField 的 outlined 外观：1px 细边框、共享 `--radius-md`，错误与 focus 不改变尺寸；命令面板内嵌输入使用 embedded，不叠加内框。未传 appearance 的正式调用保持现有行为，生产引用扫描与回流尚未验收。侧栏底部重复「产品入口」已移除，上方分类导航和顶部返回保留。

## 已落地能力：共享间距候选（2026-10-07）

基础布局样张同时展示文字、图片、图文组合、模块、边界与对齐，标题加粗、独立样张有细边框。三种密度来自共享定义；页面边距、内容宽度、区块间距、卡片内边距均可通过滑块和数值输入调节，手动值显示自定义，重置恢复标准。参数只作用于本页，空值失焦恢复、越界失焦限幅，窄容器自动重排。例外定义与模块 hover 占位检查保留；只跟随 Playground 页面滚动，不改变产品详情的滚动规则。

透明度基础样张：只保留外层可调表面，文字节点无独立底色，避免两层透明色叠加；正式主题不变。

Playground 产品体验显式使用 `content-layout.ts` 的场景密度：Chat 消息 / 输入区、设置页面 / 共享卡片与内容组、人物世界衣柜 / 朋友圈 / 通讯录及文化角 / 家居详情、工作区侧聊 / 终端内容。设计语言只展示紧凑 / 标准 / 宽松的通用规则，产品场景映射留在产品体验，两者读取同一间距阶梯。正式调用未注入候选变量时保留既有默认值；导航命中区、媒体网格和代码画布保持独立尺寸契约，不宣称所有内部控件间距已统一。

人物世界详情返回复核（2026-10-07）：文化角四类与家居详情已复用 Foundation ActionButton 并在内容区左侧。足迹候选将返回移出限宽正文，沿内容区左边缘放置；正式页面不改，图片预览关闭仍走 ImageViewer。

足迹空态候选（2026-10-07）：显式使用 Foundation EmptyState 的无按钮居中选项，将原 44px 操作预留等分到文字上下；框体尺寸和其他调用默认布局不变，正式足迹未改。

足迹旅行 P0（2026-10-07）：Playground 独立旅行候选替换旧地点样张，一段旅行一条，详情含故事与停留经历；覆盖进行中、无图、生成中、失败、长文及空态，图片复用 ImageViewer，并使用隔离生成的古镇运河封面。正式足迹仍保持现有实现，旅行存储与事件投影尚未回流；见足迹旅行施工合同。

人物世界身份区由 WorldProfileHeader 共享呈现；正式 App 传入当前角色名称 / 简介，Playground 传入隔离 persona。姓名首字仅作头像占位，空简介不填编造人设；返回沿用 Foundation IconButton。不新增头像上传或角色存储。

## 一句话

同宇宙多主角架构下，**唯一活跃主角**接管聊天、生活世界、朋友圈与衣柜；文案资产化，组装器只拼装。

## 边界

**做**：Role Pack / 单活跃门控 / MUTABLE 版本与自动反思 / LifeEngine（暂停·剧本·tick）/ Catch-up≤7×24h / Moments·Assets 截面 / 名册浅注入 / 冷启动在场 / 召唤子会话与忙闲婉拒。  
反思服务会读取当前人物已保存的书架阅读笔记薄信号，只作为反思输入，不自动创建书籍、补写阅读事实或直接改写成长状态；用户或人物可通过 `companion_add_reading_note` 在明确书架条目和来源范围后保存笔记，记录者与页码 / 章节进入 `readingNotes`，人物记录还必须提供 `grounding.observation`，可选 `grounding.inference` 将材料观察和人物推断分开保存，存储层最多读取六条记录。`companion_observe_material` 只读取当前会话已有图片，返回观察 / 推断 / 不确定性候选，不自动写入人物世界；旧笔记缺少 grounding 时只兼容读取，不补造观察内容。关系变化另有 `companion_relationship_events` 历史表，情绪事件按来源事件幂等记录，重复生活投影不会重复污染状态摘要；当前快照仍由 `companion_relationship_state` 提供。
每条新笔记还保存 `confirmation.by / at`，表示用户或人物作为本次写回确认主体；图片观察尝试另存 started / succeeded / failed 的有界记录，Debug 只展示状态和原因，不展示图片二进制。
自主配图施工已接入自动路径：仅当策略值为 `generated` 时，生活 ticker 才调用统一生图配置，生成结果写入应用管理媒体表并绑定人物 / 事件 / 动态；每日默认最多生成一张，预算按本地日历日计算并在跨日后重置，缺配置、超出预算、生成失败或绑定失败均保留文字动态并记录终态尝试原因。相同人物 / 事件已有 `started`、`skipped`、`failed` 或 `stored` 尝试时不再重复调用，成功图片直接复用 ID；默认策略仍为关闭。
**不做**：会话中途换角；非活跃后台养成；多宇宙并行；自动生成朋友圈内容（视觉资产生图已接入，但不自动替动态生成内容）。自动发布的执行账本现在将未选中事件记为 `not-selected`，不借用获选事件的限流原因。人物行为 Skill 的发现、激活和权限治理属于能力扩展边界，不由 Role Pack 静默切换。

## 已落地能力：语义 Prompt 编译与人物行为扩展

主对话由 `electron/main/prompts/compiler.ts` 按平台规则、人物定义、人物成长、行为定义、情境上下文和输出契约编译。Moment 润色、日程剧本、生活补叙和人格反思通过同一行为编译入口共享人物基线，各自保留事实输入、解析校验、回退和副作用。Role Pack 可增加 `behaviors/<behavior>.md` 行为增量；增量只能影响指定行为的表达与选择，不能覆盖稳定身份、平台规则或输出校验。后续扩展团队成员时只需新增 Role Pack 资产和明确的行为入口，不复制完整主 Prompt。

扩展人物的写作流程可以封装为 Skill：先确定稳定身份 / 档案 / 默认世界，再分别写 voice 与已有四种 `behaviors/` 增量；当前世界状态和用户偏好由运行时注入。新增人物使用 loader 已支持的文件形状并通过 Role Pack 防漏检查；新增行为则同步 typed key、纯正文构造器、注册 `definitions`、真实调用、解析 / 回退及行为 Eval。Skill 只组织写作与验证步骤，不获得覆盖稳定身份、绕过权限或直接改生产资产的特殊权限。

## 短 Why

只有 Prompt 换皮是工具；有暂停的生活世界与派生截面，才是「同一个人」的伙伴感。

## 主入口

| 类型 | 位置 |
|------|------|
| UI · 生活面 | 侧栏「人物世界」（`WorldHub`：朋友圈 / 衣柜 / 文化角 / 家居 / 通讯录 / 足迹）；角色架归设置 |
| UI · 工具面 | 设置「伙伴与相处」：回答方式、生活提醒、主动问候、角色架；旧 MUTABLE / 反思表单不再保留为设置入口 |
| IPC | `companion:*`（list / switch / moments / toggle-moment-like / add-moment-comment / assets / roster / catchup-status(+presence) / start-summon / reflection…） |
| Prompt | `prompts/compiler.ts` + `orchestrator.loadRoleAssembleInput`（主对话与后台行为统一语义编译） |
| 资产 | `electron/main/companion/universes/default/` |
| 契约 | `docs/requirements/companion-*.md`；前端方案 [frontend-companion-surfaces.md](../requirements/frontend-companion-surfaces.md) |

### 前端 View 映射

| View | 组件 | 说明 |
|------|------|------|
| `chat` | App + CompanionSceneBackdrop | 对话；弱场景随地点 |
| `world` | WorldHub | 人物世界口袋（内页 tab） |
| `moments` | MomentsPanel（经 WorldHub） | 朋友圈卡片时间线 |
| `assets` | AssetsPanel | 衣柜（P1 加厚主视觉） |
| `cast` | CastPanel | 通讯录 / 召唤（≠换活跃） |
| `settings` | SettingsPanel + CompanionSettingsContent | 相处偏好 / 提醒 / 角色架；与 Playground 共用业务组合，数据隔离 |

## 依赖

- **依赖**：settings-store、SQLite、streaming-gate、LLM（反思 / 日后剧本生成）、task-queue  
- **被依赖**：runtime 聊天组装、Eval C01 / B01–B07、设置页、CastPanel

## 不变量

- 同时仅一个 `activeRoleId`  
- 流式进行中 `requestSwitch` → `SESSION_ACTIVE`  
- 非活跃不 tick、不生成剧本/事件  
- 名册只注入 summary/关系短句，不注入他人全文 protected  
- 召唤不改 active、不推进对方生活世界  
- 朋友圈/衣柜为事件与资产的派生截面，非第二真相库  

## 必读文件

- `electron/main/companion/orchestrator.ts`
- `electron/main/companion/life/engine.ts`
- `electron/main/companion/cast/roster.ts`
- `electron/main/companion/growth/reflection-service.ts`
- `electron/main/prompts/compiler.ts`
- `electron/main/agent/runtime.ts`（组装 + 召回 + 反思调度）
- `docs/requirements/companion-tech-spec.md`

## 必测点

- 换角门控、Catch-up 7 日边界、名册无他人 protected、资产按 role 隔离  
- 住所 / 常去地点初始化并发幂等、事务失败回滚、已有资产优先、删空后重载不复活；正式列表刷新失败保留旧内容，跨主角响应不混合
- 召唤不改 active；反思门闸 / 召唤跳过  
- Eval：`evals/scenarios/c01-companion.ts`；语气基线 `b01-persona-tone.ts`；主角行为 `b02-protagonist-behavior.ts`（真实模型判断需 key）

## 已落地能力

- 正式朋友圈真实媒体读取（2026-10-08）：动态返回同角色已发布事件的图片关联 ID；单图和显式多图投影保持去重、顺序与九张上限。主进程只解析本角色资产 / 工具消息中的摘要引用，复用 PNG 内容与路径校验，拒绝跨角色、未关联和计划事件；读取结束再次核对关联及活跃角色。页面固定网格、近可见区域加载、失败重试和 Foundation 多图预览不改变占位，不渲染隔离 media URL。5 项真实数据库 / 文件测试与 8 项正式页面深浅窄宽回归通过。媒体恢复重新编码后，新增事件 / 动态图片字段与关联同步新摘要；重复导入识别已恢复关联、不覆盖现有原始记录。同像素不同编码仅在关联说明一致时合并，说明冲突整笔回滚；45 项媒体 / 备份定向检查通过。完整桌面验收仍在施工。

- 六面结构化记录的备份恢复（2026-10-08）：生活资产 payload 保留多条完整笔记、稳定 ID / 页码 / 时间、套装槽位和配图版本、住所 / 空间 / 物件归属与展示依据、旅行起止日期和经历；备份媒体按摘要唯一保存，套装和当前穿搭可共享同一图片，逐引用元信息校验不放宽。恢复图片使用新受控路径，数据库重开后字段和角色归属保留，重复导入不覆盖现有记录或复制媒体。单资产 payload 上限 600 万字符，容纳 200 条合法正文及 JSON 转义；整份导入仍限 25 MB，超限在任何业务写入前拒绝。真实 IPC / SQLite / 文件往返与恶意媒体检查共 37 项通过；不代表六面整体已完成。

- Playground 布局基线（2026-10-07）：设计语言布局样张与足迹 / 文化角 / 家居候选共享 `content-layout.ts` 的边距和左对齐限宽定义；足迹媒体通过 ActionButton 显式零内边距接口消除类覆盖冲突。正式世界页面未回流。

- 衣柜 Playground 默认展示用户选定组合：上装、鞋子使用原 Lucide，套装、下装、外套使用 Phosphor；保留原图标 / Phosphor / IconPark 对照。静态素材以固定 14px 单色遮罩继承文字色，切换不重置分类或穿搭。来源版本与 MIT / Apache-2.0 许可证随素材保存，未安装外部 runtime，也未替换正式图标。

- 衣柜 Playground 分类和当前穿搭槽位采用“鞋子”文案，底层 `shoes` 分类值不变；外部服装图标仍在选型，尚未引入新库。

- Playground 衣柜分类与家居空间标签统一采用文化角的 14px Lucide 图标及 Foundation TabStrip；保留衣柜分隔符，无选中下划线，hover / 选中不改变占位。仅候选使用，正式页面不变。

- 家居 Playground 候选使用 WorldHomeGallery 与统一状态控制：总览仅鸟瞰，示例空间展示场景与有依据选出的物件，名称进入只读详情，图片使用 Foundation 预览；长文内部滚动、返回恢复焦点与位置。九张真实生成图片仅为隔离设计样张，展示决定使用显式理由与 fixture 依据，不设物品白名单或数量配额；真实 Schema、Agent 决策写入、运行时生图和正式回流尚未交付。

- 书籍 Playground 列表与详情将阅读状态徽标紧随作者右侧，空间不足自然换行；笔记仍独立展示，正式页面不变。

- Playground 朋友圈复用 MomentsPanel 与统一 PlaygroundStateSwitcher，提供综合、纯文字、单图、两图、三图、九宫格、长正文、多条评论、空朋友圈九种隔离样张；图片 hover 仅保留蒙版，不显示放大镜，去掉底部“最近的生活动态”。切换重置本地赞评草稿，不写真实动态或调用生产 IPC；已确认的六面空态与刷新入口已回流正式人物世界，正式刷新仍沿各生活面的真实读取链执行。

- Playground 影视观后感与音乐听感在列表和详情共用正文：列表两行截显 `detail`，详情展示完整同一内容；只有摘要时两处共同使用 `summary`，没有感受时隐藏。书籍、摄影与正式默认分支未改。

- 衣柜 Playground 候选取消添加、编辑与删除入口，保留分类、预览和换上；单行“正在穿着 | 全部 / 套装 / 上装 / 下装 / 外套 / 鞋履”复用 Foundation 标签，默认当前穿搭与库存分类互斥展示，换上成功返回当前穿搭、失败留在库存。套装独立引用三套组合，不计入 9 件单件库存，换上一次替换所有槽位，未指定外套清除旧外套，失败不发布部分穿搭。当前穿着采用居中全身图、下方衣物信息，无重复标题或右侧“当前这一套”，主图上限 240 × 320px。小林日常、通勤、运动三套隔离初始组合与 9 件库存均有真实生成样张；其他角色不复用小林全身图。换装后旧图退出展示，恢复已知组合可复用；保留无图、生成中 / 失败状态。正式衣柜维护入口、Role Pack 播种、Agent 资产动作和真实穿搭生图尚未按新合同实施。
- 文化角影视 / 音乐 / 摄影候选完成分类特有信息层级：影视和音乐详情为小海报 / 方封面与资料并排，状态用共享徽标，感受区与资料分开，无摘要时隐藏；剧集进度只展示已有数据，无播放控件。摄影以作品图为主，保留横竖比例，详情图片高度上限 320px，地点 / 描绘日期弱化，创作说明内部滚动，不重复显示“作品”徽标。精简信息与长文样张只用于 Playground，不改变正式文化页或数据存储。

- 衣柜与记忆的 Playground 状态样张共用 `PlaygroundStateSwitcher`，基础故事筛选同样复用该入口；选中呈现只来自 `state-switchers.css`，不使用业务 `ActionButton` 内联颜色或设置选项样式覆盖。正式衣柜和记忆业务操作不受影响。

- 人物世界 Playground 六面导航与 Foundation 标签样张统一使用 `TabStrip` 的 surface 呈现，选中靠底色而非下划线；hover 不改几何、键盘焦点和方向键行为保留。正式导航仍保持既有呈现，候选通过显式 preview 配置隔离。

- 衣柜新增 Playground-only 图片优先候选：当前穿搭按上装 / 下装 / 外套 / 鞋履展示，库存按分类筛选，卡片只展示图片、名称及固定尺寸换上操作；局部换装保留其他槽位，失败保留原穿搭。完整 / 部分 / 空衣柜 / 换上失败使用隔离夹具，服饰图采用真实生成样张；包、相机、雨伞归入家居样张。字段、枚举、默认值和写入责任见 `wardrobe-clothing-system-v1.md` 施工合同；正式换装及数据库链路尚未回流，不视为已落地生产能力。

- 角色架正式与候选共用 CharacterShelfContent，两列角色卡 / 窄屏单列、当前主角固定标记和 Foundation 按钮统一；正式 CharacterShelfPanel 提供真实角色列表与 requestSwitch，流式拒绝仍来自主进程。读取失败可刷新，切换失败保留当前角色，在途禁止重复切角，离页后不显示迟到结果。候选仅更新共享 persona，不读写生产 IPC。正式点击切角、侧栏身份和重载保留已有独立 Electron 证据。

- 角色架入口由 App 统一管理：侧栏头像和通讯录快捷操作进入 SettingsPanel 的伙伴与相处页，不再通过人物世界隐藏 shelf 分区渲染；快捷入口记录来源视图，关闭设置后返回原聊天或通讯录，切角仍由 CharacterShelfPanel 和主进程门控负责。

- ChatMessageFrame 共享正式与候选的用户 / 助手排列、头像、身份行和气泡；正文、工具及操作由原业务注入。正式按会话 roleId 映射主角 / 召唤伙伴名称，未知角色显示「伙伴」，合法时间来自消息记录，未知时间省略。候选固定时间只经显式 previewTimeLabel 注入；hover 不改变消息尺寸，长名称和正文可换行。


- Chat 输入卡片由 ChatComposer 共享，内部使用 Foundation TextField / IconButton；正式 App 保留附件读取、图片粘贴、文件引用、中文输入法、发送和停止回调。输入高度 64–120px、长模型名截断、发送与停止共用 28px 操作槽；候选只保留选中文件名和内存消息，不调用生产 API。审批呈现由 ChatApprovalControl 共享，写入回调仍由 App 持有；消息外框已共享，整项 Chat 仍待组合验收。

- Chat 欢迎区由 ChatWelcome 共享呈现，正式 App 使用 buildColdStartCopy 的当前角色文案及原有 sendMessage / 人物世界导航，候选仅传 persona 与内存场景回调。普通欢迎态在输入区上方的消息区域内垂直居中，不额外撑出滚动范围。三个动作复用 Foundation ActionButton，长名称 / 简介换行，hover 不改尺寸；不将输入区、消息流或整项 Chat 体验一并宣称完成。

- 通讯录产品体验样张复用正式 CastPanel，不再维护独立姓名行；previewData 显式提供隔离名册与忙闲，摘要在内存查看、刷新恢复样张，开聊禁用且处理器二次阻断。预览不读取名册、不订阅真实切角、不创建会话；正式 roster / availability / summon 链路保留。共享呈现不等于通讯录最终视觉验收完成。

- 正式与 Playground 共用的动态、近期穿着空态和书架说明只展示用户状态，不显示 tick / Catch-up、引用或派生等内部实现术语；未生成动态不承诺具体出现时间。

- 人物世界六面导航与身份头部由 WorldHub / WorldProfileHeader 统一复用 Foundation TabStrip / IconButton，正式与 Playground 使用同一份标签定义（含足迹 MapPin）和同一身份呈现。正式传入当前角色真实名称 / 简介，候选传入隔离 persona；支持方向键、Home / End、单一 Tab 焦点、窄屏标签内滚动，返回按钮固定 28px。六面数据和入口已完成正式采用验收；候选仍只使用隔离 persona 和 fixture。

- 伙伴相处说明等普通设置沿用串行自动保存；有待保存内容时重载和退出会留页提示，失败仍保留修改并可重试。同字段保存中继续编辑不会被旧请求清掉，新值落盘后才允许离开。

- 新增生活资产必须提交页面已展示角色的 roleId；companion:create-asset 在主进程校验与当前活跃角色一致，缺失 / 无效 / 过期角色拒绝，不自动改写归属。受理后以固定 roleId 写入，编辑 / 删除继续核对既有资产归属。真实 Electron 延迟切角广播覆盖四页过期表单拒绝、当前角色成功新增与重载、跨角色编辑删除拒绝；不依赖 Renderer 自觉清草稿保护数据库。

- 衣柜、文化角、家居和足迹的新增 / 编辑 / 删除按写入代次隔离：角色变化后释放旧界面锁，旧响应不能清新草稿、显示旧错误或解开新写入的锁。已发出的后端操作不因此取消；此处隔离 Renderer 回调，不改变资产归属和数据库提交契约。

- 文化角、家居、足迹共用的 WorldDetailsPanel 订阅正式角色变化，立即清除旧主角的展示与未提交草稿，再读取新角色；旧请求不覆盖新内容，预览不订阅生产事件。真实 Electron 从四个资产页面（含衣柜）验收 requestSwitch / 广播 / 当前角色存储链，切换来回与重载后各角色资产保持隔离；此证据不代替跨角色在途写入竞争验证。

- 衣柜读取按请求序号发布最新结果，并校验 active、assets、moments 的角色身份；切角立即清除旧列表、穿着和草稿，迟到响应不能覆盖新主角。普通刷新失败保留已加载内容并提示重试；角色不一致清空混合结果。重试复用原刷新按钮尺寸，深浅宽窄与受控迟到响应回归已覆盖；不改变资产写入和存储契约。

- 生产初始化不再生成服务内置的衣物、书籍、歌单、电影与摄影记录；当前角色未定义这些初始资产时展示真实空态。Role Pack 世界默认、用户创建和已发布事件资产不受影响；Playground 样张仍隔离。此次不批量删除旧数据库中的历史记录，不把已有记录当成角色设定已确认的证据。

- 伙伴设置的回答方式和提醒数字输入均组合 Foundation ActionButton / TextField；正式与 Playground 使用同一 CompanionSettingsContent，不再在业务组合中复制原生按钮 / 数字输入。勿扰时段与次数在隔离内存中编辑，不访问真实设置。绑定门禁检查真实 JSX 符号，正式入口覆盖四主题宽窄、键盘选中与 hover 尺寸。

- 生活剧本、朋友圈润色、Catch-up 摘要与显式反思入口用共享连接认证判断，允许已配置的本机兼容无 Key 辅助模型；仍保留原有 preferLlm、数据校验和失败回退，不更改主动调用时机、反思门闸或角色隔离。协议可连接不代表任意本地型号能正确生成结构化生活内容。

- 朋友圈正式页与 Playground 共用卡片样式，hover 只改变颜色，不再通过 translateY 移动整张卡片；评论槽在展开前后保持相同尺寸与位置。衣柜删除失败保留确认、原条目与重试入口，测试按真实无障碍按钮名称及脱敏错误提示验收。
- 正式人物世界的朋友圈、衣柜、文化角、家居和足迹图片统一复用 Foundation `ImageViewer`；衣柜真实 `payload.image` 通过 `companion.readAssetImage` 读取，生活面图片保留原有重试 / 定位链路，Playground 静态样张不进入生产。Chat 附件、生图结果、Markdown 图片和工作区图片也复用同一预览器，预览层使用 Portal、Esc / 背景关闭、缩放拖动与固定尺寸工具栏。
- 人物世界正式入口提供六个生活面：朋友圈、衣柜、文化角、家居、通讯录、足迹。朋友圈、衣柜和通讯录读取现有 companion IPC；正式通讯录列表会先读取既有 `check-cast-availability` 展示方便 / 忙碌，开聊仍走 `startSummon` 二次判定。文化角、家居和足迹复用按主角隔离的 `companion_assets`，其中家居与常去地点仅在 Role Pack 提供真实 `world.default` 时幂等播种；小林当前没有该资产，正式家居 / 常去保持空态。没有 `world.default.json` 时，核心运行态、Catch-up 和 Prompt 切片的居所 / 当前位置回退为「未设定」，不再写入城西小公寓、日常住处或家。生活动态地点作为足迹的近期补充，不把 Playground fixture 当作生产数据源。衣柜、书架和文化角不再从服务硬编码默认值生成作品、穿着或阅读经历；无 Role Pack 定义时为空。
- 家居与足迹的正式页、Playground 使用同一 `WorldLivingContent` 纯展示组件；家居保留住所结构和生活物件，足迹分开常去、显式想去记录与实际动态，不用资产初始化时间伪造访问日期，同地点不同动态保留各自正文和日期。正式刷新失败保留内容并可重试，响应主角不一致则清空并提示重试。
- 新住所 / 地点的初始化标记与资产在同一 SQLite 事务内写入 `companion_asset_seeds`；仅真实 Role Pack 提供默认数据时初始化，不覆盖已有记录，删除后重载不补种。文化角 / 衣柜 / 书架沿用既有初始化语义，不外推该删除保证。
- 文化角通过 `WorldCultureContent` 同源展示四类文化卡片、书架阅读内容和关联读书笔记；`detail` 与 `note` 同时存在时均保留，重名作品按资产 ID 区分，未知类型保留为文化记录，空数据不生成作品。正式页沿既有资产 IPC 读取，并通过 `companion:create-asset` 与既有 update / delete 编辑衣柜、文化、家居物件和足迹地点；Playground 只传隔离 props 并改内存预览。
- 文化角新增显式 `culture-gallery` Playground 候选：书籍 / 影视 / 音乐 / 摄影四分类，无“全部”或维护表单；封面竖图、音乐方图、摄影按比例预留空间。标题进入页内只读详情，完整感受和笔记有高度上限与内部滚动，返回恢复列表焦点与位置，图片继续使用 Foundation 预览。四张新配图是明确的示意 / 虚构作品夹具，不进入生产；无图 / 生成中 / 失败 / 空 / 读取失败 / 长文故事均隔离。正式混排与 CRUD、数据库和 Agent 动作仍未按新文化角合同调整。
- 书籍 Playground 候选进一步区分作者文字、Foundation 阅读状态徽标与最新笔记摘录；详情改为小封面 / 书目信息并排，下方整体感受与多条独立笔记，时间、页码与章节仅由夹具明确提供，无笔记有独立空态。Badge 与基础故事共享实现但保持 Playground 生命周期，体验注册表用 `playgroundUsesFoundation` 区分候选依赖，不提升正式采用状态；多笔记服务和数据库仍待合同真实数据阶段。
- 文化 / 书架资产更新中的 `note`、`detail`、`description` 支持最多 4000 UTF-16 代码单元，保留换行，超限或错误类型在写入前拒绝整次修改，不再按衣柜标签截为 24 字。书架进入 Prompt 仍只取 24 字笔记摘要；其余资产短标签规则不变，历史已截断正文无法自动恢复。
- 正式设置「数据与隐私」的导出 / 导入覆盖 `companion_assets` 与 `companion_asset_seeds`；资产 `payload.image` 与会话生成图片共用 PNG 媒体校验、摘要和受控恢复目录，导入新增资产时会回填新路径。按稳定 id / 播种键合并，不覆盖现有记录。会话与生活资产同一事务，失败整笔回滚。旧备份缺这两项仍可导入。记忆继续走 `memoryStore.addMemory`。不导出朋友圈互动、MCP、权限、API Key 和本机项目路径。

- 生活切片链路已接通第一版：`companion:get-life-slice` 以 `companion_events` 为事实源，按 `role_id` 返回对应 Moment、`source_event_id` 资产和 `companion_event_links`；跨角色事件返回空，不允许 Renderer 自行跨表拼接。正式朋友圈已可进入局部滚动详情并返回，结构化关联以用户态中文线索呈现；事件关联随朋友圈历史备份恢复，导入失败会与事件 / Moment 一起回滚。

状态：`已落地` · `部分` · `缺口`。能力增删或行为变了 → **同轮改本表**。

| 能力 | 状态 | 用户入口 | 落点 |
|------|------|----------|------|
| 生活资产与朋友圈备份往返 | 已落地 | 设置 → 数据与隐私 | `data:export` / `data:import` 覆盖生活资产、播种标记、已发布事件、动态快照及用户赞评；按稳定身份合并，同一事务失败回滚。旧备份缺字段仍可导入。不包含未来事件、日剧本、当前世界态、MCP、权限、凭据和项目路径；恢复历史不重放奖励 |
| Universe + Role Pack（三槽容量、当前唯一主角 luffy） | 已落地 | 角色架 / 设置 | `universes/default/` · 当前人物施工见 [character-luffy-v1](../requirements/character-luffy-v1.md) |
| 主角候选结构化档案（Role Profile） | 已落地 | Debug「世界态」/ Prompt 人物定义 | 当前路飞 `profile.json`；公开高层方向已接通，作品细节按用户材料逐项确认 |
| 伙伴生产资产目录 | 已落地 | Debug「提示词管理器 → 伙伴世界」 | `companion/asset-registry.ts`；manifest / profile / 默认世界 / 场景 / 衣柜书架 starter 使用稳定 key、版本、指纹、来源和依赖 |
| 生活资产来源边界 | 已落地 | 衣柜 / 文化角 / 家居 / 足迹 | 衣柜、书架、文化默认样张不再播种；住所 / 地点 / 物件沿用真实 world.default，用户 CRUD 与已发布事件授予保留。已有数据库不批量清空 |
| 日剧本 LLM（当日）+ 哈希回退 | 已落地 | （隐式）Life ticker | `resolveDayScript` · aux-config |
| 世界状态薄片（居所/时区/情境/心情/精力/当前位置与活动） | 已落地 | （隐式）语义编译 · 情境上下文 | schema v1 `companion_runtime_state` · `## World slice`；旧 `world_json` 镜像已移除；无 Role Pack 世界默认时 home / currentLocation 为「未设定」 |
| 主角候选默认世界结构 | 已落地 | Debug「世界态」/ 世界初始化 | 当前路飞 `world.default.json`；海上航路为共创骨架，具体地点与物件待确认 |
| 主角候选行为人格验收 | 已落地 | Playground「人格验收」/ `npm run eval:persona` | 七个中性故事格 + B02–B07 DeepSeek `pass^3`；自动门禁已过，人工语气审美待本地验收 |
| 伙伴 Prompt 自有框架文案统一中文 | 已落地 | 人物档案 / 世界 / 关系阶段 / 里程碑 / 召唤任务工动态注入；Role Pack 原文继续作为单一事实源 |
| Catch-up 概况 LLM + 模板回退 | 已落地 | （隐式）换角追赶 | `resolveCatchupSummary` · catchup.ts |
| 聊圈薄一致性（近 Moment 锚点） | 已落地 | （隐式）语义编译 · 情境上下文 | `moment-consistency` · `## Recent moments` |
| Moment LLM 润色（绑 event） | 已落地 | （隐式）tick 发布 | `moment-polish` · 规则回退 |
| 单活跃 + 流式换角门控 | 已落地 | **角色架（主）** / 设置（次） | `orchestrator` · `streaming-gate` · `requestSwitch` |
| 会话绑定 `role_id` | 已落地 | （隐式）Chat 顶栏徽标 | `runtime` · `assertSessionRole` |
| MUTABLE 分桶版本 + 回滚 | 已落地 | 设置 | `mutable-store` · Settings |
| 自动反思写 MUTABLE | 已落地 | 设置「立即/强制反思」 | `reflection-*` · task-queue |
| 成长时钟按 role 分桶（72h） | 已落地 | （隐式）反思门闸 | `companionGrowthStartedAtByRole` |
| feedback 记忆按 role 分桶 | 已落地 | （隐式）反思 / L3 画像 | `memories.role_id` · `listFeedbackForRole` |
| MUTABLE 结构性防退化（G3） | 已落地 | 设置保存 / 自动反思 | `mutable-validate` · setMutable 门闸 |
| 反思吃生活薄信号（G4） | 已落地 | （隐式）自动/手动反思 | `life-signals` · Moments + Catch-up |
| LifeEngine（暂停 · 剧本 · tick） | 已落地 | （隐式）presence / Prompt | `life/engine.ts` |
| Debug 计划 / 发布状态时间线 | 已落地 | Debug「世界态」只读视图 | `debug-world-snapshot` 有界读取 planned / published 事件；不提供生活世界写操作 |
| 朋友圈可见窗口自适应 | 已落地 | 设置 → 伙伴与相处；Debug「世界态」 | 设置保留“跟随人物状态 / 最多保留最近三天 / 仅人物自己可见”三档；默认按关系阶段显示最近 3 / 7 / 14 天，用户边界优先，Debug 展示当前实际窗口 |
| 朋友圈自动发布策略设置 | 已落地 | 设置 → 伙伴与相处 | 正式设置读取并保存节奏、每日上限、冷却、勿扰时段、自动配图 / 图片预算和自动互动；用户明确发布不受自动策略限制，Debug 显示实际策略 |
| 关系事件历史与 Debug 依据 | 已落地 | Debug「世界态」 | `companion_relationship_events` 按人物 / 来源事件保存关系阶段、增量和说明；重复投影幂等，近期依据可展开查看 |
| 人物状态量化诊断 | 已落地 | 人物世界头部「看数字 / 看描述」；Debug「世界态」 | 默认呈现叙事化状态，用户可在人物世界头部主动切换只读数字；Debug 同时保留来源与内部信号，Chat 正文和设置不暴露数值养成栏 |
| 对话 / 动态 / 生图状态一致 | 已落地 | （隐式）生活投影与自动配图 | 自动配图描述复用当前世界态的地点、活动和叙事心情；缺失字段不补造默认事实 |
| Catch-up ≤7×24h | 已落地 | 朋友圈暖色条 / Prompt | `life/catchup` · `catchup-status` |
| 此刻 presence | 已落地 | Catch-up / Prompt | `describeCastPresence` · `catchup-status.presence` |
| Moments（朋友圈） | 已落地 | 人物世界 / 欢迎屏 → 朋友圈 | `get-moments` · `toggle-moment-like` · `add-moment-comment` · MomentsPanel · 卡司互动 meta；正式页真实赞 / 评论落独立用户表，不改 moment.text；Playground 可用只读 Moments / Catch-up 样张、可选本地图片内容位且跳过 IPC |
| 正式人物世界朋友圈流默认态 | 已落地 | `WorldHub` 默认 `alice-feed` 并隐藏重复标题；保留真实动态、时间 / 地点、真实赞评和近期窗口说明 |
| Assets（物什） | 已落地 | 人物世界衣柜 / 文化角 / 家居 / 足迹 | wardrobe/bookshelf/culture/home/footprint/furniture · `get/create/update/delete-asset` · AssetsPanel / WorldDetailsPanel / WorldAssetEditor |
| 名册浅注入 | 已落地 | （Prompt） | `cast/roster` |
| CastPanel（通讯录 / 召唤） | 已落地 | 人物世界 → 通讯录 | CastPanel · `start-summon` · 场景 prompt |
| 召唤子会话 | 已落地 | 通讯录「开聊」 | 不改 active / 不 tick；可 delegate（任务工） |
| 召唤忙闲婉拒 + force | 已落地 | 通讯录列表预检 / 开聊前 | `check-cast-availability` · CastPanel 卡片展示 |
| 衣柜删除与强制开聊确认恢复 | 已落地 | 人物世界衣柜 / 通讯录 | 复用 `ConfirmPanel`；删除物什或强制召唤在成功前不关闭确认，失败可重试，处理中禁止取消和重复提交 |
| 冷启动在场文案 | 已落地 | Chat 空态欢迎屏 | `companion-presence.ts` |
| 角色架 UI | 已落地 | 设置「角色架」 | CharacterShelfPanel · `shelf` |
| 物什主视觉（衣柜穿着中 + 书架分栏） | 已落地 | 人物世界 / 欢迎屏 → 物什 | AssetsPanel · Moment.assetId/outfit |
| 名册关系卡 + 最近召唤互动 | 已落地 | 人物世界 → 通讯录 | CastPanel · sessions(summon) |
| 场景弱背景（Chat 氛围） | 已落地 | Chat 消息区底层 | `CompanionSceneBackdrop` · `companion-scene.ts` |
| 前端视觉语言（token / 设置 IA / Chat 气质） | 已落地 | 主题·设置·侧栏身份·空态 | `frontend-visual-language` Phase1–3 |
| Alice 壳 Phase A（大气侧栏） | 已落地 | Primary/底栏宫格只保留人物世界与设置；记忆与 Skills 从 Settings 进入 | `PrimarySidebar` · `frontend-alice-shell` |
| Chat 侧栏会话搜索与收起动效 | 已落地 | Primary Sidebar 顶部搜索 / Ctrl+B | `PrimarySidebar` · `App` · `sidebar-transition` |
| Chat 消息区大气化（Phase B 留白） | 已落地 | 消息流 `space-y-8`；工具卡见 agent-runtime | `frontend-alice-shell` Phase B |
| 人物世界口袋（对齐 Alice `/moments`） | 已落地 | 侧栏一入口 + 内页 tab | `WorldHub` |
| 足迹与航海旅行自主演化 | 已落地 | 人物世界 → 足迹 / 隐式 ticker | `travel-progression.ts` · `companion_travel_progressions` · 24h 冷却与 travel_wish 共鸣联动 |
| 共同决策引擎 | 内部保留 | 生活引擎 / 次日日剧本 | `co-decision.ts` · `companion_co_decisions` · 不提供人物世界或 Playground 独立入口 |
| 角色脆弱时刻与情感共鸣 | 已落地 | 日记 / 主会话 | `vulnerability.ts` · `companion_vulnerability_moments` · 安慰回响直写主会话并记录关系里程碑 |
| 伴侣状态条（展厅故事格） | 已落地 | Playground UI · 状态条 | `CompanionStatusBar` · Chat 顶栏已撤 |
| 自动生成朋友圈内容 / 多宇宙并行 | 缺口 | — | wishlist / 明确非本阶段 |
| 人物世界视觉资产引用 | 已落地 | `image_generate` 可将真实生成结果绑定到当前角色生活资产或已发布朋友圈动态；Chat 与 WorldDetailsPanel 复用受控读取 / 定位预览；生成入口、媒体备份恢复和正式页面回流已完成。自动生成朋友圈内容仍不在本阶段 | `image-generation-product-integration-v1.md` |
| Chat 人物生活写入工具 | 已落地 | `companion_post_moment` 发布当前人物的朋友圈事件并复用 Moment 投影；`companion_create_asset` 写入家居、家具、足迹、文化资料、书架和衣物；均由当前会话人物绑定与生活层白名单校验 | `electron/main/tools/builtins/companion-life.ts` |
| 非活跃后台养成 | 缺口 | — | 产品明确不做 |

### Prompt / 召回组装管线（聊天一轮）

主路径：`AgentRuntime` → `loadRoleAssembleInput` → `buildSystemPrompt` → Loop。

```text
用户发消息
  → assertSessionRole(session.role_id)          # 禁止偷换人设
  → loadRoleAssembleInput(roleId)               # Pack + MUTABLE + catchup + worldSlice + recentMoments + roster
  → detectReplyStance(lastUser)                 # M27-G1 问/做/安慰/推回 hint
  → resolveToneControl(stance, mode, text, recentAssistantTurns)  # M27-G3 紧/软/中性 + 2 轮硬冷却抑制 aside 注入
  → resolveRelationshipStageForRole(...)        # M28-G1/G2 阶段 + 交心/干活 lean
  → memory.buildUserProfile()                   # 结构化画像
  → safeVectorSearch(lastUser)                  # 向量语义召回 → 情境上下文 memories
  → yield memory_citations                      # M29-G1 UI 芯片
  → buildSystemPrompt({
        L1: PROTECTED + MUTABLE
        L2: 工具/aside/stance/tone/relationship/skill 摘要
        L3: 画像 + memories + catchup + worldSlice + recentMoments + roster
        L4: 动态（时间等）
     })
  → Agent Loop（流式）
  → 后台：profile-extract / smart-title / vector-index-user
  → scheduleReflectionAfterChat（召唤会话跳过）
```

召唤差异：装载对方完整 Pack；**不**改 `activeRoleId`；**不** tick / catchup 对方生活；Prompt 可带忙闲情境（`describeCastPresence`）。

## 相关决策

- `DEC-034`：同团多 Role Pack、单活跃角色、会话中禁止换角。
- `DEC-035`：主角交付节奏、破坏性重置和 `activeRoleId`。
- `DEC-036`：角色档案、默认世界与表达状态分层。

## 现状 / 缺口

**现状**：W0–W6 主线与人物世界六面正式回流已落地；六面入口、真实生活资产链、角色架、通讯录、朋友圈互动、备份、来源边界、生活切片和正式入口验收均已收口。人物故事仍由 Role Pack 来源治理，未确认的生活事实保持空态；`companion_event_links` 已完成幂等读写、事件发布投影、资产 / 卡司 / 图片关联、生活切片聚合、按角色回放和孤儿清理。
**缺口**：只保留上表「缺口」行和 wishlist 中明确后置的能力。不能把 Debug 世界态时间线当作普通用户 UI；静态属性、动态状态、触发时机和字段映射以已冻结的 `companion-world-model-v1.md` 为准。

### 人物世界当前数据边界

以下内容记录当前代码边界、已批准的施工方向和仍需收口的问题；具体执行以 `companion-world-model-v1.md` 为准：

| 生活面 / 数据 | 当前事实边界 | 首版已冻结规则 |
|------|------|------|
| 朋友圈 | `companion_events` 是事件事实，`companion_moments` 是可重建的用户可见投影；正式 UI 展示动态，不展示原始事件表 | 生活切片承接一条或一组 Moment，局部滚动并保持回到 Chat 的路径 |
| 衣柜、文化角、家居、足迹 | 统一使用按 `role_id` 隔离的 `companion_assets`；图片只保存结构化引用，字节走受控媒体存储；事件多对多关联使用 `companion_event_links` | 图片归属、读取、删除、备份恢复和事件关联按角色隔离；视觉资产由真实生图明确触发 |
| 通讯录 | 角色架与 roster 提供关系摘要；召唤会话不切换主角，也不推进被召唤角色生活 | 关系是 Role Pack 静态资料、独立运行时关系状态，还是二者叠加；哪些变化需要用户确认 |
| 运行时世界 | LifeEngine、planned / published 事件、Catch-up 和 presence 已存在，Prompt 只消费组装后的切片 | 静态属性与动态状态的分层、更新来源、版本化和冲突处理 |

暂定的数据流表达为：

```text
Role Pack / 用户确认的稳定资料
  ↓
稳定身份与静态世界
  ↓
planned event / 用户行动 / Agent 工具 / tick
  ↓
published event（事件事实）
  ├─ 更新短期世界状态
  ├─ 投影 Moments
  ├─ 关联生活资产、地点和关系线索
  ├─ 形成 Catch-up
  └─ 供 Chat Prompt 组装消费
```

静态不等于永不变化，而是变化频率低、需要更高确认门槛；动态不等于临时文案，而是必须有来源、时间和生命周期的运行时事实。Prompt 是消费层，不反向充当人物世界数据库真相。

- 2026-09-14：文化角正式使用 `companion_assets(kind=culture)`，按主角隔离并复用既有资产 CRUD / starter 播种；资产 payload 的 `type` 区分 reading、music、film、photography。
- 2026-09-15：家居与足迹接入同一 `companion_assets` 事实链，分别使用 `kind=home` 与 `kind=footprint`；家居读取住所结构，足迹读取角色常去地点，近期动态仅作为补充。
- 2026-09-16：衣柜删除与通讯录强制开聊改为成功后才关闭确认；失败保留同一确认，处理中禁止取消和重复提交。不改 IPC、存储或召唤忙闲判定。该补验不关闭生活面编辑、备份或六面完整验收。
- 2026-09-17：衣柜、文化角、家居和足迹正式页接入用户创建白名单与真实增改删；Playground 只做内存预览。Electron 覆盖文化 / 家居物件 / 想去地点的 create、重载保留、超限拒绝和删除清理。正式通讯录列表读取既有忙闲判定，忙碌仍可开聊并进入强制确认；Playground 通讯录保持静态夹具。正式朋友圈赞 / 评论落独立用户表，重载后保留，不改动态正文或卡司投影。
- 2026-09-17：正式备份覆盖生活资产与播种标记；按 id 合并、失败回滚，旧备份缺字段仍可导入。Electron 覆盖独立目录真实导出导入往返与二次导入不覆盖。朋友圈互动仍不进入备份。
- 2026-09-17：正式人物世界六面可从侧栏入口点开并读取真实 companion 数据；Electron 覆盖朋友圈、衣柜 starter、文化四类、家居空态、通讯录关系卡 / 忙闲和足迹动态地点。文化 starter 去掉无证据数量文案，不新编人物故事。数据库有记录不等于已获确认的人物事实。
- 2026-09-22：人物生活数据来源复核收口。衣柜 / 书架 / 文化角没有 Role Pack 来源时始终为空态；家居 / 足迹只允许从 `world.default.json` 初始化，用户创建和已发布事件资产仍走真实数据链；无世界资产时默认居所、当前位置、Catch-up 和 Prompt 切片均为「未设定」。新增 `companion-source-boundary.test.ts` 固化六角色来源矩阵，防止未经确认的人物事实重新进入服务默认值。

- 2026-10-27：首个人物路飞追加四条 NPC 伙伴关系与三件角色专属衣柜 starter；关系仍是浅层名册，衣柜来源可追踪到角色 starter，运行态穿着与图片保持独立。

- 2026-10-27：路飞世界锚点已补齐：`world.default.json` 将千里阳光号作为默认住所、草帽作为 `symbolic-item` 出厂物件；正式家居画廊与 Debug 文化 / 物品阅读均保留这条来源，不把草帽误归为衣柜。

- 2026-10-28：路飞日剧本回退池已改为千里阳光号 / 伙伴 / 草帽语境；人物身份呈现采用沉浸式模式，内核约束不变。

- 2026-10-28：朋友圈卡司互动已把路飞的千里阳光号、伙伴、航行和分享语境纳入社交亲和度；路飞真实伙伴事件可从关系表派生卡司互动，仍不启动 NPC 生活或读取 protected。
- 2026-10-28：主动问候回退文案改为性别中性，动态预览只保留已发布生活事实，路飞不会被通用性别代词覆盖。
- 2026-10-29：主动问候模型配方接入当前 Role Pack 的公开简介与 voice 作为语气依据；动态事实仍只来自已发布 Moment，失败继续使用确定性回退。
- 2026-10-29：绑定人物穿搭的生图请求会把同角色、同槽位的真实衣物名称加入视觉锚点；衣柜版本竞态和图片落盘边界保持不变。
- 2026-10-29：朋友圈用户评论回归补充路飞主角回复，回复仍独立存储并引用父评论，不覆盖动态正文或卡司事实。
- 2026-10-29：主动消息真实 Electron 回归改用路飞和千里阳光号动态，验证投递索引、呈现回执与 Debug 来源动态一致。
- 2026-10-29：正式 Debug 全导航回归已用生产构建通过，路飞 Role Pack、住所、衣柜、关系、朋友圈和用户记忆页均按真实只读接口读取。
- 2026-10-29：成长反思回归补充路飞输入，稳定身份、千里阳光号等世界事实进入审阅上下文但不会被写成可变行为事实。
- 2026-10-29：路飞沉浸式身份回归修正 protected 首行，人物内部稳定身份不再使用平台术语自称。
- 2026-10-29：路飞 Role Pack 新增千里阳光号伙伴场景视觉参考，作为项目审阅资产与人物世界配图素材，不改变运行时生图输入边界。
- 2026-10-29：Role Pack loader 仅内嵌文本资产，视觉 PNG 保留为项目文件，避免人物视觉资料影响 Electron 主包体积。
- 2026-10-30：路飞视觉参考新增千里阳光号内部家居场景，档案多图路径、资产审计和构建继续保持图片不进入文本 loader bundle。
- 2026-10-29：按用户确认，路飞完整 protected 与 selfAwareness 去除平台身份措辞；回归检查完整正文，权限与事实边界保持不变。
- 2026-10-30：Chat 新增人物生活写入工具：`companion_post_moment` 复用事件 → 朋友圈投影链，`companion_create_asset` 复用生活资产白名单；生图工具支持 `targetMomentId`，生成结果可绑定已发布动态并沿图片关联链读取。
- 2026-10-30：路飞核心伙伴关系新增结构化相处弧线；名册、通讯录和 Debug 统一显示方向、摩擦、修复与成长信号，缺少弧线的旧关系保持原摘要。
- 2026-10-30：朋友圈写入工具新增关系参与者与阶段字段；仅接受当前关系表对象，发布后以共同在场事件关联保存修复 / 摩擦证据，不把关系变化写入用户记忆或静态弧线。

- 2026-11-02：Chat 人物世界查询：companion_read_world 按会话人物分页读取已保存朋友圈与生活资产，返回稳定 ID 和有界摘要，供评论与配图引用；不播种资料、不接受外部 roleId、不返回文件路径。

- 2026-11-02：世界观切换是设置级操作，入口位于设置 → 伙伴与相处 → 角色架；Chat 不注册切换工具。角色架展示当前世界观与默认主角，并在切换前后处理会话状态提示。

- 2026-11-02：统一状态第一批已接入：主对话读取世界态的叙事化情绪和近期关系事件摘要；它们只影响表达温度、关系连续性和生活叙事，不参与工具权限或任务执行判断。
### 2026-11-02 人物关系与朋友圈策略

- `companion_relationship_state` 保存角色与用户/卡司的关系阶段、连续性信号和最近说明；内部信号不以 RPG 数值条呈现。
- `companion_emotion_events` 保存生活事件产生的情绪标签、强度和来源事件；情绪只影响表达与生活动态，不改变工具权限或任务执行。
- 伙伴设置提供朋友圈更新节奏（明确发生、偶尔、按日程）和可见范围（一直、最近三天、仅人物自己）；正式朋友圈按设置读取，Debug 保留完整事实与策略快照。

- 2026-11-03：关系摘要改为优先读取 `companion_relationship_state`，并把最近 `companion_emotion_events` 作为独立情绪线索注入主对话；旧事件仅作为迁移回退。
- 2026-11-03：Debug 世界态正式展示关系连续性、情绪事件与朋友圈策略，保持只读，不把内部强度变成产品养成数值。

- 2026-11-03：朋友圈自动发布策略扩展为节奏、每日上限、最短间隔、自动发帖勿扰时段和自动配图偏好；限制作用于自动朋友圈分享，生活事件照常推进。新增控件在 Playground 候选中验收。

- 2026-11-04：朋友圈自动互动策略加入关闭 / 偶尔 / 按动态三档，默认偶尔；关闭只影响自动卡司评论，用户手动互动和主角回复仍可用。

- 2026-11-05：Debug 世界态快照按人物过滤 feedback 记忆，同时保留共享记忆并标注范围；其他人物的专属反馈不再进入当前角色透视。

- 2026-11-05：Debug 世界态新增生活执行账本，记录事件尝试时间、已分享 / 跳过 / 延后动作、策略原因和关联 Moment。
- 2026-11-07：路飞出厂初始化包视觉补齐与挂载：`roles/luffy/visual/` 补齐草帽、红背心、深蓝短裤、甲板凉鞋与高处足迹 5 张 PNG，连同既有千里阳光号外景、室内空间和初始穿搭共 8 张视觉资产统一在 `ensureStarterAssets` 播种时落入 `userData/companion-media/images/` 并生成 `GeneratedImageReference`；同时将 `rooms[0]` 播种为 `home:luffy:space:shared-deck` 空间资产、草帽关联至该空间，并初始化可一键换上的 `wardrobe:luffy:starter-outfit`（不自动写入 `wear-state`），旧库支持无损补图。数据备份导出时，未改动的 Role Pack 出厂静态配图仅保留 `visualPath` 而不计入 16MB 用户生成媒体上限，导入后自动从 Role Pack 恢复本地图片引用。
- 2026-11-08：路飞人物世界六面出场内容全量补齐：`roles/luffy/visual/` 新增 6 张专属插画（奇异生物图鉴、空岛映像贝、宾克斯的美酒合唱、船头夕阳草帽、东海启航木桶誓言、空岛黄金钟），`ensureStarterCulture('luffy')` 播种书籍 / 影视 / 音乐 / 摄影四类初始文化体验与首条图鉴读书笔记，`world.default.json` 新增 `trips` 三段多站点旅行故事（东海启航、空岛黄金钟、千里阳光号巡航）并在 `ensureStarterFootprints` 播种为 `recordType=trip` 记录；同时新增 `ensureStarterMoments('luffy')`，在首次打开朋友圈或初始化资产时写入两条昨日发布的出场动态、配图与草帽一伙互动（确定性 ID 支持备份幂等合并，且不消耗当日自动发帖配额或触发 4 小时冷却）。
- 2026-11-08：角色基础生命体征与当前生活切片注入：新增 `world-vitals.ts` 结算体力、饱腹度、心情与社交欲望 4 项生命体征，主会话后通过 `settleVitalsAfterChat` 释放社交需求；同时新增 `formatLifeAssetsSliceForPrompt`，将角色当前穿着、在读/在看/在听文化活动及进行中旅行有界压缩为 `lifeAssetsSlice` 注入主对话，解决角色在主聊天中无法获知自身当前活动与着装的问题。
- 2026-11-08：跨天因果日剧本、交谈冲动与主动问候入会话：日剧本提示词接入前日事件、当前足迹、体征与近 24 小时用户诉求；主对话提示词接入 `conversationImpulse`（槽位 31），闲聊时自然分享生活与思考；主动问候在角色主会话中落地为真实消息历史，Toast 点击一键直达会话。
- 2026-11-08：今日生活轨迹、生活面双向连通与消息流生活卡片：新增 `timeline.ts` 与 `companion:get-today-timeline` 计算一日时段轨迹与当前进行中事项并在人物世界头栏展示 `WorldTodayTimeline`；朋友圈、文化角和旅行足迹全面接入「和TA聊聊」快捷直达主对话预填话题；Chat 消息流对自主发圈与资产创作工具展示行内生活卡片与一键反跳生活面。
- 2026-11-08：朋友圈评论回复与人物/NPC 自主决策：支持针对动态、NPC 评论和回复发起针对性回复（携带 parentInteractionId 与 replyToActorName）；由人物与在场 NPC 自主决定是否回复、由谁回复以及延迟多长时间（delaySeconds 动态决策），到期后落库并广播更新。
- 2026-11-09：足迹与航海旅行自主演化落地：新增 `travel-progression.ts` 与 `companion_travel_progressions` 表；角色在日常生活推进（life ticker）或受到主会话共鸣沉淀的 `travel_wish` 心愿驱动下，自主演化航海经停站点（包含站名、日期、第一人称见闻故事与触发原因），自动向 `companion_assets` 的 active trip 追加站点并联动完成对应共鸣心愿；主会话 Prompt 生活切片同步感知最新到访站点，并通过全局事件与 Toast 广播更新。
- 2026-11-09：同伴求助与生活共同决策落地：新增 `co-decision.ts`、`companion_co_decisions` 表与 `WorldDecisionsPanel` 面板；角色在航向分歧、重大分岔或生活困境时，向用户发起求助抉择。用户决断后角色即时生成符合人设的第一人称回响（Prompt 配方 `coDecisionReaction`），存入主会话作为 assistant 消息，并作为因果线索通过 `collectDayScriptLifeContext` 注入次日剧本，真实影响明天的生活活动与足迹。
- 2026-11-09：角色脆弱时刻与情感共鸣落地：新增 `vulnerability.ts`、`companion_vulnerability_moments` 表与 `VulnerabilityCard` 组件；角色在夜间独处、航程疲惫或生活受挫时向用户流露深层心声（同一角色同时最多 1 个 active 脆弱心境；出厂为路飞播种关于同伴誓言与草帽寄托的经典脆弱心境）；用户给予安慰与回应后，角色由受控模型配方 `compileVulnerabilityReactionRequest` 生成第一人称回响存入主会话，记录 `vulnerability_comforted` 关系里程碑并广播通知；因果沉淀为次日剧本情绪线索。
### 2026-11-10 运行时入口复核

宿主作息查询、关怀触发和日内计划重排已通过 `companion` IPC 暴露，主进程校验关怀类型与重排原因，生活引擎仍负责实际状态与持久化。

赠礼服务只接受预设礼物，用户寄语经过长度边界校验后才进入反应与持久化链路。

共同决策与脆弱心境的用户文本在主进程边界校验后才进入生活服务。

手动旅行站点文本在 IPC 层完成长度校验。

思绪触发原因和信物理由在 IPC 层完成长度校验。

深夜反思与怀旧回忆的普通 IPC 入口遵守时段和冷却，强制模式仅由显式诊断调用启用。

宿主活动记录使用主进程接收时间，不信任 Renderer 消息时间戳。

生活历史列表的 limit 由主进程统一限制。

日记是通用人物世界入口，人物专属世界观只由日记内容与人物资产表达。

## 现状复核（2026-11-11）

人物世界引擎统一施工合同已进入 P0。事件投影提交顺序、切换回滚、暂停门控和主动行为的 activeRole 二次校验已开始收口，后续继续按用户旅程审查聊天共振与朋友圈互动闭环。

人物世界引擎投影恢复复核（2026-11-11）：已有 Moment 的重试会继续执行事件关联补齐，避免投影部分成功后留下不可恢复的关联缺口。

聊天共振事实链复核（2026-11-11）：文化体验完成后生成的朋友圈回响现在具备对应 published 事件和执行记录，可沿事件回放。

人物世界引擎角色隔离复核（2026-11-11）：ticker 生活动作统一复核 activeRole，切换后停止旧角色的资产、日记、旅行和互动写入。

人物世界引擎角色校验复核（2026-11-11）：activeRole 判断统一复用设置服务，ticker、反思和脆弱互动共享同一角色边界。

聊天共振一致性复核（2026-11-11）：文化心愿的资产、心愿状态和完成回响按失败可恢复顺序提交，避免孤儿资产和假完成。
# 可靠性施工完成（2026-11-13）

人物世界核心事务、Outbox 租约恢复、主会话消息幂等落盘和 IPC 入口可信 sender 校验完成。事件、事实、Outbox 与执行事件关联在本地事务内提交，执行生命周期状态不跨外部等待持有事务。
# 2026-11-15 生活时钟启动与 Host 权限

固定 scheduler Manifest 显式拥有 `companion.lifecycle`，Workflow 带入 active role。主进程启动后首轮生活 tick 按默认周期调度，避免人物世界恢复阶段发生后台写入竞争。

Chat 发布朋友圈、文化回响、日内重排和失败清理已经统一经过 Life Event Application Gateway 或 `core/persistence/life-repository`，IPC 的旧关系和生命周期读取经过 `core/persistence/life-repository`。

LifeTicker 每轮动作和 Outbox 投递使用稳定幂等键，重复 tick 不重复执行同一轮命令。

Chat 朋友圈发布把事件创建与动态投影放在同一 Unit of Work，失败时 Core 事件和旧投影一起回滚。
