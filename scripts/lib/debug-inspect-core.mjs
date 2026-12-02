/**
 * My Agent 只读诊断查询内核（`npm run debug:inspect` 共用逻辑）。
 *
 * 背景：开发者与编码 Agent（Codex / Claude Code / Antigravity）排障时，此前只能让用户截图贴到聊天。
 * 设计意图：以纯只读 `sql.js` 直接读取本地持久化 SQLite 快照并做严格凭据脱敏，供终端与 CLI Agent 自助消费。
 * 关键约束：绝不修改数据库、绝不解密或输出 API Key / 凭据 / safeStorage 密文；可选表缺失时降级返回而不崩溃。
 */

import os from 'node:os'
import path from 'node:path'

const MAX_LIMIT = 200

export const VALID_TOPICS = ['overview', 'runs', 'run', 'traces', 'now', 'system']

export const HELP_TEXT = `用法: npm run debug:inspect -- <topic> [id] [options]

Topics:
  overview              运行摘要、今日 LLM 调用与按 caller 分布（默认）
  runs                  查询持久化 llm_debug_logs 列表
  run <spanId>          查看单条 LLM 调用详情与关联资产证据
  traces                查询持久化 diagnostic_history 调用链/诊断事件
  now                   查看当前伙伴的日程脚本、最近事件与动态快照
  system                查看脱敏后的系统设置与核心表行数统计

Options:
  --json                输出机器可读 JSON
  --db <path>           指定 SQLite 数据库路径（默认读取应用 userData 目录）
  --limit <n>           返回条数上限（默认 20/30，最大 ${MAX_LIMIT}）
  --caller <name>       runs: 按 caller 过滤（如 main、moment-polish）
  --status <status>     runs/traces: 按状态过滤（success/error/pending/ok）
  --model <name>        runs: 按模型精确过滤
  --search <keyword>    runs: 按 provider/model/caller/session 模糊匹配
  --has-tools           runs: 仅看包含工具调用的记录
  --today               runs: 仅看本地今日 0 点至今的记录
  --kind <kind>         traces: 按诊断历史类型过滤
  --role <roleId>       now/traces: 按伙伴 roleId 过滤
  --hide-idle           traces: 隐藏成功且无异常的常规空转节拍
  -h, --help            显示此帮助信息
`

const SENSITIVE_KEY_RE = /^(?:[a-z0-9_-]*(?:api[-_]?key|apikey|access[-_]?token|refresh[-_]?token|secret|password|passwd|credential|authorization|bearer)|mcpServers|modelConnections|token)$/i
const INLINE_SECRET_RE = /(?:Bearer\s+|sk-(?:ant-)?|gh[pousr]_|github_pat_|xox[baprs]-)[A-Za-z0-9._~+/=-]{4,}/gi
const URL_SECRET_PARAM_RE = /([?&](?:api[-_]?key|access[-_]?token|token|secret|password)=)[^&#\s"']+/gi

const SAFE_SYSTEM_SETTING_KEYS = [
  'llmProvider',
  'llmModel',
  'llmBaseUrl',
  'activeRoleId',
  'universeId',
  'approvalMode',
  'sandboxMode',
  'workspaceRoot',
  'theme',
  'locale',
  'fontScale',
  'lifePaused',
  'companionTimezone',
  'modelRoutes',
  'auxModelRole',
]

/**
 * 解析各桌面平台的默认 `my-agent.db` 路径。
 */
export function resolveDefaultDbPath(
  platform = process.platform,
  env = process.env,
  homedir = os.homedir(),
) {
  const pathImpl = platform === 'win32' ? path.win32 : path.posix
  if (platform === 'win32') {
    const appData = env.APPDATA || pathImpl.join(homedir, 'AppData', 'Roaming')
    return pathImpl.join(appData, 'my-agent', 'my-agent.db')
  }
  if (platform === 'darwin') {
    return pathImpl.join(homedir, 'Library', 'Application Support', 'my-agent', 'my-agent.db')
  }
  const xdgConfig = env.XDG_CONFIG_HOME || pathImpl.join(homedir, '.config')
  return pathImpl.join(xdgConfig, 'my-agent', 'my-agent.db')
}

export function isSensitiveKey(key) {
  return SENSITIVE_KEY_RE.test(String(key || '').trim())
}

/**
 * 对任意字符串/JSON 值做只读凭据脱敏；safeStorage 密文固定替换为占位标记。
 */
export function sanitizeValue(value, depth = 0) {
  if (value === null || value === undefined) return value
  if (typeof value === 'number' || typeof value === 'boolean') return value
  if (typeof value === 'string') {
    if (value.startsWith('enc:')) return '[encrypted:safeStorage]'
    return value
      .replace(INLINE_SECRET_RE, '[REDACTED]')
      .replace(URL_SECRET_PARAM_RE, '$1[REDACTED]')
  }
  if (depth >= 6) return '[Nested]'
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, depth + 1))
  }
  if (typeof value === 'object') {
    const out = {}
    for (const [key, item] of Object.entries(value)) {
      if (isSensitiveKey(key)) {
        out[key] = '[REDACTED]'
      } else {
        out[key] = sanitizeValue(item, depth + 1)
      }
    }
    return out
  }
  return String(value)
}

