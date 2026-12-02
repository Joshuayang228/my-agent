/**
 * LLM Debug 持久化 —— 现有 tracer 的持久化 sink。
 *
 * 背景：普通 logger 适合运行诊断，TraceSpan 适合调用链摘要；两者都不应承载
 *       完整 Prompt / Response。Alice 的 Debug 模式需要在进程重启后继续查询。
 * 意图：复用现有 my-agent.db、sql.js、persist 和 safeStorage，只新增专用表与查询
 *       API；记录 ID 直接使用 tracer Span ID，避免第二套调用生命周期。
 * 约束：所有写入串行化；写盘失败只记录 warning，不阻断 LLM；renderer 只收到
 *       结构元数据、资产证据和正文长度，不持久化 Prompt、响应正文或隐藏推理。
 */

import { safeStorage } from 'electron'
import { detectSensitiveKinds } from '../../../src/shared/sensitive-memory'
import { getDatabase, persist } from './database'
import { assetUsageStore } from './asset-usage-store'
import { createLogger, sanitizeLogData } from '../utils/logger'
import type {
  LLMTraceRequest,
  LLMTraceResponse,
  LLMTraceSink,
} from '../utils/tracer'
import type {
  LLMCallDetail,
  LLMCallEvent,
  LLMCallQuery,
  LLMCallQueryResult,
  LLMCallSummary,
  LLMSubagentSession,
} from '../../../src/shared/types'
import type { DebugTodayCallerStat, DebugTodayLLMStats } from '../../../src/shared/debug-traces'
import { findMatchingCallerIds } from '../../../src/shared/llm-callers'

const log = createLogger('LLMDebugStore')

const MAX_DEBUG_LOGS = 3000
/** 主库采用 sql.js 全量 export，Debug 载荷不能无限膨胀；按正文列大小再加一道上限。 */
const MAX_DEBUG_BYTES = 256 * 1024 * 1024
const MAX_QUERY_LIMIT = 300
/** 本次运行内存 Ring Buffer 上限：仅驻留内存、不写盘、进程退出自动清空。 */
const MAX_LIVE_PAYLOADS = 50
const MAX_LIVE_PAYLOAD_BYTES = 20 * 1024 * 1024
const MAX_LIVE_ARG_LENGTH = 16_000

interface LiveLLMPayload {
  sessionId?: string
  requestMessages: unknown
  responseContent?: string | null
  responseReasoning?: string
  responseToolCalls: unknown
  bytes: number
}

type LLMCallListener = (event: LLMCallEvent) => void

function safeJson(value: unknown, fallback: string): string {
  try {
    const safe = sanitizeLogData(value)
    const encoded = JSON.stringify(safe)
    return encoded === undefined ? fallback : encoded
  } catch {
    return fallback
  }
}

function protect(value: unknown, fallback: string): string {
  const json = safeJson(value, fallback)
  try {
    if (json && safeStorage.isEncryptionAvailable()) {
      return `enc:${safeStorage.encryptString(json).toString('base64')}`
    }
  } catch (error) {
    log.warn('Failed to encrypt Debug payload; keeping sanitized plaintext', {
      error: error instanceof Error ? error.message : String(error),
    })
  }
  return json
}

function protectText(value: string | null | undefined): string | null {
  if (value == null) return null
  return protect(value, '""')
}

function unprotect(value: unknown): string {
  if (typeof value !== 'string') return ''
  if (!value.startsWith('enc:')) return value
  try {
    return safeStorage.decryptString(Buffer.from(value.slice(4), 'base64'))
  } catch {
    // 设备换机或 safeStorage 不可用时，返回原值让 JSON fallback 继续工作。
    return value
  }
}

function parseJson(value: unknown, fallback: unknown): unknown {
  const raw = unprotect(value)
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as unknown
  } catch {
    return fallback
  }
}


function redactDebugMessages(value: unknown): unknown[] {
  if (!Array.isArray(value)) return []
  return value.map((item) => {
    if (!item || typeof item !== 'object') return { content: '（正文未持久化）' }
    const message = item as Record<string, unknown>
    const content = typeof message.content === 'string' ? message.content : ''
    return {
      role: typeof message.role === 'string' ? message.role : 'unknown',
      content: '（正文未持久化）',
      contentLength: content.length,
      ...(message.images && Array.isArray(message.images)
        ? { images: message.images.map((image) => {
          if (!image || typeof image !== 'object') return { type: 'unknown' }
          const item = image as Record<string, unknown>
          return {
            fileName: typeof item.fileName === 'string' ? item.fileName : undefined,
            mimeType: typeof item.mimeType === 'string' ? item.mimeType : undefined,
          }
        }) }
        : {}),
    }
  })
}

