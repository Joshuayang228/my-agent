/**
 * 本地存储占用统计与可安全清理缓存维护服务。
 *
 * 背景：诊断日志、调用链历史与资产关联索引会随日常使用累积并占用本地数据库体积。
 * 设计意图：只在 storage 层提供白名单统计与安全清理，并在清理后执行 VACUUM 压缩磁盘体积。
 * 关键约束：绝不触碰会话消息、长期记忆、伙伴生活资产、朋友圈、配置与密钥；VACUUM 必须在事务外运行。
 */
import fs from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import type { Database as SqlJsDatabase } from 'sql.js'
import type {
  StorageCategoryStat,
  StorageCleanupCategory,
  StorageCleanupResult,
  StorageOverview,
} from '../../../src/shared/types'
import { createLogger } from '../utils/logger'
import { assetUsageStore } from './asset-usage-store'
import { getDatabase, persist, withDatabaseTransaction } from './database'
import { clearActiveDiagnosticHistoryBuffer } from './diagnostic-history-store'
import { llmDebugStore } from './llm-debug-store'

const log = createLogger('StorageMaintenance')

const VALID_CATEGORIES = new Set<StorageCleanupCategory>([
  'llm_debug_logs',
  'diagnostic_history',
  'asset_usage',
])

export interface StorageMaintenanceContext {
  db?: SqlJsDatabase
  dbPath?: string
  persistFn?: () => void
  skipStoreHooks?: boolean
}

function resolveDbPath(overridePath?: string): string {
  if (overridePath) return overridePath
  return path.join(app.getPath('userData'), 'my-agent.db')
}

function readFileBytes(filePath: string): number {
  try {
    return fs.existsSync(filePath) ? fs.statSync(filePath).size : 0
  } catch {
    return 0
  }
}

function tableExists(db: SqlJsDatabase, tableName: string): boolean {
  const stmt = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
  try {
    stmt.bind([tableName])
    return stmt.step()
  } catch {
    return false
  } finally {
    stmt.free()
  }
}

function querySingleRow(db: SqlJsDatabase, sql: string): Record<string, unknown> {
  const stmt = db.prepare(sql)
  try {
    return stmt.step() ? (stmt.getAsObject() as Record<string, unknown>) : {}
  } finally {
    stmt.free()
  }
}

function toSafeInt(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0
}

function measureLlmDebugLogs(db: SqlJsDatabase): { count: number; estimatedBytes: number } {
  let count = 0
  let estimatedBytes = 0
  if (tableExists(db, 'llm_debug_logs')) {
    const row = querySingleRow(
      db,
      `SELECT COUNT(*) AS cnt,
        COALESCE(SUM(
          LENGTH(CAST(COALESCE(request_messages, '') AS BLOB)) +
          LENGTH(CAST(COALESCE(request_tools, '') AS BLOB)) +
          LENGTH(CAST(COALESCE(request_extra, '') AS BLOB)) +
          LENGTH(CAST(COALESCE(response_content, '') AS BLOB)) +
          LENGTH(CAST(COALESCE(response_reasoning, '') AS BLOB)) +
          LENGTH(CAST(COALESCE(response_tool_calls, '') AS BLOB)) +
          LENGTH(CAST(COALESCE(error, '') AS BLOB)) + 256
        ), 0) AS estimatedBytes
      FROM llm_debug_logs`,
    )
    count = toSafeInt(row.cnt)
    estimatedBytes = toSafeInt(row.estimatedBytes)
  }
  if (tableExists(db, 'llm_debug_subagent_sessions')) {
    const subRow = querySingleRow(db, 'SELECT COUNT(*) AS cnt FROM llm_debug_subagent_sessions')
    estimatedBytes += toSafeInt(subRow.cnt) * 192
  }
  return { count, estimatedBytes }
}

function measureDiagnosticHistory(db: SqlJsDatabase): { count: number; estimatedBytes: number } {
  if (!tableExists(db, 'diagnostic_history')) return { count: 0, estimatedBytes: 0 }
  const row = querySingleRow(
    db,
    `SELECT COUNT(*) AS cnt,
      COALESCE(SUM(LENGTH(CAST(COALESCE(record_json, '') AS BLOB)) + 128), 0) AS estimatedBytes
    FROM diagnostic_history`,
  )
  return { count: toSafeInt(row.cnt), estimatedBytes: toSafeInt(row.estimatedBytes) }
}

function measureAssetUsage(db: SqlJsDatabase): { count: number; estimatedBytes: number } {
  if (!tableExists(db, 'agent_asset_usage')) return { count: 0, estimatedBytes: 0 }
  const row = querySingleRow(
    db,
    `SELECT COUNT(*) AS cnt,
      COALESCE(SUM(LENGTH(CAST(COALESCE(metadata, '') AS BLOB)) + 256), 0) AS estimatedBytes
    FROM agent_asset_usage`,
  )
  return { count: toSafeInt(row.cnt), estimatedBytes: toSafeInt(row.estimatedBytes) }
}

