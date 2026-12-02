import { describe, it, expect, beforeEach, vi } from 'vitest'
import initSqlJs from 'sql.js'
import { runLocalTransaction } from '../helpers/local-transaction'

vi.mock('electron', () => ({
  app: { getPath: () => '/tmp' },
  BrowserWindow: { getAllWindows: () => [] },
  safeStorage: {
    isEncryptionAvailable: () => false,
    encryptString: (s: string) => Buffer.from(s),
    decryptString: (b: Buffer) => b.toString('utf-8'),
  },
}))

vi.mock('../../electron/main/utils/logger', () => ({
  createLogger: () => ({
    info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(),
  }),
}))

const SQL = await initSqlJs()
let memDb: InstanceType<typeof SQL.Database>

vi.mock('../../electron/main/storage/database', async () => {
  const actual = await vi.importActual<typeof import('../../electron/main/storage/database')>('../../electron/main/storage/database')
  return {
    ...actual,
    withDatabaseTransaction: async (work: (db: typeof memDb) => Promise<unknown>) => runLocalTransaction(memDb, work),
    getDatabase: vi.fn(async () => memDb),
    persist: vi.fn(),
  }
})

vi.mock('../../electron/main/storage/settings-store', () => ({
  getSetting: vi.fn(async (key: string) => (key === 'activeRoleId' ? 'luffy' : '')),
  setSetting: vi.fn(async () => {}),
}))

vi.mock('../../electron/main/storage/llm-debug-store', () => ({
  llmDebugStore: { clear: vi.fn(async () => {}) },
}))

const {
  createSession,
  getOrCreateWorkspaceSession,
  getSession,
  listSessions,
  pruneEmptyDraftSessions,
  saveMessage,
} = await import('../../electron/main/storage/session-store')

describe('空会话过滤与历史积压清理（Session Draft Lifecycle）', () => {
  beforeEach(() => {
    memDb = new SQL.Database()
    memDb.run(`
      CREATE TABLE IF NOT EXISTS sessions (
        id                       TEXT PRIMARY KEY,
        title                    TEXT NOT NULL DEFAULT '新对话',
        created_at               INTEGER NOT NULL,
        updated_at               INTEGER NOT NULL,
        total_prompt_tokens      INTEGER NOT NULL DEFAULT 0,
        total_completion_tokens  INTEGER NOT NULL DEFAULT 0,
        role_id                  TEXT NOT NULL DEFAULT '',
        session_kind             TEXT NOT NULL DEFAULT 'main',
        parent_session_id        TEXT
      );
      CREATE TABLE IF NOT EXISTS messages (
        id               TEXT PRIMARY KEY,
        session_id       TEXT NOT NULL,
        role             TEXT NOT NULL,
        content          TEXT NOT NULL,
        tool_calls       TEXT,
        tool_call_id     TEXT,
        images           TEXT,
        generated_images TEXT,
        created_at       INTEGER NOT NULL,
        sort_order       INTEGER NOT NULL
      );
    `)
  })

  it('listSessions 不返回 0 消息空会话，写入首条消息后立即出现在列表中', async () => {
    const emptySession = await createSession('luffy')
    expect(await listSessions()).toEqual([])
    expect(await getSession(emptySession.id)).not.toBeNull()

    await saveMessage(emptySession.id, {
      id: 'm1',
      role: 'user',
      content: '你好路飞',
      timestamp: Date.now(),
    })

    const listed = await listSessions()
    expect(listed).toHaveLength(1)
    expect(listed[0].id).toBe(emptySession.id)
    expect(listed[0].messageCount).toBe(1)
  })

  it('pruneEmptyDraftSessions 清理历史积压的 0 消息空会话，但保留有消息会话、workspace 会话与刚创建的活跃草稿', async () => {
    const staleEmpty = await createSession('luffy')
    const freshEmpty = await createSession('luffy')
    const activeSession = await createSession('luffy')
    const workspaceSession = await getOrCreateWorkspaceSession(activeSession.id)

    await saveMessage(activeSession.id, {
      id: 'm2',
      role: 'user',
      content: '保留这条有消息的会话',
      timestamp: Date.now(),
    })

    // 将 staleEmpty 和 workspaceSession 拨回 5 分钟前，模拟历史积压
    const fiveMinutesAgo = Date.now() - 5 * 60_000
    memDb.run('UPDATE sessions SET created_at = ?, updated_at = ? WHERE id IN (?, ?)', [
      fiveMinutesAgo,
      fiveMinutesAgo,
      staleEmpty.id,
      workspaceSession.id,
    ])

    const deletedCount = await pruneEmptyDraftSessions(60_000)
    expect(deletedCount).toBe(1)
    expect(await getSession(staleEmpty.id)).toBeNull()
    expect(await getSession(freshEmpty.id)).not.toBeNull()
    expect(await getSession(activeSession.id)).not.toBeNull()
    expect(await getSession(workspaceSession.id)).not.toBeNull()
  })
})