function clampLimit(raw, fallback) {
  const num = Number(raw)
  if (!Number.isFinite(num) || num <= 0) return fallback
  return Math.min(MAX_LIMIT, Math.max(1, Math.floor(num)))
}

/**
 * 解析 `debug:inspect` CLI 参数。
 */
export function parseCliArgs(argv) {
  const result = {
    topic: 'overview',
    topicExplicit: false,
    id: undefined,
    json: false,
    help: false,
    db: undefined,
    limit: undefined,
    caller: undefined,
    status: undefined,
    model: undefined,
    search: undefined,
    hasTools: false,
    today: false,
    kind: undefined,
    role: undefined,
    hideIdle: false,
  }

  const readValue = (args, index, inlineValue, flag) => {
    if (inlineValue !== undefined) return { value: inlineValue, nextIndex: index }
    const next = args[index + 1]
    if (next === undefined || next.startsWith('-')) {
      throw new Error(`参数 ${flag} 缺少值`)
    }
    return { value: next, nextIndex: index + 1 }
  }

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]
    if (token === '--') continue
    if (token === '-h' || token === '--help') {
      result.help = true
      continue
    }
    if (token === '--json') {
      result.json = true
      continue
    }
    if (token === '--has-tools') {
      result.hasTools = true
      continue
    }
    if (token === '--today') {
      result.today = true
      continue
    }
    if (token === '--hide-idle') {
      result.hideIdle = true
      continue
    }
    if (token.startsWith('--')) {
      const eq = token.indexOf('=')
      const flag = eq >= 0 ? token.slice(0, eq) : token
      const inline = eq >= 0 ? token.slice(eq + 1) : undefined
      if (flag === '--db') {
        const { value, nextIndex } = readValue(argv, i, inline, flag)
        result.db = value
        i = nextIndex
      } else if (flag === '--limit') {
        const { value, nextIndex } = readValue(argv, i, inline, flag)
        result.limit = clampLimit(value, 20)
        i = nextIndex
      } else if (flag === '--caller') {
        const { value, nextIndex } = readValue(argv, i, inline, flag)
        result.caller = value
        i = nextIndex
      } else if (flag === '--status') {
        const { value, nextIndex } = readValue(argv, i, inline, flag)
        result.status = value
        i = nextIndex
      } else if (flag === '--model') {
        const { value, nextIndex } = readValue(argv, i, inline, flag)
        result.model = value
        i = nextIndex
      } else if (flag === '--search') {
        const { value, nextIndex } = readValue(argv, i, inline, flag)
        result.search = value
        i = nextIndex
      } else if (flag === '--kind') {
        const { value, nextIndex } = readValue(argv, i, inline, flag)
        result.kind = value
        i = nextIndex
      } else if (flag === '--role') {
        const { value, nextIndex } = readValue(argv, i, inline, flag)
        result.role = value
        i = nextIndex
      } else {
        throw new Error(`未知参数: ${flag}`)
      }
      continue
    }

    if (!result.topicExplicit) {
      result.topic = token
      result.topicExplicit = true
    } else if (!result.id) {
      result.id = token
    } else {
      throw new Error(`多余的位置参数: ${token}`)
    }
  }

  return result
}

function tableExists(db, name) {
  const stmt = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1")
  stmt.bind([name])
  const exists = stmt.step()
  stmt.free()
  return exists
}

function queryRows(db, sql, params = []) {
  const stmt = db.prepare(sql)
  if (params.length > 0) stmt.bind(params)
  const rows = []
  while (stmt.step()) {
    rows.push(stmt.getAsObject())
  }
  stmt.free()
  return rows
}

