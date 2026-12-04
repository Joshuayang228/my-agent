import { createHash } from 'node:crypto'
import type {
  ChatMessage,
  LLMConfig,
  ToolDefinition,
  ToolCall,
  ToolResult,
  AgentStreamEvent,
  ResponseFormat,
  PromptAssetKeyList,
  RegisteredModelRequest,
  SkillActivationTrace,
} from '../../../src/shared/types'
import { detectProvider, buildAnthropicBody, buildGeminiBody } from './provider-router'
import {
  buildOpenAICompatibleMessages,
  buildOpenAIRequest,
  toOpenAITool,
} from './request-builders'
import {
  hasImages,
  isVisionDenied,
  isVisionRelatedError,
  markVisionDenied,
} from './vision'
import { buildFallbackConfig } from './failover'
import { hasLLMAuthentication } from '../../../src/shared/llm-connection-test'
export { appendExamplesToDescription } from './request-builders'
import { createLogger } from '../utils/logger'
import { getObserver } from '../utils/observer'
import {
  attachLLMTraceRequest,
  attachLLMTraceResponse,
  type SpanCaller,
  type SpanHandle,
} from '../utils/tracer'
import { getTraceContext } from '../utils/trace-context'
import { getExecutionSignal } from '../utils/execution-cancellation'
import { resolvePromptAssetTraces } from '../prompts/registry'
import { readRegisteredModelRequest } from '../prompts/registered-request'
import { recordAssetUsage, recordAssetUsages, type AgentAssetUsageInput } from '../utils/asset-usage'
import { PROVIDER_ASSET_KEYS } from './provider-asset-keys'
import { PROVIDER_PRESETS } from '../../../src/shared/provider-presets'
import { skillAssetKey, toolAssetKey } from '../tools/asset-keys'

const llmLog = createLogger('LLM')

type MainCacheDiagnosticSnapshot = {
  model: string
  systemText: string
  toolsJson: string
  messages: Array<{ role: string; hash: string; chars: number }>
}

let lastMainCacheSnapshot: MainCacheDiagnosticSnapshot | null = null

function shortSha256(text: string): string {
  return createHash('sha256').update(text).digest('hex').slice(0, 12)
}

function firstDiffOffset(a: string, b: string): number {
  const len = Math.min(a.length, b.length)
  for (let i = 0; i < len; i++) {
    if (a.charCodeAt(i) !== b.charCodeAt(i)) return i
  }
  return a.length === b.length ? -1 : len
}

