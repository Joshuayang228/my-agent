import { runLocalTransaction } from '../helpers/local-transaction'
/**
 * LLM Debug store 单元测试。
 *
 * 覆盖：pending → success 生命周期、正文懒查询、子 Agent 聚合与按会话清空。
 * 使用内存 sql.js 夹具，验证 store 与现有 database API 的边界，不启动 Electron。
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'
import initSqlJs from 'sql.js'

let db: import('sql.js').Database

vi.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: () => false,
    encryptString: (value: string) => Buffer.from(value),
    decryptString: (value: Buffer) => value.toString(),
  },
}))

vi.mock('../../electron/main/storage/database', () => ({
  withDatabaseTransaction: async (work: (db: typeof db) => Promise<unknown>) => runLocalTransaction(db, work), getDatabase: async () => db,
  persist: vi.fn(),
}))

vi.mock('../../electron/main/utils/logger', () => ({
  createLogger: () => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  }),
  sanitizeLogData: (value: unknown) => value,
}))

const { llmDebugStore, sanitizeDebugError } = await import('../../electron/main/storage/llm-debug-store')

function createTables(database: import('sql.js').Database): void {
  database.run(`
    CREATE TABLE llm_debug_logs (
      id TEXT PRIMARY KEY,
      session_id TEXT,
      parent_span_id TEXT,
      started_at INTEGER NOT NULL,
      ended_at INTEGER,
      provider TEXT NOT NULL DEFAULT '',
      model TEXT NOT NULL DEFAULT '',
      caller TEXT NOT NULL DEFAULT 'system',
      status TEXT NOT NULL DEFAULT 'pending',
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
}

beforeEach(async () => {
  llmDebugStore.clearLivePayloads()
  const SQL = await initSqlJs()
  db = new SQL.Database()
  createTables(db)
})

describe('LLM Debug store', () => {
  it('persists metadata to SQLite while serving live sanitized payload from memory ring buffer', async () => {
    await llmDebugStore.onLLMStart({
      spanId: 'span-main-1',
      sessionId: 'session-main',
      provider: 'openai',
      model: 'gpt-4o',
      caller: 'main',
      parentSpanId: 'interaction-1',
      messages: [{ role: 'user', content: 'hello Bearer sk-live-secret-12345678' }],
      tools: [{ name: 'echo' }],
      extra: { agentAttempt: 0 },
    })

    const pending = await llmDebugStore.query({ sessionId: 'session-main' })
    expect(pending.records[0]).toMatchObject({
      id: 'span-main-1',
      status: 'pending',
      model: 'gpt-4o',
      totalTokens: 0,
    })

    await llmDebugStore.onLLMEnd('span-main-1', {
      status: 'success',
      content: 'world',
      reasoning: 'short thought',
      toolCalls: [{ id: 'call-1', name: 'echo', arguments: { path: '/tmp/secret.txt', mode: 'read', apiKey: 'sk-12345' } }],
      usage: { promptTokens: 10, completionTokens: 4 },
      durationMs: 123,
    })

    const result = await llmDebugStore.query({ sessionId: 'session-main' })
    expect(result.records[0]).toMatchObject({
      status: 'success',
      promptTokens: 10,
      completionTokens: 4,
      totalTokens: 14,
      toolCallCount: 1,
      durationMs: 123,
    })

    // 本次运行期间命中内存环形缓存：透传实发消息、响应与参数（仅脱敏凭据）
    const liveDetail = await llmDebugStore.getById('span-main-1')
    expect(liveDetail?.payloadSource).toBe('memory')
    expect(liveDetail?.responseContent).toBe('world')
    expect(liveDetail?.responseReasoning).toBe('short thought')
    expect(liveDetail).toMatchObject({
      requestMessages: [{ role: 'user', content: 'hello [REDACTED]', contentLength: 36 }],
      requestTools: [{ name: 'echo' }],
      requestExtra: { agentAttempt: 0 },
      responseToolCalls: [{
        id: 'call-1',
        name: 'echo',
        argumentsPresent: true,
        argumentKeys: ['path', 'mode', 'apiKey'],
        arguments: { path: '/tmp/secret.txt', mode: 'read', apiKey: '[REDACTED]' },
      }],
    })

    // 模拟进程重启或内存缓存淘汰：回退到 SQLite，确认正文绝未落库
    llmDebugStore.clearLivePayloads()
    const persistedDetail = await llmDebugStore.getById('span-main-1')
    expect(persistedDetail?.payloadSource).toBe('persisted')
    expect(persistedDetail?.responseContent).toBeUndefined()
    expect(persistedDetail?.responseReasoning).toBeUndefined()
    expect(persistedDetail).toMatchObject({
      requestMessages: [{ role: 'user', content: '（正文未持久化）', contentLength: 36 }],
      requestTools: [{ name: 'echo' }],
      requestExtra: { agentAttempt: 0 },
      responseToolCalls: [{ id: 'call-1', name: 'echo', argumentsPresent: true, argumentKeys: ['path', 'mode', 'apiKey'] }],
    })
    expect(JSON.stringify(persistedDetail?.responseToolCalls)).not.toContain('/tmp/secret.txt')
  })

  it('内存环形缓存最多保留 50 条并在 clear 时同步清理', async () => {
    for (let index = 0; index < 55; index++) {
      await llmDebugStore.onLLMStart({
        spanId: `span-ring-${index}`,
        sessionId: 'session-ring',
        provider: 'openai',
        model: 'gpt-4o',
        caller: 'main',
        messages: [{ role: 'user', content: `msg-${index}` }],
        tools: [],
        extra: {},
      })
    }

    const oldest = await llmDebugStore.getById('span-ring-0')
    expect(oldest?.payloadSource).toBe('persisted')
    expect(oldest?.requestMessages).toEqual([{ role: 'user', content: '（正文未持久化）', contentLength: 5 }])

    const newest = await llmDebugStore.getById('span-ring-54')
    expect(newest?.payloadSource).toBe('memory')
    expect(newest?.requestMessages).toEqual([{ role: 'user', content: 'msg-54', contentLength: 6 }])
  })

  it('保留可排障的脱敏错误摘要，剥离凭据、绝对路径并限制长度', async () => {
    const cleaned = sanitizeDebugError(
      '401 Unauthorized: Bearer sk-live-1234567890abcdef at C:\\Users\\alice\\secret\\config.json and /Users/alice/app/key.txt',
    )
    expect(cleaned).toContain('401 Unauthorized')
    expect(cleaned).toContain('[REDACTED]')
    expect(cleaned).toContain('[PATH]')
    expect(cleaned).not.toContain('sk-live-1234567890abcdef')
    expect(cleaned).not.toContain('alice')
    expect(sanitizeDebugError('E'.repeat(400)).length).toBeLessThanOrEqual(240)

    await llmDebugStore.onLLMStart({
      spanId: 'span-err-1',
      sessionId: 'session-err',
      provider: 'openai',
      model: 'gpt-4o',
      caller: 'main',
      messages: [],
      tools: [],
      extra: {},
    })
    await llmDebugStore.onLLMEnd('span-err-1', {
      status: 'error',
      error: '429 rate_limit_exceeded token=secret-999999 at /Users/dev/project/run.ts',
    })

    const queried = await llmDebugStore.query({ sessionId: 'session-err' })
    expect(queried.records[0].status).toBe('error')
    expect(queried.records[0].error).toContain('429 rate_limit_exceeded')
    expect(queried.records[0].error).toContain('[REDACTED]')
    expect(queried.records[0].error).toContain('[PATH]')
    expect(queried.records[0].error).not.toContain('secret-999999')
  })

  it('按主会话聚合子 Agent，并清空时不影响其他会话', async () => {
    await llmDebugStore.registerSubagentSession('debug-child', 'session-main', 'researcher', 'span-parent')
    await llmDebugStore.onLLMStart({
      spanId: 'span-child-1',
      sessionId: 'debug-child',
      provider: 'openai',
      model: 'gpt-4o-mini',
      caller: 'subagent',
      messages: [],
      tools: [],
      extra: {},
    })
    await llmDebugStore.onLLMStart({
      spanId: 'span-other-1',
      sessionId: 'session-other',
      provider: 'openai',
      model: 'gpt-4o-mini',
      caller: 'main',
      messages: [],
      tools: [],
      extra: {},
    })

    const aggregated = await llmDebugStore.query({
      sessionId: 'session-main',
      includeSubagents: true,
    })
    expect(aggregated.records.map((record) => record.id)).toEqual(['span-child-1'])

    await llmDebugStore.clear('session-main')
    expect((await llmDebugStore.query({ sessionId: 'session-main', includeSubagents: true })).total).toBe(0)
    expect((await llmDebugStore.query({ sessionId: 'session-other' })).total).toBe(1)
  })

  it('按元数据筛选并让列表与 JSONL 导出保持同一顺序', async () => {
    for (const call of [
      { id: 'span-a', provider: 'openai', model: 'gpt-4o', caller: 'main', sessionId: 'session-alpha' },
      { id: 'span-b', provider: 'anthropic', model: 'claude-sonnet', caller: 'profile', sessionId: 'session-beta' },
      { id: 'span-c', provider: 'openai', model: 'gpt-4o', caller: 'main', sessionId: 'session-gamma' },
    ]) {
      await llmDebugStore.onLLMStart({
        spanId: call.id,
        sessionId: call.sessionId,
        provider: call.provider,
        model: call.model,
        caller: call.caller,
        messages: [{ role: 'user', content: call.id }],
        tools: [],
        extra: {},
      })
    }
    await llmDebugStore.onLLMEnd('span-a', { status: 'success', content: 'ok' })
    await llmDebugStore.onLLMEnd('span-b', { status: 'error', error: 'failed' })
    await llmDebugStore.onLLMEnd('span-c', { status: 'success', content: 'ok' })

    const filtered = await llmDebugStore.query({
      caller: 'main',
      model: 'gpt-4o',
      status: 'success',
      search: 'session-',
      order: 'desc',
    })
    expect(filtered.records.map((record) => record.id)).toEqual(['span-c', 'span-a'])
    expect(filtered.total).toBe(2)
    expect(filtered.storageBytes).toBeGreaterThan(0)

    db.run(`INSERT INTO agent_asset_usage
      (id, asset_key, asset_name, asset_type, relation, usage_kind, session_id, interaction_span_id,
       span_id, parent_span_id, occurred_at, status, asset_version, asset_fingerprint, metadata)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
      'usage-c', 'provider-policy:auto-detection', '自动检测', 'provider-policy', 'used', 'provider-policy',
      'session-gamma', 'interaction-c', 'span-c', null, Date.now(), 'success', '1.0.0', 'fingerprint', '{"provider":"openai"}',
    ])

    const exported = await llmDebugStore.exportJsonl({
      caller: 'main',
      model: 'gpt-4o',
      status: 'success',
      search: 'session-',
      order: 'desc',
    })
    const exportedRecords = exported.trim().split('\n').map((line) => JSON.parse(line))
    expect(exportedRecords.map((record) => record.id)).toEqual(['span-c', 'span-a'])
    expect(exportedRecords[0].assetUsage).toEqual([
      expect.objectContaining({ assetKey: 'provider-policy:auto-detection', spanId: 'span-c' }),
    ])
    expect(exportedRecords[1].assetUsage).toEqual([])

    const zhSearch = await llmDebugStore.query({ search: '主对话', order: 'desc' })
    expect(zhSearch.records.map((record) => record.id)).toEqual(['span-c', 'span-a'])
  })

  it('onLLMEnd 在提供 firstTokenMs 时合并写入 requestExtra 且保留已有请求参数', async () => {
    await llmDebugStore.onLLMStart({
      spanId: 'span-ttft',
      sessionId: 'session-ttft',
      provider: 'openai',
      model: 'deepseek-flash',
      caller: 'main',
      messages: [{ role: 'user', content: 'hi' }],
      tools: [],
      extra: { temperature: 0.7, agentAttempt: 0 },
    })

    await llmDebugStore.onLLMEnd('span-ttft', {
      status: 'success',
      content: 'hello',
      durationMs: 2400,
      firstTokenMs: 428.6,
      usage: { promptTokens: 100, completionTokens: 60 },
    })

    const detail = await llmDebugStore.getById('span-ttft')
    expect(detail?.requestExtra).toMatchObject({
      temperature: 0.7,
      agentAttempt: 0,
      firstTokenMs: 429,
    })

    const summary = await llmDebugStore.query({ sessionId: 'session-ttft' })
    expect(summary.records[0]?.firstTokenMs).toBe(429)
  })

  it('query({ since }) 与 getStats({ since }) 严格按起始时间戳过滤并聚合按 caller 分布', async () => {
    const base = new Date(2026, 10, 29, 0, 40, 0).getTime()
    const inserts = [
      { id: 'span-old', startedAt: base - 10 * 24 * 60 * 60 * 1000, caller: 'day-script', status: 'success', pt: 100, ct: 50, tt: 150, dur: 2000 },
      { id: 'span-24h-a', startedAt: base - 3 * 60 * 60 * 1000, caller: 'moment-polish', status: 'success', pt: 200, ct: 100, tt: 300, dur: 1000 },
      { id: 'span-24h-b', startedAt: base - 1 * 60 * 60 * 1000, caller: 'moment-polish', status: 'error', pt: 120, ct: 0, tt: 120, dur: 600 },
      { id: 'span-today', startedAt: base - 10 * 60 * 1000, caller: 'main', status: 'success', pt: 400, ct: 200, tt: 600, dur: 1500 },
    ]
    for (const row of inserts) {
      db.run(
        `INSERT INTO llm_debug_logs (
          id, session_id, started_at, provider, model, caller, status,
          request_messages, request_tools, request_extra,
          prompt_tokens, completion_tokens, total_tokens, tool_call_count, duration_ms
        ) VALUES (?, 's1', ?, 'openai', 'deepseek-flash', ?, ?, '[]', '[]', '{}', ?, ?, ?, 0, ?)`,
        [row.id, row.startedAt, row.caller, row.status, row.pt, row.ct, row.tt, row.dur],
      )
    }

    const since24h = base - 24 * 60 * 60 * 1000
    const recentList = await llmDebugStore.query({ since: since24h, order: 'desc' })
    expect(recentList.total).toBe(3)
    expect(recentList.records.map((r) => r.id)).toEqual(['span-today', 'span-24h-b', 'span-24h-a'])

    const stats24h = await llmDebugStore.getStats({ since: since24h })
    expect(stats24h.totalCalls).toBe(3)
    expect(stats24h.totalTokens).toBe(1020)
    expect(stats24h.errorCount).toBe(1)
    expect(stats24h.byCaller.map((c) => c.caller)).toEqual(['main', 'moment-polish'])
    expect(stats24h.byCaller[1]).toMatchObject({
      caller: 'moment-polish',
      count: 2,
      totalTokens: 420,
      avgDurationMs: 800,
      errorCount: 1,
    })

    const statsAll = await llmDebugStore.getStats()
    expect(statsAll.totalCalls).toBe(4)
    expect(statsAll.totalTokens).toBe(1170)

    const statsToday = await llmDebugStore.getTodayStats(base)
    expect(statsToday.totalCalls).toBe(1)
    expect(statsToday.totalTokens).toBe(600)
  })
})