function queryScalar(db, sql, params = []) {
  const rows = queryRows(db, sql, params)
  if (rows.length === 0) return 0
  const firstKey = Object.keys(rows[0])[0]
  return Number(rows[0][firstKey] ?? 0)
}

function parseMaybeProtectedJson(raw, fallback) {
  if (raw === null || raw === undefined || raw === '') return fallback
  if (typeof raw !== 'string') return sanitizeValue(raw)
  if (raw.startsWith('enc:')) return '[encrypted:safeStorage]'
  try {
    return sanitizeValue(JSON.parse(raw))
  } catch {
    return sanitizeValue(raw)
  }
}

function mapLlmRowSummary(row) {
  const error = typeof row.error === 'string' && row.error
    ? (row.error.startsWith('enc:') ? '[encrypted:safeStorage]' : String(parseMaybeProtectedJson(row.error, '')))
    : undefined
  return {
    id: String(row.id ?? ''),
    ...(row.session_id ? { sessionId: String(row.session_id) } : {}),
    ...(row.parent_span_id ? { parentSpanId: String(row.parent_span_id) } : {}),
    startedAt: Number(row.started_at ?? 0),
    ...(Number(row.ended_at ?? 0) > 0 ? { endedAt: Number(row.ended_at) } : {}),
    provider: String(row.provider ?? ''),
    model: String(row.model ?? ''),
    caller: String(row.caller ?? 'system'),
    status: String(row.status ?? 'pending'),
    promptTokens: Number(row.prompt_tokens ?? 0),
    completionTokens: Number(row.completion_tokens ?? 0),
    totalTokens: Number(row.total_tokens ?? 0),
    toolCallCount: Number(row.tool_call_count ?? 0),
    cacheReadTokens: Number(row.cache_read_tokens ?? 0),
    cacheCreationTokens: Number(row.cache_creation_tokens ?? 0),
    durationMs: Number(row.duration_ms ?? 0),
    ...(error ? { error } : {}),
  }
}

function readSafeSettings(db) {
  if (!tableExists(db, 'settings')) return {}
  const placeholders = SAFE_SYSTEM_SETTING_KEYS.map(() => '?').join(', ')
  const rows = queryRows(
    db,
    `SELECT key, value FROM settings WHERE key IN (${placeholders})`,
    SAFE_SYSTEM_SETTING_KEYS,
  )
  const settings = {}
  for (const row of rows) {
    const key = String(row.key ?? '')
    if (!key || isSensitiveKey(key)) continue
    settings[key] = parseMaybeProtectedJson(row.value, '')
  }
  return settings
}

function getTodayLlmStats(db, now = Date.now()) {
  if (!tableExists(db, 'llm_debug_logs')) {
    return {
      totalCalls: 0,
      totalTokens: 0,
      promptTokens: 0,
      completionTokens: 0,
      errorCount: 0,
      byCaller: [],
    }
  }
  const d = new Date(now)
  d.setHours(0, 0, 0, 0)
  const rows = queryRows(
    db,
    `SELECT caller,
            COUNT(*) AS count,
            COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
            COALESCE(SUM(completion_tokens), 0) AS completion_tokens,
            COALESCE(SUM(total_tokens), 0) AS total_tokens,
            COALESCE(AVG(duration_ms), 0) AS avg_duration_ms,
            SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) AS error_count
     FROM llm_debug_logs
     WHERE started_at >= ?
     GROUP BY caller
     ORDER BY total_tokens DESC, count DESC`,
    [d.getTime()],
  )

  let totalCalls = 0
  let totalTokens = 0
  let promptTokens = 0
  let completionTokens = 0
  let errorCount = 0
  const byCaller = rows.map((row) => {
    const count = Number(row.count ?? 0)
    const pt = Number(row.prompt_tokens ?? 0)
    const ct = Number(row.completion_tokens ?? 0)
    const tt = Number(row.total_tokens ?? 0)
    const err = Number(row.error_count ?? 0)
    totalCalls += count
    promptTokens += pt
    completionTokens += ct
    totalTokens += tt
    errorCount += err
    return {
      caller: String(row.caller ?? 'system') || 'system',
      count,
      promptTokens: pt,
      completionTokens: ct,
      totalTokens: tt,
      avgDurationMs: Math.round(Number(row.avg_duration_ms ?? 0)),
      errorCount: err,
    }
  })

  return {
    totalCalls,
    totalTokens,
    promptTokens,
    completionTokens,
    errorCount,
    byCaller,
  }
}

