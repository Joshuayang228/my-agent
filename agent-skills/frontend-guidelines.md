# Frontend Guidelines

> 施工合同：`docs/requirements/frontend-visual-language.md`  
> 理念来源：Alice 方法论 Ch.19《UI/UX 设计哲学》（有信仰的克制）  
> 布局决策：DEC-018（Codex 居中输入 + Alice 侧栏 / 多 View）

## 技术栈

- 框架：React，Electron 渲染进程。
- 样式：TailwindCSS 4 + CSS 变量，集中在 `src/index.css`。
- 图标：**仅** `lucide-react` SVG；禁止 Emoji 当图标。跨页面复用的语义图标优先登记到 `src/shared/icon-registry.ts`，不要再引入第二套生产图标库；`src/index.css` 统一将默认粗线宽 `2` 收细至 `1.7`（对齐导轨 `1.65–1.75` 纤细质感），禁止大面积新增 `10/11px` 碎图标。
- UI 组件资产：稳定语义、来源、采用状态和无障碍约束登记到 `src/shared/ui-component-registry.ts`；注册表不复制组件实现，候选外部 Primitive 不得冒充已安装依赖。
- 字体：UI 用 `--font-ui`；空态问候 / 伙伴身份展示可用 `--font-display`（衬线），勿污染表单。
- 形态：新候选的控件、输入、卡片、弹层与胶囊分别引用 `--radius-control` / `--radius-input` / `--radius-card` / `--radius-overlay` / `--radius-pill`。数值唯一来自 `src/index.css`，用途与实值在「基础 → 设计语言 → 形态与动效」查看；禁止另写局部圆角数值。已有正式页面按 P0 → 确认 → P1 收口，不批量覆盖未知用途节点；圆角实验滑块不修改规范或生产主题。施工边界见 `docs/requirements/foundation-design-language-v2.md`。

---

## 七公理（我方释义）

| # | 公理 | 可执行 |
|---|------|--------|
| 1 | 结构自显，拒绝贴标签 | **禁止**卡片 / 列表行左侧 accent 竖线（`border-l-*` 色条）标层级；用底色、字重、留白。布局分隔（侧栏 `border-r`）除外。**控件能自明时禁止附带操作说明书式小字** |
| 2 | 时间连续，拒绝硬切 | View / 设置分栏 / 弹层用 `var(--motion-*)`；最低 fade；有输入的确认框禁点遮罩关闭 |
| 3 | 颜色是语义，不是装饰 | 每主题语义主色收拢为 bg / text / accent；生活点缀只用 `--companion-accent-warm`；禁止同页多套相近强调色 |
| 4 | 图标统一 | Lucide；尺寸阶梯 12 / 14 / 16 / 20 |
| 5 | 信息分层 | 设置基础 / 高级；Chat 默认不抢开发入口（Phase 2–3） |
| 6 | 流式即时 | Callback 三通道保持；识别到工具名即出卡 |
| 7 | 视觉边界完整 | 确认 / Toast 在应用内，不用系统 `alert` |

**禁区速查**：紫光霓虹堆叠、无交互重卡片、方法论术语进 UI、假设置死链、左侧色条标状态、无显式颜色类的裸 `ring-1/2/4/8`、带 `role="menu"` 浮层的外壳挂 `overflow-hidden`、零信息量的操作说明书小字 / 复述型副标题。

### 样式原语收敛与防退化三步闭环

- **三次法则 + 踩坑即收口**：某类视觉/容器结构重复 ≥ 3 次或因分散手写踩过一次坑，立即收进 Foundation 原语（如 `SurfaceCard`、`DetailHeader`、`CompanionAvatar#framed`、`LAYOUT_CLASSES.cardGrid`、`mediaFrameStyle()`），不再在业务页散落手拼原子类。
- **单点 Bug → 全仓清扫 → 门禁封口**：修复任何前端样式/布局 Bug 时，必须先 `grep` 扫全仓同源写法一锅端修复，再尽可能把反模式写进 `foundation-enforcement-gate.test.ts` / `content-layout.test.ts`（随 Git Hook 强制拦截），杜绝同类问题跨文件复发。
- **滚动条统一基线（`src/index.css`）**：全仓默认继承 6px 全圆角悬停显现细条（静止透明、`:hover` / `:focus-within` 显色 26% `--text-muted`、手柄 hover 48%、隐藏上下箭头，不混写冲突的 `scrollbar-width: thin`）；主视口级滚动区（Chat / 人物世界 / 设置 / Playground）统一挂 `.scrollbar-stable`（`scrollbar-gutter: stable`）防左右跳动；仅终端/长日志用 `.scrollbar-always`，横向标签条用 `.no-scrollbar`。

### 高频微交互与层级配方（已定型基线）