function nearestHeadingBefore(text: string, offset: number): string | undefined {
  if (offset < 0) return undefined
  const slice = text.slice(0, offset)
  const matches = slice.match(/^##\s+[^\n]+/gm)
  return matches?.[matches.length - 1]?.slice(0, 60)
}

function logOpenAICachePrefixDiagnostic(input: {
  caller?: SpanCaller
  model: string
  requestBody: Record<string, unknown>
  usage: { promptTokens: number; completionTokens: number; cacheReadTokens?: number; cacheCreationTokens?: number }
}): void {
  if (input.caller !== 'main') return
  const rawMessages = Array.isArray(input.requestBody.messages)
    ? (input.requestBody.messages as Array<Record<string, unknown>>)
    : []
  const systemText = rawMessages[0]?.role === 'system' && typeof rawMessages[0].content === 'string'
    ? rawMessages[0].content
    : ''
  const toolsJson = JSON.stringify(input.requestBody.tools ?? [])
  const serializedMsgs = rawMessages.slice(1).map((m) => {
    const raw = JSON.stringify(m)
    return {
      role: typeof m.role === 'string' ? m.role : 'unknown',
      hash: shortSha256(raw),
      chars: raw.length,
    }
  })

  const prev = lastMainCacheSnapshot
  const systemDiffAt = prev ? firstDiffOffset(prev.systemText, systemText) : -1
  const toolsDiffAt = prev ? firstDiffOffset(prev.toolsJson, toolsJson) : -1
  let firstDiffMsgIndex = -1
  if (prev) {
    const minLen = Math.min(prev.messages.length, serializedMsgs.length)
    for (let i = 0; i < minLen; i++) {
      if (prev.messages[i].hash !== serializedMsgs[i].hash) {
        firstDiffMsgIndex = i + 1
        break
      }
    }
    if (firstDiffMsgIndex === -1 && prev.messages.length !== serializedMsgs.length) {
      firstDiffMsgIndex = minLen + 1
    }
  }

  const cacheReadTokens = input.usage.cacheReadTokens ?? 0
  const cachePct = input.usage.promptTokens > 0
    ? Math.round((cacheReadTokens / input.usage.promptTokens) * 100)
    : 0

  llmLog.info('OpenAI prompt cache diagnostic', {
    model: input.model,
    promptTokens: input.usage.promptTokens,
    cacheReadTokens,
    cachePct,
    systemChars: systemText.length,
    systemHash: shortSha256(systemText),
    systemChanged: prev ? systemDiffAt >= 0 : false,
    ...(systemDiffAt >= 0 ? {
      systemFirstDiffChar: systemDiffAt,
      systemDiffHeading: nearestHeadingBefore(systemText, systemDiffAt),
    } : {}),
    toolsCount: Array.isArray(input.requestBody.tools) ? input.requestBody.tools.length : 0,
    toolsChars: toolsJson.length,
    toolsHash: shortSha256(toolsJson),
    toolsChanged: prev ? toolsDiffAt >= 0 : false,
    ...(toolsDiffAt >= 0 ? { toolsFirstDiffChar: toolsDiffAt } : {}),
    msgCount: rawMessages.length,
    ...(firstDiffMsgIndex >= 0 ? {
      firstDiffMsgIndex,
      firstDiffMsgRole: serializedMsgs[firstDiffMsgIndex - 1]?.role,
    } : {}),
  })

  lastMainCacheSnapshot = {
    model: input.model,
    systemText,
    toolsJson,
    messages: serializedMsgs,
  }
}

/**
 * 携带 HTTP 状态码和服务端 retry-after 的 LLM 错误。
 *
 * 纯字符串 Error 会丢掉 429/503 响应里的 `retry-after` header，
 * 导致上层重试只能盲目指数退避。这个类把这些信息随错误一起传出去，
 * 让 loop 的重试能遵从服务端指定的等待时间（对照 CC withRetry.ts:530）。
 */
export class LLMError extends Error {
  status: number
  /** 服务端要求的重试等待毫秒数（来自 retry-after header），无则 undefined */
  retryAfterMs?: number
  constructor(message: string, status: number, retryAfterMs?: number) {
    super(message)
    this.name = 'LLMError'
    this.status = status
    this.retryAfterMs = retryAfterMs
  }
}

/**
 * 从响应头解析 retry-after。
 * 支持两种格式：整数秒（`retry-after: 30`）或 HTTP 日期。
 * @returns 毫秒数，解析不出则 undefined
 */
export function parseRetryAfterMs(response: Response): number | undefined {
  const raw = response.headers.get('retry-after')
  if (!raw) return undefined
  const asSeconds = Number(raw)
  if (Number.isFinite(asSeconds)) return asSeconds * 1000
  const asDate = Date.parse(raw)
  if (Number.isFinite(asDate)) {
    const delta = asDate - Date.now()
    return delta > 0 ? delta : undefined
  }
  return undefined
}

// ── 对外接口 ──

interface StreamChatBaseOptions {
  config: LLMConfig
  request: RegisteredModelRequest
  messages?: never
  promptAssetKeys?: never
  promptlessReason?: never
  tools?: ToolDefinition[]
  signal?: AbortSignal
  responseFormat?: ResponseFormat
  /** 启用 Prompt Cache（Anthropic cache_control） */
  enablePromptCache?: boolean
  /** 调用方标识（用于日志归因和成本统计），如 'main' / 'summary' / 'profile' */
  caller?: string
  /** 当前会话 ID；未传时从 TraceContext 继承 */
  sessionId?: string
  /** 辅助调用的父 Span；主 Agent 通常已直接传入 traceSpan */
  parentSpanId?: string
  /** 主 Agent 已创建的 llm_request Span，避免统一入口重复建 Span */
  traceSpan?: SpanHandle
  /** Agent Loop 内部重试次数，仅写入 Debug extra，不改变 Span 生命周期 */
  retryAttempt?: number
  /** 当前请求已激活的 Skill 元数据；不包含 Skill 正文。 */
  skillActivations?: SkillActivationTrace[]
}

export type StreamChatOptions = StreamChatBaseOptions

type ResolvedStreamChatOptions = Omit<StreamChatOptions, 'messages' | 'promptAssetKeys' | 'promptlessReason'> & {
  messages: ChatMessage[]
  promptAssetKeys: PromptAssetKeyList
  promptScope: RegisteredModelRequest['scope']
}

/** 背景：旧入口可给任意正文手填来源；意图：只解析编译身份与注册依赖；约束：额外旧字段、错误行为和未知来源必须在 Trace / 网络之前失败。 */
function resolveRequestOptions(input: StreamChatOptions): ResolvedStreamChatOptions {
  if ('messages' in input || 'promptAssetKeys' in input || 'promptlessReason' in input) {
    throw new Error('模型入口不接受原始消息、手填资产 key 或 promptlessReason')
  }
  const snapshot = readRegisteredModelRequest(input.request, input.caller ?? 'unknown')
  const resolution = resolvePromptAssetTraces(snapshot.promptAssetKeys)
  if (resolution.unknownKeys.length) throw new Error('模型请求引用了未注册的 Prompt 资产')
  return { ...input, ...snapshot, promptScope: snapshot.scope }
}

export interface StreamChatResult {
  content: string | null
  toolCalls: ToolCall[]
  usage: { promptTokens: number; completionTokens: number; cacheReadTokens?: number; cacheCreationTokens?: number } | null
  /** Provider 返回的 reasoning/thinking 正文（若有） */
  reasoning?: string
  /** LLM 停止原因：stop=正常结束, length/max_tokens=截断, tool_calls=工具调用 */
  stopReason?: string
}

function toTraceCaller(caller?: string): SpanCaller {
  switch (caller) {
    case 'main':
      return 'main'
    case 'summary':
    case 'compact':
      return 'compact'
    case 'memory':
      return 'memory'
    case 'title':
      return 'title'
    case 'subagent':
      return 'subagent'
    case 'tool':
      return 'tool'
    case 'profile':
      return 'profile'
    default:
      return 'system'
  }
}

function debugMessages(messages: ChatMessage[]): unknown[] {
  return messages.map((message) => ({
    role: message.role,
    // 真实正文仅交由 llmDebugStore 主进程内存缓存脱敏保留；落盘仍由 store 剥离，不进 SQLite。
    content: message.content,
    contentLength: message.content.length,
    // 图片二进制不进入 Debug，保留文件名/类型即可定位请求来源。
    ...(message.images
      ? { images: message.images.map(({ fileName, mimeType }) => ({ fileName, mimeType })) }
      : {}),
    ...(message.toolCalls ? { toolCalls: message.toolCalls, toolCallCount: message.toolCalls.length } : {}),
    ...(message.toolCallId ? { toolCallId: message.toolCallId, hasToolCallId: true } : {}),
  }))
}

function debugTools(tools: ToolDefinition[] | undefined): unknown[] {
  return (tools ?? []).map((tool) => ({
    name: tool.name,
    description: tool.description,
    parameters: tool.parameters,
    metadata: tool.metadata,
    inputExamples: tool.inputExamples,
    aliases: tool.aliases,
    maxResultSizeChars: tool.maxResultSizeChars,
  }))
}

function finishLLMTrace(
  traceSpan: SpanHandle,
  ownsTraceSpan: boolean,
  ok: boolean,
  result?: StreamChatResult,
  error?: string,
  firstTokenMs?: number,
): void {
  if (typeof firstTokenMs === 'number' && Number.isFinite(firstTokenMs) && firstTokenMs >= 0) {
    traceSpan.setAttribute('firstTokenMs', firstTokenMs)
  }
  attachLLMTraceResponse(traceSpan, {
    status: ok ? 'success' : 'error',
    ...(result
      ? {
          content: result.content,
          reasoning: result.reasoning,
          toolCalls: result.toolCalls,
          usage: result.usage,
        }
      : {}),
    ...(error ? { error } : {}),
    ...(typeof firstTokenMs === 'number' && Number.isFinite(firstTokenMs) && firstTokenMs >= 0
      ? { firstTokenMs }
      : {}),
  })
  if (ownsTraceSpan) getObserver().onLLMEnd(traceSpan, ok, error)
}

/**
 * 流式调用 LLM，支持 failover 降级。
 * 主模型失败时，按 config.fallbackModels 顺序自动重试备用模型。
 */
export async function* streamChat(
  input: StreamChatOptions,
): AsyncGenerator<AgentStreamEvent, StreamChatResult> {
  const options = resolveRequestOptions(input)
  const { config } = options
  const fallbacks = config.fallbackModels ?? []
  const traceContext = getTraceContext()
  const sessionId = options.sessionId ?? traceContext.sessionId
  const effectiveParentSpanId = options.parentSpanId ?? traceContext.parentSpanId
  const linkedTo = !effectiveParentSpanId && traceContext.interactionSpanId
    ? traceContext.interactionSpanId
    : undefined
  const traceSpan = options.traceSpan ?? getObserver().onLLMStart({
    name: `llm_request_${options.caller ?? 'system'}`,
    caller: toTraceCaller(options.caller),
    parentId: effectiveParentSpanId,
    ...(linkedTo ? { links: [linkedTo] } : {}),
    attributes: {
      model: config.model,
      ...(options.caller ? { rawCaller: options.caller } : {}),
      ...(sessionId ? { sessionId } : {}),
      ...(linkedTo ? { asyncLinked: true, linkedTo } : {}),
    },
  })
  const ownsTraceSpan = !options.traceSpan
  const promptAssetResolution = resolvePromptAssetTraces(options.promptAssetKeys ?? [])
  const staticEvidence = [
    ...promptAssetResolution.assets.map((asset) => ({
      assetKey: asset.key,
      relation: 'used' as const,
      usageKind: 'llm-input' as const,
      spanId: traceSpan.id,
      parentSpanId: effectiveParentSpanId,
      sessionId,
      status: 'success' as const,
      metadata: { caller: options.caller ?? 'unknown' },
    })),
    ...(options.tools ?? []).map((tool) => ({
      assetKey: toolAssetKey(tool.name),
      relation: 'available' as const,
      usageKind: 'tool-available' as const,
      spanId: traceSpan.id,
      parentSpanId: effectiveParentSpanId,
      sessionId,
      status: 'success' as const,
      metadata: { toolName: tool.name },
    })),
    ...(options.skillActivations ?? []).map((skill) => ({
      assetKey: skillAssetKey(skill.name),
      relation: 'used' as const,
      usageKind: 'skill-activation' as const,
      spanId: traceSpan.id,
      parentSpanId: effectiveParentSpanId,
      sessionId,
      status: 'success' as const,
      metadata: { skillName: skill.name, toolName: skill.toolName },
    })),
    ...(config.runtimeAssetKeys ?? []).map((assetKey) => ({
      assetKey,
      relation: 'used' as const,
      usageKind: 'provider-policy' as const,
      spanId: traceSpan.id,
      parentSpanId: effectiveParentSpanId,
      sessionId,
      status: 'success' as const,
      metadata: { caller: options.caller ?? 'unknown' },
    })),
  ]
  void recordAssetUsages(staticEvidence)
  const attachRequest = (activeConfig: LLMConfig, providerAttempt: number, previousError?: string) => {
    const provider = detectProvider(activeConfig)
    const providerKey = provider === 'anthropic'
      ? PROVIDER_ASSET_KEYS.anthropic
      : provider === 'gemini'
        ? PROVIDER_ASSET_KEYS.gemini
        : PROVIDER_ASSET_KEYS.openai
    const providerEvidence: AgentAssetUsageInput[] = [{
      assetKey: providerKey,
      relation: 'used' as const,
      usageKind: 'provider-route' as const,
      spanId: traceSpan.id,
      parentSpanId: effectiveParentSpanId,
      sessionId,
      status: 'success' as const,
      metadata: { provider, providerAttempt, model: activeConfig.model },
    }]
    if (!activeConfig.provider || activeConfig.provider === 'auto') {
      providerEvidence.push({
        assetKey: PROVIDER_ASSET_KEYS.autoDetection,
        relation: 'used', usageKind: 'provider-policy', spanId: traceSpan.id,
        parentSpanId: effectiveParentSpanId, sessionId, status: 'success',
        metadata: { provider, providerAttempt, model: activeConfig.model },
      })
    }
    if (providerAttempt > 0) {
      providerEvidence.push({
        assetKey: PROVIDER_ASSET_KEYS.sequentialFailover,
        relation: 'triggered', usageKind: 'provider-policy', spanId: traceSpan.id,
        parentSpanId: effectiveParentSpanId, sessionId, status: 'success',
        metadata: { provider, providerAttempt, model: activeConfig.model },
      })
    }
    const matchedPreset = PROVIDER_PRESETS.find((preset) => preset.baseUrl === activeConfig.baseUrl)
    if (matchedPreset) {
      providerEvidence.push({
        assetKey: matchedPreset.key,
        relation: 'matched', usageKind: 'provider-route', spanId: traceSpan.id,
        parentSpanId: effectiveParentSpanId, sessionId, status: 'success',
        metadata: { provider, providerAttempt, model: activeConfig.model },
      })
    }
    void recordAssetUsages(providerEvidence)
    attachLLMTraceRequest(traceSpan, {
      sessionId,
      provider,
      model: activeConfig.model,
      caller: options.caller ?? 'unknown',
      parentSpanId: effectiveParentSpanId,
      messages: debugMessages(options.messages),
      tools: debugTools(options.tools),
      extra: {
        agentAttempt: options.retryAttempt ?? 0,
        providerAttempt,
        ...(previousError ? { previousError } : {}),
        baseUrl: activeConfig.baseUrl,
        temperature: activeConfig.temperature,
        topP: activeConfig.topP,
        maxTokens: activeConfig.maxTokens,
        thinking: activeConfig.thinking,
        responseFormat: options.responseFormat,
        enablePromptCache: options.enablePromptCache === true,
        promptAssets: promptAssetResolution.assets,
        promptScope: options.promptScope,
        ...(options.skillActivations && options.skillActivations.length > 0 ? { skillActivations: options.skillActivations } : {}),
        ...(promptAssetResolution.unknownKeys.length > 0
          ? { unknownPromptAssetKeys: promptAssetResolution.unknownKeys }
          : {}),
      },
    })
  }

  attachRequest(config, 0)

  llmLog.info('streamChat start', {
    caller: options.caller ?? 'unknown',
    model: config.model,
    messageCount: options.messages.length,
    toolCount: options.tools?.length ?? 0,
  })

  let modelOutputStarted = false
  let firstTokenMs: number | undefined
  const cannotFallback = (error: unknown) => modelOutputStarted || options.signal?.aborted
    || (error instanceof Error && error.name === 'AbortError')
  // 背景：流已交给调用方后无法撤回；意图：禁止拼接两次模型输出；约束：切换提示不算模型输出，所有模型事件都算。
  async function* attempt(attemptOptions: ResolvedStreamChatOptions): AsyncGenerator<AgentStreamEvent, StreamChatResult> {
    attemptOptions.signal?.throwIfAborted()
    if (!hasLLMAuthentication({ ...attemptOptions.config, fallbackModels: undefined })) {
      throw new Error('当前模型连接缺少 API Key')
    }
    const attemptStartedAt = Date.now()
    firstTokenMs = undefined
    const stream = streamChatSingle(attemptOptions)
    try {
      while (true) {
        const next = await stream.next()
        if (next.done) return next.value
        modelOutputStarted = true
        if (
          firstTokenMs === undefined
          && (next.value.type === 'text' || next.value.type === 'thinking' || next.value.type === 'tool_call_delta')
        ) {
          firstTokenMs = Math.max(0, Date.now() - attemptStartedAt)
        }
        yield next.value
      }
    } finally { await stream.return(undefined as never) }
  }

  try {
    try {
      const result = yield* attempt(options)
      finishLLMTrace(traceSpan, ownsTraceSpan, true, result, undefined, firstTokenMs)
      return result
    } catch (err) {
      if (fallbacks.length === 0 || cannotFallback(err)) throw err
      llmLog.warn('Primary model failed, attempting failover', {
        caller: options.caller ?? 'unknown',
        model: config.model,
        error: err instanceof Error ? err.message : String(err),
        fallbackCount: fallbacks.length,
      })
      const primaryError = err instanceof Error ? err.message : String(err)
      let previousError = primaryError
      for (let i = 0; i < fallbacks.length; i++) {
        options.signal?.throwIfAborted()
        const fb = fallbacks[i]
        const fbConfig = buildFallbackConfig(config, fb)
        try {
          attachRequest(fbConfig, i + 1, previousError)
          llmLog.info(`Failover attempt ${i + 1}/${fallbacks.length}`, { model: fb.model })
          yield { type: 'process', message: `主模型不可用，已切换到 ${fb.model}` }
          const result = yield* attempt({ ...options, config: fbConfig })
          finishLLMTrace(traceSpan, ownsTraceSpan, true, result, undefined, firstTokenMs)
          return result
        } catch (fbErr) {
          if (cannotFallback(fbErr)) throw fbErr
          previousError = fbErr instanceof Error ? fbErr.message : String(fbErr)
          llmLog.warn(`Failover model failed: ${fb.model}`, {
            error: previousError,
          })
          if (i === fallbacks.length - 1) throw fbErr
        }
      }
      throw new Error('All models (primary + fallbacks) failed')
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    finishLLMTrace(traceSpan, ownsTraceSpan, false, undefined, message)
    throw error
  }
}

/**
 * 从 OpenAI 兼容协议（含 DeepSeek / 火山 / 代理透传）的 usage 对象提取 Prompt 缓存读写 Token。
 */
export function extractOpenAICacheTokens(u: Record<string, unknown>): {
  cacheReadTokens?: number
  cacheCreationTokens?: number
} {
  const details = u.prompt_tokens_details && typeof u.prompt_tokens_details === 'object'
    ? (u.prompt_tokens_details as Record<string, unknown>)
    : undefined
  const rawRead = details?.cached_tokens ?? u.prompt_cache_hit_tokens ?? u.cache_read_input_tokens
  const rawCreation = u.cache_creation_input_tokens ?? details?.cache_creation_tokens
  const cacheReadTokens = typeof rawRead === 'number' && Number.isFinite(rawRead) && rawRead > 0 ? rawRead : undefined
  const cacheCreationTokens = typeof rawCreation === 'number' && Number.isFinite(rawCreation) && rawCreation > 0 ? rawCreation : undefined
  return {
    ...(cacheReadTokens !== undefined ? { cacheReadTokens } : {}),
    ...(cacheCreationTokens !== undefined ? { cacheCreationTokens } : {}),
  }
}

/**
 * 单模型流式调用（内部实现）。
 */
async function* streamChatSingle(
  options: ResolvedStreamChatOptions,
): AsyncGenerator<AgentStreamEvent, StreamChatResult> {
  const { config, messages, tools, signal, responseFormat } = options
  const provider = detectProvider(config)

  if (provider === 'anthropic') {
    return yield* streamChatAnthropic(options)
  }

  if (provider === 'gemini') {
    return yield* streamChatGemini(options)
  }

  // OpenAI 兼容格式（也覆盖 DeepSeek / Groq / OpenRouter 等）
  const stripImages = isVisionDenied(config) || !hasImages(messages)

  let lastSentBody: Record<string, unknown> = {}
  const doFetch = async (strip: boolean) => {
    const request = buildOpenAIRequest({
      config,
      messages,
      tools,
      responseFormat,
      stripImages: strip,
    })
    lastSentBody = request.body
    return fetch(request.url, {
      method: 'POST',
      headers: request.headers,
      body: JSON.stringify(request.body),
      signal,
    })
  }

  let response = await doFetch(stripImages)

  // Vision 动态降级：如果带图片发送失败且是 vision 相关错误，自动去图片重试
  if (!response.ok && !stripImages && hasImages(messages)) {
    const error = await response.text()
    if (isVisionRelatedError(error)) {
      llmLog.warn('Vision not supported, retrying without images', { model: config.model })
      markVisionDenied(config)
      void recordAssetUsage({
        assetKey: PROVIDER_ASSET_KEYS.visionFallback,
        relation: 'triggered',
        usageKind: 'provider-policy',
        spanId: options.traceSpan?.id,
        parentSpanId: options.parentSpanId,
        sessionId: options.sessionId,
        status: 'success',
        metadata: { model: config.model },
      })
      response = await doFetch(true)
    } else {
      throw new LLMError(`LLM API error (${response.status}): ${error}`, response.status, parseRetryAfterMs(response))
    }
  }

  if (!response.ok) {
    const error = await response.text()
    throw new LLMError(`LLM API error (${response.status}): ${error}`, response.status, parseRetryAfterMs(response))
  }

  const reader = response.body?.getReader()
  if (!reader) throw new Error('Response body is not readable')

  const decoder = new TextDecoder()
  let buffer = ''

  let contentAcc = ''
  let reasoningAcc = ''
  const toolCallsAcc: Map<number, { id: string; name: string; arguments: string }> = new Map()
  let usage: { promptTokens: number; completionTokens: number; cacheReadTokens?: number; cacheCreationTokens?: number } | null = null
  let stopReason: string | undefined

  while (true) {
    const { done, value } = await reader.read()
    if (done) {
      // flush 尾包与 UTF-8 多字节残留，防止无结尾换行符的最后一行（如 usage/finish_reason）被静默丢弃
      buffer += decoder.decode()
    } else {
      buffer += decoder.decode(value, { stream: true })
    }
    const lines = buffer.split('\n')
    buffer = done ? '' : (lines.pop() || '')

    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed || !trimmed.startsWith('data:')) continue
      const data = trimmed.slice(5).trimStart()
      if (data === '[DONE]') continue

      let parsed: Record<string, unknown>
      try {
        parsed = JSON.parse(data)
      } catch {
        continue
      }

      // usage 统计（某些模型在最后一个 chunk 里返回）
      const u = parsed.usage as Record<string, unknown> | undefined
      if (u) {
        // >0 guard：只在拿到正数时更新，防止代理在中间 chunk 塞 0 值覆盖真实统计
        type StreamUsageSnapshot = {
          promptTokens: number
          completionTokens: number
          cacheReadTokens?: number
          cacheCreationTokens?: number
        }
        const previousUsage = usage as StreamUsageSnapshot | null
        const promptNum = typeof u.prompt_tokens === 'number' ? u.prompt_tokens : 0
        const completionNum = typeof u.completion_tokens === 'number' ? u.completion_tokens : 0
        const cache = extractOpenAICacheTokens(u)
        const nextCacheRead = cache.cacheReadTokens ?? previousUsage?.cacheReadTokens
        const nextCacheCreation = cache.cacheCreationTokens ?? previousUsage?.cacheCreationTokens
        usage = {
          promptTokens: promptNum > 0 ? promptNum : (previousUsage?.promptTokens ?? 0),
          completionTokens: completionNum > 0 ? completionNum : (previousUsage?.completionTokens ?? 0),
          ...(nextCacheRead !== undefined ? { cacheReadTokens: nextCacheRead } : {}),
          ...(nextCacheCreation !== undefined ? { cacheCreationTokens: nextCacheCreation } : {}),
        }
      }

      const choices = parsed.choices as Array<Record<string, unknown>> | undefined
      if (!choices || choices.length === 0) continue

      const finishReason = choices[0].finish_reason as string | undefined
      if (finishReason) stopReason = finishReason

      const delta = choices[0].delta as Record<string, unknown> | undefined
      if (!delta) continue

      // 文本内容
      const textContent = delta.content as string | undefined
      if (textContent) {
        contentAcc += textContent
        yield { type: 'text', content: textContent }
      }

      // reasoning / thinking（部分模型支持）
      const reasoning = (delta as Record<string, unknown>).reasoning_content as string | undefined
      if (reasoning) {
        reasoningAcc += reasoning
        yield { type: 'thinking', content: reasoning }
      }

      // tool_calls delta — 边流式边 yield
      const tcDeltas = delta.tool_calls as Array<Record<string, unknown>> | undefined
      if (tcDeltas) {
        for (const tcDelta of tcDeltas) {
          const index = tcDelta.index as number
          const fn = tcDelta.function as Record<string, unknown> | undefined
          const existing = toolCallsAcc.get(index)

          if (!existing) {
            const id = (tcDelta.id as string) || ''
            const name = (fn?.name as string) || ''
            const argChunk = (fn?.arguments as string) || ''
            toolCallsAcc.set(index, { id, name, arguments: argChunk })
            yield { type: 'tool_call_delta', index, id: id || undefined, name: name || undefined, argumentsDelta: argChunk }
          } else {
            const idChunk = (tcDelta.id as string) || ''
            const nameChunk = (fn?.name as string) || ''
            const argChunk = (fn?.arguments as string) || ''
            if (idChunk && !existing.id) existing.id = idChunk
            if (nameChunk && !existing.name) existing.name = nameChunk
            if (argChunk) existing.arguments += argChunk
            if (idChunk || nameChunk || argChunk) {
              yield {
                type: 'tool_call_delta',
                index,
                ...(idChunk ? { id: idChunk } : {}),
                ...(nameChunk ? { name: nameChunk } : {}),
                argumentsDelta: argChunk,
              }
            }
          }
        }
      }
    }
    if (done) break
  }

  if (usage) {
    logOpenAICachePrefixDiagnostic({
      caller: options.caller,
      model: config.model,
      requestBody: lastSentBody,
      usage,
    })
    yield { type: 'usage', promptTokens: usage.promptTokens, completionTokens: usage.completionTokens }
  }

  const toolCalls: ToolCall[] = Array.from(toolCallsAcc.values()).map((tc) => ({
    id: tc.id,
    name: tc.name,
    arguments: tc.arguments,
  }))
  stopReason ??= toolCalls.length > 0 ? 'tool_calls' : contentAcc ? 'stop' : 'unknown'

  return {
    content: contentAcc || null,
    toolCalls,
    usage,
    reasoning: reasoningAcc || undefined,
    stopReason,
  }
}

