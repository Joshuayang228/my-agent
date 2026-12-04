# My Agent 原生 SQLite（`node:sqlite`）迁移与数据安全施工合同 v1

> 状态：已完成施工快照（冻结）
> 生命周期：已完成施工快照（冻结）
> 范围：主进程存储层 `electron/main/storage/`、`vite.config.ts`（`node:sqlite` external）与存储可靠性/崩溃恢复测试。不碰前端 `src/`，不改业务 Schema 与领域语义，暂不拆 `diagnostics.db`（留作 Phase 2）。

## 1. 需求背景

My Agent 的核心价值在于用户的长期记忆、对话历史、人物关系、日记、朋友圈与生活世界状态。现有底层存储 `sql.js`（WASM 内存数据库）每次 `persist()` 都执行整库 `db.export()` 与全量覆盖写盘，随着数据库增长到百 MB 级别，存在写入放大、内存常驻膨胀及依赖应用层快照恢复等长期隐患。

本地实测当前 Electron `42.11.18` 内置 Node `v24.19.0`，自带零第三方原生编译依赖的 `node:sqlite`（`DatabaseSync`），内置 SQLite 版本 **`3.53.3`**（已包含 2026-03-13 `3.51.3` 的 WAL-reset 修复）且原生提供 Online `backup()` API。现将数据库底层切换至原生 SQLite + WAL 增量持久化，为正式发布建立四层数据安全基线。

## 2. 功能目标与四层保护基线

- **引擎切换（零业务大改）**：新增 `electron/main/storage/native-sqlite-adapter.ts`，基于 `node:sqlite` `DatabaseSync` 实现与现有 `SqlJsDatabase` 最小契约兼容的轻量适配器（`run` / `exec` / `prepare` / `export` / `close` + `backupToFile` / `integrityCheck` / `checkpoint`）。
- **生产级 PRAGMA 基线**：打开磁盘数据库时强制启用：
  - `PRAGMA journal_mode = WAL;`
  - `PRAGMA synchronous = FULL;`
  - `PRAGMA foreign_keys = ON;`
  - `PRAGMA busy_timeout = 5000;`
- **告别整库写盘 `persist()`**：原生 SQLite 每次事务提交即增量写入 WAL 并持久落盘；`persist()` 不再触发整库 `export()` 写盘，仅校验健康状态，并在 `closeDatabase()` 时执行 `PRAGMA wal_checkpoint(TRUNCATE)` 干净收尾。
- **数据完整性与损坏现场保护**：
  - 打开既有数据库前自动留存升级前只读快照（`backups/pre-native-migration-*.db` 或 schema 升级前快照）；
  - 启动执行 `PRAGMA quick_check` 校验完整性；若数据库损坏，**严禁删除旧库或静默重建空库**，必须将损坏现场保留在原地并抛出可诊断错误。
- **一致性在线热备**：提供 `backupDatabaseToFile(targetPath)`，优先使用 `node:sqlite` 原生 Online `backup()` API，环境不支持时回退原子 `VACUUM INTO`（WAL 模式下绝不直接复制正在写入的 `.db` 文件）。

## 3. 技术方案与拟改文件

- `electron/main/storage/native-sqlite-adapter.ts`（新增）：封装 `node:sqlite` `DatabaseSync`，精确对齐 `sql.js` 的 `run`、`exec`、`prepare`（`bind` / `step` / `getAsObject` / `get` / `free` / `reset`）、`getRowsModified`、`close` 与参数绑定（含 `undefined` → `null`、`boolean` → `0/1`、`Uint8Array` / `Buffer` 兼容），避免 600+ 处业务 SQL 出现语义漂移。
- `electron/main/storage/database.ts`：
  - `getDatabase()` 切换至 `openNativeSqliteDatabase(dbPath)`；
  - 启动升级前自动快照备份 + `PRAGMA quick_check` 损坏保护（绝不删坏库）；
  - `withDatabaseTransaction()` 保持异步作用域串行与 `BEGIN` / `COMMIT` / `ROLLBACK` 语义，去除提交后全量写盘；
  - `persist()` 改为轻量校验（不再全量 `export()` 写盘）；`closeDatabase()` 执行 `wal_checkpoint(TRUNCATE)` 后关闭；
  - 新增 `backupDatabaseToFile(targetPath)` 与 `getDatabaseEngineInfo()`。
- `vite.config.ts`：将 `'node:sqlite'` 加入主进程 `rolldownOptions.external`。
- `__tests__/unit/database-crash-and-backup.test.ts`（新增）：真实磁盘 WAL 持久化、写入中途子进程 `SIGKILL` 强杀重启恢复、未提交事务回滚、损坏库保留现场不覆盖、Online Backup / `VACUUM INTO` 一致性恢复测试。
- `__tests__/unit/database-transaction.test.ts`：适配原生 SQLite 事务提交即落盘语义。

### 明确不做（留作 Phase 2）

- 暂不拆分 `diagnostics.db`（先确保单库原生 SQLite + WAL 稳定运行）。
- 暂不移除 `package.json` 中的 `sql.js`（待所有旧测试夹具逐步迁移至 `NativeSqliteAdapter` 后再清理）。
- 不碰前端 `src/`。

## 4. 验收标准

1. `database-crash-and-backup.test.ts`（含真实 `SIGKILL` 子进程强杀、损坏库保护、在线热备与校验）全绿。
2. `database-persist.test.ts`、`database-transaction.test.ts`、`sqlite-roundtrip-invariants.test.ts` 与全量存储/伙伴核心单测全绿。
3. 双进程 `tsc --noEmit`、`npm run build`（验证 `node:sqlite` 正确 external 打包）、`arch:check`、`assets:check`、`audit:fuzz`、`docs:validate` 全绿。
