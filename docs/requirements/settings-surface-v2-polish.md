# 施工合同：设置体系 2.0 表面语言统一与信息架构收口

> 生命周期：已完成施工快照（冻结）

- **状态**：生命周期：已完成施工快照（冻结）
- **依据**：`agent-skills/frontend-guidelines.md`（七公理、排版与信息呈现规范、设计系统 2.0 表面语言基线）、用户 2026-11-25 视觉走查反馈

---

## 1. Why（问题与目标）

对照 Chat 页与右侧工作区，当前设置体系存在以下系统性失衡：

1. **多层套框与色块堆叠**：`ModelConnectionList`、`ModelConnectionCard`、`CompanionSettingsContent` 出现最多 4 层嵌套圆角边框与近似色块；`SettingSwitch` 开启时整行铺满 `--accent-subtle` 浅绿底色，导致「关于」「伙伴与相处」出现“白卡套绿条”的沉重观感。
2. **字号与字体梯度割裂**：页头使用 `--font-display` 衬线体，但卡片内表单标签掉到 `10px`、下拉框 `11px`、`ScopeBadge` 仅 `9px`，违反“衬线勿污染表单”“小字不承担表单与主要操作”。
3. **冗余装饰与信息架构错配**：
   - 各行重复贴 `本机` / `伙伴` / `全局` 标签；侧栏选中态保留下钻语义的 `>` 箭头；「关于」使用问号图标，外观页使用问号与眼睛图标。
   - 「对话氛围壁纸 + 透明度」属于外观设置却藏在「伙伴与相处」底部；「伙伴与相处」第三张卡混杂提醒、朋友圈策略、主动问候、壁纸四维内容；「日常 / 高级」分组不够准确。
   - 跨页皮肤与密度不统一：`PermissionRulesEditor` 折叠条无卡片容器而 `ModelAdvancedSettings` 有 `SettingCard`；`MemoryPanel` 紧凑行 hover 时操作按钮与日期产生渐变重影重叠；`SkillListCard` 信息过薄、刷新按钮孤立；`McpServiceList` 空态未复用 Foundation `<EmptyState>`。

**目标**：在不改变任何 IPC、设置键名、持久化契约和既有 `data-testid` / 无障碍角色的前提下，将设置 9 个子页收口为与 Chat / 右侧工作区一致的克制、单层、高可读 2.0 表面语言。

---

## 2. What（完整改造范围）

### 2.1 共享基础设施与导航外壳
- **`src/components/settings/SettingsFields.tsx`**：
  - `SettingsPageHeader` 主标题改用 `--font-ui`（`text-[20px] font-semibold tracking-tight`），描述 `text-[13px]`。
  - 新增 `SettingGroup`（外置卡片上方克制分组标题）。
  - `SettingCard` 收口为干净的单层轻边容器（支持可选 `noPadding`）。
  - `SettingSwitch` 移除开启态整行浅绿底色，正文统一 `13.5px` / `12px`。
  - `SettingRow` 提升正文梯度至 `13.5px` / `12px`；`ScopeBadge` 保留导出且字号提升至 `11px`，页面不再重复贴纸。
- **`src/components/settings/SettingsLayout.tsx`**：
  - 侧栏分组重组为三组：`偏好`（外观与界面、伙伴与相处）、`能力与记忆`（模型、记忆、Skills、MCP）、`安全与数据`（权限与自动化、数据与隐私），底部固定 `关于 My Agent`（图标改 `Info`）。
  - 移除侧栏导航选中态右侧 `>` 箭头，宽度 `220px`。
- **`src/components/foundation/EmptyState.tsx`**：
  - 增加可选 `as?: 'section' | 'div'`（默认 `'section'`）与 `testId?: string`，使 MCP 空态可复用 Foundation `<EmptyState>` 而不破坏按 `<section>` 统计服务卡的现有测试。
- **`src/shared/settings-page-headers.ts`**：更新 `appearance.description` 纳入聊天氛围壁纸说明。

### 2.2 九大设置页与 Playground 候选同步
1. **外观与界面**（`AppearanceSettingsContent.tsx` + `SettingsPanel.tsx` + `SettingsExperienceCandidate.tsx`）：
   - 修复图标语义（`Globe`、`Type`、`Image`）；主题卡增加双色预览块与清晰字号；「界面语言」并入「显示与语言」卡片轻分隔行；迁入「对话氛围壁纸」开关与透明度滑块。
2. **伙伴与相处**（`CompanionSettingsContent.tsx`）：
   - 移除壁纸配置；拆分为「当前伙伴与回答方式」「提醒与主动问候」「朋友圈发布（基础设置常显 + 高级发布策略分区清晰分隔）」三张职责单一的卡片，全量去除 `10px` 标签与重复 `ScopeBadge`。
3. **模型**（`ModelConnectionList.tsx`、`ModelConnectionCard.tsx`、`ModelUsageArrangements.tsx`、`ModelAdvancedSettings.tsx`）：
   - `ModelConnectionList` 去掉最外层 `SettingCard`（4 层边框降为 2 层），空态接入 Foundation `<EmptyState as="div">`；`ModelConnectionCard` 内部模型列表改用 `divide-y` 分隔行与 `SettingSwitch compact`，分离删除按钮与常用操作，补齐「填写模型 ID」输入框边框；路由行去掉多余拖拽图标与重复 `ScopeBadge`；高级设置文案与字号对齐。
4. **记忆**（`MemoryPanel.tsx`）：
   - 修复紧凑列表右侧日期与 hover 编辑/删除按钮透明度渐变重叠重影 Bug（改为严格互斥 `invisible` / `visible`，保留原位固定槽位）。
5. **数据与隐私**（`DataSettingsContent.tsx`）：提升操作卡与备份清单字号至 `12px / 13px`。
6. **权限与自动化**（`PermissionSettingsContent.tsx`、`PermissionRulesEditor.tsx`）：去除重复 `ScopeBadge`，提升字号，`PermissionRulesEditor` 外层统一包裹 `SettingCard`，`full-access` 态改用柔和警告条。
7. **Skills**（`SkillsPanel.tsx`、`SkillViews.tsx`）：补齐列表顶部计数与带边框刷新按钮，空态接入 `<EmptyState>`，`SkillListCard` 补充 `description` 摘要与来源标。
8. **MCP**（`McpServiceList.tsx`）：空态接入 Foundation `<EmptyState as="div" variant="card">` 与引导文案。
9. **关于 My Agent**（`AboutSettingsContent.tsx`）：去除重复 `scope="本机"`，提升元信息字号，消除白卡套绿框。

### 2.3 E2E 测试顺序同步
- `__tests__/e2e/chat.test.ts`（第 5052 行）与 `__tests__/e2e/design-language.test.ts`（第 11、99 行）同步新的设置导航顺序。

---

## 3. 不做什么（边界）

- 不修改任何 IPC 频道、Electron 主进程逻辑、持久化键名或后端校验规则。
- 不删改任何既有 `data-testid` 契约与键盘无障碍行为。

---

## 4. 验收标准

1. `npx tsc --noEmit` 通过。
2. 相关单元测试全部通过：`settings-header-embedding.test.ts`、`foundation-enforcement-gate.test.ts`、`ui-component-registry.test.ts`、`content-layout.test.ts`、`empty-state-alignment.test.ts`、`skill-views.test.ts`。
3. `npm run arch:check` 通过。
4. 前端构建（`npm run build` / `npx vite build`）通过。