// ── 内部工具函数 ──

/** 构建 tool_result 消息（给下一轮 LLM 调用用） */
export function buildToolResultMessages(results: ToolResult[]): Record<string, unknown>[] {
  return results.map((r) => ({
    role: 'tool',
    tool_call_id: r.callId,
    content: r.content,
  }))
}

// ── Anthropic SSE 流式适配 ──

async function* streamChatAnthropic(
  options: ResolvedStreamChatOptions,
): AsyncGenerator<AgentStreamEvent, StreamChatResult> {
  const { config, messages, tools, signal, enablePromptCache } = options
  const stripImages = isVisionDenied(config) || !hasImages(messages)
  const apiMessages = buildOpenAICompatibleMessages(messages, { stripImages })
  const openaiTools = tools ? tools.map(toOpenAITool) : undefined
  const { url, headers, body } = buildAnthropicBody(config, apiMessages, openaiTools, { enablePromptCache })

  const response = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal,
  })

  if (!response.ok) {
    const error = await response.text()
    throw new LLMError(`Anthropic API error (${response.status}): ${error}`, response.status, parseRetryAfterMs(response))
  }

  const reader = response.body?.getReader()
  if (!reader) throw new Error('Response body is not readable')

  const decoder = new TextDecoder()
  let buffer = ''
  let contentAcc = ''
  let reasoningAcc = ''
  const toolCallsAcc: Map<string, { id: string; name: string; arguments: string }> = new Map()
  let usage: StreamChatResult['usage'] = null
  let stopReason: string | undefined

  while (true) {
    const { done, value } = await reader.read()
    if (done) {
      // flush 尾包与 UTF-8 多字节残留，防止无结尾换行符的最后一行（如 usage/finish_reason）被静默丢弃
      buffer += decoder.decode()
    } else {
      buffer += decoder.decode(value, { stream: true })
    }
    const lines = buffer.split('\n')
    buffer = done ? '' : (lines.pop() || '')

    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed || !trimmed.startsWith('data:')) continue
      const data = trimmed.slice(5).trimStart()

      let parsed: Record<string, unknown>
      try {
        parsed = JSON.parse(data)
      } catch {
        continue
      }

      const eventType = parsed.type as string

      if (eventType === 'content_block_start') {
        const contentBlock = parsed.content_block as Record<string, unknown>
        if (contentBlock?.type === 'tool_use') {
          const idx = String(parsed.index)
          const initialArgs = contentBlock.input && typeof contentBlock.input === 'object' && Object.keys(contentBlock.input as Record<string, unknown>).length > 0
            ? JSON.stringify(contentBlock.input)
            : ''
          toolCallsAcc.set(idx, {
            id: contentBlock.id as string,
            name: contentBlock.name as string,
            arguments: initialArgs,
          })
          yield { type: 'tool_call_delta', index: Number(idx), id: contentBlock.id as string, name: contentBlock.name as string, argumentsDelta: initialArgs }
        }
      }

      if (eventType === 'content_block_delta') {
        const delta = parsed.delta as Record<string, unknown>
        if (delta?.type === 'text_delta') {
          const text = delta.text as string
          contentAcc += text
          yield { type: 'text', content: text }
        }
        if (delta?.type === 'thinking_delta') {
          const thinking = delta.thinking as string | undefined
          if (thinking) {
            reasoningAcc += thinking
            yield { type: 'thinking', content: thinking }
          }
        }
        if (delta?.type === 'input_json_delta') {
          const partial = delta.partial_json as string || ''
          const toolIdx = String((parsed as Record<string, unknown>).index)
          const existing = toolCallsAcc.get(toolIdx)
          if (existing) {
            existing.arguments += partial
            yield { type: 'tool_call_delta', index: Number(toolIdx), argumentsDelta: partial }
          }
        }
      }

      if (eventType === 'message_delta') {
        const delta = (parsed as Record<string, unknown>).delta as Record<string, unknown> | undefined
        if (delta?.stop_reason) {
          stopReason = delta.stop_reason as string
        }
        const u = (parsed as Record<string, unknown>).usage as Record<string, number> | undefined
        if (u) {
          // 合并更新而非重建：message_delta 只带 output_tokens，
          // input_tokens / cache tokens 来自更早的 message_start，必须保留。
          // 且用 >0 guard 防止 delta 的 0 值覆盖 start 的真实值（对照 CC claude.ts:2924）。
          const previousUsage: { promptTokens: number; completionTokens: number; cacheReadTokens?: number; cacheCreationTokens?: number } | null = usage
          usage = {
            ...(previousUsage ?? { promptTokens: 0, completionTokens: 0 }),
            completionTokens: u.output_tokens > 0 ? u.output_tokens : ((previousUsage as { completionTokens?: number } | null)?.completionTokens ?? 0),
          }
        }
      }

      if (eventType === 'message_start') {
        const msg = (parsed as Record<string, unknown>).message as Record<string, unknown> | undefined
        const u = msg?.usage as Record<string, number> | undefined
        if (u) {
          usage = {
            promptTokens: u.input_tokens ?? 0,
            completionTokens: u.output_tokens ?? 0,
            cacheReadTokens: u.cache_read_input_tokens,
            cacheCreationTokens: u.cache_creation_input_tokens,
          }
        }
      }
    }
    if (done) break
  }

  if (usage) {
    yield { type: 'usage', promptTokens: usage.promptTokens, completionTokens: usage.completionTokens }
    if (usage.cacheReadTokens || usage.cacheCreationTokens) {
      llmLog.info('Prompt cache stats', {
        cacheRead: usage.cacheReadTokens ?? 0,
        cacheCreation: usage.cacheCreationTokens ?? 0,
      })
    }
  }

  const toolCalls: ToolCall[] = Array.from(toolCallsAcc.values()).map(tc => ({
    id: tc.id,
    name: tc.name,
    arguments: tc.arguments || '{}',
  }))
  stopReason ??= toolCalls.length > 0 ? 'tool_calls' : contentAcc ? 'stop' : 'unknown'

  return { content: contentAcc || null, toolCalls, usage, reasoning: reasoningAcc || undefined, stopReason }
}

