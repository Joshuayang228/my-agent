/**
 * 原生 SQLite 数据库（node:sqlite DatabaseSync + WAL）
 *
 * 背景：Electron 42 内置 Node 24（SQLite 3.53.3），直接采用磁盘 WAL 引擎替代 sql.js WASM 内存库，
 * 消除整库常驻内存、全量 export 写盘放大及崩溃丢最后快照的风险，同时零第三方原生编译依赖。
 *
 * 意图：
 * - 提供单例 DB + WAL / synchronous=FULL / foreign_keys=ON / busy_timeout=5000 生产基线
 * - 启动前完整性校验（quick_check），损坏时绝不删库重建，保留原始现场
 * - Schema 升级前自动创建一致性在线热备，提供 backupDatabaseToFile(targetPath) 统一热备入口
 *
 * 约束：
 * - withDatabaseTransaction 通过 AsyncLocalStorage 识别嵌套事务并串行排队独立异步事务
 * - persist() 保留为向后兼容空操作（原生 SQLite 提交即落盘），closeDatabase() 执行 wal_checkpoint(TRUNCATE)
 *
 * 调用方：session-store / memory-store / settings-store / task-queue / approval-store / companion
 */

import { AsyncLocalStorage } from 'node:async_hooks'
import fs from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import { createLogger, hashForLog } from '../utils/logger'
import { createDiagnosticHistorySchema } from './diagnostic-history-schema'
import { createProactiveEvidenceSchema } from './proactive-evidence-schema'
import { openNativeSqliteDatabase, type NativeSqliteDatabase } from './native-sqlite-adapter'

const log = createLogger('Database')

type SqlJsDatabase = import('sql.js').Database
let db: NativeSqliteDatabase | null = null
let dbPath = ''
let committedPersistenceFailure: Error | null = null

/** 当前 schema 版本；每次破坏性/加列迁移 +1 */
export const SCHEMA_VERSION = 30

let transactionDepth = 0
const transactionContext = new AsyncLocalStorage<{ active: boolean }>()
let transactionTail: Promise<void> = Promise.resolve()

/** 背景：Debug 浏览不能借数据库 getter 初始化、迁移或写盘。
 * 设计意图：只提供启动流程已经打开的实例，未就绪时由诊断页显示不可用。
 * 关键约束：此函数不得打开文件、初始化 schema 或改变单例；业务写入口仍走 getDatabase。
 */
export function getInitializedDatabase(): SqlJsDatabase | null { return db }

/** 返回当前底层 SQLite 引擎运行信息（用于 Debug / 诊断 / 验收检查） */
export function getDatabaseEngineInfo(): {
  engine: 'node:sqlite'
  sqliteVersion: string | null
  journalMode: string | null
  dbPath: string
  initialized: boolean
} {
  if (!db) {
    return { engine: 'node:sqlite', sqliteVersion: null, journalMode: null, dbPath, initialized: false }
  }
  let journalMode: string | null = null
  try {
    const res = db.exec('PRAGMA journal_mode;')
    journalMode = res[0]?.values?.[0]?.[0] != null ? String(res[0].values[0][0]) : null
  } catch { /* ignore */ }
  return {
    engine: 'node:sqlite',
    sqliteVersion: db.getSqliteVersion(),
    journalMode,
    dbPath,
    initialized: true,
  }
}

/**
 * 在线一致性热备（优先 node:sqlite 原生 Online Backup，回退原子 VACUUM INTO）。
 * WAL 模式下禁止直接 copyFileSync 正在写入的 .db 文件，必须经本入口生成一致快照。
 */
export async function backupDatabaseToFile(targetPath: string): Promise<void> {
  const database = await getDatabase() as NativeSqliteDatabase
  await database.backupToFile(targetPath)
}

/**
 * 背景：生活事实提交含多次异步存储调用，独立请求可能交错进入同一个数据库连接。
 * 设计意图：用异步调用作用域识别嵌套事务，独立事务排队；原生 SQLite + WAL + synchronous=FULL 下 COMMIT 即持久落盘。
 * 关键约束：事务只包含本地存储，不能等待网络或窗口；回滚不能误伤排队请求。
 */
export async function withDatabaseTransaction<T>(work: (database: SqlJsDatabase) => Promise<T>): Promise<T> {
  if (transactionContext.getStore()?.active) return work(await getDatabase())
  const previous = transactionTail
  let release!: () => void
  transactionTail = new Promise<void>(resolve => { release = resolve })
  await previous
  const owner = { active: true }
  try {
    return await transactionContext.run(owner, async () => {
      const database = await getDatabase()
      database.run('BEGIN')
      transactionDepth = 1
      let committed = false
      try {
        const result = await work(database)
        database.run('COMMIT')
        committed = true
        transactionDepth = 0
        return result
      } catch (error) {
        if (!committed) {
          try { database.run('ROLLBACK') } catch { /* 已自动回滚时忽略 */ }
        }
        throw error
      } finally {
        transactionDepth = 0
        owner.active = false
      }
    })
  } finally { owner.active = false; release() }
}

