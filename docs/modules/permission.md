# 权限（permission）

2026-12-04 复核（二）：`url-fetch.ts` 撤销独立 `fetch()` 调用，统一并入 `utils/restricted-fetch.ts` 固定 DNS 解析 IP 连接并消费 `ToolContext.signal`（消除 DNS 重绑定 TOCTOU 窗口）；`file-write.ts` 与 `ToolRegistry` 统一输出结构化 `isError: true` + `ToolErrorCode`（`sandbox_blocked` / `permission_denied` / `invalid_args` 等）。

2026-12-04 复核：权限事实源与子 Agent 隔离收口——`agent/loop.ts` 对 `needsConfirm && !confirmTool` 实施 Fail-Closed 拒绝并对 `toolContext.readOnly` 做执行期动态元数据复验；`agent/subagent.ts` 只读白名单收紧至 `isReadOnly === true`；`agent/subagent-registry.ts` 强校验 `continueSubAgent` 调用方 `sessionId` 归属与只降不升权限收敛；`sandbox/effective-sandbox.ts` 新增 `resolveToolSandboxMode(ctx)` 作为 `ToolRegistry` 与 8 个内置工具的唯一沙箱来源（`no-global-sandbox-in-tools.yml` AST 门禁护航）。

2026-12-03 复核（二）：`file-read.ts` 对 >256KB 大文件在显式提供 `line_start`/`line_end` 时改为受 `MAX_RESULT_CHARS` 限制的流式逐行读取（仍先经 `checkFileReadSandbox` 沙箱守卫）；`file-delete.ts` 清理注释与工具描述中误列于永久删除白名单的 `.git`，与 `isBypassImmuneDeleteTarget` 永久禁止删除 `.git` 的实现保持一致。

2026-12-03 复核：新增内置工具 `companion_set_app_icon` 已纳入 `DOMAIN_TOOL_POLICIES` 双端门禁；`shell-exec.ts` 保持既有工作区边界与取消信号契约。

文件变更在发出操作前复核本次工具取消信号。Shell 与 MCP 接收同一信号，已经发出的外部写入需要通过实际状态确认。

Manifest 实际授权（2026-11-17）：全局工具只保存实现，每次执行验证主进程注入的 Domain / allow / deny / requiredPermissions、Agent 与人物绑定。内置朋友圈同名入口由宿主适配器接管；模型调用目录外工具进入统一拒绝和熔断路径。

## 当前审计缺口（2026-11-17）

特权 IPC 由主进程统一验证窗体登记、主框架身份和当前文档地址。设置、MCP、升级及动态确认均复用该边界。 完整证据见 [源码审计报告](../../_archive/audits/2026-11-17-architecture-source-audit.md)，活跃处置见 WISH-050。

## 已落地能力：工具依赖边界

2026-11-17 文件与 Shell 工具从 `workspace/workspace-root.ts` 取得已验证工作区，工具实现通过 `tools/subagent-executor.ts` 执行端口调用子 Agent。执行器由 Runtime 装配，未装配即拒绝执行；子 Agent 仍沿现有权限引擎执行，结构测试阻止工具反向导入 Runtime。

## 一句话

决定工具/命令能否执行、是否要用户确认，把破坏性操作挡在执行前。

## 边界

image_generate 按文件写入接受现有审批，不能因为是模型调用就视为只读。工具只接受主进程注入的已选项目 workspaceRoot，要求与 workdir 的真实路径一致；配置读取后、收费请求前以及最终提交前复核权限和目标。即使完全访问模式也不取消项目限定、拒绝符号链接及禁止覆盖已有文件的约束；请求期间出现同名文件时保留用户文件并失败，不自动重新生成。

**做**：PermissionEngine 责任链、对话页审批模式（confirm-all / auto / full-access）、由审批模式推导的有效沙箱、命令分级与路径守卫、审批记录、确认 IPC/UI、settings 中 permissionRules 与可视化编辑器、Terminal / shell / MCP 子进程凭据隔离和安全日志脱敏。
**不做**：设置页独立沙箱开关（已移除）；OS 级 Shell 强隔离；Python 嵌入解释器沙箱。后两项是 DEC-037 明确非目标，不是待补工程债；只有威胁模型触发条件变化时才重新立项。

## 短 Why