const MAX_TOOL_ARG_KEYS = 20
const MAX_ERROR_SUMMARY_LENGTH = 240
const WINDOWS_PATH_RE = /[A-Za-z]:\\(?:[^\s"'<>|]+\\)*[^\s"'<>|]*/g
const POSIX_PATH_RE = /(?<![A-Za-z0-9_:])\/(?:Users|home|var|tmp|opt|etc|usr|Volumes|private|root)\/[^\s"'<>|]+/g
const FILE_URI_RE = /file:\/\/\/[^\s"'<>|]+/gi
const EXTRA_SECRET_RE = /(?:Bearer\s+|sk-(?:ant-)?|gh[pousr]_|github_pat_|xox[baprs]-)[A-Za-z0-9._~+/=-]{4,}/gi
const INLINE_KV_SECRET_RE = /(\b(?:api[-_]?key|access[-_]?token|secret[-_]?key|password|passwd|token|secret)\s*[:=]\s*)[^\s,;'"&]+/gi
const ZH_SECRET_RE = /((?:密码是|口令|私钥)\s*[:：=]?\s*)[^\s,;，。]+/gi

/**
 * 提取可排障但严格脱敏的 LLM 错误摘要。
 *
 * 背景：仅保存占位文案会让 Debug 列表看到 error 状态却无法定位 401/429/超时等常见故障。
 * 设计意图：保留 HTTP 状态码与错误原因前 240 字，同时剥离凭据、路径与换行。
 * 关键约束：先经 sanitizeLogData 再二次清洗路径/短凭据；若仍含高风险私钥字样则整段替换。
 */
export function sanitizeDebugError(rawError: string): string {
  const preCleaned = sanitizeLogData(rawError)
  const text = (typeof preCleaned === 'string' ? preCleaned : String(preCleaned ?? ''))
    .replace(FILE_URI_RE, '[PATH]')
    .replace(WINDOWS_PATH_RE, '[PATH]')
    .replace(POSIX_PATH_RE, '[PATH]')
    .replace(EXTRA_SECRET_RE, '[REDACTED]')
    .replace(INLINE_KV_SECRET_RE, '$1[REDACTED]')
    .replace(ZH_SECRET_RE, '$1[REDACTED]')
    .replace(/\s+/g, ' ')
    .trim()

  if (!text) return '（错误详情已脱敏）'
  // 清洗后若仍残余未脱敏前缀（如私钥原文/sk-片段），做兜底整段脱敏。
  const residualKinds = detectSensitiveKinds(text)
  if (residualKinds.includes('credentials') && /私钥|密码是|口令|sk-[a-z0-9]/i.test(text)) {
    return '（错误详情含敏感凭据，已脱敏）'
  }
  return text.length > MAX_ERROR_SUMMARY_LENGTH
    ? `${text.slice(0, MAX_ERROR_SUMMARY_LENGTH - 1)}…`
    : text
}

const SENSITIVE_URL_PARAM_LIVE_RE = /([?&](?:api[-_]?key|access[-_]?token|token|secret|password)=)[^&#\s"']+/gi

/**
 * 对驻留内存的实发报文正文做凭据脱敏（保留换行与完整上下文语义）。
 */
function sanitizeLiveText(text: string): string {
  return text
    .replace(EXTRA_SECRET_RE, '[REDACTED]')
    .replace(SENSITIVE_URL_PARAM_LIVE_RE, '$1[REDACTED]')
    .replace(INLINE_KV_SECRET_RE, '$1[REDACTED]')
    .replace(ZH_SECRET_RE, '$1[REDACTED]')
}

function sanitizeLiveValue(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return sanitizeLiveText(value)
  if (value === null || typeof value === 'number' || typeof value === 'boolean') return value
  if (depth >= 6) return '[Nested]'
  if (Array.isArray(value)) return value.slice(0, 100).map((item) => sanitizeLiveValue(item, depth + 1))
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).slice(0, 100).map(([key, item]) => [
        key,
        /^(?:api[-_]?key|apikey|access[-_]?token|authorization|bearer|secret|password|token|credential)$/i.test(key)
          ? '[REDACTED]'
          : sanitizeLiveValue(item, depth + 1),
      ]),
    )
  }
  return undefined
}

function sanitizeLiveMessages(value: unknown): unknown[] {
  if (!Array.isArray(value)) return []
  return value.map((item) => {
    if (!item || typeof item !== 'object') return sanitizeLiveValue(item)
    const msg = item as Record<string, unknown>
    const rawContent = msg.content
    const content = typeof rawContent === 'string'
      ? sanitizeLiveText(rawContent)
      : sanitizeLiveValue(rawContent)
    const contentLength = typeof msg.contentLength === 'number'
      ? msg.contentLength
      : typeof rawContent === 'string'
        ? rawContent.length
        : 0
    return {
      role: typeof msg.role === 'string' ? msg.role : 'unknown',
      content,
      contentLength,
      ...(msg.images && Array.isArray(msg.images)
        ? {
            images: msg.images.map((image) => {
              if (!image || typeof image !== 'object') return { type: 'unknown' }
              const img = image as Record<string, unknown>
              return {
                fileName: typeof img.fileName === 'string' ? img.fileName : undefined,
                mimeType: typeof img.mimeType === 'string' ? img.mimeType : undefined,
              }
            }),
          }
        : {}),
      ...(msg.toolCalls !== undefined ? { toolCalls: sanitizeLiveValue(msg.toolCalls) } : {}),
      ...(typeof msg.toolCallId === 'string' ? { toolCallId: msg.toolCallId } : {}),
    }
  })
}

function sanitizeLiveToolCalls(value: unknown): unknown[] {
  const redacted = redactDebugToolCalls(value)
  if (!Array.isArray(value)) return redacted
  return redacted.map((meta, index) => {
    const raw = value[index]
    if (!meta || typeof meta !== 'object' || !raw || typeof raw !== 'object') return meta
    const call = raw as Record<string, unknown>
    if (call.arguments === undefined) return meta
    let liveArgs = sanitizeLiveValue(call.arguments)
    if (typeof liveArgs === 'string' && liveArgs.length > MAX_LIVE_ARG_LENGTH) {
      liveArgs = `${liveArgs.slice(0, MAX_LIVE_ARG_LENGTH - 1)}…`
    }
    return { ...(meta as Record<string, unknown>), arguments: liveArgs }
  })
}

function estimatePayloadBytes(payload: Omit<LiveLLMPayload, 'bytes'>): number {
  try {
    return Buffer.byteLength(JSON.stringify(payload), 'utf8')
  } catch {
    return 1024
  }
}

function redactDebugToolCalls(value: unknown): unknown[] {
  if (!Array.isArray(value)) return []
  return value.map((item) => {
    if (!item || typeof item !== 'object') return { name: 'unknown' }
    const call = item as Record<string, unknown>
    const rawArgs = call.arguments
    let argumentKeys: string[] | undefined
    let argumentsLength: number | undefined

    if (typeof rawArgs === 'string') {
      argumentsLength = rawArgs.length
      if (rawArgs.trim().startsWith('{')) {
        try {
          const parsed = JSON.parse(rawArgs) as unknown
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            argumentKeys = Object.keys(parsed).slice(0, MAX_TOOL_ARG_KEYS)
          }
        } catch { /* 参数不完整时不补猜键名 */ }
      }
    } else if (rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs)) {
      argumentKeys = Object.keys(rawArgs).slice(0, MAX_TOOL_ARG_KEYS)
      try {
        argumentsLength = JSON.stringify(rawArgs)?.length
      } catch { /* 忽略不可序列化长度 */ }
    } else if (rawArgs !== undefined) {
      try {
        argumentsLength = String(rawArgs).length
      } catch { /* 忽略 */ }
    }

    return {
      id: typeof call.id === 'string' ? call.id : undefined,
      name: typeof call.name === 'string' ? call.name : 'unknown',
      argumentsPresent: rawArgs !== undefined,
      ...(argumentKeys !== undefined ? { argumentKeys } : {}),
      ...(argumentsLength !== undefined ? { argumentsLength } : {}),
    }
  })
}

function parseText(value: unknown): string | undefined {
  const raw = unprotect(value)
  if (!raw) return undefined
  const parsed = parseJson(value, raw)
  return typeof parsed === 'string' ? parsed : raw
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function asOptionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

function extractFirstTokenMs(rawExtra: unknown): number | undefined {
  const parsed = parseJson(rawExtra, null)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined
  const value = (parsed as Record<string, unknown>).firstTokenMs
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.round(value)
    : undefined
}

function rowToSummary(row: Record<string, unknown>): LLMCallSummary {
  const status = row.status === 'success' || row.status === 'error' ? row.status : 'pending'
  const firstTokenMs = extractFirstTokenMs(row.request_extra)
  return {
    id: String(row.id ?? ''),
    ...(asOptionalString(row.session_id) ? { sessionId: String(row.session_id) } : {}),
    ...(asOptionalString(row.parent_span_id) ? { parentSpanId: String(row.parent_span_id) } : {}),
    startedAt: asNumber(row.started_at),
    ...(asNumber(row.ended_at) > 0 ? { endedAt: asNumber(row.ended_at) } : {}),
    provider: String(row.provider ?? ''),
    model: String(row.model ?? ''),
    caller: String(row.caller ?? 'system'),
    status,
    promptTokens: asNumber(row.prompt_tokens),
    completionTokens: asNumber(row.completion_tokens),
    totalTokens: asNumber(row.total_tokens),
    toolCallCount: asNumber(row.tool_call_count),
    cacheReadTokens: asNumber(row.cache_read_tokens),
    cacheCreationTokens: asNumber(row.cache_creation_tokens),
    durationMs: asNumber(row.duration_ms),
    ...(firstTokenMs !== undefined ? { firstTokenMs } : {}),
    ...(asOptionalString(row.error) ? { error: parseText(row.error) } : {}),
  }
}

function rowToDetail(row: Record<string, unknown>): LLMCallDetail {
  const summary = rowToSummary(row)
  const requestExtra = parseJson(row.request_extra, {}) as Record<string, unknown>
  return {
    ...summary,
    requestMessages: parseJson(row.request_messages, []),
    requestTools: parseJson(row.request_tools, []),
    requestExtra: requestExtra && typeof requestExtra === 'object' && !Array.isArray(requestExtra)
      ? requestExtra
      : {},
    ...(row.response_content != null ? { responseContent: '（响应正文未持久化）' } : {}),
    ...(row.response_reasoning != null ? { responseReasoning: '（隐藏推理未持久化）' } : {}),
    responseToolCalls: parseJson(row.response_tool_calls, []),
  }
}

function clampLimit(limit: number | undefined): number {
  if (!Number.isFinite(limit)) return 100
  return Math.max(1, Math.min(MAX_QUERY_LIMIT, Math.floor(limit as number)))
}

function normalizeSessionId(value: string | undefined): string | undefined {
  const normalized = value?.trim()
  return normalized || undefined
}

/**
 * 构造 LLM Debug 列表与导出的公共过滤条件。
 *
 * 背景：全页 Debug 需要按会话、caller、模型与状态定位真实请求，查询和导出必须保持同一语义。
 * 设计意图：只搜索未加密元数据，避免为了关键字搜索解密最多 256 MB 的请求正文；正文继续单条懒加载。
 * 关键约束：所有外部值只通过 SQL 参数绑定；排序方向由调用方单独白名单化。
 */
function buildQueryFilter(
  sessionIds: string[] | undefined,
  options: LLMCallQuery,
): { whereSql: string; params: Array<string | number> } {
  const where: string[] = []
  const params: Array<string | number> = []
  if (sessionIds) {
    where.push(`session_id IN (${sessionIds.map(() => '?').join(', ')})`)
    params.push(...sessionIds)
  }

  const caller = options.caller?.trim()
  if (caller) {
    where.push('caller = ?')
    params.push(caller)
  }
  const model = options.model?.trim()
  if (model) {
    where.push('model = ?')
    params.push(model)
  }
  if (options.status === 'pending' || options.status === 'success' || options.status === 'error') {
    where.push('status = ?')
    params.push(options.status)
  }
  if (options.hasTools === true) {
    where.push('tool_call_count > 0')
  }
  if (typeof options.since === 'number' && Number.isFinite(options.since) && options.since > 0) {
    where.push('started_at >= ?')
    params.push(Math.floor(options.since))
  }

  const search = options.search?.trim()
  if (search) {
    const matchedCallers = findMatchingCallerIds(search)
    const pattern = `%${search}%`
    if (matchedCallers.length > 0) {
      where.push(`(provider LIKE ? OR model LIKE ? OR caller LIKE ? OR session_id LIKE ? OR status LIKE ? OR caller IN (${matchedCallers.map(() => '?').join(', ')}))`)
      params.push(pattern, pattern, pattern, pattern, pattern, ...matchedCallers)
    } else {
      where.push('(provider LIKE ? OR model LIKE ? OR caller LIKE ? OR session_id LIKE ? OR status LIKE ?)')
      params.push(pattern, pattern, pattern, pattern, pattern)
    }
  }
  return {
    whereSql: where.length > 0 ? `WHERE ${where.join(' AND ')}` : '',
    params,
  }
}

class LLMDebugStore implements LLMTraceSink {
  private operationTail: Promise<void> = Promise.resolve()
  private readonly listeners = new Set<LLMCallListener>()
  private readonly livePayloads = new Map<string, LiveLLMPayload>()
  private livePayloadBytes = 0

  private setLivePayload(spanId: string, payload: Omit<LiveLLMPayload, 'bytes'>): void {
    const existing = this.livePayloads.get(spanId)
    if (existing) {
      this.livePayloadBytes = Math.max(0, this.livePayloadBytes - existing.bytes)
      this.livePayloads.delete(spanId)
    }
    const bytes = estimatePayloadBytes(payload)
    if (bytes > MAX_LIVE_PAYLOAD_BYTES) return
    this.livePayloads.set(spanId, { ...payload, bytes })
    this.livePayloadBytes += bytes
    while (this.livePayloads.size > MAX_LIVE_PAYLOADS || this.livePayloadBytes > MAX_LIVE_PAYLOAD_BYTES) {
      const oldestKey = this.livePayloads.keys().next().value
      if (typeof oldestKey !== 'string') break
      const evicted = this.livePayloads.get(oldestKey)
      if (evicted) this.livePayloadBytes = Math.max(0, this.livePayloadBytes - evicted.bytes)
      this.livePayloads.delete(oldestKey)
    }
  }

  clearLivePayloads(): void {
    this.livePayloads.clear()
    this.livePayloadBytes = 0
  }

  private enqueue(task: () => Promise<void>): Promise<void> {
    const next = this.operationTail.then(task, task)
    this.operationTail = next.catch((error: unknown) => {
      log.warn('LLM Debug persistence operation failed', {
        error: error instanceof Error ? error.message : String(error),
      })
    })
    return next
  }

  private emit(event: LLMCallEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event)
      } catch (error) {
        log.warn('LLM Debug listener failed', {
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }
  }

  subscribe(listener: LLMCallListener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  onLLMStart(request: LLMTraceRequest): Promise<void> {
    return this.enqueue(async () => {
      const db = await getDatabase()
      db.run(
        `INSERT INTO llm_debug_logs (
           id, session_id, parent_span_id, started_at, provider, model, caller, status,
           request_messages, request_tools, request_extra
         ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           session_id = excluded.session_id,
           parent_span_id = excluded.parent_span_id,
           provider = excluded.provider,
           model = excluded.model,
           caller = excluded.caller,
           request_messages = excluded.request_messages,
           request_tools = excluded.request_tools,
           request_extra = excluded.request_extra`,
        [
          request.spanId,
          request.sessionId ?? null,
          request.parentSpanId ?? null,
          Date.now(),
          request.provider,
          request.model,
          request.caller,
          protect(redactDebugMessages(request.messages), '[]'),
          protect(request.tools, '[]'),
          protect(request.extra, '{}'),
        ],
      )
      persist()
      await this.evictIfNeeded(db)
      this.setLivePayload(request.spanId, {
        sessionId: request.sessionId,
        requestMessages: sanitizeLiveMessages(request.messages),
        responseToolCalls: [],
      })
      const record = await this.getRecordById(request.spanId, false)
      if (record) this.emit({ type: 'started', record })
    })
  }

  onLLMRequestUpdate(request: LLMTraceRequest): Promise<void> {
    return this.enqueue(async () => {
      const db = await getDatabase()
      db.run(
        `UPDATE llm_debug_logs
         SET session_id = ?, parent_span_id = ?, provider = ?, model = ?, caller = ?,
             request_messages = ?, request_tools = ?, request_extra = ?
         WHERE id = ?`,
        [
          request.sessionId ?? null,
          request.parentSpanId ?? null,
          request.provider,
          request.model,
          request.caller,
          protect(redactDebugMessages(request.messages), '[]'),
          protect(request.tools, '[]'),
          protect(request.extra, '{}'),
          request.spanId,
        ],
      )
      persist()
      const existingLive = this.livePayloads.get(request.spanId)
      this.setLivePayload(request.spanId, {
        sessionId: request.sessionId ?? existingLive?.sessionId,
        requestMessages: sanitizeLiveMessages(request.messages),
        ...(existingLive?.responseContent !== undefined ? { responseContent: existingLive.responseContent } : {}),
        ...(existingLive?.responseReasoning !== undefined ? { responseReasoning: existingLive.responseReasoning } : {}),
        responseToolCalls: existingLive?.responseToolCalls ?? [],
      })
      const record = await this.getRecordById(request.spanId, false)
      if (record) this.emit({ type: 'updated', record })
    })
  }

  onLLMEnd(spanId: string, response: LLMTraceResponse): Promise<void> {
    return this.enqueue(async () => {
      const db = await getDatabase()
      const endedAt = Date.now()
      const usage = response.usage
      const hasFirstToken = typeof response.firstTokenMs === 'number'
        && Number.isFinite(response.firstTokenMs)
        && response.firstTokenMs >= 0
      const updateParams: Array<string | number | null> = [
        endedAt,
        response.status,
        null,
        null,
        protect(redactDebugToolCalls(response.toolCalls), '[]'),
        response.error ? protect(sanitizeDebugError(response.error), '""') : null,
        usage?.promptTokens ?? 0,
        usage?.completionTokens ?? 0,
        usage?.totalTokens ?? (usage ? usage.promptTokens + usage.completionTokens : 0),
        Array.isArray(response.toolCalls) ? response.toolCalls.length : 0,
        usage?.cacheReadTokens ?? 0,
        usage?.cacheCreationTokens ?? 0,
        response.durationMs ?? 0,
      ]
      let extraClause = ''
      if (hasFirstToken) {
        const extraStmt = db.prepare('SELECT request_extra FROM llm_debug_logs WHERE id = ? LIMIT 1')
        extraStmt.bind([spanId])
        const existingExtraRaw = extraStmt.step() ? extraStmt.getAsObject().request_extra : undefined
        extraStmt.free()
        const parsedExtra = parseJson(existingExtraRaw, {})
        const mergedExtra = parsedExtra && typeof parsedExtra === 'object' && !Array.isArray(parsedExtra)
          ? { ...(parsedExtra as Record<string, unknown>), firstTokenMs: Math.round(response.firstTokenMs!) }
          : { firstTokenMs: Math.round(response.firstTokenMs!) }
        extraClause = ', request_extra = ?'
        updateParams.push(protect(mergedExtra, '{}'))
      }
      updateParams.push(spanId)
      db.run(
        `UPDATE llm_debug_logs
         SET ended_at = ?, status = ?, response_content = ?, response_reasoning = ?,
             response_tool_calls = ?, error = ?, prompt_tokens = ?, completion_tokens = ?, total_tokens = ?,
             tool_call_count = ?,
             cache_read_tokens = ?, cache_creation_tokens = ?, duration_ms = ?${extraClause}
         WHERE id = ?`,
        updateParams,
      )
      persist()
      const existingLive = this.livePayloads.get(spanId)
      const liveContent = response.content === undefined
        ? existingLive?.responseContent
        : response.content === null
          ? null
          : sanitizeLiveText(response.content)
      const liveReasoning = typeof response.reasoning === 'string' && response.reasoning.length > 0
        ? sanitizeLiveText(response.reasoning)
        : existingLive?.responseReasoning
      this.setLivePayload(spanId, {
        sessionId: existingLive?.sessionId,
        requestMessages: existingLive?.requestMessages ?? [],
        ...(liveContent !== undefined ? { responseContent: liveContent } : {}),
        ...(liveReasoning !== undefined ? { responseReasoning: liveReasoning } : {}),
        responseToolCalls: sanitizeLiveToolCalls(response.toolCalls),
      })
      const record = await this.getRecordById(spanId, false)
      if (record) this.emit({ type: 'ended', record })
    })
  }

  async query(options: LLMCallQuery = {}): Promise<LLMCallQueryResult> {
    await this.operationTail
    const db = await getDatabase()
    const sessionIds = await this.resolveSessionIds(db, options)
    const { whereSql, params } = buildQueryFilter(sessionIds, options)
    const countStmt = db.prepare(
      `SELECT COUNT(*) AS total,
              COALESCE(SUM(
                COALESCE(LENGTH(request_messages), 0) +
                COALESCE(LENGTH(request_tools), 0) +
                COALESCE(LENGTH(request_extra), 0) +
                COALESCE(LENGTH(response_content), 0) +
                COALESCE(LENGTH(response_reasoning), 0) +
                COALESCE(LENGTH(response_tool_calls), 0) +
                COALESCE(LENGTH(error), 0)
              ), 0) AS storage_bytes
       FROM llm_debug_logs ${whereSql}`,
    )
    countStmt.bind(params)
    countStmt.step()
    const countRow = countStmt.getAsObject() as Record<string, unknown>
    countStmt.free()

    const limit = clampLimit(options.limit)
    const offset = Math.max(0, Math.floor(options.offset ?? 0))
    const order = options.order === 'desc' ? 'DESC' : 'ASC'
    const stmt = db.prepare(
      `SELECT * FROM llm_debug_logs ${whereSql}
       ORDER BY started_at ${order}, id ${order} LIMIT ? OFFSET ?`,
    )
    stmt.bind([...params, limit, offset])
    const records: LLMCallSummary[] = []
    while (stmt.step()) records.push(rowToSummary(stmt.getAsObject() as Record<string, unknown>))
    stmt.free()
    return {
      records,
      total: asNumber(countRow.total),
      storageBytes: asNumber(countRow.storage_bytes),
    }
  }

  /**
   * 聚合持久化 LLM 调用分布（按 caller 分组），可选按起始时间戳筛选。
   *
   * 背景：tracer 仅在当前进程内存累计 token，且按今日零点清零在凌晨或跨天时会造成概览口径割裂。
   * 设计意图：从持久化 llm_debug_logs 按滑动时间窗口（如近 24 小时 / 近 7 天 / 全部）统一聚合次数、Token 与异常数。
   * 关键约束：复用 operationTail 串行排队，仅做聚合查询，不解密报文正文。
   */
  async getStats(options?: { since?: number }): Promise<DebugTodayLLMStats> {
    await this.operationTail
    const db = await getDatabase()
    const hasSince = typeof options?.since === 'number' && Number.isFinite(options.since) && options.since > 0
    const whereClause = hasSince ? 'WHERE started_at >= ?' : ''
    const stmt = db.prepare(
      `SELECT caller,
              COUNT(*) AS count,
              COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
              COALESCE(SUM(completion_tokens), 0) AS completion_tokens,
              COALESCE(SUM(total_tokens), 0) AS total_tokens,
              COALESCE(AVG(duration_ms), 0) AS avg_duration_ms,
              SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) AS error_count
       FROM llm_debug_logs
       ${whereClause}
       GROUP BY caller
       ORDER BY total_tokens DESC, count DESC`,
    )
    if (hasSince) stmt.bind([Math.floor(options!.since!)])
    const byCaller: DebugTodayCallerStat[] = []
    let totalCalls = 0
    let promptTokens = 0
    let completionTokens = 0
    let totalTokens = 0
    let errorCount = 0
    while (stmt.step()) {
      const row = stmt.getAsObject() as Record<string, unknown>
      const count = asNumber(row.count)
      const pt = asNumber(row.prompt_tokens)
      const ct = asNumber(row.completion_tokens)
      const tt = asNumber(row.total_tokens)
      const err = asNumber(row.error_count)
      totalCalls += count
      promptTokens += pt
      completionTokens += ct
      totalTokens += tt
      errorCount += err
      byCaller.push({
        caller: String(row.caller ?? 'system') || 'system',
        count,
        promptTokens: pt,
        completionTokens: ct,
        totalTokens: tt,
        avgDurationMs: Math.round(asNumber(row.avg_duration_ms)),
        errorCount: err,
      })
    }
    stmt.free()
    return {
      totalCalls,
      totalTokens,
      promptTokens,
      completionTokens,
      errorCount,
      byCaller,
    }
  }

  async getTodayStats(now = Date.now()): Promise<DebugTodayLLMStats> {
    const startOfDay = new Date(now)
    startOfDay.setHours(0, 0, 0, 0)
    return this.getStats({ since: startOfDay.getTime() })
  }

  async getById(id: string): Promise<LLMCallDetail | null> {
    await this.operationTail
    const trimmed = id.trim()
    const record = await this.getRecordById(trimmed, true)
    if (!record || !('requestMessages' in record)) return null
    const live = this.livePayloads.get(trimmed)
    if (!live) return { ...record, payloadSource: 'persisted' }
    return {
      ...record,
      payloadSource: 'memory',
      requestMessages: live.requestMessages,
      ...(live.responseContent !== undefined ? { responseContent: live.responseContent } : {}),
      ...(live.responseReasoning !== undefined ? { responseReasoning: live.responseReasoning } : {}),
      responseToolCalls: Array.isArray(live.responseToolCalls) && live.responseToolCalls.length > 0
        ? live.responseToolCalls
        : record.responseToolCalls,
    }
  }

  async clear(sessionId?: string, options?: { preserveAssetUsage?: boolean }): Promise<void> {
    await this.operationTail
    const db = await getDatabase()
    const normalized = normalizeSessionId(sessionId)
    if (!normalized) {
      db.run('DELETE FROM llm_debug_logs')
      db.run('DELETE FROM llm_debug_subagent_sessions')
      this.clearLivePayloads()
    } else {
      const childIds = await this.getSubagentIds(db, normalized)
      const ids = [normalized, ...childIds]
      const targetSet = new Set(ids)
      for (const [spanId, payload] of this.livePayloads.entries()) {
        if (payload.sessionId && targetSet.has(payload.sessionId)) {
          this.livePayloadBytes = Math.max(0, this.livePayloadBytes - payload.bytes)
          this.livePayloads.delete(spanId)
        }
      }
      const placeholders = ids.map(() => '?').join(', ')
      db.run(`DELETE FROM llm_debug_logs WHERE session_id IN (${placeholders})`, ids)
      db.run(
        `DELETE FROM llm_debug_subagent_sessions
         WHERE main_session_id = ? OR debug_session_id IN (${placeholders})`,
        [normalized, ...ids],
      )
    }
    persist()
    if (!options?.preserveAssetUsage) {
      await assetUsageStore.clear(normalized)
    }
    this.emit({ type: 'cleared', ...(normalized ? { sessionId: normalized } : {}) })
  }

  async registerSubagentSession(
    debugSessionId: string,
    mainSessionId: string | undefined,
    role: string,
    parentSpanId?: string,
  ): Promise<void> {
    const child = normalizeSessionId(debugSessionId)
    const parent = normalizeSessionId(mainSessionId)
    if (!child || !parent) return
    await this.enqueue(async () => {
      const db = await getDatabase()
      db.run(
        `INSERT INTO llm_debug_subagent_sessions
           (debug_session_id, main_session_id, role, parent_span_id, created_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(debug_session_id) DO UPDATE SET
           main_session_id = excluded.main_session_id,
           role = excluded.role,
           parent_span_id = excluded.parent_span_id`,
        [child, parent, role, parentSpanId ?? null, Date.now()],
      )
      persist()
    })
  }

  async listSubagentSessions(mainSessionId: string): Promise<LLMSubagentSession[]> {
    await this.operationTail
    const db = await getDatabase()
    const stmt = db.prepare(
      `SELECT debug_session_id, main_session_id, role, parent_span_id, created_at
       FROM llm_debug_subagent_sessions
       WHERE main_session_id = ? ORDER BY created_at ASC`,
    )
    stmt.bind([mainSessionId])
    const result: LLMSubagentSession[] = []
    while (stmt.step()) {
      const row = stmt.getAsObject() as Record<string, unknown>
      result.push({
        debugSessionId: String(row.debug_session_id ?? ''),
        mainSessionId: String(row.main_session_id ?? ''),
        role: String(row.role ?? ''),
        ...(asOptionalString(row.parent_span_id) ? { parentSpanId: String(row.parent_span_id) } : {}),
        createdAt: asNumber(row.created_at),
      })
    }
    stmt.free()
    return result
  }

  async exportJsonl(options: LLMCallQuery = {}): Promise<string> {
    await this.operationTail
    const db = await getDatabase()
    const sessionIds = await this.resolveSessionIds(db, options)
    const { whereSql, params } = buildQueryFilter(sessionIds, options)
    const order = options.order === 'desc' ? 'DESC' : 'ASC'
    const stmt = db.prepare(
      `SELECT * FROM llm_debug_logs ${whereSql} ORDER BY started_at ${order}, id ${order}`,
    )
    stmt.bind(params)
    const records: LLMCallDetail[] = []
    while (stmt.step()) {
      records.push(rowToDetail(stmt.getAsObject() as Record<string, unknown>))
    }
    stmt.free()
    const usageBySpan = await assetUsageStore.queryForSpanIds(records.map((record) => record.id))
    const lines = records.map((record) => JSON.stringify({
      ...record,
      assetUsage: usageBySpan.get(record.id) ?? [],
    }))
    return lines.length > 0 ? `${lines.join('\n')}\n` : ''
  }

  private async getRecordById(id: string, detail: boolean): Promise<LLMCallSummary | LLMCallDetail | null> {
    if (!id) return null
    const db = await getDatabase()
    const stmt = db.prepare('SELECT * FROM llm_debug_logs WHERE id = ? LIMIT 1')
    stmt.bind([id])
    if (!stmt.step()) {
      stmt.free()
      return null
    }
    const row = stmt.getAsObject() as Record<string, unknown>
    stmt.free()
    return detail ? rowToDetail(row) : rowToSummary(row)
  }

  private async resolveSessionIds(
    db: Awaited<ReturnType<typeof getDatabase>>,
    options: LLMCallQuery,
  ): Promise<string[] | undefined> {
    const sessionId = normalizeSessionId(options.sessionId)
    if (!sessionId) return undefined
    if (!options.includeSubagents) return [sessionId]
    return [sessionId, ...(await this.getSubagentIds(db, sessionId))]
  }

  private async getSubagentIds(
    db: Awaited<ReturnType<typeof getDatabase>>,
    mainSessionId: string,
  ): Promise<string[]> {
    const stmt = db.prepare(
      'SELECT debug_session_id FROM llm_debug_subagent_sessions WHERE main_session_id = ?',
    )
    stmt.bind([mainSessionId])
    const result: string[] = []
    while (stmt.step()) {
      const row = stmt.getAsObject() as Record<string, unknown>
      if (typeof row.debug_session_id === 'string') result.push(row.debug_session_id)
    }
    stmt.free()
    return result
  }

  private async evictIfNeeded(db: Awaited<ReturnType<typeof getDatabase>>): Promise<void> {
    const stmt = db.prepare(
      `SELECT id,
         COALESCE(length(request_messages), 0)
         + COALESCE(length(request_tools), 0)
         + COALESCE(length(request_extra), 0)
         + COALESCE(length(response_content), 0)
         + COALESCE(length(response_reasoning), 0)
         + COALESCE(length(response_tool_calls), 0) AS payload_bytes
       FROM llm_debug_logs ORDER BY started_at ASC, id ASC`,
    )
    const rows: Array<{ id: string; bytes: number }> = []
    let totalBytes = 0
    while (stmt.step()) {
      const row = stmt.getAsObject() as Record<string, unknown>
      const bytes = asNumber(row.payload_bytes)
      rows.push({ id: String(row.id ?? ''), bytes })
      totalBytes += bytes
    }
    stmt.free()
    if (rows.length <= MAX_DEBUG_LOGS && totalBytes <= MAX_DEBUG_BYTES) return
    const victims: string[] = []
    let remainingBytes = totalBytes
    while (
      rows.length - victims.length > MAX_DEBUG_LOGS ||
      remainingBytes > MAX_DEBUG_BYTES
    ) {
      const victim = rows[victims.length]
      if (!victim) break
      victims.push(victim.id)
      remainingBytes -= victim.bytes
    }
    db.run(
      `DELETE FROM llm_debug_logs
       WHERE id IN (${victims.map(() => '?').join(', ')})`,
      victims,
    )
    persist()
  }
}

export const llmDebugStore = new LLMDebugStore()
