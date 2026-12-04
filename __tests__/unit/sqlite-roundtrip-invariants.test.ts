import { describe, it, expect } from 'vitest'
import fc from 'fast-check'
import initSqlJs, { type Database } from 'sql.js'
import type { ChatMessage, ChatSession, ImageAttachment } from '../../src/shared/types'
import {
  compileAgentRequest,
  compileContextMessage,
  compileDefaultSystem,
  readRegisteredSystemText,
  rehydratePersistedContextMessage,
} from '../../electron/main/prompts/registered-request'
import { collectExportSessions, importSessionsIntoDatabase } from '../../electron/main/ipc/data-export'

function createSessionsSchema(db: Database): void {
  db.run('PRAGMA foreign_keys = ON')
  db.run(`
    CREATE TABLE sessions (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      role_id TEXT NOT NULL DEFAULT '',
      session_kind TEXT NOT NULL DEFAULT 'main',
      parent_session_id TEXT
    )
  `)
  db.run(`
    CREATE TABLE messages (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      tool_calls TEXT,
      tool_call_id TEXT,
      images TEXT,
      generated_images TEXT,
      created_at INTEGER NOT NULL,
      sort_order INTEGER NOT NULL
    )
  `)
}

function loadSessionFromDb(db: Database, sessionId: string): ChatSession | null {
  const sStmt = db.prepare('SELECT * FROM sessions WHERE id = ?')
  sStmt.bind([sessionId])
  if (!sStmt.step()) {
    sStmt.free()
    return null
  }
  const s = sStmt.getAsObject() as Record<string, unknown>
  sStmt.free()

  const mStmt = db.prepare('SELECT * FROM messages WHERE session_id = ? ORDER BY sort_order ASC')
  mStmt.bind([sessionId])
  const messages: ChatMessage[] = []
  while (mStmt.step()) {
    const r = mStmt.getAsObject() as Record<string, unknown>
    messages.push({
      id: r.id as string,
      role: r.role as ChatMessage['role'],
      content: r.content as string,
      timestamp: r.created_at as number,
      ...(r.tool_calls ? { toolCalls: JSON.parse(r.tool_calls as string) } : {}),
      ...(r.tool_call_id ? { toolCallId: r.tool_call_id as string } : {}),
      ...(r.images ? { images: JSON.parse(r.images as string) } : {}),
    })
  }
  mStmt.free()

  return {
    id: s.id as string,
    title: s.title as string,
    createdAt: s.created_at as number,
    updatedAt: s.updated_at as number,
    roleId: s.role_id as string,
    sessionKind: s.session_kind as ChatSession['sessionKind'],
    ...(typeof s.parent_session_id === 'string' && s.parent_session_id ? { parentSessionId: s.parent_session_id } : {}),
    messages,
  }
}