// ── 非流式便捷入口 ──

interface ChatCompleteBaseOptions {
  config: LLMConfig
  request: RegisteredModelRequest
  messages?: never
  promptAssetKeys?: never
  promptlessReason?: never
  /** 覆盖温度（辅助调用通常用低温） */
  temperature?: number
  /** 覆盖最大输出 token */
  maxTokens?: number
  /** 调用方标识，用于日志归因（如 'summary' / 'profile' / 'title'） */
  caller?: string
  /** 当前会话 ID；未传时从 TraceContext 继承 */
  sessionId?: string
  /** 辅助调用的父 Span */
  parentSpanId?: string
  /** 超时（毫秒）。非流式无中间反馈，默认放宽到 120s */
  timeoutMs?: number
  /** 外部中断信号，与超时信号合并 */
  signal?: AbortSignal
}

export type ChatCompleteOptions = ChatCompleteBaseOptions

/**
 * 非流式 LLM 调用 —— 辅助场景（摘要 / 画像提取 / 标题生成）的统一入口。
 *
 * 设计（对照 CC queryModelWithoutStreaming / Alice 单一流式接口）：
 * 内部复用 streamChat 的完整路由链（三家 Provider 适配 + Vision 降级 + failover），
 * 把流式生成器消费到结束、只取最终文本。不为非流式单独维护一套请求/解析逻辑。
 *
 * 与 streamChat 的差异：
 * - 不传 tools（辅助调用不需要工具）
 * - 丢弃流式事件，只 return 完整字符串
 * - 独立放宽超时（非流式没有 token 心跳）
 *
 * @returns 模型输出的完整文本；失败或空结果时抛出错误由调用方兜底
 */