- **Z-Index 语义阶梯（唯一事实源）**：`src/index.css` 定义 `--z-base(1)` / `--z-sticky(20)` / `--z-floating(30)` / `--z-drawer(40)` / `--z-popover(60)` / `--z-modal(80)` / `--z-overlay-select(90)` / `--z-toast(100)`，JS 内联样式复用 `Z_INDEX`（`src/shared/content-layout.ts`）。禁止手写 `z-[34]`、`z-[60]`、`z-[100]`、`z-[9999]` 等魔法数字（由 `foundation-enforcement-gate.test.ts` 拦截）。
- **Tailwind v4 `space-y-*` 遇 `m-0` 踩坑禁令**：Tailwind v4 把 `space-y-*` 编译为零权重 `:where(...)`，子节点（尤其 `<fieldset>`）写 `m-0` 会直接吃掉父容器施加的区块间距；Preflight 已统一清零 `margin`，严禁在 `<fieldset>` 上写 `m-0`（由 `foundation-enforcement-gate.test.ts` 拦截）。
- **按钮主次与卡片底栏配方**：主保存/确认按钮统一使用 Foundation `ActionButton` 的 `variant="solid" tone="accent"`，取消按钮使用 `variant="plain"` 浅描边，不再在业务层手写 `!border-0` + 内联颜色覆盖。编辑/详情卡片底栏按 Codex 极简结构收口：左侧危险删除图标，右侧「取消（浅）+ 保存（实心）」。
- **下拉菜单与设置入口配方**：高频选值弹层的辅助跳转入口（如「管理模型设置…」）放在右上角图标按钮（齿轮），不要与 hover 展开子菜单并列占用 `>` 行；`>` 在弹层内只保留给展开二级子菜单。二级菜单用 `createPortal(..., document.body)` 防 `overflow` 裁切、带碰边左右翻转与 140ms 关闭防抖，不重复渲染冗余两行标题说明。
- **悬浮模式条与输入控件 Tooltip**：批注/模式悬浮胶囊在当前对象为 `0` 条且无选区锚点时静默隐藏，不渲染无意义空提示条。禁止在 `<TextField>` 上直接绑定 `title={...}`（尤其是拼接 selector / 摘要的动态长文本），防止悬停弹出超宽丑陋的浏览器原生 tooltip（由 `foundation-enforcement-gate.test.ts` 拦截）。
- **浮层与模态框统一原语**：新建下拉菜单 / 弹出层统一复用 Foundation `PopoverSurface` + `FloatingMenuItem`（`src/components/foundation/PopoverSurface.tsx`），统一 `--dropdown-bg`、`--z-popover`、Portal 碰边翻转与点击外部 / `Esc` 关闭；新建应用内模态对话框统一复用 Foundation `ModalShell`（`src/components/foundation/ModalShell.tsx`），有输入或高风险确认必须显式传 `closeOnBackdrop={false}`。
- **行内状态提示与快捷键胶囊**：行内失败/警告/成功/边界提示统一复用 Foundation `InlineNotice`（`src/components/foundation/InlineNotice.tsx`），不再各自手拼 `color-mix(in srgb, var(--danger) ...)`；图标按钮悬浮与快捷键提示统一复用 `Tooltip` + `Kbd`（`src/components/foundation/Tooltip.tsx`）。
- **Hover / Tooltip 唯一原语与文案规范**：
  1. **样式单源**：自定义悬停提示统一复用 Foundation `Tooltip` + `Kbd`（`src/components/foundation/Tooltip.tsx`），采用紧凑小圆角（`rounded-[var(--radius-sm)]`、`px-2 py-1`、`11px`），禁止业务组件或导航栏（如 `NavigationRail`）另写第二套悬浮提示或 `rounded-full` 大胶囊，并在 Playground「基础组件 → 提示浮层」统一验收。
  2. **文案只说「是什么 / 做什么」，不说「怎么操作」**：图标按钮与快捷入口的 hover 文案控制在 2~6 字短语（如 `批注`、`退出批注`、`展开目录`、`全屏工作区`、`发送到对话`），快捷键由 `<Kbd>` 并列呈现，禁止写“悬停高亮……点击锁定以提问或请求修改”这类操作教学式长句。
  3. **无障碍名称与视觉 `title` 分离**：`IconButton` 的 `label` 为屏幕阅读器拼入动态长内容（如完整记忆正文或路径）时，必须显式传短 `title`（如 `title="编辑"` / `title="删除"`），防止系统原生黑框溢出。
- **界面文案极简与零废话铁律**（落地公理 1，防自说自话式小字蔓延）：
  1. **控件能自明的，禁止写操作教学**：已有 `⋮⋮` 拖拽手柄、勾选框、开关、搜索框、页签时，禁止补写“拖拽可调顺序 / 点击切换 / 勾选启用 / 输入关键词搜索”等说明书式小字。
  2. **标题已说清的，禁止硬凑副标题 / `description`**：辅助小字默认不写；只有当存在用户光看标题猜不到的信息（如生效范围、费用或数据风险、不可逆后果、特殊边界）时才允许保留一行精简说明。
  3. **删掉检验**：写完任何灰色小字前先自检“删了它用户会不会不知道怎么用或踩坑？”——不会就直接删。
- **直达路由 / 表单组件的异步水合**：从快捷入口直达设置子页（如 `initialEntry="model"`）时，子组件会在 `settings.get()` 返回前以初始空 snapshot 挂载；接收外部原始快照并在本地 `useState` 维护列表的组件，必须监听外部 props 同步更新（保存进行中 `saving.current` 时跳过覆盖）。

### 右侧工作区视觉基线（对齐 Codex 通透感）

- **顶栏一线封顶，二级栏无边融入画布**：工作区只在顶部 Tab 栏保留唯一底边线；`src/components/foundation/WorkspaceSubtoolbar.tsx` 不画 `border-b` 与异色横梁，直接与 `.workspace-surface-stage` 同底色融入画布。其中的模式切换（`SegmentedControl`）、批注开关与动作图标统一收口为白底轻阴影圆角/圆形悬浮胶囊，严禁在业务预览器里混拼无胶囊裸图标或方圆不一的按钮皮肤。
- **底部批注浮条同主题通透、禁止硬截断正文**：`src/components/chat/right-dock/preview/AnnotationQueueDrawer.tsx` 与可收起的 `src/components/chat/right-dock/preview/AnnotationBar.tsx` 必须使用同色系浅色毛玻璃与主题语义 Token（`--card-bg` / `--border-color` / `--accent-*`），严禁硬编码黑底（`rgba(24,24,27,...)`）或突兀杂色圆点（如 `#3b82f6`）；文档预览的底部提示/批注胶囊一律采用 `pointer-events-none absolute` 悬浮定位，禁止使用占行高的不透明底部条生硬截断正文，滚动容器底部补足 `pb-16` 留白。
- **文档正文克制排印**：Markdown / Word 引用块遵循公理 1 去掉左侧粗竖条（改柔边浅底圆角框）；表格采用紧凑字号与内边距，表头必须设置 `white-space: nowrap` 防止窄栏下短列标题被挤成竖排换行。

---

## UI 架构

```text
PrimarySidebar(260px) + Main Area

Primary（对齐 Alice 侧栏）:
- 品牌/主角区 + 大号「新对话」CTA
- 会话列表（标题 + 时间戳 + 摘要）
- 底栏：Playground/Debug 字钮 + 生活宫格（人物世界/设置）
- 记忆与 Skills 属于设置管理入口，不进入产品宫格或 SecondaryNav

Secondary：当前产品壳不挂载二级导航；需要独立生命周期的内容进入一级工作区，记忆与 Skills 由 Settings 管理

Main Area:
- chat: CompanionStatusBar + 消息流（`space-y-8`）+ 居中输入（max-w-3xl）
- 生活面 / Debug / DevPanel 全页
- settings: 独立全屏（无 Secondary）
```

### Chat 工具卡放置（Alice Phase B）

- 工具卡**挂在发起调用的 assistant 回合内**（正文后），解析见 `resolve-tools-for-message.ts`
- 历史：`assistant.toolCalls` + 紧随 `role=tool`；进行中：`activeTools` 挂 `findLiveToolHostId`
- `role=tool` **不单独占消息行**；产品态默认折叠，对话 Debug 可展开历史卡
- **禁止**只挂消息流底部并在 `done` 时清空（会蒸发）

