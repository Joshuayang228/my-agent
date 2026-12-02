import { describe, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import {
  formatHumanOutput,
  inspectDatabase,
  isSensitiveKey,
  parseCliArgs,
  resolveDefaultDbPath,
  sanitizeValue,
} from '../../scripts/lib/debug-inspect-core.mjs'

async function createSampleDb() {
  const SQL = await initSqlJs()
  const db = new SQL.Database()
  db.run(`
    CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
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
    CREATE TABLE diagnostic_history (
      id TEXT PRIMARY KEY,
      process_run_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      occurred_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      status TEXT NOT NULL,
      role_id TEXT,
      session_id TEXT,
      span_id TEXT NOT NULL,
      record_json TEXT NOT NULL
    );
    CREATE TABLE companion_day_scripts (
      id TEXT PRIMARY KEY,
      role_id TEXT NOT NULL,
      date TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE companion_events (
      id TEXT PRIMARY KEY,
      role_id TEXT NOT NULL,
      scheduled_at INTEGER NOT NULL,
      status TEXT NOT NULL,
      type TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      day_script_id TEXT
    );
    CREATE TABLE companion_moments (
      id TEXT PRIMARY KEY,
      role_id TEXT NOT NULL,
      event_id TEXT NOT NULL,
      published_at INTEGER NOT NULL,
      text TEXT NOT NULL,
      meta_json TEXT NOT NULL DEFAULT '{}'
    );
  `)

  const now = new Date('2026-11-26T15:00:00+08:00').getTime()
  const yesterday = new Date('2026-11-25T15:00:00+08:00').getTime()

  db.run("INSERT INTO meta (key, value) VALUES ('schema_version', '29')")
  db.run("INSERT INTO settings (key, value) VALUES ('llmProvider', 'openai')")
  db.run("INSERT INTO settings (key, value) VALUES ('llmModel', 'deepseek-flash')")
  db.run("INSERT INTO settings (key, value) VALUES ('activeRoleId', 'luffy')")
  db.run("INSERT INTO settings (key, value) VALUES ('llmApiKey', 'sk-secret-value-12345')")
  db.run("INSERT INTO settings (key, value) VALUES ('modelConnections', 'enc:v1:AAAA')")
  db.run("INSERT INTO settings (key, value) VALUES ('llmBaseUrl', 'https://api.example.com/v1?api_key=sk-leak')")

  db.run(
    `INSERT INTO llm_debug_logs (
       id, session_id, started_at, ended_at, provider, model, caller, status,
       request_messages, request_tools, request_extra, response_tool_calls, error,
       prompt_tokens, completion_tokens, total_tokens, tool_call_count, duration_ms
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ['span-main-1', 'sess-1', now - 1000, now, 'openai', 'deepseek-flash', 'main', 'success', '[{"role":"user","content":"hi"}]', '[]', '{"temperature":0.7}', '[{"name":"file_read"}]', null, 100, 50, 150, 1, 920],
  )
  db.run(
    `INSERT INTO llm_debug_logs (
       id, session_id, started_at, ended_at, provider, model, caller, status,
       request_messages, request_tools, request_extra, response_tool_calls, error,
       prompt_tokens, completion_tokens, total_tokens, tool_call_count, duration_ms
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ['span-err-2', 'sess-1', now - 500, now - 100, 'openai', 'deepseek-v4-pro', 'moment-polish', 'error', 'enc:v1:encrypted', '[]', '{}', '[]', 'HTTP 401 token=sk-abc123456', 200, 0, 200, 0, 410],
  )
  db.run(
    `INSERT INTO llm_debug_logs (
       id, session_id, started_at, ended_at, provider, model, caller, status,
       request_messages, request_tools, request_extra, response_tool_calls, error,
       prompt_tokens, completion_tokens, total_tokens, tool_call_count, duration_ms
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ['span-old-3', 'sess-0', yesterday, yesterday + 100, 'openai', 'deepseek-flash', 'main', 'success', '[]', '[]', '{}', '[]', null, 999, 1, 1000, 0, 500],
  )

  db.run(
    `INSERT INTO agent_asset_usage (
       id, asset_key, asset_name, asset_type, relation, usage_kind, span_id, occurred_at, status, asset_version, asset_fingerprint, metadata
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ['u1', 'prompt:main', '主对话', 'prompt', 'used', 'llm-input', 'span-main-1', now, 'success', 'v1', 'fp1', '{"caller":"main"}'],
  )
  db.run(
    `INSERT INTO diagnostic_history (id, process_run_id, kind, occurred_at, updated_at, status, role_id, span_id, record_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ['h1', 'p1', 'life_tick', now, now, 'ok', 'luffy', 'span-tick-1', '{"note":"idle"}'],
  )
  db.run(
    `INSERT INTO diagnostic_history (id, process_run_id, kind, occurred_at, updated_at, status, role_id, span_id, record_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ['h2', 'p1', 'llm_error', now, now, 'error', 'luffy', 'span-err-2', '{"apiKey":"sk-123456"}'],
  )
  db.run(
    `INSERT INTO companion_day_scripts (id, role_id, date, payload_json, created_at) VALUES (?, ?, ?, ?, ?)`,
    ['ds1', 'luffy', '2026-11-26', '{"theme":"sea"}', now],
  )
  db.run(
    `INSERT INTO companion_events (id, role_id, scheduled_at, status, type, payload_json, day_script_id) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ['ev1', 'luffy', now, 'done', 'explore', '{"location":"deck"}', 'ds1'],
  )
  db.run(
    `INSERT INTO companion_moments (id, role_id, event_id, published_at, text, meta_json) VALUES (?, ?, ?, ?, ?, ?)`,
    ['m1', 'luffy', 'ev1', now, '今天海风不错', '{}'],
  )

  return { db, now }
}

describe('debug:inspect CLI 核心逻辑', () => {
  it('正确解析参数与各平台默认数据库路径', () => {
    const parsed = parseCliArgs(['runs', '--caller', 'main', '--has-tools', '--today', '--limit', '15', '--json'])
    expect(parsed).toMatchObject({
      topic: 'runs',
      caller: 'main',
      hasTools: true,
      today: true,
      limit: 15,
      json: true,
    })

    const runParsed = parseCliArgs(['run', 'span-main-1'])
    expect(runParsed.topic).toBe('run')
    expect(runParsed.id).toBe('span-main-1')

    expect(resolveDefaultDbPath('win32', { APPDATA: 'C:\\Users\\demo\\AppData\\Roaming' }, 'C:\\Users\\demo'))
      .toContain('my-agent.db')
    expect(resolveDefaultDbPath('darwin', {}, '/Users/demo'))
      .toBe('/Users/demo/Library/Application Support/my-agent/my-agent.db')
    expect(resolveDefaultDbPath('linux', { XDG_CONFIG_HOME: '/tmp/cfg' }, '/home/demo'))
      .toBe('/tmp/cfg/my-agent/my-agent.db')
  })

  it('严格脱敏 API Key、密文和敏感字段', () => {
    expect(isSensitiveKey('llmApiKey')).toBe(true)
    expect(isSensitiveKey('modelConnections')).toBe(true)
    expect(isSensitiveKey('llmModel')).toBe(false)

    expect(sanitizeValue('enc:v1:secretbase64')).toBe('[encrypted:safeStorage]')
    expect(sanitizeValue('Bearer sk-abcdef12345')).toBe('[REDACTED]')
    expect(sanitizeValue({ apiKey: '123', nested: 'https://host/v1?api_key=abc' })).toEqual({
      apiKey: '[REDACTED]',
      nested: 'https://host/v1?api_key=[REDACTED]',
    })
  })

  it('支持 overview/runs/run/traces/now/system 只读查询且不泄露凭据', async () => {
    const { db, now } = await createSampleDb()

    const overview = inspectDatabase(db, parseCliArgs(['overview', '--json']), { now })
    expect(overview.todayStats.totalCalls).toBe(2)
    expect(overview.todayStats.totalTokens).toBe(350)
    expect(overview.todayStats.errorCount).toBe(1)
    expect(overview.todayStats.byCaller).toHaveLength(2)
    expect(overview.llmLogsTotal).toBe(3)
    expect(JSON.stringify(overview)).not.toContain('sk-secret-value-12345')

    const runsTools = inspectDatabase(db, parseCliArgs(['runs', '--has-tools', '--today']), { now })
    expect(runsTools.total).toBe(1)
    expect(runsTools.records[0].id).toBe('span-main-1')

    const runDetail = inspectDatabase(db, parseCliArgs(['run', 'span-main-1']), { now })
    expect(runDetail.found).toBe(true)
    expect(runDetail.assetUsage).toHaveLength(1)

    const encRun = inspectDatabase(db, parseCliArgs(['run', 'span-err-2']), { now })
    expect(encRun.record.requestMessages).toBe('[encrypted:safeStorage]')
    expect(encRun.record.error).not.toContain('sk-abc123456')

    const tracesFiltered = inspectDatabase(db, parseCliArgs(['traces', '--hide-idle']), { now })
    expect(tracesFiltered.records).toHaveLength(1)
    expect(tracesFiltered.records[0].status).toBe('error')
    expect(tracesFiltered.records[0].record.apiKey).toBe('[REDACTED]')

    const nowSnap = inspectDatabase(db, parseCliArgs(['now']), { now })
    expect(nowSnap.roleId).toBe('luffy')
    expect(nowSnap.recentEvents).toHaveLength(1)
    expect(nowSnap.recentMoments).toHaveLength(1)

    const sys = inspectDatabase(db, parseCliArgs(['system']), { now })
    expect(sys.settings.llmApiKey).toBeUndefined()
    expect(sys.settings.modelConnections).toBeUndefined()
    expect(sys.settings.llmBaseUrl).toBe('https://api.example.com/v1?api_key=[REDACTED]')
    expect(sys.tableCounts.llm_debug_logs).toBe(3)

    expect(formatHumanOutput(overview)).toContain('今日调用: 2 次')
    db.close()
  })
})