/** 只读统计当前数据库总大小及各类可安全清理诊断缓存条数和估算体积。 */
export async function getStorageOverview(context?: StorageMaintenanceContext): Promise<StorageOverview> {
  const db = context?.db ?? (await getDatabase())
  const dbPath = resolveDbPath(context?.dbPath)
  const databaseBytes = readFileBytes(dbPath)

  const llm = measureLlmDebugLogs(db)
  const history = measureDiagnosticHistory(db)
  const asset = measureAssetUsage(db)

  const categories: StorageCategoryStat[] = [
    {
      id: 'llm_debug_logs',
      label: 'LLM 调用诊断日志',
      description: '调试工作台保存的模型请求元数据、工具摘要与错误记录，不影响正式对话历史。',
      count: llm.count,
      estimatedBytes: llm.estimatedBytes,
    },
    {
      id: 'diagnostic_history',
      label: '历史调用链快照',
      description: '跨重启保存的运行 Span 与生活推进元数据，不影响当前记忆与日程。',
      count: history.count,
      estimatedBytes: history.estimatedBytes,
    },
    {
      id: 'asset_usage',
      label: '资产调用关联索引',
      description: '提示词、工具与技能的历史命中关联记录，清理后不影响实际资产定义。',
      count: asset.count,
      estimatedBytes: asset.estimatedBytes,
    },
  ]

  const cleanableBytes = categories.reduce((sum, item) => sum + item.estimatedBytes, 0)
  return {
    databaseBytes,
    cleanableBytes,
    categories,
    updatedAt: Date.now(),
  }
}

export function normalizeCleanupCategories(input: unknown): StorageCleanupCategory[] {
  if (!Array.isArray(input)) return []
  const unique = new Set<StorageCleanupCategory>()
  for (const item of input) {
    if (typeof item === 'string' && VALID_CATEGORIES.has(item as StorageCleanupCategory)) {
      unique.add(item as StorageCleanupCategory)
    }
  }
  return [...unique]
}

function deleteTableRows(db: SqlJsDatabase, tableName: string): number {
  if (!tableExists(db, tableName)) return 0
  db.run(`DELETE FROM ${tableName}`)
  return db.getRowsModified()
}

/**
 * 清理用户显式勾选的白名单诊断缓存类别，并在事务外执行 VACUUM 回收文件体积。
 */
export async function clearStorageCache(
  inputCategories: unknown,
  context?: StorageMaintenanceContext,
): Promise<StorageCleanupResult> {
  const categories = normalizeCleanupCategories(inputCategories)
  const dbPath = resolveDbPath(context?.dbPath)
  const beforeBytes = readFileBytes(dbPath)

  if (categories.length === 0) {
    return {
      ok: true,
      clearedCategories: [],
      deletedRows: 0,
      freedBytes: 0,
      databaseBytesAfter: beforeBytes,
    }
  }

  try {
    let deletedRows = 0
    const selected = new Set<StorageCleanupCategory>(categories)

    if (selected.has('llm_debug_logs') && !context?.skipStoreHooks) {
      const db = context?.db ?? (await getDatabase())
      deletedRows += toSafeInt(
        tableExists(db, 'llm_debug_logs')
          ? querySingleRow(db, 'SELECT COUNT(*) AS cnt FROM llm_debug_logs').cnt
          : 0,
      )
      await llmDebugStore.clear(undefined, { preserveAssetUsage: !selected.has('asset_usage') })
    } else if (selected.has('llm_debug_logs')) {
      const db = context?.db ?? (await getDatabase())
      deletedRows += deleteTableRows(db, 'llm_debug_logs')
      deleteTableRows(db, 'llm_debug_subagent_sessions')
    }

    if (selected.has('diagnostic_history')) {
      if (!context?.skipStoreHooks) clearActiveDiagnosticHistoryBuffer()
      if (context?.db) {
        deletedRows += deleteTableRows(context.db, 'diagnostic_history')
        deleteTableRows(context.db, 'diagnostic_history_meta')
      } else {
        await withDatabaseTransaction(async (db) => {
          deletedRows += deleteTableRows(db, 'diagnostic_history')
          deleteTableRows(db, 'diagnostic_history_meta')
        })
      }
    }

    if (selected.has('asset_usage')) {
      const db = context?.db ?? (await getDatabase())
      const assetCount = toSafeInt(
        tableExists(db, 'agent_asset_usage')
          ? querySingleRow(db, 'SELECT COUNT(*) AS cnt FROM agent_asset_usage').cnt
          : 0,
      )
      if (!context?.skipStoreHooks) {
        await assetUsageStore.clear()
        deletedRows += assetCount
      } else {
        deletedRows += deleteTableRows(db, 'agent_asset_usage')
      }
    }

    const activeDb = context?.db ?? (await getDatabase())
    const persistSnapshot = context?.persistFn ?? persist
    try {
      activeDb.run('VACUUM')
    } catch (error) {
      log.warn('Storage VACUUM skipped', { error: error instanceof Error ? error.message : String(error) })
    }
    try {
      persistSnapshot()
    } catch (error) {
      log.warn('Storage persist failed after cleanup', { error: error instanceof Error ? error.message : String(error) })
    }

    const afterBytes = readFileBytes(dbPath)
    return {
      ok: true,
      clearedCategories: categories,
      deletedRows,
      freedBytes: Math.max(0, beforeBytes - afterBytes),
      databaseBytesAfter: afterBytes,
    }
  } catch (error) {
    log.warn('Storage cache cleanup failed', { error: error instanceof Error ? error.message : String(error) })
    return {
      ok: false,
      clearedCategories: [],
      deletedRows: 0,
      freedBytes: 0,
      databaseBytesAfter: readFileBytes(dbPath),
      error: '缓存清理未能完成，请稍后重试。',
    }
  }
}