### Playground（基础 → 产品体验 → Agent 实验 · 多状态试衣间）

- **定位（多状态试衣间，非第二套前端）**：Playground 承载 Foundation 基础组件展厅与正式业务组件的无 IPC 多状态试衣间；禁止长期维护与正式页分离的手抄页面副本。
- **组件单源（UI 与 IPC 解耦）**：业务页面和复合壳层（如 `WorkspaceDockHeader`、设置子页、右坞五面板、`NavigationRail`、`ChatWelcome`、`ChatComposer`）一律通过 props / `previewData` 接收数据，正式页与 Playground 直接渲染同一组件；日常样式和交互迭代只需修改共用组件，两边自动同步。
- **大改才建临时 Candidate，回流即删**：只有方向未定的探索性大改才在 `playground/` 临时建 `*Candidate.tsx` 对比验证；方案确认合并进正式共用组件后，必须在当轮删除临时副本并切回单源引用。
- **展厅外壳冻结**：同步或修改业务体验样张时，禁止顺手修改 Playground 展厅外壳（`PlaygroundShell.tsx`、`PlaygroundLayout.tsx`、`state-switchers.css`）。
- 场景、状态与样张宽度控制器统一使用 `data-playground-switcher` 和 `src/components/playground/state-switchers.css`；产品导航、可关闭内容标签、表单输入和被展示的基础控件不套此样式。

施工合同：`docs/requirements/playground-navigation-world-polish-v1.md`

- **三类工作域**：`基础` 生产设计语言、图标与视觉资产、基础组件；`产品体验` 组合 Chat、人物世界、记忆、设置、工作区和业务状态；`Agent 实验` 负责对话、模型和工具试验。
- **两层设计边界**：设计基础提供可复用的样式、组件和交互能力；产品体验只负责业务语义、数据、页面组合和流程，不另造基础组件。业务专属结构（伙伴状态条、生活事件卡、角色卡、记忆引用芯片、完整工作坞）属于 Experience，不得伪装成 Foundation。
- **先基础后体验**：开发产品体验前必须先检查基础资产；基础能力缺失时，先在“基础组件”建立故事、登记来源并完成 Playground 验收，再回到产品体验引用。
- **依赖登记门禁**：每个活跃产品体验必须在 `src/shared/product-experience-registry.ts` 声明 `usesFoundation`；依赖 key 必须存在、属于 `foundation` 层且生命周期兼容。反向“被哪些体验使用”只能自动派生，禁止手工维护第二份。
- **禁止重复实现**：产品体验层不得直接新造通用按钮、Dialog、Toast、颜色语义、图标语义或基础交互；允许在业务层组合已有基础并注入业务文案、数据和行为。
- **代码块表面来自 Foundation**：Markdown / Diff 只能走共享 `CodeBlock`；容器背景用语义 token，内部 `code` / `.token` 不得继承 Prism 库的独立白底。禁止给单个页面打 CSS 补丁，也不得清掉 Diff 的 inserted / deleted / selection 高亮。
- **反向升级**：仅一个业务场景需要的结构留在产品体验；多个场景反复需要且可脱离业务复用的能力，先回流基础侧再登记。Experience 只能引用注册表中 `layer: foundation` 的资产；缺失依赖不得在产品页临时造一个同名组件。
- **壳**：Playground 与 Settings 一样独立全屏，只显示自身单一侧栏 + 内容区；禁止与产品 Primary Sidebar 同时出现形成双层侧栏。工作台内部只允许筛选和状态切换，不再嵌套承担页面跳转职责的二级导航。
- **故事格**：一状态一格；import 正式组件/class；边缘态必有；格旁标源路径。所有一级 Playground Tab 使用统一页头：标题与用途说明同行，真实 `.tsx` 来源放第二行右侧，固定宽度省略并通过 hover/title 查看完整路径。
- **组件目录**：`candidate → playground → adopted → deprecated → archived`；已采用必须指向真实源码，候选只记录参考来源，不动态安装或写入正式页面
- **采用标记**：只在有直接生产证据的具体 token、组件或故事项上显示统一小图标；禁止给目录、分组标题或整页批量标“已采用”，也不提供全局显隐开关。无图标只表示“未登记采用证据”，不得推断成实验中、备用或候选。
- **Tab 事实表**：设计语言只放颜色 / 主题 / 圆角动效；图标与视觉只放可复用图标；基础组件只放脱离业务的组件故事；人物世界内部并列展示朋友圈 / 物什 / 名册 / 角色架；工作区 P0 固定为审阅 / 浏览器 / 文件 / 终端 / 侧边聊天，预览属于文件功能，不加入任务进度或完成状态；正式工作区须经 P0 验收后另行回流。同类型多实例必须有独立稳定标识。每次新增或迁移 Tab，必须同步施工合同、对应注册表和 E2E。
- **Playground 回流**：候选确认后只把可服务真实流程的 token、组件组合和交互回流正式 UI；来源路径、采用证据、目录、调试控件、fixture 和隔离占位留在 Playground。文件 / 预览拆成正式 Tab 时，选中文件必须由共同容器持有，切换 Tab 不得丢失；审阅 / 终端必须继续走真实数据和 IPC。详细步骤见 `.agents/skills/playground-to-production/SKILL.md`。
- **布局收口**：Playground 由壳统一提供页面标题、工作域、目的说明和 `max-w-6xl` 内容边界；面板不得各自再造页面级标题或使用互相冲突的 max-width。故事筛选在数据层保留“基础控件 / 状态反馈 / 开发基础”等分组归类，但界面只呈现一条无分组标题的可横向滚动状态切换行，不升级为二级页面；基础组件页优先展示可交互预览，完整资产登记由注册表 / Debug 承担；开发证据采用紧凑摘要或可展开区，不抢故事预览主层级；相近 Foundation story 可以按任务合并导航入口，但不能删除底层 story、assetKey、renderer 或可见预览，分组必须从 Foundation story 注册表派生。
- **Foundation 补齐门**：基础组件页优先覆盖真实已用控件（Select、Form Field、Checkbox、Switch、Diff Viewer）；经确认的候选交互（Dialog、Popover、Dropdown Menu、Combobox、Command、Context Menu、Scroll Area、Tooltip、Skeleton、Progress）可以先以隔离故事进入 Playground，但必须保留 candidate 生命周期，不得把样张当成生产采用。补齐后先进入统一样式验收，除非出现新的真实场景，不继续为了目录数量扩张。
- **参考组件边界**：对照 Alice 或其他参考 Playground 时，只迁移与当前产品有真实契约、且可脱离业务复用的基础能力；本轮 Foundation 已补 IconButton、Card、Badge、Tag、Divider，暂不因参考项目存在就引入 ToggleRow、NavItem、ThemePicker、划词工具条或 Kbd。补齐完成后转入统一样式验收，新增组件必须由真实场景触发。
- **纪律**：新交互/动效先建场 → 同轮同步更新 → catalog **只增不删**（可 `archived`）
- **硬禁**：不装 `@storybook/*`，不以 `npm run storybook` / :6006 为验收