export async function chatComplete(options: ChatCompleteOptions): Promise<string> {
  resolveRequestOptions(options)

  const {
    config,
    request,
    temperature,
    maxTokens,
    caller,
    sessionId,
    parentSpanId,
    timeoutMs = 120_000,
  } = options

  // 合并「外部中断」和「超时」两个信号
  const signal = getExecutionSignal(options.signal)
  const timeoutSignal = AbortSignal.timeout(timeoutMs)
  const combinedSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal

  // 用调用方指定的温度/上限覆盖 config，收敛为一次性调用
  const callConfig: LLMConfig = {
    ...config,
    temperature: temperature ?? config.temperature,
    maxTokens: maxTokens ?? config.maxTokens,
    fallbackModels: config.fallbackModels,
  }

  const startedAt = Date.now()
  // 消费整个流式生成器，只取最终结果（方案 A：流式收敛）
  const gen = streamChat({
    config: callConfig,
    request,
    signal: combinedSignal,
    caller,
    sessionId,
    parentSpanId,
  })
  let result: StreamChatResult
  while (true) {
    const next = await gen.next()
    if (next.done) {
      result = next.value
      break
    }
    // 流式事件对辅助调用无用，直接丢弃
  }

  llmLog.info('chatComplete done', {
    caller: caller ?? 'unknown',
    model: callConfig.model,
    ms: Date.now() - startedAt,
    promptTokens: result.usage?.promptTokens ?? 0,
    completionTokens: result.usage?.completionTokens ?? 0,
  })

  const content = result.content?.trim()
  if (!content) {
    throw new Error(`chatComplete returned empty content (caller=${caller ?? 'unknown'})`)
  }
  return content
}