function inspectOverview(db, meta, now) {
  const settings = readSafeSettings(db)
  const todayStats = getTodayLlmStats(db, now)
  const llmAvailable = tableExists(db, 'llm_debug_logs')
  const llmLogsTotal = llmAvailable ? queryScalar(db, 'SELECT COUNT(*) FROM llm_debug_logs') : 0
  const recentCalls = llmAvailable
    ? queryRows(db, 'SELECT * FROM llm_debug_logs ORDER BY started_at DESC, id DESC LIMIT 5').map(mapLlmRowSummary)
    : []
  const recentErrors = tableExists(db, 'diagnostic_history')
    ? queryRows(
      db,
      `SELECT id, kind, occurred_at, status, role_id, span_id, record_json
       FROM diagnostic_history
       WHERE status = 'error'
       ORDER BY occurred_at DESC, id DESC
       LIMIT 5`,
    ).map((row) => ({
      id: String(row.id ?? ''),
      kind: String(row.kind ?? ''),
      occurredAt: Number(row.occurred_at ?? 0),
      status: String(row.status ?? ''),
      ...(row.role_id ? { roleId: String(row.role_id) } : {}),
      spanId: String(row.span_id ?? ''),
      record: parseMaybeProtectedJson(row.record_json, {}),
    }))
    : []

  return {
    topic: 'overview',
    readOnly: true,
    note: '持久化 SQLite 快照（进程内实时内存报文需通过应用内 Debug 查看）',
    db: {
      ...(meta.dbPath ? { path: meta.dbPath } : {}),
      ...(meta.sizeBytes !== undefined ? { sizeBytes: meta.sizeBytes } : {}),
    },
    active: {
      provider: settings.llmProvider || null,
      model: settings.llmModel || null,
      activeRoleId: settings.activeRoleId || null,
      universeId: settings.universeId || null,
      approvalMode: settings.approvalMode || null,
    },
    todayStats,
    llmLogsTotal,
    recentCalls,
    recentDiagnosticErrors: recentErrors,
  }
}

function inspectRuns(db, args, now) {
  if (!tableExists(db, 'llm_debug_logs')) {
    return { topic: 'runs', available: false, total: 0, records: [] }
  }
  const where = []
  const params = []
  if (args.caller) {
    where.push('caller = ?')
    params.push(args.caller)
  }
  if (args.status) {
    where.push('status = ?')
    params.push(args.status)
  }
  if (args.model) {
    where.push('model = ?')
    params.push(args.model)
  }
  if (args.hasTools) {
    where.push('tool_call_count > 0')
  }
  if (args.today) {
    const start = new Date(now)
    start.setHours(0, 0, 0, 0)
    where.push('started_at >= ?')
    params.push(start.getTime())
  }
  if (args.search) {
    where.push('(provider LIKE ? OR model LIKE ? OR caller LIKE ? OR session_id LIKE ? OR status LIKE ?)')
    const pat = `%${args.search}%`
    params.push(pat, pat, pat, pat, pat)
  }
  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''
  const limit = clampLimit(args.limit, 20)
  const total = queryScalar(db, `SELECT COUNT(*) FROM llm_debug_logs ${whereSql}`, params)
  const records = queryRows(
    db,
    `SELECT * FROM llm_debug_logs ${whereSql} ORDER BY started_at DESC, id DESC LIMIT ?`,
    [...params, limit],
  ).map(mapLlmRowSummary)

  return {
    topic: 'runs',
    available: true,
    total,
    limit,
    records,
  }
}