桌面 Agent 能碰文件与 shell，默认必须偏保守；权限是安全控制面，不是「工具元数据上的装饰字段」。

## 主入口

| 类型 | 位置 |
|------|------|
| UI | **对话页输入区审批模式**（主入口：确认策略 + 有效沙箱）；确认弹窗；设置页规则表单 + 默认执行模式 |
| IPC | tool confirm 请求/应答；settings.executionMode |
| 运行时 | Agent Loop 调权限引擎后再 execute |
| 工具 | `resolveToolSandboxMode(ctx)` → `file-path-guard` / `checkCommandPermission`（脱离 Loop 场景才回退 `loadEffectiveSandbox()`） |

## 依赖

- **依赖**：sandbox（effective-sandbox / policy / exec-policy / command-guard / approval-store）、settings-store、loop
- **被依赖**：所有破坏性/未知工具执行路径、Eval 权限向场景

## 不变量

- 未声明安全时 **fail-closed**（偏拒绝/需确认，不偏默许）
- 权限只降不升（含子 Agent）
- 确认超时必须清理监听并默认拒绝，避免悬挂
- shell 不得绕过引擎自行放行
- **有效沙箱由 executionMode 推导**：full-access → 放开路径；其余 → workspace-write

## 必读文件

- `electron/main/sandbox/effective-sandbox.ts`
- `electron/main/sandbox/permission-engine.ts`
- `electron/main/sandbox/policy.ts`
- `electron/main/sandbox/file-path-guard.ts`
- `electron/main/sandbox/command-guard.ts`
- `electron/main/agent/loop.ts`（确认与执行衔接）
- `electron/main/tools/builtins/shell-exec.ts`
- `agent-skills/security-checklist.md`

## 必测点

- 文件规则：Loop / Debug 预检与 Registry 执行前复核；修改、删除及旧 path 规则、逻辑与真实路径、目录子项、无交互拒绝、一次性确认失效和重启载入。入口为 `sandbox/file-tool-permission.ts`，补丁目标来自 `utils/patch-target.ts`。

- 责任链：不可绕过硬边界（危险 / 越界路径 / 控制符 / cwd）→ 自定义规则 → 审批库 → ask 规则 → 分级 / 沙箱 → 默认
- `resolveEffectiveSandbox`：full-access vs 其他
- confirm 批准/拒绝/超时
- 单测：`permission-engine` / `effective-sandbox`；Eval：F01 等权限场景

## 已落地能力

对话审批入口由 ChatApprovalControl 共享，内部复用 Foundation ActionButton；正式写入仍走 settings.set executionMode 和主进程高风险确认，不在 Renderer 绕过确认。仅保存成功后回显新模式，失败 / 取消保留旧值并可重试；在途拒绝重复提交。菜单支持方向键、Home / End、Escape 和焦点回收，入口固定尺寸。Playground 仅展示禁用的同源入口，不改真实权限。

- 正式设置的默认审批方式与自定义规则保存使用独立在途计数，保存期间拒绝设置内切页、离开设置、窗口重载和退出；成功或失败均释放计数，失败由原表单保留草稿并重试，不自动重放权限请求。真实 Electron 验证规则写入后完整重启恢复。不承诺未提交草稿强退恢复，不改变权限引擎、校验或热更新行为。

状态：`已落地` · `部分` · `缺口`。能力增删或行为变了 → **同轮改本表**。

