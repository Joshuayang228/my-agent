# 施工合同：人物世界带图管线收口与一致性修复

> 状态：已完成施工快照（冻结）
> 生命周期：已完成施工快照（冻结）  
> 关联前序合同：[product-visual-consistency-v1.md](./product-visual-consistency-v1.md)、[companion-autonomous-moment-media-v1.md](./companion-autonomous-moment-media-v1.md)、[world-six-surfaces-production-rollout-v1.md](./world-six-surfaces-production-rollout-v1.md)

## 1. Why（第一性原理与五类元根因）

人物世界的核心定位是「TA 自己在过生活」，图片必须由角色在生活流与对话中自然长出、稳定沉淀、随时可见。经 2026-12-03 全链路源码审计，当前人物世界带图管线存在 17 项实际缺口，根源收敛为 5 类架构元根因：

1. **Schema / 字段契约漂移**：`image-gen-prep.ts`、`automatic-moment-media.ts` 与 `life-context-snapshot.ts` 三处新模块同时读取不存在的 `payload.wearing / payload.isWearing` 字段，而真实衣柜当前穿着存储在 `recordType === 'wear-state'` 中，导致生图与生活快照始终读不到当前穿着与衣物参考图。
2. **多入口分叉**：
   - 工具层 `image_generate` / `companion_take_photo` 换完头像/封面或绑定朋友圈/世界资产后，缺少向渲染进程的实时广播，UI 不刷新；
   - `companion_take_photo` 只支持 `targetVisualSlot`，未打通 `targetMomentId` / `targetAssetId`；
   - 聊天中挂进朋友圈的图未转存到托管表 `companion_moment_media`，删会话或清工作区后朋友圈永久裂图；
   - 给书封/单品/空房间等静物资产绑图未传 `category` 时，默认回退 `'outing'` 强塞主角三视图垫图。
3. **静态出厂 vs 运行时割裂**：`image-gen-prep.ts` 仅读取出厂 Role Pack 静态 `ref-sheet` 与 `worldDefaults.rooms`，忽略 `visual-overrides` 覆写头像、运行时新建/生成的空间图，以及 `hangout` 群像中被点名配角的参考头像。
4. **生命周期与隔离缺口**：
   - `companion_take_photo` 与绑定生活资产的 `image_generate` 强制落盘到用户当前工作区 `images/`，污染代码仓库 `git status`；
   - `visual-overrides` 未按 `universeId` 隔离（跨世界观会串头像/封面），且未纳入备份导出/导入链；
   - 朋友圈自动配图默认策略 `'never'`，且崩溃残留的 `status === 'started'` 记录会永久锁死当日配图额度。
5. **前后端展示契约错配**：后端按 8 类场景动态生成 `3:4` / `16:9` / `4:3` / `1:1` 四种画幅，但前端朋友圈单图容器采用固定比例裁切，竖拍人物与宽幅风景易被切边。

---

## 2. What（分批交付边界与明确不做）

按元根因拆分为 **3 个独立可验收批次**，每批交付完整闭环，不留半成品：

### Batch A（底座 1 · 统一读模型、垫图装配与实时广播）
1. **统一当前穿着只读模型**：
   - 在 `electron/main/companion/life/assets.ts` 新增唯一只读函数 `getCurrentWearingSummary(roleId)`，从真实 `recordType === 'wear-state'` 解析当前穿搭名称、单品列表与真实图片引用（优先运行时 `payload.image`，回退 `visualPath`）。
   - 替换 `image-gen-prep.ts`、`automatic-moment-media.ts`、`life-context-snapshot.ts` 三处的 `payload.wearing / isWearing` 假字段读取，彻底消除口径漂移。
2. **垫图装配对齐运行时真相与群像配角**：
   - `image-gen-prep.ts` 人物垫图按优先级读取：角色多角度设定图 / `visual-overrides` 覆写头像 → Role Pack 静态参考图；
   - 衣物垫图读取真实 `wear-state` 关联图片字节；
   - 房间垫图优先读取运行时 `home` 资产绑定图，缺失时回退 `worldDefaults.rooms`；
   - `category === 'hangout'` 且正文中点名已知配角时，在垫图总上限（3 张）内顺位补充被点名配角头像与外貌锚点。
3. **工具绑定后统一广播刷新**：
   - `image_generate` 与 `companion_take_photo` 在完成头像/封面覆写、朋友圈绑图或世界资产绑图后，向所有活跃窗口广播对应更新事件（`companion:visual-updated` / `companion:moment-updated` / `companion:asset-updated`），前端导轨、Chat 背景、人物世界头图、朋友圈与资产页即时刷新。

### Batch B（底座 2 · 生活面托管存储、备份恢复与宇宙隔离）
1. **生活面照片脱离用户工作区**：
   - `companion_take_photo` 以及带 `targetAssetId` / `targetMomentId` / `targetVisualSlot` 的 `image_generate`，默认落盘到应用托管目录 `userData/companion-media/images/`（对齐 `loadGeneratedImageReference` 父目录白名单 `'images' | 'moments'`），不再写入用户当前项目工作区的 `images/` 目录（纯通用 `image_generate` 无生活目标时保持写入工作区 `images/`）。
2. **聊天发图进朋友圈自动托管转存与主键修复**：
   - `companion_post_moment(imageIds)` 与 `image_generate(targetMomentId)` 绑定图片时，同步将图片字节转存至 `companion_moment_media` 托管表，解除对 `messages.generated_images` 与外部工作区路径的依赖，删除聊天会话后朋友圈永不裂图；
   - 修复 `companion_moment_media` 单列 SHA-256 主键冲突（同一张图绑定多条动态或跨角色时不静默丢失记录），并将建表归口至 `life-schema.ts`、避免在 `withCompanionUnitOfWork` 事务内直接调用 `persist()`。