### Debug（生产真相 · 只读）

- Prompt 资产目录、当前装配预览、真实请求上下文、世界态、系统配置和运行记录全部归 Debug；装配预览不得冒充某次实发内容。
- Debug 可搜索、筛选、复制和刷新真实数据，但不在此直接改生产配置。
- Playground 不复制 Debug 的生产资产目录；需要试验时显式载入为隔离草稿。

### 排版与信息呈现规范（吸收 Alice 的设计经验）

本节沉淀从 Alice 吸收的通用设计规则。参考证据来自 Alice 的 `styles/base/tokens.css`、`styles/components/code-block.css` 与实际 Debug 页面实现；学习其语义层级、密度和阅读组织，不照搬业务模块、主题颜色或平台字体。

#### 字体与文字层级

| 文字角色 | 呈现规范 |
|---|---|
| 页面标题 | 一个内容页只保留一个主标题，使用统一标题档与半粗字重；子面板不得再次重复页名。 |
| 分组与详情标题 | 低于页面标题，靠字重和组间距区分；不同时叠加大字号、浓底色和粗边框。 |
| 导航、按钮、筛选项 | 使用正文或次正文档；说明字号不能承担主要导航和常用操作。选中态改变字重或语义底色，不改变字号和占位。 |
| 正文与字段值 | 默认使用正文档和常规字重；字段值优先于标签，长正文有舒展行高，列表行比长文紧凑。 |
| 日期、标签、来源说明 | 使用次正文或辅助档、次级文字色；计数贴近其所属对象，不另造标题层级。 |
| 技术标识与代码 | key、路径、JSON、协议内容使用等宽字体；自然语言正文使用 UI 字体，不因放在 `pre` 中就按代码排版。 |

- 字体大小、字重和行高按语义统一来自 Foundation / 设计 token；业务页不再各写一套 `font-size`，也不覆盖基础控件的默认文字尺寸。
- 标题、控件、正文和辅助信息保持稳定比例。全局字号调整时相应层级一起缩放，禁止部分固定 px、部分 rem 随设置变化而失去比例。
- 正文、次正文和说明形成清楚层级；小字只服务低频元数据，不能让导航、字段值和主要操作普遍变成小字。层级主要由字号、字重、间距共同表达，不靠一层层变淡。
- 比较视觉大小时同时看字体回退、实际行高、字重与行宽；Windows 和 macOS 的字形差异不通过擅自替换品牌字体解决。
- 正常阅读文字与状态提示在实际背景上的对比度至少为 4.5:1；语义警告色也要核对，不能仅凭 token 名称认定小字可读。

#### 间距、边框与控件比例

- 同一页的标题、工具栏、列表和详情沿共同内容边界对齐；页面外边距、组间距、行内间距分别使用共享间距档。
- 组间距大于组内间距；标题紧跟其内容，来源说明贴近所属正文，不能被无关留白隔开。
- 输入框、选择器和按钮在同一工具栏中等高；图标尺寸、内边距与文字档位匹配，文字操作不能被过大的图标或胶囊外框淹没。
- 用留白和轻分隔线组织连续列表；独立内容对象才使用卡片。卡片、代码块、空态和错误提示不层层套框，不用多个近似底色制造伪层级。
- 内容页的 `<EmptyState>` 与 `<ErrorState>` 直接放在共享内容容器（`contentGutterStyle()`）内全宽贴顶展示，禁止外包 `flex-1 items-center justify-center p-8` 把空态/错误态挤成局部居中框（由 `__tests__/unit/foundation-enforcement-gate.test.ts` AST 门禁校验）。
- 边框、背景、圆角和阴影使用语义 token；平面内容无需阴影，浮层与可交互表面的层级才使用对应阴影。
- 短内容不强加固定大高度或滚动条；列表与详情的滚动分别服务其内容，窄屏不能让筛选控件、正文或主要操作横向溢出。

#### 页面结构与阅读顺序

- 页头表达页面名称和必要的范围信息；常用操作集中在一个位置，危险操作与日常操作分开。壳与内部面板不能重复标题、刷新入口和用途说明。
- 默认筛选只展示高频条件；高级条件按需展开。工具栏优先保持搜索与主要动作可用，不把所有技术筛选平铺成超宽一行。
- 列表行优先显示名称、关键状态和必要时间；摘要、标识、多个计数与来源不同时争夺首屏。详情以正文或主要事实开头，变量、版本、原始结构及完整来源在相关折叠区保留。
- 字段标签使用辅助层级，字段值承担阅读重点；已经被标题、人物选择或分组表达的范围，不在每行重复。
- 首屏内容围绕用户当前任务组织；技术证据渐进展开，但失败、未知状态、截断和必要的恢复操作始终可达。

#### 数据状态与反馈