let dbInitPromise: Promise<SqlJsDatabase> | null = null

const MAX_PRE_MIGRATION_BACKUPS = 5

async function maybeCreatePreMigrationBackup(opened: NativeSqliteDatabase, userDataDir: string): Promise<void> {
  const existingVersion = getSchemaVersion(opened)
  if (existingVersion <= 0 || existingVersion >= SCHEMA_VERSION) return
  const backupDir = path.join(userDataDir, 'backups')
  const backupName = `pre-migration-v${existingVersion}-to-v${SCHEMA_VERSION}-${Date.now()}.db`
  const backupPath = path.join(backupDir, backupName)
  try {
    await opened.backupToFile(backupPath)
    log.info('Created pre-migration backup', { fromVersion: existingVersion, toVersion: SCHEMA_VERSION })
    // 仅保留最近 N 份升级前备份，避免长期占满磁盘
    const files = fs.readdirSync(backupDir)
      .filter((f) => f.startsWith('pre-migration-') && f.endsWith('.db'))
      .sort()
    while (files.length > MAX_PRE_MIGRATION_BACKUPS) {
      const oldest = files.shift()!
      try { fs.unlinkSync(path.join(backupDir, oldest)) } catch { /* ignore */ }
    }
  } catch (err) {
    log.warn('Pre-migration backup failed (continuing cautiously)', {
      errorType: err instanceof Error ? err.name : 'unknown',
    })
  }
}

export async function getDatabase(): Promise<SqlJsDatabase> {
  if (committedPersistenceFailure) throw committedPersistenceFailure
  while (transactionDepth > 0 && !transactionContext.getStore()?.active) {
    await transactionTail
  }
  if (committedPersistenceFailure) throw committedPersistenceFailure
  if (db) return db
  if (dbInitPromise) return dbInitPromise

  dbInitPromise = (async () => {
    const userDataDir = app.getPath('userData')
    dbPath = path.join(userDataDir, 'my-agent.db')
    const existed = fs.existsSync(dbPath)
    log.info('Opening native SQLite database', { pathHash: hashForLog(dbPath), existed })

    let opened: NativeSqliteDatabase
    try {
      opened = openNativeSqliteDatabase(dbPath)
    } catch (err) {
      // 损坏保护：绝不删旧库重建空库，保留原始现场供诊断与恢复
      log.error('Failed to open SQLite database (original file preserved)', {
        pathHash: hashForLog(dbPath),
        errorType: err instanceof Error ? err.name : 'unknown',
      })
      throw new Error('数据库文件打开失败，已保留原始数据现场未覆盖。请备份后修复或从历史备份恢复。')
    }

    if (existed) {
      try {
        const check = opened.integrityCheck(true)
        if (!check.ok) {
          opened.close()
          log.error('Database integrity check failed (original file preserved)', {
            pathHash: hashForLog(dbPath),
            messagesCount: check.messages.length,
          })
          throw new Error('数据库完整性校验失败，已保留原始数据现场未覆盖。请勿删除数据文件，建议从备份恢复。')
        }
      } catch (err) {
        try { opened.close() } catch { /* ignore */ }
        if (err instanceof Error && err.message.includes('完整性校验失败')) throw err
        log.error('Database integrity check threw (original file preserved)', {
          pathHash: hashForLog(dbPath),
          errorType: err instanceof Error ? err.name : 'unknown',
        })
        throw new Error('数据库完整性校验失败，已保留原始数据现场未覆盖。请勿删除数据文件，建议从备份恢复。')
      }
      await maybeCreatePreMigrationBackup(opened, userDataDir)
    }

    initSchema(opened)
    db = opened

    log.info('Native SQLite database initialized', {
      schemaVersion: SCHEMA_VERSION,
      sqliteVersion: opened.getSqliteVersion(),
    })
    return opened
  })()

  try {
    return await dbInitPromise
  } finally {
    dbInitPromise = null
  }
}