// ── Gemini SSE 流式适配 ──

async function* streamChatGemini(
  options: ResolvedStreamChatOptions,
): AsyncGenerator<AgentStreamEvent, StreamChatResult> {
  const { config, messages, tools, signal } = options
  const stripImages = isVisionDenied(config) || !hasImages(messages)
  const apiMessages = buildOpenAICompatibleMessages(messages, { stripImages })
  const openaiTools = tools ? tools.map(toOpenAITool) : undefined
  const { url, headers, body } = buildGeminiBody(config, apiMessages, openaiTools)

  const response = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal,
  })

  if (!response.ok) {
    const error = await response.text()
    throw new LLMError(`Gemini API error (${response.status}): ${error}`, response.status, parseRetryAfterMs(response))
  }

  const reader = response.body?.getReader()
  if (!reader) throw new Error('Response body is not readable')

  const decoder = new TextDecoder()
  let buffer = ''
  let contentAcc = ''
  let reasoningAcc = ''
  const toolCallsAcc: Map<number, { id: string; name: string; arguments: string }> = new Map()
  let usage: StreamChatResult['usage'] = null
  let stopReason: string | undefined

  while (true) {
    const { done, value } = await reader.read()
    if (done) {
      // flush 尾包与 UTF-8 多字节残留，防止无结尾换行符的最后一行（如 usage/finish_reason）被静默丢弃
      buffer += decoder.decode()
    } else {
      buffer += decoder.decode(value, { stream: true })
    }
    const lines = buffer.split('\n')
    buffer = done ? '' : (lines.pop() || '')

    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed || !trimmed.startsWith('data:')) continue
      const data = trimmed.slice(5).trimStart()

      let parsed: Record<string, unknown>
      try {
        parsed = JSON.parse(data)
      } catch {
        continue
      }

      const candidates = parsed.candidates as Array<Record<string, unknown>> | undefined
      if (candidates && candidates.length > 0) {
        const finishReason = candidates[0].finishReason as string | undefined
        if (finishReason) {
          stopReason = finishReason === 'MAX_TOKENS' ? 'max_tokens' : finishReason.toLowerCase()
        }

        const content = candidates[0].content as Record<string, unknown> | undefined
        const parts = content?.parts as Array<Record<string, unknown>> | undefined

        if (parts) {
          for (const part of parts) {
            if (part.text) {
              const text = part.text as string
              if (part.thought === true) {
                reasoningAcc += text
                yield { type: 'thinking', content: text }
              } else {
                contentAcc += text
                yield { type: 'text', content: text }
              }
            }

            if (part.functionCall) {
              const fc = part.functionCall as Record<string, unknown>
              const idx = toolCallsAcc.size
              const id = `gemini_call_${idx}`
              const name = fc.name as string
              const fnArgs = JSON.stringify(fc.args || {})
              toolCallsAcc.set(idx, { id, name, arguments: fnArgs })
              yield { type: 'tool_call_delta', index: idx, id, name, argumentsDelta: fnArgs }
            }
          }
        }
      }

      const usageMeta = parsed.usageMetadata as Record<string, number> | undefined
      if (usageMeta) {
        usage = {
          promptTokens: usageMeta.promptTokenCount ?? 0,
          completionTokens: usageMeta.candidatesTokenCount ?? 0,
        }
      }
    }
    if (done) break
  }

  if (usage) {
    yield { type: 'usage', promptTokens: usage.promptTokens, completionTokens: usage.completionTokens }
  }

  const toolCalls: ToolCall[] = Array.from(toolCallsAcc.values()).map(tc => ({
    id: tc.id,
    name: tc.name,
    arguments: tc.arguments || '{}',
  }))
  stopReason ??= toolCalls.length > 0 ? 'tool_calls' : contentAcc ? 'stop' : 'unknown'

  return { content: contentAcc || null, toolCalls, usage, reasoning: reasoningAcc || undefined, stopReason }
}