- 未连接、未读取、读取中、读取失败、成功无记录和筛选无匹配分别呈现；没有成功结果时不显示 `0 条`、零值统计或成功空态。
- 接口明确不支持某类证据时展示能力边界；不能为填满页面拼接其他来源记录，也不能转成成功空列表。测试应验证此边界，不能要求每页必须存在一条可点记录。
- 刷新失败有旧数据时保留结果并标明失败；无旧数据时显示失败及真实恢复入口，不再同时显示“没有记录”。
- 错误提示限于依赖该数据的区域，以紧凑文字和恢复操作表达；不相关的后台错误不能覆盖本页，也不以大卡片挤掉主要任务。
- 计数明确作用域：当前页、筛选结果或全量统计不能混用；未测量值显示未读取或未计量，不能补零。
- 时序信息先明确排序字段、日期时区和时间含义；计划、发布、执行时间不能互相替代。缺失时间明确为未记录，不用当前时刻或相邻记录补齐。
- 分页属于已读取快照的一部分。刷新失败时，已加载页、筛选、选中项和展开证据保持一致；未读取的下一页不能自动混入旧结果，当前筛选计数不能冒充全量。
- 层级列表只依据明确的同范围关系连接父子。父级未在当前已读页 / 筛选结果与记录确实未归属分别呈现；分页或搜索不能把命中子项隐去，也不能按名称补造父级。
- 跨来源信息区分本页已读记录、明确关联和其他诊断入口；不能因为放在同一页面就合并计数或暗示因果。缺少读取源与成功读取为空分别说明。
- 聚合对象包含多条有方向、版本或来源的定义时，首条摘要不能代表全部结论；详情保留各条定义及其范围，不把相反方向或不同版本静默合并。
- 业务要求唯一的状态出现多条记录时，保留各条并明确冲突；视图不能自行按时间、名称或图片挑选生效值。当前有界范围没读到状态，也不能补成默认或不存在。
- 混合来源的记录标识可能重名；选择、展开与焦点恢复应使用包含来源 / 类型作用域的稳定 key，不能只用显示名或共享对象 ID。局部来源失败不覆盖其他已读结果，也不能显示为成功零条。
- 保存注释或缓存名称与当前实体解析值分开标注；定位依赖真实响应和稳定 ID，不能按保存名重建关联。长标识可在列表缩略，详情和原始数据必须保留完整值。
- 脱敏占位、原文长度与已保存正文分别表达；不能用占位文字估算原文或 Token，也不能以当前定义重建历史。读取层存在空值回退时，空集合只说明返回范围，不证明历史输入从未存在。
- 默认值、解析回退值与实际观测值标明来源，不能混称实时状态；发生回退时提示与其影响的值一起显示，不能只把原因藏进原始数据。
- 字段缺失、显式空集合与解析失败是不同事实；是否回退旧字段必须服从既有读模型，不能为填充空白复活旧内容。各时间字段按自身含义标注，不能借对象收录日补内容发生日。
- 存储原文与解析 / 规范化后的值分开展示，不能把超出真实转换边界的原文当作运行态。样张遵守生产的转换和截断契约；需要检查更长或异常原文时放入明确标注的来源区，不改变运行态含义。
- 诊断页读取到不符合当前写入约束的已有记录时，标明异常并保留原始证据；复用现有校验事实源，不在视图复制另一套规则，不补值凑成合法记录，也不无声丢弃异常材料。
- 环境不可用、浏览器权限拒绝和生产查询失败分开解释；候选样张与接口契约替身不作为真实生产数据呈现。

## 一级界面与导航边界

- 持久存在的产品目的地、开发实验页和设置域都必须是**一级界面**：进入后替换产品主壳，采用类似 Settings 的单一侧栏 + 内容区结构；禁止保留产品 Primary Sidebar 后再叠加第二根功能侧栏。
- 禁止在一个一级界面里再嵌套一套承担页面跳转职责的二级导航（例如「Playground → 组件 → 按钮」）。需要独立验收、独立分享或独立恢复的故事必须提升为 Playground 一级入口。
- 任务域标题（如「设计」「Agent 实验」）只用于视觉分组，不是可折叠的二级菜单，也不承载额外页面层级；分组下的每个按钮都直接切换内容区。
- 当前页面内部允许使用**状态筛选**、分段控件和列表过滤（如「默认态 / 空态」「列表 / 敏感项」），但它们不能再承担另一个持久页面或工具入口的职责。
- 新增导航前先回答：它是否需要独立地址 / 独立验收 / 独立生命周期？如果是，放到一级；如果只是同一页面的状态，使用内联筛选，不新增二级页。
## 设计原则（布局与交互）

1. 气泡对话：用户右对齐圆角气泡，AI 左对齐 Markdown。
2. activeView 全屏：设置、Playground、技能、记忆和生活面进入独立工作区；DevPanel 可侧推。
3. 输入区卡片：居中 `max-w-3xl`（Alice 壳 Phase A）；克制工具条。
4. 生活面 / 工具面分离：侧栏偏工具；朋友圈、衣柜、名册、角色架走专用 View + 状态条入口，禁止首屏仪表盘。
5. hover 显辅助：消息操作、Token 等低频信息。
6. IME：`event.isComposing` 时不提交。

## 伴侣生活面

对照 `docs/requirements/frontend-companion-surfaces.md`。

| 面 | 心智 | 视觉 | 典型 View |
|----|------|------|-----------|
| 生活面 | 「她在过生活」 | 暖金、glass、卡片 | chat 状态条 / moments / assets / cast / shelf |
| 工具面 | 「我在用工具」 | 略冷、表单 | skills / memory / settings |

生活面优先 token：`--companion-accent-warm`、`--companion-surface`、`--companion-blur`、`--companion-shadow-card`、`--companion-catchup-*`。

组件要点：CompanionStatusBar ≈36px；Moments 卡片时间线；shelf 为换角主入口；场景背景仅 CSS（`CompanionSceneBackdrop`）。

---

## CSS Token（`src/index.css`）

新增 UI **必须**用变量，禁止硬编码选中色（如 `border-violet-500`）。

### 全局

| 组 | 变量 |
|----|------|
| 背景 | `--bg-primary` / `--bg-secondary` / `--bg-tertiary` / `--bg-inset` |
| 文字 | `--text-primary` / `--text-secondary` / `--text-muted` |
| 边框 | `--border-color` / `--border-subtle` |
| 卡片 | `--card-bg` / `--card-border` |
| 输入 | `--input-bg` / `--input-border`（`.theme-input`） |
| 语义 | `--accent` / `--accent-emphasis` / `--accent-subtle` / `--accent-fg` / `--success` / `--warning` / `--danger` |
| 圆角 | `--radius-sm` (6) / `--radius-md` (10) / `--radius-lg` (16) / `--radius-xl` (22) / `--radius-full` |
| 动效 | `--motion-fast` (150ms) / `--motion-normal` (220ms) / `--motion-slow` (280ms) / `--motion-ease` |
| 字体 | `--font-ui` / `--font-display` |
| 伴侣 | `--companion-*` |
| 消息 / 侧栏 | `--msg-*` / `--sidebar-*` / `--hover-overlay` |

### 浅色纸感（Phase 1）

`light` / `mist` / `golden` 对齐 Alice 纸白暖底；`dark` / `night-feast` / `blue-pool` 保留工具向深色。不强制改用户已选主题。

### 画布框与设置