function initSchema(database: SqlJsDatabase): void {
  // meta：schema 版本账本（G3）
  database.run(`
    CREATE TABLE IF NOT EXISTS meta (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    )
  `)

  database.run(`
    CREATE TABLE IF NOT EXISTS sessions (
      id                       TEXT PRIMARY KEY,
      title                    TEXT NOT NULL DEFAULT '新对话',
      created_at               INTEGER NOT NULL,
      updated_at               INTEGER NOT NULL,
      total_prompt_tokens      INTEGER NOT NULL DEFAULT 0,
      total_completion_tokens  INTEGER NOT NULL DEFAULT 0,
      role_id                  TEXT NOT NULL DEFAULT '',
      parent_session_id        TEXT
    )
  `)

  database.run(`
    CREATE TABLE IF NOT EXISTS messages (
      id            TEXT PRIMARY KEY,
      session_id    TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
      role          TEXT NOT NULL CHECK(role IN ('user', 'assistant', 'system', 'tool')),
      content       TEXT NOT NULL,
      tool_calls    TEXT,
      tool_call_id  TEXT,
      images        TEXT,
      created_at    INTEGER NOT NULL,
      sort_order    INTEGER NOT NULL
    )
  `)

  database.run(`
    CREATE INDEX IF NOT EXISTS idx_messages_session
      ON messages(session_id, sort_order)
  `)

  database.run(`
    CREATE TABLE IF NOT EXISTS rag_documents (
      id          TEXT PRIMARY KEY,
      name        TEXT NOT NULL,
      file_path   TEXT NOT NULL,
      chunk_count INTEGER NOT NULL DEFAULT 0,
      created_at  INTEGER NOT NULL
    )
  `)

  database.run(`
    CREATE TABLE IF NOT EXISTS scheduled_tasks (
      id          TEXT PRIMARY KEY,
      name        TEXT NOT NULL,
      prompt      TEXT NOT NULL,
      cron        TEXT,
      interval_ms INTEGER,
      enabled     INTEGER NOT NULL DEFAULT 1,
      last_run_at INTEGER,
      next_run_at INTEGER,
      created_at  INTEGER NOT NULL
    )
  `)

  // 持久审批记录（scope='persistent'），跨会话保留用户对命令的允许/拒绝决策
  database.run(`
    CREATE TABLE IF NOT EXISTS persistent_approvals (
      command_pattern TEXT PRIMARY KEY,
      approved        INTEGER NOT NULL,
      created_at      INTEGER NOT NULL
    )
  `)

  // M11 后台任务生命周期：任务状态持久化，进程崩溃后可恢复 pending/running 任务
  database.run(`
    CREATE TABLE IF NOT EXISTS background_tasks (
      id          TEXT PRIMARY KEY,
      session_id  TEXT NOT NULL,
      type        TEXT NOT NULL,
      status      TEXT NOT NULL DEFAULT 'pending',
      notified    INTEGER NOT NULL DEFAULT 0,
      created_at  INTEGER NOT NULL,
      updated_at  INTEGER NOT NULL,
      error       TEXT,
      checkpoint  TEXT
    )
  `)
  database.run(`CREATE INDEX IF NOT EXISTS idx_btasks_status ON background_tasks(status)`)
  database.run(`CREATE INDEX IF NOT EXISTS idx_btasks_session ON background_tasks(session_id)`)

  database.run(`
    CREATE TABLE IF NOT EXISTS agent_turns (
      turn_id          TEXT PRIMARY KEY,
      session_id       TEXT NOT NULL,
      status           TEXT NOT NULL DEFAULT 'running',
      model            TEXT NOT NULL DEFAULT '',
      request_hash     TEXT NOT NULL DEFAULT '',
      attempt          INTEGER NOT NULL DEFAULT 0,
      started_at       INTEGER NOT NULL,
      updated_at       INTEGER NOT NULL,
      terminal_reason  TEXT,
      error_message    TEXT
    )
  `)
  database.run(`CREATE INDEX IF NOT EXISTS idx_agent_turns_session ON agent_turns(session_id, updated_at)`)

  database.run(`
    CREATE TABLE IF NOT EXISTS agent_turn_steps (
      step_id          TEXT PRIMARY KEY,
      turn_id          TEXT NOT NULL,
      session_id       TEXT NOT NULL,
      step_index       INTEGER NOT NULL,
      tool_call_id     TEXT NOT NULL,
      tool_name        TEXT NOT NULL,
      is_read_only     INTEGER NOT NULL DEFAULT 0,
      status           TEXT NOT NULL DEFAULT 'pending_approval',
      error_code       TEXT,
      started_at       INTEGER NOT NULL,
      updated_at       INTEGER NOT NULL
    )
  `)
  database.run(`CREATE INDEX IF NOT EXISTS idx_agent_turn_steps_turn ON agent_turn_steps(turn_id, step_index)`)

  runMigrations(database)
}

/**
 * 有序 schema 迁移。
 *
 * 背景：旧库用 try/catch ALTER 加列，无版本号，难追踪演进。
 * 意图：meta.schema_version 单调递增；每个 migration 必须幂等。
 * 约束：migrations[i] 负责 version i → i+1；失败应抛错阻止启动（避免半迁移）。
 */
