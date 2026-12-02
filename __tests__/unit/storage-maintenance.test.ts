import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import initSqlJs from 'sql.js'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  app: {
    getPath: () => os.tmpdir(),
  },
  safeStorage: {
    isEncryptionAvailable: () => false,
  },
}))

import {
  clearStorageCache,
  getStorageOverview,
  normalizeCleanupCategories,
} from '../../electron/main/storage/storage-maintenance'
import { createDiagnosticHistorySchema } from '../../electron/main/storage/diagnostic-history-schema'

const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

async function createSampleDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'my-agent-storage-maint-'))
  tempDirs.push(dir)
  const dbPath = path.join(dir, 'my-agent.db')
  const SQL = await initSqlJs()
  const db = new SQL.Database()

  db.run(`
    CREATE TABLE sessions (id TEXT PRIMARY KEY, title TEXT NOT NULL);
    CREATE TABLE messages (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, content TEXT NOT NULL);
    CREATE TABLE llm_debug_logs (
      id TEXT PRIMARY KEY,
      session_id TEXT,
      parent_span_id TEXT,
      started_at INTEGER NOT NULL,
      ended_at INTEGER,
      provider TEXT NOT NULL DEFAULT '',
      model TEXT NOT NULL DEFAULT '',
      caller TEXT NOT NULL DEFAULT 'system',
      status TEXT NOT NULL DEFAULT 'success',
      request_messages TEXT NOT NULL DEFAULT '',
      request_tools TEXT NOT NULL DEFAULT '',
      request_extra TEXT NOT NULL DEFAULT '{}',
      response_content TEXT,
      response_reasoning TEXT,
      response_tool_calls TEXT,
      error TEXT,
      prompt_tokens INTEGER NOT NULL DEFAULT 0,
      completion_tokens INTEGER NOT NULL DEFAULT 0,
      total_tokens INTEGER NOT NULL DEFAULT 0,
      tool_call_count INTEGER NOT NULL DEFAULT 0,
      cache_read_tokens INTEGER NOT NULL DEFAULT 0,
      cache_creation_tokens INTEGER NOT NULL DEFAULT 0,
      duration_ms INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE llm_debug_subagent_sessions (
      debug_session_id TEXT PRIMARY KEY,
      main_session_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT '',
      parent_span_id TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE agent_asset_usage (
      id TEXT PRIMARY KEY,
      asset_key TEXT NOT NULL,
      asset_name TEXT NOT NULL,
      asset_type TEXT NOT NULL,
      relation TEXT NOT NULL,
      usage_kind TEXT NOT NULL,
      session_id TEXT,
      interaction_span_id TEXT,
      span_id TEXT NOT NULL,
      parent_span_id TEXT,
      occurred_at INTEGER NOT NULL,
      status TEXT NOT NULL,
      asset_version TEXT NOT NULL,
      asset_fingerprint TEXT NOT NULL,
      metadata TEXT NOT NULL DEFAULT '{}'
    );
  `)
  createDiagnosticHistorySchema(db)

  db.run("INSERT INTO sessions VALUES ('s1', '保留会话')")
  db.run("INSERT INTO messages VALUES ('m1', 's1', '保留对话内容')")
  const bigText = 'x'.repeat(20_000)
  db.run(
    "INSERT INTO llm_debug_logs (id, session_id, started_at, request_messages, response_content) VALUES ('l1', 's1', 1000, ?, ?)",
    [bigText, bigText],
  )
  db.run("INSERT INTO llm_debug_subagent_sessions VALUES ('sub1', 's1', 'research', 'sp1', 1000)")
  db.run(
    "INSERT INTO diagnostic_history VALUES ('h1', 'run1', 'span', 1000, 1001, 'ok', 'luffy', 's1', 'sp1', ?)",
    [JSON.stringify({ id: 'h1', padding: bigText.slice(0, 2000) })],
  )
  db.run("INSERT INTO diagnostic_history_meta VALUES ('pruned', 3)")
  db.run(
    "INSERT INTO agent_asset_usage VALUES ('a1', 'k1', 'name', 'prompt', 'used', 'llm-input', 's1', 'sp1', 'sp1', NULL, 1000, 'success', '1', 'fp', ?)",
    [JSON.stringify({ detail: bigText.slice(0, 1000) })],
  )

  const persistFn = () => {
    fs.writeFileSync(dbPath, db.export())
  }
  persistFn()

  return { db, dbPath, persistFn }
}