function inspectRun(db, args) {
  const id = args.id?.trim()
  if (!id) {
    throw new Error('run 需要提供 <spanId>，例如: npm run debug:inspect -- run span-xxx --json')
  }
  if (!tableExists(db, 'llm_debug_logs')) {
    return { topic: 'run', found: false, id }
  }
  const rows = queryRows(db, 'SELECT * FROM llm_debug_logs WHERE id = ? LIMIT 1', [id])
  if (rows.length === 0) {
    return { topic: 'run', found: false, id }
  }
  const row = rows[0]
  const summary = mapLlmRowSummary(row)
  const record = {
    ...summary,
    requestMessages: parseMaybeProtectedJson(row.request_messages, []),
    requestTools: parseMaybeProtectedJson(row.request_tools, []),
    requestExtra: parseMaybeProtectedJson(row.request_extra, {}),
    ...(row.response_content != null ? { responseContent: '（响应正文未持久化）' } : {}),
    ...(row.response_reasoning != null ? { responseReasoning: '（隐藏推理未持久化）' } : {}),
    responseToolCalls: parseMaybeProtectedJson(row.response_tool_calls, []),
  }

  const assetUsage = tableExists(db, 'agent_asset_usage')
    ? queryRows(
      db,
      `SELECT id, asset_key, asset_name, asset_type, relation, usage_kind, status, asset_version, asset_fingerprint, metadata
       FROM agent_asset_usage WHERE span_id = ? ORDER BY occurred_at ASC`,
      [id],
    ).map((u) => ({
      id: String(u.id ?? ''),
      assetKey: String(u.asset_key ?? ''),
      assetName: String(u.asset_name ?? ''),
      assetType: String(u.asset_type ?? ''),
      relation: String(u.relation ?? ''),
      usageKind: String(u.usage_kind ?? ''),
      status: String(u.status ?? ''),
      assetVersion: String(u.asset_version ?? ''),
      assetFingerprint: String(u.asset_fingerprint ?? ''),
      metadata: parseMaybeProtectedJson(u.metadata, {}),
    }))
    : []

  const diagnosticHistory = tableExists(db, 'diagnostic_history')
    ? queryRows(
      db,
      'SELECT id, kind, occurred_at, status, role_id, record_json FROM diagnostic_history WHERE span_id = ? ORDER BY occurred_at ASC',
      [id],
    ).map((h) => ({
      id: String(h.id ?? ''),
      kind: String(h.kind ?? ''),
      occurredAt: Number(h.occurred_at ?? 0),
      status: String(h.status ?? ''),
      ...(h.role_id ? { roleId: String(h.role_id) } : {}),
      record: parseMaybeProtectedJson(h.record_json, {}),
    }))
    : []

  return {
    topic: 'run',
    found: true,
    record,
    assetUsage,
    diagnosticHistory,
  }
}

function inspectTraces(db, args) {
  if (!tableExists(db, 'diagnostic_history')) {
    return { topic: 'traces', available: false, total: 0, records: [] }
  }
  const where = []
  const params = []
  if (args.kind) {
    where.push('kind = ?')
    params.push(args.kind)
  }
  if (args.status) {
    where.push('status = ?')
    params.push(args.status)
  }
  if (args.role) {
    where.push('role_id = ?')
    params.push(args.role)
  }
  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''
  const limit = clampLimit(args.limit, 30)
  const total = queryScalar(db, `SELECT COUNT(*) FROM diagnostic_history ${whereSql}`, params)
  let records = queryRows(
    db,
    `SELECT id, process_run_id, kind, occurred_at, updated_at, status, role_id, session_id, span_id, record_json
     FROM diagnostic_history ${whereSql}
     ORDER BY occurred_at DESC, id DESC
     LIMIT ?`,
    [...params, limit],
  ).map((row) => ({
    id: String(row.id ?? ''),
    processRunId: String(row.process_run_id ?? ''),
    kind: String(row.kind ?? ''),
    occurredAt: Number(row.occurred_at ?? 0),
    updatedAt: Number(row.updated_at ?? 0),
    status: String(row.status ?? ''),
    ...(row.role_id ? { roleId: String(row.role_id) } : {}),
    ...(row.session_id ? { sessionId: String(row.session_id) } : {}),
    spanId: String(row.span_id ?? ''),
    record: parseMaybeProtectedJson(row.record_json, {}),
  }))

  if (args.hideIdle) {
    records = records.filter((item) => {
      const isIdleTick = item.kind === 'life_tick' && item.status === 'ok'
      return !isIdleTick
    })
  }

  return {
    topic: 'traces',
    available: true,
    total,
    limit,
    records,
  }
}