| 能力 | 状态 | 入口 / 落点 |
|------|------|-------------|
| PermissionEngine 责任链 | 已落地 | `sandbox/permission-engine.ts` |
| 对话页审批模式 | 已落地 | 输入区 · `executionMode`（含 full-access） |
| 有效沙箱（由审批模式推导） | 已落地 | `effective-sandbox.ts` · write/edit/patch/shell |
| 命令分级 + 路径守卫 | 已落地 | `command-guard` · `shell_exec`；硬边界先于 allow / 审批；危险规则大小写不敏感且 full-access 仍 bypass-immune |
| 文件读写路径沙箱 | 已落地 | `file-path-guard`；read / search / write / edit / delete / patch 共用；realpath / symlink / `ToolContext.workdir` 边界；永久删除白名单只检查工作区内部相对路径，不继承系统 `/tmp` 等祖先目录；非 full-access 读写均绑定工作区，凭据文件 fail-closed |
| 启动恢复工作区根 | 已落地 | `project:get` → `applyProject` |
| 用户确认 IPC + 超时拒绝 | 已落地 | tool confirm · 监听清理 |
| 确认弹窗组件（Chat + Playground） | 已落地 | `PermissionConfirmCard` · 串行队列 |
| 确认 ≠ 绕过沙箱 | 已落地 | 拦截文案明示改路径或对话页「完全访问」 |
| `permissionRules` 热更新 | 已落地 | settings |
| 权限规则可视化编辑器 | 已落地 | 设置「安全与权限」· `PermissionRulesEditor` |
| 权限规则 demo 回流 | 已落地 | 正式与 Playground 共用 `PermissionSettingsContent` / `PermissionRulesEditor`；草稿保存前由主进程严格校验 |
| 自定义规则交互 | 已落地 | 正式设置与 Playground 共用 `PermissionRulesEditor`：默认收起；展开显示独立规则卡片，外层仅作无卡片折叠分组；添加入口位于列表下方，二次点击向下展开表单；固定尺寸入口原位切换“添加 / 取消添加”，hover / 取消不改变已有规则和入口位置；空白禁存；正式入口保存走 `settings:set('permissionRules')`，失败保留草稿和原规则 |
| 原生文件操作规则 | 已落地 | `file-tool-permission.ts` · 修改 / 删除 / 旧 path，Loop 与 Debug 确认、Registry 执行前复核；目录扫描有界，凭据按调用一次性消费 |
| 权限与沙箱生产资产目录 | 已落地 | `sandbox/asset-registry.ts` · Debug「提示词管理器 → 权限与沙箱」 |
| 安全日志元数据化 | 已落地 | `logger.ts` · 命令 / 路径 / 记忆内容只留长度或短指纹 |
| 子进程环境凭据隔离 | 已落地 | `safe-process-env.ts` · Terminal / shell_exec / Git / MCP stdio / Eval Runner |
| Headless 安全批准 | 已落地 | `tools/headless-policy.ts` · 宿主目录和实际执行共用只读限制，拒绝动态权限类型、Shell、子 Agent 与继续任务 |

## 文件规则执行范围

`file-write` 覆盖 file_write / file_edit / apply_patch，`file-delete` 覆盖 file_delete；旧 `path` 同时覆盖这些操作与 file_read。规则优先级为 deny > ask > allow，不能覆盖工作区硬边界。目录删除检查子项，超过 1024 个目标或无法完整读取时拒绝；不跟随目录链接递归删除。Shell、MCP 和目录搜索仍由各自规则管理，不承诺用文件规则分析任意命令或第三方工具的副作用。

Loop 和 Debug 命中 ask 后必须明确确认；Registry 在执行前重查目标、规则和当次参数。确认凭据仅在主进程内保有对象身份，绑定会话及规则快照且一次性消费，不接受 Renderer 提供的 JSON 授权。内置权限目录从实际工具映射和优先级常量生成，责任链版本为 1.1.0。规则卡片与添加草稿已进入正式设置入口；Playground 仍只更新本地列表，不写真实权限 IPC。


## 相关决策

- `DEC-011`：权限与沙箱参考成熟 Agent 的纵深防御原则。
- `DEC-027`：PermissionEngine 接入 Agent Loop 主流程。
- `DEC-037`：当前威胁模型不引入 OS 级 Shell 强隔离或 Python 嵌入沙箱。

## 现状 / 缺口

**现状**：工具 metadata 先经过运行时解析，再进入硬边界与五层业务责任链，已接 Loop；非 `full-access` 的 `file_read` / `code_search` 也绑定当前工作区并保护常见凭据文件；子进程默认过滤主进程环境中的 API Key / Token / Secret，日志不再落盘命令正文、权限 pattern/reason、原始路径或记忆正文；文件写入、编辑、删除和 patch 统一经过有效沙箱与工作区路径守卫，用户确认不会绕过路径边界；Headless 无交互确认时只自动批准明确只读工具；设置页不再提供独立沙箱开关；内置策略可在 Debug 只读追踪来源、版本、指纹和依赖。
**缺口**：更细的产品向权限说明文案。Shell 解释器语义、symlink TOCTOU 和子进程派生属于当前威胁模型明确接受的剩余风险；继续维持应用层 fail-closed 防线，不把 OS/嵌入级强隔离列为待办（DEC-037）。