describe('storage-maintenance', () => {
  it('正确过滤并去重清理类别白名单', () => {
    expect(normalizeCleanupCategories(['llm_debug_logs', 'sessions', 'llm_debug_logs', 123])).toEqual([
      'llm_debug_logs',
    ])
    expect(normalizeCleanupCategories(null)).toEqual([])
  })

  it('只读统计诊断与缓存体积，只清理勾选项并完整保留会话消息', async () => {
    const { db, dbPath, persistFn } = await createSampleDb()
    try {
      const before = await getStorageOverview({ db, dbPath })
      expect(before.databaseBytes).toBeGreaterThan(0)
      expect(before.categories).toHaveLength(3)
      expect(before.categories.find((c) => c.id === 'llm_debug_logs')?.count).toBe(1)
      expect(before.categories.find((c) => c.id === 'diagnostic_history')?.count).toBe(1)
      expect(before.categories.find((c) => c.id === 'asset_usage')?.count).toBe(1)
      expect(before.cleanableBytes).toBeGreaterThan(40_000)

      const noopResult = await clearStorageCache(['invalid_table'], {
        db,
        dbPath,
        persistFn,
        skipStoreHooks: true,
      })
      expect(noopResult.ok).toBe(true)
      expect(noopResult.clearedCategories).toEqual([])
      expect(noopResult.deletedRows).toBe(0)

      const partial = await clearStorageCache(['llm_debug_logs', 'diagnostic_history'], {
        db,
        dbPath,
        persistFn,
        skipStoreHooks: true,
      })
      expect(partial.ok).toBe(true)
      expect(partial.clearedCategories).toEqual(['llm_debug_logs', 'diagnostic_history'])
      expect(partial.deletedRows).toBe(2)
      expect(partial.freedBytes).toBeGreaterThan(0)
      for (const tbl of ['llm_debug_subagent_sessions', 'diagnostic_history_meta']) {
        const s = db.prepare(`SELECT COUNT(*) AS cnt FROM ${tbl}`)
        s.step()
        expect(s.getAsObject().cnt).toBe(0)
        s.free()
      }

      const afterPartial = await getStorageOverview({ db, dbPath })
      expect(afterPartial.categories.find((c) => c.id === 'llm_debug_logs')?.count).toBe(0)
      expect(afterPartial.categories.find((c) => c.id === 'diagnostic_history')?.count).toBe(0)
      expect(afterPartial.categories.find((c) => c.id === 'asset_usage')?.count).toBe(1)

      const sessionStmt = db.prepare('SELECT COUNT(*) AS cnt FROM sessions')
      sessionStmt.step()
      expect(sessionStmt.getAsObject().cnt).toBe(1)
      sessionStmt.free()

      const msgStmt = db.prepare('SELECT COUNT(*) AS cnt FROM messages')
      msgStmt.step()
      expect(msgStmt.getAsObject().cnt).toBe(1)
      msgStmt.free()

      const clearAssets = await clearStorageCache(['asset_usage'], {
        db,
        dbPath,
        persistFn,
        skipStoreHooks: true,
      })
      expect(clearAssets.ok).toBe(true)
      expect(clearAssets.deletedRows).toBe(1)
      const afterAll = await getStorageOverview({ db, dbPath })
      expect(afterAll.categories.every((c) => c.count === 0)).toBe(true)
    } finally {
      db.close()
    }
  })
})