function inspectNow(db, args) {
  const settings = readSafeSettings(db)
  const roleId = args.role || (typeof settings.activeRoleId === 'string' && settings.activeRoleId) || ''

  const dayScript = tableExists(db, 'companion_day_scripts')
    ? queryRows(
      db,
      roleId
        ? 'SELECT id, role_id, date, payload_json, created_at FROM companion_day_scripts WHERE role_id = ? ORDER BY date DESC, created_at DESC LIMIT 1'
        : 'SELECT id, role_id, date, payload_json, created_at FROM companion_day_scripts ORDER BY date DESC, created_at DESC LIMIT 1',
      roleId ? [roleId] : [],
    ).map((row) => ({
      id: String(row.id ?? ''),
      roleId: String(row.role_id ?? ''),
      date: String(row.date ?? ''),
      createdAt: Number(row.created_at ?? 0),
      payload: parseMaybeProtectedJson(row.payload_json, {}),
    }))[0] ?? null
    : null

  const resolvedRoleId = roleId || dayScript?.roleId || ''
  const limit = clampLimit(args.limit, 10)

  const recentEvents = tableExists(db, 'companion_events')
    ? queryRows(
      db,
      resolvedRoleId
        ? 'SELECT id, role_id, scheduled_at, status, type, payload_json, day_script_id FROM companion_events WHERE role_id = ? ORDER BY scheduled_at DESC LIMIT ?'
        : 'SELECT id, role_id, scheduled_at, status, type, payload_json, day_script_id FROM companion_events ORDER BY scheduled_at DESC LIMIT ?',
      resolvedRoleId ? [resolvedRoleId, limit] : [limit],
    ).map((row) => ({
      id: String(row.id ?? ''),
      roleId: String(row.role_id ?? ''),
      scheduledAt: Number(row.scheduled_at ?? 0),
      status: String(row.status ?? ''),
      type: String(row.type ?? ''),
      ...(row.day_script_id ? { dayScriptId: String(row.day_script_id) } : {}),
      payload: parseMaybeProtectedJson(row.payload_json, {}),
    }))
    : []

  const recentMoments = tableExists(db, 'companion_moments')
    ? queryRows(
      db,
      resolvedRoleId
        ? 'SELECT id, role_id, event_id, published_at, text, meta_json FROM companion_moments WHERE role_id = ? ORDER BY published_at DESC LIMIT 5'
        : 'SELECT id, role_id, event_id, published_at, text, meta_json FROM companion_moments ORDER BY published_at DESC LIMIT 5',
      resolvedRoleId ? [resolvedRoleId] : [],
    ).map((row) => ({
      id: String(row.id ?? ''),
      roleId: String(row.role_id ?? ''),
      eventId: String(row.event_id ?? ''),
      publishedAt: Number(row.published_at ?? 0),
      text: sanitizeValue(String(row.text ?? '')),
      meta: parseMaybeProtectedJson(row.meta_json, {}),
    }))
    : []

  return {
    topic: 'now',
    roleId: resolvedRoleId || null,
    dayScript,
    recentEvents,
    recentMoments,
  }
}

function inspectSystem(db, meta) {
  const settings = readSafeSettings(db)
  const tables = [
    'sessions',
    'messages',
    'llm_debug_logs',
    'agent_asset_usage',
    'diagnostic_history',
    'companion_events',
    'companion_moments',
    'companion_day_scripts',
    'scheduled_tasks',
    'persistent_approvals',
  ]
  const tableCounts = {}
  for (const name of tables) {
    tableCounts[name] = tableExists(db, name)
      ? queryScalar(db, `SELECT COUNT(*) FROM ${name}`)
      : null
  }
  const schemaVersion = tableExists(db, 'meta')
    ? queryRows(db, "SELECT value FROM meta WHERE key = 'schema_version' LIMIT 1")[0]?.value ?? null
    : null

  return {
    topic: 'system',
    db: {
      ...(meta.dbPath ? { path: meta.dbPath } : {}),
      ...(meta.sizeBytes !== undefined ? { sizeBytes: meta.sizeBytes } : {}),
      schemaVersion: schemaVersion !== null ? String(schemaVersion) : null,
    },
    settings,
    tableCounts,
  }
}

/**
 * 统一执行只读诊断查询并返回结构化结果。
 */
export function inspectDatabase(db, args, meta = {}) {
  const topic = args.topic || 'overview'
  const now = meta.now ?? Date.now()
  if (!VALID_TOPICS.includes(topic)) {
    throw new Error(`不支持的 topic: ${topic}（可选: ${VALID_TOPICS.join(', ')}）`)
  }
  if (topic === 'overview') return inspectOverview(db, meta, now)
  if (topic === 'runs') return inspectRuns(db, args, now)
  if (topic === 'run') return inspectRun(db, args)
  if (topic === 'traces') return inspectTraces(db, args)
  if (topic === 'now') return inspectNow(db, args)
  return inspectSystem(db, meta)
}