| 层 | 实现 |
|----|------|
| 页面壳 | `--bg-primary`；侧栏可用 `--bg-secondary` |
| 内容卡 | `.settings-field`（`radius-md`） |
| 控件 | `.theme-input` + `border-radius: var(--radius-md)` |
| 选项芯片 | `.settings-option` + `data-selected` / `data-danger` |

网格：`repeat(auto-fill, minmax(7.5rem, 1fr))`。`FieldGroup` = 内容卡；`SectionTitle` 不加框。

---

## 动效约定

- View / 设置 section：`.view-transition` → `fade` + `--motion-fast`～`normal`
- 侧栏宽：`.sidebar-transition` → `--motion-normal`
- 主题切换：根容器背景 / 文字色 `transition` 用 `--motion-normal`（勿整页闪白）
- 展开列表：优先 max-height + opacity，忌 `display` 硬切

## 状态切换布局稳定性

- **Hover / focus / active / loading / 编辑 / 确认状态不得改变布局占位**：状态切换前后，相关元素及其周围内容的 `width`、`height`、`x`、`y` 和换行结果必须保持稳定。
- **操作槽必须预留**：默认状态没有显示编辑、删除、关闭等操作时，也必须预留这些按钮的完整宽度和高度。可以用 `opacity`、透明文字、覆盖层或 `visibility` 隐藏内容，但不得通过卸载元素、`display: none`、`width: 0` 或动态改变 padding 来释放空间。
- **同一位置原位替换**：日期与编辑 / 删除、添加与取消添加等互斥内容必须共用固定尺寸的容器；文字变更不能导致按钮或邻近正文横向、纵向跳动。
- **验证要求**：E2E 或浏览器验收必须比较状态切换前后的几何尺寸和相对位置，至少覆盖默认、hover / focus、取消和保存 / 确认路径；长文本、窄屏和深浅主题也不能破坏占位稳定性。

---

## 编码原则

- KISS / DRY / YAGNI；state 不可变更新。
- 组件文件约 500 行上限；Settings Phase 2 拆 `settings/*`。
- 下拉优先向上弹出。

## 流式输出

- 必须流式；`sendMessage` 的 `finally` 兜底 `setIsStreaming(false)`。

## 双层侧栏、图标注册单一事实源与 Chat 首屏/输入卡字号基线

- **人物世界 8 大切面图标唯一事实源（`src/shared/icon-registry.ts`）**：
  - `moments`（`companion.sparkles`）、`journal`（`companion.book`）、`keepsakes`（`companion.heart`）、`wardrobe`（`companion.palette`）、`culture`（`companion.flower`）、`home`（`companion.coffee`）、`cast`（`companion.people`）、`footprints`（`companion.compass`）统一在 `WORLD_SURFACE_ICON_KEYS` 登记并通过 `getWorldSurfaceIcon(surfaceId)` 暴露；
  - `NavigationRail.tsx` 与 `WorldHub.tsx` 必须同源消费 `getWorldSurfaceIcon`，严禁在页面中各自手写挑选不一致或繁琐写实的 `lucide-react` 图标。
- **双层左侧导航基线（`NavigationRail` + `PrimarySidebar`）**：
  - 最左导轨宽 `54px`，顶部固定 `36×36`（`size="md"`）伙伴头像切换入口；导轨图标统一 `20px`（`strokeWidth={1.65~1.7}`）、圆角热区 `38×38`（`rounded-[11px]`）、纵向间距 `gap-2`（8px）；
  - 严禁在按钮上写内联 `style={{ background: 'transparent' }}` 压死 hover 状态；悬停必须有即时底色反馈与 0 延迟右侧胶囊 `RailTooltip`；
  - 旁侧会话栏保留柔和浅绿胶囊「+ 新对话」大按钮 + 右侧搜索图标，角色名右侧不加误导性下拉小箭头 `▾`，会话列表采用单行常规字重（`font-normal`，选中态 `font-medium`）与 `py-2 mb-1` 舒展行距。
- **Chat 输入卡片（`ChatComposer`）与空态欢迎屏（`ChatWelcome`）收口基线**：
  - **禁止框外“双下巴”**：附件、生图、审批模式（`ChatApprovalControl`，自动审批固定使用 `ShieldCheck` 而非刷新箭头 `RefreshCw`）、项目工作区选择（`projectControl`）与右侧模型标签统一收纳在 `ChatComposer` **卡片内部底栏**，严禁在输入框外部下方再悬挂第二排项目/Debug 工具行；
  - **字号梯度固定**：欢迎屏主标题 `2rem`、角色第一人称台词 `15px`、上方 3 颗纯对话提示词胶囊 `12.5px`、输入框正文 `!text-[14px] leading-relaxed`、输入框底栏辅助控件 `12px`、下方单条最新动态轻卡正文 `13.5px`（时间栏 `11.5px`，不加 AI 星星装饰标，操作按钮收为纯图标）。

## 滚动条

- **全局统一基线（`src/index.css`）**：所有滚动容器默认继承 6px 全圆角悬停显现细条（静止透明、悬停显现、隐藏 Windows 上下箭头）；严禁使用 `scrollbar-thin`（会触发构建层生成 `scrollbar-width: thin`，导致 Chromium 121+ 退回 Windows 原生带箭头滚动条）。
- **主视口滚动容器**（Chat 消息流、人物世界、设置、Playground）：统一挂 `scrollbar-hover scrollbar-stable`（恒定预留 6px 透明槽，防居中内容跳动）。
- **嵌套长文块 / Debug 侧栏列表**：挂 `scrollbar-hover`（含 `overscroll-behavior: contain` 防滚动穿透）；终端/长日志需常驻提示时加 `scrollbar-always`；横向标签条用 `no-scrollbar`。
- 禁止靠「悬停才从 width:0 变成有宽度」实现隐藏——会挤动正文布局。
- 禁止为「好看」给短内容强加 overflow 滚轮。

## 双栏工作台、单层白卡与信息降噪基线（2026-11-27）