3. **`visual-overrides` 宇宙隔离与备份恢复闭环**：
   - `visual-overrides.ts` 支持按 `universeId` 隔离存储（默认宇宙兼容旧路径无损读取），防止跨世界观同名 `roleId` 串图；
   - 将覆写头像/封面纳入 `companion-backup.ts` 导出/导入与事务回滚链，换机恢复不丢图。

### Batch C（底座 3 · 拍照闭环、静物防误垫、自动配图健壮性与画幅呈现）
1. **`companion_take_photo` 打通世界沉淀**：
   - 扩展 `companion_take_photo` 支持可选 `targetMomentId` 与 `targetAssetId`（与 `targetVisualSlot` 三选一互斥），复用 `image_generate` 同一套目标预检、乐观版本锁与广播逻辑。
2. **静物/空间/单品资产防误垫主角图**：
   - `image_generate` 绑定 `targetAssetId` 且未显式传 `category` 时，根据资产类型自动推导安全默认分类（文化角书/影/音/物品/单品衣物 → `mood`，房间/风景/旅行 → `scenery`，仅全身穿搭 `outfit`/`wear-state` 保留 `outing` 人物垫图），避免画书封或空房间时强塞主角三视图。
3. **朋友圈自动配图健壮性与策略引导**：
   - 修复 `automatic-moment-media.ts` 中崩溃残留 `started` 永久锁死当日额度的问题（仅将最近 10 分钟内的活跃 `started` 与成功 `stored` 计入当日已用额度）；
   - 设置页「朋友圈自动配图」保留用户显式可控边界，在已配置生图模型但策略仍为「不配图」时给出清晰引导说明。
4. **朋友圈单图自适应真实画幅**：
   - `MomentImageGrid` 单图展示按图片自然宽高比适配合理容器边界（竖图 `3:4` 限宽防裁头、宽图 `16:9` 完整呈现、多图宫格保持统一整齐方格）。

### 明确不做（产品取舍与范围边界）
- **不做前端用户手动给衣柜/文化角/住所/足迹上传图片**：人物世界是「TA 自己在过生活」，非用户相册 CMS；仅保留主页头像与封面的用户自定义入口。
- **本期不给日记（`journal`）加图**：保持日记纯文字信笺的克制阅读质感。
- **本期不扩展新演化内容后台自动生图（文化角 / 新穿搭 / 定制信物 / 旅行单站点 `stop` 配图）**：涉及信物 `imageUrl` Schema 升级（突破备份 2000 字上限）与旅行站点数据结构变更，待本合同 3 个底座稳定验收后另立独立合同推进。

---

## 3. How（拟改文件边界）

- **Batch A**：
  - `electron/main/companion/life/assets.ts`（新增 `getCurrentWearingSummary`）
  - `electron/main/companion/life/image-gen-prep.ts`（真穿着、覆写头像、运行时房间、群像配角垫图）
  - `electron/main/companion/life/automatic-moment-media.ts`、`electron/main/companion/life/life-context-snapshot.ts`（切换唯一读模型）
  - `electron/main/tools/builtins/image-generate.ts`、`electron/main/ipc/companion.ts`、`electron/preload/index.ts`、`src/shared/types.ts`、`src/vite-env.d.ts`、`src/App.tsx`（实时广播与 IPC 四处同步）
- **Batch B**：
  - `electron/main/tools/builtins/image-generate.ts`、`electron/main/companion/application/publish-moment.ts`、`electron/main/companion/life/moment-images.ts`（托管落盘与转存）
  - `electron/main/companion/identity/visual-overrides.ts`、`electron/main/storage/companion-backup.ts`（宇宙隔离与备份打包）
- **Batch C**：
  - `electron/main/tools/builtins/image-generate.ts`（`companion_take_photo` 绑定扩展与静物分类推导）
  - `electron/main/companion/life/automatic-moment-media.ts`（`started` 超时释放）
  - `src/components/world/MomentImageGrid.tsx`、`src/index.css`（单图自适应画幅）

---

## 4. 必测点与验收标准

每批独立交付前必须全部通过：
1. **单元测试**：
   - Batch A：`getCurrentWearingSummary` 真实 `wear-state` 解析、`image-gen-prep` 垫入当前穿搭/覆写头像/群像配角、`life-context-snapshot` 不再返回空穿着、工具绑定后触发刷新广播。
   - Batch B：生活照写入托管目录不触碰工作区、`companion_post_moment` 删会话后仍可读图、`visual-overrides` 跨宇宙隔离 + 备份导出导入完整往返。
   - Batch C：`companion_take_photo` 绑定朋友圈/资产与互斥校验、静物资产不垫主角三视图、`started` 超时残留不锁额度、`MomentImageGrid` 单图与多图渲染。
2. **架构与质量门禁**：
   - `npx tsc --noEmit` 与 `npx tsc -p tsconfig.node.json --noEmit` 退出码 0；
   - `npm run arch:check` 全部通过（含持久表备份同步与领域工具权限门禁）；
   - `npm run docs:validate` 通过。
3. **桌面实测路径**：
   - 对话里换装 → 让伙伴自拍并设为头像/发朋友圈 → 确认界面即时刷新、不污染代码仓库、删会话后朋友圈图片依然完好、竖图自拍不裁头。