export function runMigrations(database: SqlJsDatabase): void {
  let version = getSchemaVersion(database)

  const migrations: Array<(d: SqlJsDatabase) => void> = [
    // v0 → v1：sessions token 累计列（旧库可能已有，addColumnIfMissing 幂等）
    (d) => {
      addColumnIfMissing(d, 'sessions', 'total_prompt_tokens', 'INTEGER NOT NULL DEFAULT 0')
      addColumnIfMissing(d, 'sessions', 'total_completion_tokens', 'INTEGER NOT NULL DEFAULT 0')
    },
    // v1 → v2：后台任务 checkpoint 列（M09 断点续接）
    (d) => {
      addColumnIfMissing(d, 'background_tasks', 'checkpoint', 'TEXT')
    },
    // v2 → v3：会话绑定主角；开发期破坏性清空旧会话（无 role_id 兼容路径）
    (d) => {
      addColumnIfMissing(d, 'sessions', 'role_id', "TEXT NOT NULL DEFAULT ''")
      // 测试夹具可能缺表；生产库两条表都在
      if (tableExists(d, 'messages')) d.run('DELETE FROM messages')
      if (tableExists(d, 'sessions')) d.run('DELETE FROM sessions')
      if (tableExists(d, 'settings')) d.run(`DELETE FROM settings WHERE key = 'personaId'`)
    },
    // v3 → v4：Companion MUTABLE 覆盖与版本（W1 Growth）
    (d) => {
      d.run(`
        CREATE TABLE IF NOT EXISTS companion_mutable (
          role_id    TEXT PRIMARY KEY,
          body       TEXT NOT NULL,
          version    INTEGER NOT NULL DEFAULT 1,
          updated_at INTEGER NOT NULL
        )
      `)
      d.run(`
        CREATE TABLE IF NOT EXISTS companion_mutable_versions (
          id         TEXT PRIMARY KEY,
          role_id    TEXT NOT NULL,
          version    INTEGER NOT NULL,
          body       TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          summary    TEXT NOT NULL DEFAULT '',
          UNIQUE(role_id, version)
        )
      `)
    },
    // v4 → v5：LifeEngine 运行态 / 日剧本 / 事件（W2）
    (d) => {
      d.run(`
        CREATE TABLE IF NOT EXISTS companion_day_scripts (
          id           TEXT PRIMARY KEY,
          role_id      TEXT NOT NULL,
          date         TEXT NOT NULL,
          payload_json TEXT NOT NULL,
          created_at   INTEGER NOT NULL,
          UNIQUE(role_id, date)
        )
      `)
      d.run(`
        CREATE INDEX IF NOT EXISTS idx_companion_day_scripts_role_date
          ON companion_day_scripts(role_id, date)
      `)
      d.run(`
        CREATE TABLE IF NOT EXISTS companion_events (
          id            TEXT PRIMARY KEY,
          role_id       TEXT NOT NULL,
          scheduled_at  INTEGER NOT NULL,
          status        TEXT NOT NULL,
          type          TEXT NOT NULL,
          payload_json  TEXT NOT NULL,
          day_script_id TEXT
        )
      `)
      d.run(`
        CREATE INDEX IF NOT EXISTS idx_companion_events_role_sched
          ON companion_events(role_id, scheduled_at)
      `)
    },
    // v5 → v6：朋友圈 Moments 截面（W3）
    (d) => {
      d.run(`
        CREATE TABLE IF NOT EXISTS companion_moments (
          id           TEXT PRIMARY KEY,
          role_id      TEXT NOT NULL,
          event_id     TEXT NOT NULL,
          published_at INTEGER NOT NULL,
          text         TEXT NOT NULL,
          meta_json    TEXT NOT NULL DEFAULT '{}'
        )
      `)
      d.run(`
        CREATE INDEX IF NOT EXISTS idx_companion_moments_role_pub
          ON companion_moments(role_id, published_at DESC)
      `)
      d.run(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_companion_moments_event
          ON companion_moments(event_id)
      `)
    },
    // v6 → v7：Assets 衣柜等（W4）
    (d) => {
      d.run(`
        CREATE TABLE IF NOT EXISTS companion_assets (
          id               TEXT PRIMARY KEY,
          role_id          TEXT NOT NULL,
          kind             TEXT NOT NULL,
          name             TEXT NOT NULL,
          payload_json     TEXT NOT NULL DEFAULT '{}',
          acquired_at      INTEGER NOT NULL,
          source_event_id  TEXT
        )
      `)
      d.run(`
        CREATE INDEX IF NOT EXISTS idx_companion_assets_role_kind
          ON companion_assets(role_id, kind)
      `)
    },
    // v7 → v8：召唤子会话标记（不改 active、不启对方生活）
    (d) => {
      addColumnIfMissing(d, 'sessions', 'session_kind', "TEXT NOT NULL DEFAULT 'main'")
    },
    // v8 → v9：记忆可选归属主角（feedback 反思分桶，M22-G2）
    (d) => {
      if (tableExists(d, 'memories')) {
        addColumnIfMissing(d, 'memories', 'role_id', "TEXT NOT NULL DEFAULT ''")
        d.run(`
          CREATE INDEX IF NOT EXISTS idx_memories_category_role
            ON memories(category, role_id)
        `)
      }
    },
    // 保留 schema 版本顺序；人物运行态由 Companion Core 初始化。
    () => {},
    // v10 → v11：LLM Debug 请求/响应快照（复用现有 database，不另建日志库）
    (d) => {
      d.run(`
        CREATE TABLE IF NOT EXISTS llm_debug_logs (
          id                    TEXT PRIMARY KEY,
          session_id            TEXT,
          parent_span_id        TEXT,
          started_at            INTEGER NOT NULL,
          ended_at              INTEGER,
          provider              TEXT NOT NULL DEFAULT '',
          model                 TEXT NOT NULL DEFAULT '',
          caller                TEXT NOT NULL DEFAULT 'system',
          status                TEXT NOT NULL DEFAULT 'pending'
                                CHECK(status IN ('pending', 'success', 'error')),
          request_messages      TEXT NOT NULL DEFAULT '',
          request_tools         TEXT NOT NULL DEFAULT '',
          request_extra         TEXT NOT NULL DEFAULT '{}',
          response_content      TEXT,
          response_reasoning    TEXT,
          response_tool_calls   TEXT,
          error                 TEXT,
          prompt_tokens         INTEGER NOT NULL DEFAULT 0,
          completion_tokens     INTEGER NOT NULL DEFAULT 0,
          total_tokens          INTEGER NOT NULL DEFAULT 0,
          tool_call_count       INTEGER NOT NULL DEFAULT 0,
          cache_read_tokens     INTEGER NOT NULL DEFAULT 0,
          cache_creation_tokens INTEGER NOT NULL DEFAULT 0,
          duration_ms           INTEGER NOT NULL DEFAULT 0
        )
      `)
      addColumnIfMissing(d, 'llm_debug_logs', 'total_tokens', 'INTEGER NOT NULL DEFAULT 0')
      addColumnIfMissing(d, 'llm_debug_logs', 'tool_call_count', 'INTEGER NOT NULL DEFAULT 0')
      d.run(`
        CREATE INDEX IF NOT EXISTS idx_llm_debug_logs_session_started
          ON llm_debug_logs(session_id, started_at DESC)
      `)
      d.run(`
        CREATE INDEX IF NOT EXISTS idx_llm_debug_logs_parent_span
          ON llm_debug_logs(parent_span_id)
      `)
      d.run(`
        CREATE TABLE IF NOT EXISTS llm_debug_subagent_sessions (
          debug_session_id TEXT PRIMARY KEY,
          main_session_id  TEXT NOT NULL,
          role             TEXT NOT NULL DEFAULT '',
          parent_span_id   TEXT,
          created_at       INTEGER NOT NULL
        )
      `)
      d.run(`
        CREATE INDEX IF NOT EXISTS idx_llm_debug_subagent_main
          ON llm_debug_subagent_sessions(main_session_id, created_at DESC)
      `)
    },
    // v11 → v12：Persona Eval 独立人工审阅记录，不改原始报告或自动判定
    (d) => {
      d.run(`
        CREATE TABLE IF NOT EXISTS persona_eval_human_reviews (
          report_file_name        TEXT NOT NULL,
          scenario_id             TEXT NOT NULL,
          trial_id                TEXT NOT NULL,
          naturalness             INTEGER,
          role_consistency        INTEGER,
          emotional_attunement   INTEGER,
          forced_optimism         TEXT,
          plan_pushing            TEXT,
          psychological_diagnosis TEXT,
          templatedness           TEXT,
          verdict                 TEXT,
          notes                   TEXT NOT NULL DEFAULT '',
          updated_at              INTEGER NOT NULL,
          PRIMARY KEY (report_file_name, scenario_id, trial_id)
        )
      `)
      d.run(`
        CREATE INDEX IF NOT EXISTS idx_persona_eval_reviews_report
          ON persona_eval_human_reviews(report_file_name, updated_at DESC)
      `)
    },
    // v12 → v13：生产资产与真实运行 Span 的脱敏关联索引
    (d) => {
      d.run(`
        CREATE TABLE IF NOT EXISTS agent_asset_usage (
          id                  TEXT PRIMARY KEY,
          asset_key           TEXT NOT NULL,
          asset_name          TEXT NOT NULL,
          asset_type          TEXT NOT NULL,
          relation            TEXT NOT NULL,
          usage_kind          TEXT NOT NULL,
          session_id          TEXT,
          interaction_span_id TEXT,
          span_id             TEXT NOT NULL,
          parent_span_id      TEXT,
          occurred_at         INTEGER NOT NULL,
          status              TEXT NOT NULL,
          asset_version       TEXT NOT NULL,
          asset_fingerprint   TEXT NOT NULL,
          metadata            TEXT NOT NULL DEFAULT '{}'
        )
      `)
      d.run('CREATE INDEX IF NOT EXISTS idx_asset_usage_key_time ON agent_asset_usage(asset_key, occurred_at DESC)')
      d.run('CREATE INDEX IF NOT EXISTS idx_asset_usage_span ON agent_asset_usage(span_id)')
      d.run('CREATE INDEX IF NOT EXISTS idx_asset_usage_session_time ON agent_asset_usage(session_id, occurred_at DESC)')
      d.run('CREATE INDEX IF NOT EXISTS idx_asset_usage_interaction ON agent_asset_usage(interaction_span_id)')
    },
    // v13 → v14：清理历史 LLM Debug 正文，今后只保留结构元数据与资产证据。
    (d) => {
      if (!tableExists(d, 'llm_debug_logs')) return
      d.run(`
        UPDATE llm_debug_logs
        SET request_messages = '[]',
            request_tools = '[]',
            request_extra = '{}',
            response_content = NULL,
            response_reasoning = NULL,
            response_tool_calls = '[]'
      `)
    },
    // v14 -> v15: persist user likes/comments for moments without mutating moment body or cast meta.interactions.
    (d) => {
      d.run(`
        CREATE TABLE IF NOT EXISTS companion_moment_user_interactions (
          id         TEXT PRIMARY KEY,
          moment_id  TEXT NOT NULL,
          role_id    TEXT NOT NULL,
          kind       TEXT NOT NULL,
          actor_id   TEXT NOT NULL,
          text       TEXT,
          created_at INTEGER NOT NULL
        )
      `)
      d.run(`
        CREATE INDEX IF NOT EXISTS idx_companion_moment_user_role_moment
          ON companion_moment_user_interactions(role_id, moment_id, created_at)
      `)
      d.run(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_companion_moment_user_like
          ON companion_moment_user_interactions(moment_id, actor_id)
          WHERE kind = 'like'
      `)
    },
    // v15 -> v16: persist living-asset seed markers in schema so backups can restore home/footprint init state.
    (d) => {
      d.run(`
        CREATE TABLE IF NOT EXISTS companion_asset_seeds (
          role_id TEXT NOT NULL,
          kind    TEXT NOT NULL,
          PRIMARY KEY (role_id, kind)
        )
      `)
    },
    // v16 -> v17: generated media references belong to tool messages, never to their model-visible text.
    (d) => {
      if (tableExists(d, 'messages')) addColumnIfMissing(d, 'messages', 'generated_images', 'TEXT')
    },
    // v17 -> v18: event links make asset / cast / image relations replayable without parsing UI metadata.
    (d) => {
      d.run(`
        CREATE TABLE IF NOT EXISTS companion_event_links (
          id            TEXT PRIMARY KEY,
          event_id      TEXT NOT NULL,
          role_id       TEXT NOT NULL,
          target_type   TEXT NOT NULL,
          target_id     TEXT NOT NULL,
          relation      TEXT NOT NULL,
          metadata_json TEXT NOT NULL DEFAULT '{}',
          created_at    INTEGER NOT NULL,
          UNIQUE(event_id, target_type, target_id, relation)
        )
      `)
      d.run('CREATE INDEX IF NOT EXISTS idx_companion_event_links_event ON companion_event_links(role_id, event_id)')
      d.run('CREATE INDEX IF NOT EXISTS idx_companion_event_links_target ON companion_event_links(role_id, target_type, target_id)')
    },
    // v18 -> v19: bounded metadata history belongs to startup, never to Debug reads.
    createDiagnosticHistorySchema,
    // v19 -> v20: role-scoped send reservations are independent of prunable greeting evidence.
    createProactiveEvidenceSchema,
    // v20 -> v21: relationship continuity and emotion events need restart-safe facts.
    (d) => {
      d.run(`CREATE TABLE IF NOT EXISTS companion_relationship_state (
        role_id TEXT NOT NULL,
        subject_id TEXT NOT NULL,
        phase TEXT NOT NULL DEFAULT 'familiar',
        signal INTEGER NOT NULL DEFAULT 0,
        note TEXT NOT NULL DEFAULT '',
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (role_id, subject_id)
      )`)
      d.run(`CREATE TABLE IF NOT EXISTS companion_emotion_events (
        id TEXT PRIMARY KEY,
        role_id TEXT NOT NULL,
        event_id TEXT,
        label TEXT NOT NULL,
        intensity INTEGER NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL
      )`)
      d.run('CREATE INDEX IF NOT EXISTS idx_companion_emotion_role_time ON companion_emotion_events(role_id, created_at DESC)')
    },
    // v21 -> v22: life execution decisions are retained for read-only Debug diagnosis.
    (d) => {
      d.run(`CREATE TABLE IF NOT EXISTS companion_event_executions (
        id TEXT PRIMARY KEY,
        role_id TEXT NOT NULL,
        event_id TEXT NOT NULL,
        attempted_at INTEGER NOT NULL,
        action TEXT NOT NULL,
        reason TEXT NOT NULL,
        moment_id TEXT
      )`)
      d.run('CREATE INDEX IF NOT EXISTS idx_companion_event_exec_role_time ON companion_event_executions(role_id, attempted_at DESC)')
    },
    (d) => {
      d.run(`CREATE TABLE IF NOT EXISTS companion_moment_media (
        id TEXT PRIMARY KEY, role_id TEXT NOT NULL, event_id TEXT NOT NULL, moment_id TEXT NOT NULL,
        path TEXT NOT NULL, mime_type TEXT NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL,
        byte_length INTEGER NOT NULL, created_at INTEGER NOT NULL, UNIQUE(event_id, id)
      )`)
      d.run('CREATE INDEX IF NOT EXISTS idx_companion_moment_media_role_time ON companion_moment_media(role_id, created_at DESC)')
      d.run(`CREATE TABLE IF NOT EXISTS companion_moment_media_attempts (
        id TEXT PRIMARY KEY, role_id TEXT NOT NULL, event_id TEXT NOT NULL, moment_id TEXT,
        status TEXT NOT NULL, reason TEXT NOT NULL, image_id TEXT, attempted_at INTEGER NOT NULL, completed_at INTEGER
      )`)
      d.run('CREATE INDEX IF NOT EXISTS idx_companion_moment_media_attempts_role_time ON companion_moment_media_attempts(role_id, attempted_at DESC)')
    },
    // v23 -> v24: relationship history keeps the event evidence behind the current state snapshot.
    (d) => {
      d.run(`CREATE TABLE IF NOT EXISTS companion_relationship_events (
        id TEXT PRIMARY KEY,
        role_id TEXT NOT NULL,
        subject_id TEXT NOT NULL,
        phase TEXT NOT NULL,
        delta INTEGER NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        source_event_id TEXT,
        created_at INTEGER NOT NULL
      )`)
      d.run('CREATE INDEX IF NOT EXISTS idx_companion_relationship_events_role_time ON companion_relationship_events(role_id, created_at DESC)')
      d.run('CREATE UNIQUE INDEX IF NOT EXISTS idx_companion_relationship_events_source ON companion_relationship_events(role_id, source_event_id) WHERE source_event_id IS NOT NULL')
    },
    // v24 -> v25: workspace session persistence linked to parent session.
    (d) => {
      if (tableExists(d, 'sessions')) {
        addColumnIfMissing(d, 'sessions', 'parent_session_id', 'TEXT')
        d.run('CREATE INDEX IF NOT EXISTS idx_sessions_parent_kind ON sessions(parent_session_id, session_kind, updated_at DESC)')
      }
    },
    // 重启必须延续已消耗的重试次数和等待期限，避免后台任务无限重试。
    (d) => {
      addColumnIfMissing(d, 'background_tasks', 'retry_count', 'INTEGER NOT NULL DEFAULT 0')
      addColumnIfMissing(d, 'background_tasks', 'next_retry_at', 'INTEGER')
    },
    (d) => {
      addColumnIfMissing(d, 'scheduled_tasks', 'role_id', 'TEXT')
      addColumnIfMissing(d, 'scheduled_tasks', 'universe_id', 'TEXT')
      d.run(`CREATE TABLE IF NOT EXISTS scheduled_task_runs (
        task_id TEXT NOT NULL,
        scheduled_at INTEGER NOT NULL,
        run_id TEXT NOT NULL UNIQUE,
        role_id TEXT NOT NULL,
        universe_id TEXT NOT NULL,
        status TEXT NOT NULL,
        started_at INTEGER NOT NULL,
        finished_at INTEGER,
        PRIMARY KEY(task_id, scheduled_at)
      )`)
    },
    // v27 -> v28: durable Agent turn lifecycle for restart recovery.
    (d) => {
      d.run(`CREATE TABLE IF NOT EXISTS agent_turns (
        turn_id          TEXT PRIMARY KEY,
        session_id       TEXT NOT NULL,
        status           TEXT NOT NULL DEFAULT 'running',
        model            TEXT NOT NULL DEFAULT '',
        request_hash     TEXT NOT NULL DEFAULT '',
        attempt          INTEGER NOT NULL DEFAULT 0,
        started_at       INTEGER NOT NULL,
        updated_at       INTEGER NOT NULL,
        terminal_reason  TEXT,
        error_message    TEXT
      )`)
      d.run('CREATE INDEX IF NOT EXISTS idx_agent_turns_session ON agent_turns(session_id, updated_at)')
    },
    // v28 -> v29: persist user image attachments on messages so LLM and UI reload keep them.
    (d) => {
      if (tableExists(d, 'messages')) addColumnIfMissing(d, 'messages', 'images', 'TEXT')
    },
    // v29 -> v30: step-level durable ledger for tool execution crash recovery & side-effect verification.
    (d) => {
      d.run(`CREATE TABLE IF NOT EXISTS agent_turn_steps (
        step_id          TEXT PRIMARY KEY,
        turn_id          TEXT NOT NULL,
        session_id       TEXT NOT NULL,
        step_index       INTEGER NOT NULL,
        tool_call_id     TEXT NOT NULL,
        tool_name        TEXT NOT NULL,
        is_read_only     INTEGER NOT NULL DEFAULT 0,
        status           TEXT NOT NULL DEFAULT 'pending_approval',
        error_code       TEXT,
        started_at       INTEGER NOT NULL,
        updated_at       INTEGER NOT NULL
      )`)
      d.run('CREATE INDEX IF NOT EXISTS idx_agent_turn_steps_turn ON agent_turn_steps(turn_id, step_index)')
    },
  ]

  while (version < SCHEMA_VERSION) {
    const migrate = migrations[version]
    if (!migrate) {
      throw new Error(`Missing migration for schema version ${version} → ${version + 1}`)
    }
    migrate(database)
    version += 1
    setSchemaVersion(database, version)
    log.info('Applied schema migration', { to: version })
  }
}