describe('Real SQLite Round-Trip & Compact Persistence Invariants', () => {
  it('cross-session /compact + repeated /compact + SQLite reload + compileAgentRequest NEVER collide on PK or reject rehydrated summaries', async () => {
    const SQL = await initSqlJs()
    const db = new SQL.Database()
    try {
      createSessionsSchema(db)
      db.run(`INSERT INTO sessions (id, title, created_at, updated_at, role_id, session_kind) VALUES ('sA', 'A', 1, 1, 'luffy', 'main')`)
      db.run(`INSERT INTO sessions (id, title, created_at, updated_at, role_id, session_kind) VALUES ('sB', 'B', 2, 2, 'zoro', 'main')`)

      // 会话 A 第一次压缩（含 summary + file restore）
      const sA_sum1 = compileContextMessage('summary', '会话A首次摘要')
      const sA_files1 = compileContextMessage('files', 'foo.ts')
      // 会话 B 压缩（此前写死 'context-summary' 会直接炸 SQLite PRIMARY KEY）
      const sB_sum1 = compileContextMessage('summary', '会话B首次摘要')
      // 会话 A 二次压缩（同一会话包含旧摘要 + 新摘要，此前也会炸 PRIMARY KEY）
      const sA_sum2 = compileContextMessage('summary', '会话A二次摘要')

      const insertMsg = (sid: string, msg: ChatMessage, order: number) => {
        db.run(
          `INSERT INTO messages (id, session_id, role, content, created_at, sort_order) VALUES (?, ?, ?, ?, ?, ?)`,
          [msg.id, sid, msg.role, msg.content, msg.timestamp, order],
        )
      }

      insertMsg('sA', sA_sum1, 0)
      insertMsg('sA', sA_files1, 1)
      insertMsg('sA', sA_sum2, 2)
      insertMsg('sA', { id: 'uA', role: 'user', content: '继续', timestamp: 10 }, 3)
      insertMsg('sB', sB_sum1, 0)
      insertMsg('sB', { id: 'uB', role: 'user', content: '你好', timestamp: 11 }, 1)

      // 从真实 SQLite 反序列化（完全丢失内存 WeakMap）→ rehydrate → compileAgentRequest 必须全通过
      const systemPrompt = compileDefaultSystem()
      const sysMsg: ChatMessage = { id: 'system', role: 'system', content: readRegisteredSystemText(systemPrompt), timestamp: 0 }

      for (const sid of ['sA', 'sB']) {
        const loaded = loadSessionFromDb(db, sid)!
        const rehydrated = loaded.messages.map(rehydratePersistedContextMessage)
        const req = compileAgentRequest({
          systemPrompt,
          messages: [sysMsg, ...rehydrated],
          deniedTools: [],
          deniedCommands: [],
        })
        expect(req.messages.length).toBe(1 + loaded.messages.length)
      }
    } finally {
      db.close()
    }
  })

  it('fast-check SQLite backup export → fresh DB import preserves 100% of sessions & messages columns (parent_session_id, images, tool_calls, role_id)', async () => {
    const SQL = await initSqlJs()

    const imageArb: fc.Arbitrary<ImageAttachment> = fc.record({
      id: fc.uuid(),
      base64: fc.constant('iVBORw0KGgo='),
      mimeType: fc.constant('image/png'),
      sizeBytes: fc.constant(8),
    })

    const sessionArb = fc.record({
      id: fc.uuid(),
      title: fc.string({ minLength: 1, maxLength: 20 }),
      roleId: fc.constantFrom('luffy', 'zoro', 'nami', ''),
      sessionKind: fc.constantFrom('main' as const, 'summon' as const, 'workspace' as const),
      parentSessionId: fc.option(fc.uuid(), { nil: null }),
      messages: fc.array(
        fc.record({
          id: fc.uuid(),
          role: fc.constantFrom('user' as const, 'assistant' as const, 'tool' as const),
          content: fc.string({ minLength: 0, maxLength: 40 }),
          toolCallId: fc.option(fc.constant('call_1'), { nil: undefined }),
          images: fc.option(fc.array(imageArb, { minLength: 1, maxLength: 2 }), { nil: undefined }),
        }),
        { minLength: 1, maxLength: 5 },
      ),
    })

    await fc.assert(
      fc.asyncProperty(fc.array(sessionArb, { minLength: 1, maxLength: 4 }), async (sessions) => {
        const srcDb = new SQL.Database()
        const dstDb = new SQL.Database()
        try {
          createSessionsSchema(srcDb)
          createSessionsSchema(dstDb)

          const seenSessionIds = new Set<string>()
          const seenMsgIds = new Set<string>()
          const insertedIds: string[] = []

          for (const s of sessions) {
            if (seenSessionIds.has(s.id)) continue
            seenSessionIds.add(s.id)
            insertedIds.push(s.id)
            srcDb.run(
              `INSERT INTO sessions (id, title, created_at, updated_at, role_id, session_kind, parent_session_id) VALUES (?, ?, ?, ?, ?, ?, ?)`,
              [s.id, s.title, 1000, 2000, s.roleId, s.sessionKind, s.parentSessionId],
            )
            let order = 0
            for (const m of s.messages) {
              if (seenMsgIds.has(m.id)) continue
              seenMsgIds.add(m.id)
              srcDb.run(
                `INSERT INTO messages (id, session_id, role, content, tool_call_id, images, created_at, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                  m.id,
                  s.id,
                  m.role,
                  m.content,
                  m.role === 'tool' ? (m.toolCallId ?? null) : null,
                  m.images ? JSON.stringify(m.images) : null,
                  1000 + order,
                  order,
                ],
              )
              order++
            }
          }

          // 真实导出 → 导入全新空库
          const exported = await collectExportSessions(srcDb, async (sid) => loadSessionFromDb(srcDb, sid))
          const importedCount = importSessionsIntoDatabase(dstDb, exported)
          expect(importedCount).toBe(insertedIds.length)

          // 逐会话、逐消息、逐列比对往返保真度
          for (const sid of insertedIds) {
            const before = loadSessionFromDb(srcDb, sid)
            const after = loadSessionFromDb(dstDb, sid)
            expect(after).toEqual(before)
          }
        } finally {
          srcDb.close()
          dstDb.close()
        }
      }),
      { numRuns: 25 },
    )
  })
})