- **单层白卡原则（杜绝框中框与竖线网格）**：`SurfaceCard` 白卡内部只能用留白、内缩横线（不封死到卡边）或极轻内缩圆角选中态组织层次；禁止在白卡内部再嵌套带 `border` 的灰底圆角盒（代码块/JSON 预览除外）。指标条（复用 `MetricStrip`）与键值列表一律不画竖线。
- **双栏工作台「单一滚动容器」铁律**：左右分栏工作台必须在壳层开启 `panelOwnsScroll`，且从 `<main>` 到双栏网格之间的**每一层包装容器**都必须透传 `flex min-h-0 flex-1 flex-col`，网格容器固定带 `overflow-hidden lg:grid-rows-[minmax(0,1fr)]`；严禁在白卡内部再套 `max-h-[240px] overflow-y-auto` 与外栏抢滚轮，超长列表改用「展开其余 N 项」或一键「并排排查」模式。
- **同行控件底色一致与薄白卡防折行**：同一工具栏内的搜索框、`DateField` 与操作按钮底色 token 必须统一（禁止单个控件硬编码纯白 `var(--input-bg)` 漂浮在透明底同行控件中）；左栏 44px 薄白卡列表（含 `>` 可展开分组卡）主标识与计数必须加 `whitespace-nowrap shrink-0`，只允许次要文本 `truncate`。
- **文案去工程黑话与图标降噪**：UI 禁止暴露内部实现词（如 `报文`、`历史骨架`、`任务原始信息`），统一用直白中文（`原文`、`历史记录`、`本轮概览`）；高频弱状态（工具调用次数、异常标记）优先用小图标 + 悬停说明，不铺满文字胶囊；长 ID（如 `sessionId`）提供一键复制完整值入口方便排障。

## 可拖分界

- 侧栏宽 / 右坞宽 / 文件树↔预览 / 审阅列表↔diff：用 `ResizeHandle` + `usePersistedNumber`（`layout.*` localStorage）。
- 有 min/max；拖动热区用 `.resize-handle`，勿自造粗分割条。

## 快捷键

| 快捷键 | 功能 |
|--------|------|
| `Ctrl+N` | 新建会话 |
| `Ctrl+B` | 切换侧边栏 |
| `Ctrl+F` | 搜索消息 |
| `Ctrl+,` | 设置 |
| `Ctrl+Shift+D` | 调试面板 |
| `Ctrl+Shift+M` | 记忆 |
| `Ctrl+Shift+K` | 技能 |
| `Esc` | 关闭面板、搜索或回到 chat |

## 验收

深色 + 至少一种浅色（`light` 或 `golden`）：溢出 / 遮挡 / 硬切 / 左侧色条 / 主要交互可点。


---

## Playground 量化设计与交互审计

本节把外部设计 / 交互审计规则合并为本项目唯一前端审计入口；不再创建重复的“审美体检”或“交互巡检” Skill。

### 适用范围与边界

适用于：新增或修改 Playground Foundation 故事、产品体验候选、页面组合和交互状态。

- Playground 是隔离候选，不得默认读写真实会话、设置、LLM、MCP 或生产数据。
- 未经用户明确确认，不得把候选方案回流正式 Chat、Settings、Sidebar 或人物世界。
- 只改未通过项；不整体重做；不删除代码或视觉元素而不说明原因。
- 品牌色、Logo、字体族属于品牌资产，修改前必须征得用户确认。

### 固定审计流程

1. **先盘点**：列出主要页面 / Story、入口组件、异步请求、危险操作和公共样式。
2. **读取事实源**：检查 `src/index.css`、主题变量、Foundation 注册表、正式组件和相关施工合同。
3. **量化审计**：每项输出“通过 / 不通过 / 不适用”，附绝对文件路径、行号、具体值和触发场景。
4. **按一类问题修改**：一次只改一类问题，改完立刻运行相关测试和检查。
5. **完整验收**：走默认态、空态、错误态、窄宽、深色 / 浅色、键盘和失败路径。

### 布局规范的归属与检查

- Playground「基础 → 设计语言 → 布局与间距」承载可查看的布局基线；Foundation 实现共享布局契约；产品体验只组合数据和业务动作。本 Skill 约束开发与验收流程，不维护第二份设计数值表。
- 数值从实际 token / 共享布局定义读取；设计语言样张不得复制另一套 padding、最大宽度或断点作为事实源。新增定义须同步组件资产与故事注册表，登记不等于证明调用方已复用。
- 同类列表与详情由同一内容容器拥有外边距。详情页统一通过共享 `readingContentStyle()` 或等宽居中容器呈现，返回按钮、右侧操作按钮、标题、正文和媒体外框共用同一居中阅读边界，避免宽屏下操作按钮悬在页面中段或右侧大片留白。
- 详情对齐统一由共享 `readingContentStyle()` 决定；不得在局部组件里用内联 `marginInline` 或手写 `mx-auto` 覆盖共享详情样式。空状态、模态框、图片预览和固定格式画布按各自契约验收。
- 共享媒体控件通过明确的无内边距接口表达展示边界，不用局部 `p-0` / `!p-0` 覆盖通用按钮尺寸。候选接口不得改变正式组件默认行为。
- 源码检查验证真实调用及局部覆盖，不仅检查 import 或注册表。浏览器检查同级边界误差不超过 2 CSS px；hover / 非 hover 时控件外框和相邻元素位移不超过 1 CSS px。
- 深浅主题、窄宽窗口、200% 缩放、长文本、图片待加载 / 成功 / 失败均需可达；检查横向溢出、局部滚动、键盘返回及原列表焦点 / 滚动恢复。审计记录必须区分已验证、待实现和不适用。

### 设计令牌与裸值

审计必须盘点颜色、字号、字重、间距、圆角、阴影、动效和断点的变量 / Tailwind 值 / 裸值。

- 页面级间距优先使用 8 的倍数；控件内部允许 4 的倍数半档；1–3px 只能用于边框、分隔线或视觉校正并说明原因。
- 同一语义必须只有一个变量来源；主行动色按页面收拢为一个，`success` / `warning` / `danger` / `--companion-accent-warm` 属于不同语义，不算重复主色。
- 矩形控件最多两档语义圆角；头像、状态点、圆形图标按钮和胶囊标签另计。
- 核心页面层级不超过三档；辅助文字可以是功能层，但不得制造新的主视觉层级。
- 一个视觉块只回答一个问题，信息按重要性分层：主任务先于辅助信息，次要元数据进入详情或按需状态，不得把名称、说明、状态和操作无差别堆在同一块。
- 新规范落地时必须回头修旧 Playground 页，不能只约束新增代码。同类对象用独立卡片，不把多条记录塞进一张大卡或用 divide-y 内部分割行冒充层级；文字链操作优先改成图标按钮。
- Playground UI 改动交付前，至少扫一遍设置、记忆、Skills、MCP、权限和当前相关页，确认没有新的“一块回答多个问题”回归。
- 优先把颜色、圆角、阴影、页面级间距和 Foundation 共享 padding 收进 CSS 变量；协议值、SVG 坐标和有明确业务含义的一次性尺寸不强行抽象。
- 发现阴影、渐变或分隔线时先说明用途；无法证明用途的进入删除候选，经过截图 / 主题对比后再删，不能直接批量删除。