export function getSchemaVersion(database: SqlJsDatabase): number {
  try {
    const stmt = database.prepare(`SELECT value FROM meta WHERE key = 'schema_version'`)
    if (stmt.step()) {
      const row = stmt.getAsObject() as { value: string }
      stmt.free()
      const n = Number(row.value)
      return Number.isFinite(n) ? n : 0
    }
    stmt.free()
  } catch {
    // meta 表不存在或查询失败 → 视为 v0
  }
  return 0
}

function setSchemaVersion(database: SqlJsDatabase, version: number): void {
  database.run(
    `INSERT INTO meta (key, value) VALUES ('schema_version', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [String(version)],
  )
}

/**
 * 幂等加列：列已存在则跳过。
 * sql.js 对重复 ADD COLUMN 会抛错，catch 后视为已迁移。
 */
export function addColumnIfMissing(
  database: SqlJsDatabase,
  table: string,
  column: string,
  typeDecl: string,
): void {
  if (hasColumn(database, table, column)) return
  try {
    database.run(`ALTER TABLE ${table} ADD COLUMN ${column} ${typeDecl}`)
  } catch {
    // 并发/重复迁移：忽略
  }
}

export function hasColumn(database: SqlJsDatabase, table: string, column: string): boolean {
  const stmt = database.prepare(`PRAGMA table_info(${table})`)
  try {
    while (stmt.step()) {
      const row = stmt.getAsObject() as { name: string }
      if (row.name === column) return true
    }
    return false
  } finally {
    stmt.free()
  }
}

function tableExists(database: SqlJsDatabase, table: string): boolean {
  const stmt = database.prepare(
    `SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1`,
  )
  try {
    stmt.bind([table])
    return stmt.step()
  } finally {
    stmt.free()
  }
}

/**
 * 原子写盘（G9）。
 *
 * 背景：直写 db 文件时若进程崩溃，可能留下半截文件，下次启动 sql.js 打不开。
 * 意图：先写同目录临时文件，再通过 rename 替换目标；替换失败时报错，不退回复制覆盖旧库。
 * 约束：仍非跨进程安全，也不保证断电耐久性；失败不得触碰旧快照，临时文件清理失败不能掩盖原错误。
 */
export function atomicWriteFileSync(filePath: string, data: Uint8Array): void {
  const dir = path.dirname(filePath)
  const tmpPath = `${filePath}.${process.pid}.tmp`
  try {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(tmpPath, Buffer.from(data))
    fs.renameSync(tmpPath, filePath)
  } catch {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath)
    } catch {
      log.warn('Database temporary file cleanup failed')
    }
    throw new Error('数据库保存失败，请检查磁盘空间或文件占用后重试')
  }
}

/**
 * 向后兼容的持久化钩子。
 * 原生 SQLite（WAL + synchronous=FULL）每次语句/事务提交即增量写入 WAL 并持久落盘，
 * 不再执行整库 export() 全量写盘；保留空导出以兼容现有业务调用点。
 */
export function persist(): void {
  if (committedPersistenceFailure) throw committedPersistenceFailure
}

export function closeDatabase(): void {
  if (db) {
    try {
      db.checkpoint('TRUNCATE')
    } catch {
      log.warn('WAL checkpoint on close skipped')
    }
    db.close()
    db = null
    log.info('Database closed')
  }
}

/** 测试用：重置模块级单例状态 */
export function _resetDatabaseForTests(): void {
  if (db) {
    try {
      db.checkpoint('TRUNCATE')
    } catch { /* ignore */ }
    try {
      db.close()
    } catch { /* ignore */ }
  }
  db = null
  dbPath = ''
  transactionDepth = 0
  transactionTail = Promise.resolve()
  committedPersistenceFailure = null
}