function fmtTime(ts) {
  if (!ts || !Number.isFinite(ts)) return '-'
  return new Date(ts).toLocaleString('zh-CN', { hour12: false })
}

/**
 * 渲染面向终端的人类可读文本；Agent 调用推荐使用 `--json`。
 */
export function formatHumanOutput(data) {
  const lines = []
  if (data.topic === 'overview') {
    lines.push(`[My Agent Debug Overview]`)
    if (data.db?.path) lines.push(`DB: ${data.db.path}`)
    lines.push(`模型: ${data.active.provider || '-'} / ${data.active.model || '-'} · 伙伴: ${data.active.activeRoleId || '-'}`)
    lines.push(`今日调用: ${data.todayStats.totalCalls} 次 · ${data.todayStats.totalTokens} tokens · 异常 ${data.todayStats.errorCount} 次`)
    if (data.todayStats.byCaller.length > 0) {
      lines.push('今日分布:')
      for (const c of data.todayStats.byCaller) {
        lines.push(`  - ${c.caller}: ${c.count} 次, ${c.totalTokens}t, 均耗 ${c.avgDurationMs}ms, 异常 ${c.errorCount}`)
      }
    }
    if (data.recentCalls.length > 0) {
      lines.push(`最近调用 (共 ${data.llmLogsTotal} 条持久化):`)
      for (const call of data.recentCalls) {
        lines.push(`  - [${call.status}] ${call.id} · ${call.model} (${call.caller}) · ${call.durationMs}ms · ${call.totalTokens}t · ${fmtTime(call.startedAt)}`)
        if (call.error) lines.push(`    ERR: ${call.error}`)
      }
    }
    return lines.join('\n')
  }
  if (data.topic === 'runs') {
    lines.push(`[LLM Runs] 匹配 ${data.total} 条（显示 ${data.records.length} 条）`)
    for (const r of data.records) {
      lines.push(`- [${r.status}] ${r.id} | ${r.model} | ${r.caller} | ${r.durationMs}ms | ${r.totalTokens}t | tools:${r.toolCallCount} | ${fmtTime(r.startedAt)}`)
      if (r.error) lines.push(`  ERR: ${r.error}`)
    }
    return lines.join('\n')
  }
  if (data.topic === 'run') {
    if (!data.found) return `未找到 LLM 调用记录: ${data.id}`
    const r = data.record
    lines.push(`[LLM Run ${r.id}]`)
    lines.push(`${r.provider} / ${r.model} · caller=${r.caller} · status=${r.status} · ${r.promptTokens}/${r.completionTokens} tokens · ${r.durationMs}ms`)
    if (r.error) lines.push(`错误: ${r.error}`)
    lines.push(`关联资产证据: ${data.assetUsage.length} 条 · 诊断历史: ${data.diagnosticHistory.length} 条`)
    return lines.join('\n')
  }
  if (data.topic === 'traces') {
    lines.push(`[Diagnostic History] 匹配 ${data.total} 条（显示 ${data.records.length} 条）`)
    for (const item of data.records) {
      lines.push(`- [${item.status}] ${item.kind} | span=${item.spanId} | role=${item.roleId || '-'} | ${fmtTime(item.occurredAt)}`)
    }
    return lines.join('\n')
  }
  if (data.topic === 'now') {
    lines.push(`[Companion Now] role=${data.roleId || '-'}`)
    if (data.dayScript) lines.push(`最新日程脚本: ${data.dayScript.date} (${data.dayScript.id})`)
    lines.push(`最近事件 (${data.recentEvents.length}):`)
    for (const ev of data.recentEvents) {
      lines.push(`  - [${ev.status}] ${ev.type} @ ${fmtTime(ev.scheduledAt)} (${ev.id})`)
    }
    if (data.recentMoments.length > 0) {
      lines.push(`最近动态 (${data.recentMoments.length}):`)
      for (const m of data.recentMoments) {
        lines.push(`  - ${fmtTime(m.publishedAt)}: ${m.text}`)
      }
    }
    return lines.join('\n')
  }
  return JSON.stringify(data, null, 2)
}