### 交互巡检清单

- 数据视图必须有加载、空、错误三态；空态说明下一步，不只写“暂无数据”。
- 点击后 100ms 内必须有视觉反馈；超过 1 秒显示处理中线索；长任务显示真实阶段、进度或可取消入口，不伪造 ETA。
- 提交类操作必须防重复提交；危险操作优先真实可撤销，若涉及回收站 / 软删除等后端契约，先给方案并获确认。
- 前置条件不满足时禁用并说明缺什么；危险操作与常用操作分组，不肩并肩抢主视觉。
- 互斥用单选，多选用复选框，立即生效用开关；选项未超一屏时不强行使用下拉。
- 弹窗逐个判断是否必要；能用页内提示解决的，不新增弹窗。
- 按钮文案写清动作和后果；错误文案面向用户并给补救办法，不暴露状态码、字段名或内部路径。
- 同类按钮、输入框、卡片、Toast、Dialog 必须复用 Foundation 实现、token 和无障碍行为。
- 图片提供 `alt` 和适合尺寸；文本截断有省略方案；200% 缩放、键盘焦点和窄宽布局可用。
- 有图表时标注关键数字、单位、时间范围和空态；无图表时标记“不适用”。

### 审计报告格式

```text
现状盘点：页面 / Story、设计变量、异步点、危险操作
逐项审计：通过 / 不通过 / 不适用 + 文件行号 + 数值证据
已修复：现象 + 判据 + 改法 + 前后具体值 + 验证
遗留问题：需要设计或产品决策的事项 + 建议方案
```

### 交付门禁

- 不接受“先做简版”；范围过大时在动手前缩小范围，并写明明确不做项。
- 不留 TODO 占位、假数据空函数或只有界面没有逻辑的正式按钮；Playground fixture 必须明确标注为样张 / 隔离实验。
- 不用“感觉更好看了”作为结论；必须有数值、代码、截图或交互证据。


### 交互审计证据与修复规则

开始巡检前，先列出主要用户流程、所有异步请求点、持久化点和危险操作点；不能只按组件文件逐个看，因为交互问题通常发生在状态流转和调用链上。

每条不通过结论必须按以下格式记录：

```text
现象：用户在什么场景看到或触发了什么行为
判据：违反了哪条规则，证据是什么（文件、行号、状态或时序）
改法：最小完整修复，以及需要回归的成功 / 失败路径
```

交互状态要求：

- 数据视图的加载、空、错误三态必须分别可达；错误态要说明用户能做什么，空态要提供下一步动作。
- 提交、保存、发送、创建和连接类操作在第一次点击后立即进入 pending，并在请求完成、失败或取消前阻止重复提交；不能只依赖按钮文案变化。
- 异步操作超过 1 秒必须显示真实进行中状态；接近 10 秒或更久时显示当前阶段、可取消入口或明确的等待原因，不伪造百分比和预计时间。
- 任何删除、清空、断开或覆盖操作都必须明确后果；需要撤销或回收站时，先确认后端软删除 / 恢复契约，再实施真实可用的撤销，不做只有样式的假 Toast。
- 前置条件不满足时优先禁用操作并说明缺失条件；不要让用户点击后才得到可预见的校验错误。
- 危险操作与常用操作必须在布局和视觉层级上分组，危险按钮不能与主行动按钮并排同色同重。
- 互斥选项用单选或 segmented control，多选用复选框，立即生效的二值设置用开关；选项未超过一屏时不强行使用下拉菜单。
- 每个弹窗都要回答“如果不弹，页内提示是否足够”；能用页内提示完成的，不新增对话框。确认框不能替代撤销机制。
- 按钮文案必须包含动作和必要后果，例如“删除这 3 条记录”，不能使用脱离上下文的“确定”。错误文案面向用户，至少包含原因和补救动作，不暴露状态码、数据库字段、堆栈或内部路径。
- 同一问题只询问一次；用户上次的安全选择、筛选条件、视图偏好或非敏感输入应在有明确作用域和隐私边界时恢复为默认值。

修复约束：

- 一次只修改一类交互问题，改完立即验证对应路径；不得同时改状态机、视觉层和数据契约后再猜是哪一处生效。
- 涉及 IPC、存储、回收站、软删除、恢复或权限契约时，先补完整方案和影响范围，再获得用户确认后实施。
- 交互审计不以“元素存在”作为通过；必须验证点击、键盘、加载、空、错误、取消、重复点击和恢复路径。
- Playground 的异步和危险操作默认使用隔离 fixture，并明确标注样张；不得把假成功状态带入正式产品。

### 设计系统 2.0 表面语言基线（全站统一标准）

所有正式表面（Chat、右侧工作区、设置、人物世界）遵循同一套底层表面语言，禁止在业务页面另造一套皮肤：

1. **柔光聚焦，不用生硬实线**：所有输入框与主交互卡统一采用柔和边框提亮 + `3px` 极淡主色柔光晕（`color-mix(in srgb, var(--accent) 10%, transparent)`），禁止使用生硬的 `focus-within:outline-1`。
2. **圆角内缩浮层菜单**：所有弹出菜单容器使用 `rounded-lg border p-1 shadow-lg`（背景 `var(--dropdown-bg)`），所有菜单项自带 `rounded-md px-2.5 py-1.5`，禁止悬停/选中底色贴边切齐直角。
3. **去竖线工具栏与主次分明 CTA**：工具栏用自然间距与轻胶囊形态区分，禁止手写机械 `|` 竖线分割；新建等行动按钮采用轻透微浮胶囊，把主题强调底色明确留给当前选中态。
4. **轻盈悬停滚动条与单层滚动槽**：全局悬停滚动条采用低对比度浓度（`14%` / `28%` `--text-muted` 混色），嵌入父级滚动区的面板（如 `WorldHub` 中的 `MomentsPanel`）禁止套第二层 `overflow-y-auto`。
5. **Foundation 布局与媒体单一事实源**：阅读信息流（如朋友圈）统一使用 `readingContentStyle('world')`；画廊、衣柜与家居统一使用 `mediaFrameStyle`（`card` / `portrait` / `portraitHero` / `overview` / `scene`，其中 `overview` 与 `scene` 上限 `560px`）与 `LAYOUT_CLASSES.cardGrid` / `portraitGrid`，禁止手写裸 `aspect-[...]`；由 `foundation-enforcement-gate.test.ts` 在提交门禁自动拦截。
