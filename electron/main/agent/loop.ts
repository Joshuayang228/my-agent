import { buildDeniedToolsPromptSuffix, OUTPUT_RECOVERY_PROMPT } from '../prompts/agent-behaviors'
import type {
  AgentLoopOptions,
  AgentStreamEvent,
  ChatMessage,
  TerminalReason,
  ToolCall,
  ToolResult,
} from '../../../src/shared/types'
import { streamChat as defaultStreamChat, LLMError } from '../llm/index'
import { ToolRegistry } from '../tools/registry'
import { checkToolPermission } from '../sandbox/permission-engine'
import { checkFileToolPermission, combineFilePermission, createFilePermissionApproval } from '../sandbox/file-tool-permission'
import { recordApproval } from '../sandbox/approval-store'
import { createLogger, hashForLog } from '../utils/logger'
import { prepareToolResultForModel } from './tool-result-safety'
import { sanitizeError } from '../utils/sanitize-error'
import { AgentError, AgentErrorCode, toAgentError } from '../errs/index'
import { startSpan, type SpanHandle } from '../utils/tracer'
import { getObserver } from '../utils/observer'
import { recordAssetUsage, recordAssetUsages } from '../utils/asset-usage'
import { toolAssetKey } from '../tools/asset-keys'
import { PERMISSION_SANDBOX_ASSET_KEYS } from '../sandbox/asset-keys'
import { resolveEffectiveSandbox } from '../sandbox/effective-sandbox'
import { compressContext, emergencyTruncate, estimateRequestTokens, getEffectiveContextWindow, L1_THRESHOLD } from './context-manager'
import { sanitizeMessages } from './message-pipeline'
import { compileAgentRequest, compileDefaultSystem, readRegisteredSystemText } from '../prompts/registered-request'
import { recordAgentTurnStep, updateAgentTurnStep } from '../storage/agent-turn-ledger'

export { DEFAULT_SYSTEM_PROMPT } from '../prompts/texts'

const log = createLogger('AgentLoop')

const DEFAULT_MAX_ITERATIONS = 50
const MAX_LLM_RETRIES = 2
const MAX_OUTPUT_RECOVERY_LIMIT = 2
const MAX_CONSECUTIVE_COMPACT_FAILURES = 3
const TOOL_TIMEOUT_MS = 30_000
// Deny-and-Continue 熔断阈值（对照 Anthropic Auto Mode：连续 N 次 / 累计 M 次拒绝后终止，
// 防止 AI 无限撞墙烧 turn；连续计数在有工具成功执行时清零）
const MAX_CONSECUTIVE_DENIALS = 3
const MAX_TOTAL_DENIALS = 20

// ── LoopState ──

type ContinueReason = 'next_turn' | 'reactive_compact_retry' | 'max_output_recovery'

interface LoopState {
  messages: ChatMessage[]
  turnCount: number
  lastPromptTokens?: number
  hasAttemptedReactiveCompact: boolean
  maxOutputRecoveryCount: number
  consecutiveCompactFailures: number
  deniedTools: Array<{ name: string; reason: string }>
  deniedCommands: Array<{ command: string; reason: string }>
  /** Deny-and-Continue 熔断计数：连续拒绝次数（有工具成功执行则清零）*/
  consecutiveDenials: number
  /** Deny-and-Continue 熔断计数：本会话累计拒绝次数（只增不减）*/
  totalDenials: number
  transition?: { reason: ContinueReason }
  /** 父 interaction span ID，用于嵌套子 span */
  interactionSpanId?: string
}

// ── Helpers ──

function isRetryableError(err: unknown): boolean {
  // 优先用错误体系的 retryable 元数据（结构化判断，对照 lingxi retrier.go 错误码白名单）
  if (err instanceof AgentError) return err.retryable
  // LLMError duck-typing：429 = 限流可重试
  if (err instanceof Error && typeof (err as { status?: unknown }).status === 'number') {
    return toAgentError(err).retryable
  }
  // 兜底：字符串匹配（覆盖未经包装的网络错误）
  if (!(err instanceof Error)) return false
  const msg = err.message.toLowerCase()
  return msg.includes('fetch failed') || msg.includes('network') ||
    msg.includes('econnreset') || msg.includes('timeout') ||
    msg.includes('429') || msg.includes('502') || msg.includes('503')
}

/**
 * 判断请求是否因上下文或输入规模超过 Provider 限制。
 * 背景：这类错误重复发送不会自行恢复，Loop 必须转入压缩或恢复路径。
 * 设计意图：兼容不同 Provider 的状态码、错误文本和错误码，而不是绑定单一 SDK 类型。
 * 关键约束：匹配必须与后续 compact 分支保持一致，不能扩大到普通参数错误。
 */
function is413Error(err: unknown): boolean {
  if (!(err instanceof Error)) return false
  const msg = err.message.toLowerCase()
  return msg.includes('413') || msg.includes('prompt is too long') ||
    msg.includes('prompt too long') || msg.includes('context_length_exceeded') ||
    msg.includes('max_tokens')
}

/**
 * 判断模型是否因输出长度限制提前结束。
 * 背景：输出达到上限需要走恢复路径，而不是按普通故障重试。
 * 设计意图：兼容 Provider 的错误命名差异；放弃只依赖单一 SDK 异常类型。
 * 关键约束：该结果会触发额外模型调用，宽泛匹配可能造成重复请求和费用。
 */
function isMaxOutputError(err: unknown): boolean {
  if (!(err instanceof Error)) return false
  const msg = err.message.toLowerCase()
  return msg.includes('max_output_tokens') || msg.includes('length')
}

function sleep(ms: number) { return new Promise(r => setTimeout(r, ms)) }

/** 从 shell_exec / 路径守卫的工具结果里识别被沙箱拦截的命令（G2 命令拒绝追踪） */
const SANDBOX_BLOCK_MARKERS = ['[SANDBOX BLOCKED]', '[沙箱已阻止]']
function extractBlockedCommand(
  call: ToolCall,
  result: ToolResult,
  parsedArgs: Map<string, Record<string, unknown>>,
): { command: string; reason: string } | null {
  const matchedMarker = SANDBOX_BLOCK_MARKERS.find(marker => result.content.includes(marker))
  if (!matchedMarker) return null
  const command = (parsedArgs.get(call.id)?.command as string) || call.name
  // 提取标记之后的原因文字（首行），去掉后续说明段落
  const reason = result.content
    .slice(result.content.indexOf(matchedMarker) + matchedMarker.length)
    .split('\n')[0]
    .trim() || 'blocked by sandbox'
  return { command: command.slice(0, 120), reason }
}

/**
 * Agent 主循环 — think → act → observe → think → ...
 *
 * 状态通过 LoopState 集中管理，支持：
 * - 413 紧急压缩 + 重试
 * - max_output_tokens 截断恢复
 * - 权限拒绝累积追踪
 * - abort 后合成 tool_result 保持消息配对
 * - done 事件携带 TerminalReason
 */
export async function* agentLoop(
  options: AgentLoopOptions,
  registry: ToolRegistry,
): AsyncGenerator<AgentStreamEvent> {
  const {
    config,
    messages: inputMessages,
    tools,
    systemPrompt = compileDefaultSystem(),
    maxIterations = DEFAULT_MAX_ITERATIONS,
    signal,
    confirmTool,
    filterTools,
    executionMode = 'auto',
    toolContext,
    interactionSpanId,
    turnId,
    skillActivations,
  } = options
  let ledgerStepIndex = 0

  const systemText = readRegisteredSystemText(systemPrompt)
  // 本轮时间在 Loop 启动时冻结一次，避免同轮多步工具调用跨分钟导致前缀缓存漂移。
  const turnStartNow = new Date()
  const turnTimeStr = `${String(turnStartNow.getHours()).padStart(2, '0')}:${String(turnStartNow.getMinutes()).padStart(2, '0')}`

  // 运行时有效模式可因连续拒绝自动收紧；只允许从 auto 降到 confirm-all，不提升权限。
  let effectiveExecutionMode = executionMode
  // eval / 集成测试可注入 mock LLM，生产代码使用默认 streamChat
  const streamChat = options._streamChatOverride ?? defaultStreamChat

  log.info('Loop started', {
    model: config.model,
    messageCount: inputMessages.length,
    toolCount: tools.length,
    maxIterations,
  })

  const state: LoopState = {
    messages: [
      { id: 'system', role: 'system', content: systemText, timestamp: Date.now() },
      ...sanitizeMessages(inputMessages),
    ],
    turnCount: 0,
    hasAttemptedReactiveCompact: false,
    maxOutputRecoveryCount: 0,
    consecutiveCompactFailures: 0,
    deniedTools: [],
    deniedCommands: [],
    consecutiveDenials: 0,
    totalDenials: 0,
    interactionSpanId,  // 挂载父 span ID，loop 内的子 span 都会以此为 parentId
  }

  /**
   * 连续拒绝达到预警阈值时收紧执行模式，防止 auto 模式反复撞同一权限边界。
   *
   * 背景：Deny-and-Continue 允许 Agent 换方案，但连续拒绝说明当前自动授权策略
   * 与用户边界不匹配，继续保持 auto 会重复弹窗或重复失败。
   * 策略：只把用户选择的 auto 降为 confirm-all，不改变 confirm-all/plan-first，
   * 并通过事件让 Runtime 持久化、Renderer 展示；达到熔断阈值前仍保留一次替代方案机会。
   * 调用方：每个权限拒绝点之后。
   * 边界情况：同一轮多个拒绝只发一次事件；已经降级或非 auto 模式返回 null。
   */
  const maybeDowngradeExecutionMode = (): AgentStreamEvent | null => {
    if (
      effectiveExecutionMode !== 'auto' ||
      state.consecutiveDenials < MAX_CONSECUTIVE_DENIALS - 1
    ) return null

    effectiveExecutionMode = 'confirm-all'
    if (toolContext) toolContext.executionMode = effectiveExecutionMode
    log.warn('Execution mode downgraded after repeated denials', {
      from: executionMode,
      to: effectiveExecutionMode,
      consecutiveDenials: state.consecutiveDenials,
    })
    return {
      type: 'execution_mode_changed',
      mode: effectiveExecutionMode,
      reason: '连续多次操作被拒绝，已自动切换为全部确认模式。',
    }
  }

  while (state.turnCount < maxIterations) {
    // ── 检查 abort ──
    if (signal?.aborted) {
      log.warn('Loop cancelled by signal', { turn: state.turnCount })
      yield* terminateLoop(state, 'aborted')
      return
    }

    state.turnCount++
    log.info(`Turn ${state.turnCount}/${maxIterations} — calling LLM`)

    const effectiveTools = filterTools ? filterTools(tools) : tools

    // ── 注入权限拒绝摘要到 system prompt ──
    const deniedSuffix = buildDeniedToolsPromptSuffix(state.deniedTools, state.deniedCommands)
    if (deniedSuffix && state.messages[0]?.role === 'system') {
      const basePrompt = systemText
      state.messages[0] = {
        ...state.messages[0],
        content: basePrompt + deniedSuffix,
      }
    }

    // ── 上下文压缩（每次迭代前检查，带熔断器） ──
    const effectiveMaxTokens = getEffectiveContextWindow(config.model, config.modelContextWindow)
    const tokensBeforeCompact = state.lastPromptTokens === undefined
      ? estimateRequestTokens(state.messages, effectiveTools)
      : Math.max(state.lastPromptTokens, estimateRequestTokens(state.messages, effectiveTools))
    if (state.consecutiveCompactFailures >= MAX_CONSECUTIVE_COMPACT_FAILURES) {
      // A3: 熔断后不能什么都不做（下一轮会因超限崩溃），降级为紧急截断
      if (tokensBeforeCompact > effectiveMaxTokens * 0.9) {
        const before = state.messages.length
        const truncated = emergencyTruncate(state.messages, effectiveMaxTokens * 0.5)
        state.messages.length = 0
        state.messages.push(...truncated)
        log.warn('Compact circuit breaker tripped — emergency truncation applied', {
          failures: state.consecutiveCompactFailures,
          messages: `${before} → ${truncated.length}`,
        })
        // 截断后重置熔断器，给压缩系统重新尝试的机会
        state.consecutiveCompactFailures = 0
      } else {
        log.warn('Compact circuit breaker tripped — skipping compression', {
          failures: state.consecutiveCompactFailures,
        })
      }
    } else {
      const beforeCount = state.messages.length
      const needsCompression = tokensBeforeCompact > effectiveMaxTokens * L1_THRESHOLD
      const compressed = await compressContext(state.messages, {
        lastActualPromptTokens: state.lastPromptTokens,
        llmConfig: config,
        tools: effectiveTools,
        querySource: 'main',
      })
      if (compressed.length < beforeCount) {
        const compressSpan = startSpan('compress', 'compact', 'compress', state.interactionSpanId, {
          beforeMessages: beforeCount,
          afterMessages: compressed.length,
        })
        state.messages.length = 0
        state.messages.push(...sanitizeMessages(compressed))
        state.consecutiveCompactFailures = 0
        compressSpan.end('ok')
        // M4 compactMetadata 可观测事件：压缩成功后找到元数据消息，yield 给渲染层
        const metaMsg = compressed.find(m => m.compactMetadata)
        if (metaMsg?.compactMetadata) {
          const cm = metaMsg.compactMetadata
          yield {
            type: 'compact',
            level: cm.level,
            preTokens: cm.preCompactTokens,
            postTokens: cm.postCompactTokens,
            trigger: cm.trigger,
            usedLLM: cm.usedLLM,
          }
        }
      } else if (needsCompression) {
        // 仅当确实超过压缩阈值却未能缩减消息时才计入熔断，避免正常短对话 3 轮后误熔断。
        state.consecutiveCompactFailures++
        if (state.consecutiveCompactFailures >= MAX_CONSECUTIVE_COMPACT_FAILURES) {
          const compressSpan = startSpan('compress', 'compact', 'compress', state.interactionSpanId, {
            beforeMessages: beforeCount,
            afterMessages: beforeCount,
          })
          compressSpan.end('error')
          log.warn('Compact failed to reduce messages, circuit breaker will trip next turn', {
            failures: state.consecutiveCompactFailures,
          })
        }
      }
    }

    // ── Think: 调用 LLM（带重试） ──
    let content: string | null = null
    let toolCalls: ToolCall[] = []
    const llmStart = Date.now()
    let lastErr: unknown = null
    let stopReason: string | undefined
    // 服务端 retry-after（毫秒），由上一次失败的 LLMError 传入下一轮重试
    let nextRetryAfterMs: number | undefined

    // M14 Observer：LLM 埋点经接口，默认桥接 tracer
    const llmSpan = getObserver().onLLMStart({
      name: `llm_request_t${state.turnCount}`,
      caller: 'main',
      parentId: state.interactionSpanId,
      attributes: { model: config.model, turn: state.turnCount },
    })

    for (let attempt = 0; attempt <= MAX_LLM_RETRIES; attempt++) {
      let emittedOutputThisAttempt = false
      if (attempt > 0) {
        // 优先遵从服务端 retry-after，否则退回指数退避（对照 CC withRetry.ts:530）
        const backoff = nextRetryAfterMs ?? 1000 * Math.pow(2, attempt - 1)
        log.warn(`LLM retry ${attempt}/${MAX_LLM_RETRIES}, waiting ${backoff}ms`, {
          source: nextRetryAfterMs != null ? 'retry-after' : 'exponential',
        })
        await sleep(backoff)
        if (signal?.aborted) break
      }

      try {
        // ── 注入当前时间与本轮易变情境到最新一条 user 消息 ──
        // 系统 prompt 保持跨轮冻结（含 [PROTECTED] 与工具列表之前的所有内容），
        // 精确时间与逐轮变化的世界数值/冲动/记忆/立场/语气由 compileAgentRequest 附着到当轮 user 消息，
        // 同轮多步工具调用复用冻结的 turnTimeStr，最大化 DeepSeek / OpenAI 兼容前缀缓存命中率。
        const stream = streamChat({
          config,
          request: compileAgentRequest({ systemPrompt, messages: state.messages, deniedTools: state.deniedTools, deniedCommands: state.deniedCommands, time: turnTimeStr }),
          tools: effectiveTools,
          skillActivations: toolContext?.skillActivations ?? skillActivations,
          signal,
          enablePromptCache: true,
          caller: systemPrompt.scope === 'eval' ? 'eval-agent' : 'main',
          sessionId: toolContext?.sessionId,
          parentSpanId: state.interactionSpanId,
          traceSpan: llmSpan,
          retryAttempt: attempt,

        })

        let streamResult = await stream.next()
        while (!streamResult.done) {
          if (streamResult.value.type === 'text' || streamResult.value.type === 'thinking' || streamResult.value.type === 'tool_call_delta') {
            emittedOutputThisAttempt = true
          }
          yield streamResult.value
          streamResult = await stream.next()
        }

        const result = streamResult.value
        content = result.content
        toolCalls = result.toolCalls
        stopReason = result.stopReason

        if (result.usage?.promptTokens) {
          state.lastPromptTokens = result.usage.promptTokens
        }

        // C1: llm_request span 记录 token 维度（归因到 caller）
        llmSpan.setAttributes({
          inputTokens: result.usage?.promptTokens ?? 0,
          outputTokens: result.usage?.completionTokens ?? 0,
          attempt,
          stopReason: stopReason ?? 'unknown',
          toolCallCount: toolCalls.length,
        })

        log.info('LLM response received', {
          duration: Date.now() - llmStart,
          contentLength: content?.length ?? 0,
          toolCallCount: toolCalls.length,
          usage: result.usage,
          stopReason,
          attempt,
        })
        lastErr = null
        getObserver().onLLMEnd(llmSpan, true)
        break
      } catch (err) {
        // 流读取会因用户 Stop 抛错；优先沿既有取消终态结束，不能重试或把取消显示为模型故障。
        if (signal?.aborted) {
          getObserver().onLLMEnd(llmSpan, false, 'aborted')
          yield* terminateLoop(state, 'aborted')
          return
        }
        lastErr = err

        // 已经把模型输出发布给 Renderer 后不能从同一轮重新请求并拼接，
        // 否则网络断流会让用户看到重复正文或重复工具调用。将本次 attempt
        // 作为不可恢复的流式失败终态，用户可以从原始消息重新发起一轮。
        if (emittedOutputThisAttempt) {
          log.warn('LLM stream failed after output was emitted; skipping retry', {
            attempt,
            error: err instanceof Error ? err.message : String(err),
          })
          break
        }

        // ── 413 紧急压缩 + 重试 ──
        if (is413Error(err) && !state.hasAttemptedReactiveCompact) {
          log.warn('413 detected — triggering reactive compact')
          state.hasAttemptedReactiveCompact = true
          const emergencyCompressed = await compressContext(state.messages, {
            lastActualPromptTokens: state.lastPromptTokens,
            llmConfig: config,
            tools: effectiveTools,
            querySource: 'main',
          })
          if (emergencyCompressed.length < state.messages.length) {
            state.messages.length = 0
            state.messages.push(...sanitizeMessages(emergencyCompressed))
            log.info('Reactive compact done, retrying LLM', { newMessageCount: state.messages.length })
            state.transition = { reason: 'reactive_compact_retry' }
            lastErr = null
            getObserver().onLLMEnd(llmSpan, false, 'reactive compact retry')
            break
          }
          // C1: 压缩没缩小消息 —— 用 emergencyTruncate 逐级硬截断作为 413 的最后逃生舱，
          // 而非直接放弃。对照 CC truncateHeadForPTLRetry 的渐进删除逻辑。
          log.warn('Reactive compact did not shrink — falling back to emergency truncation')
          const truncated = emergencyTruncate(state.messages, effectiveMaxTokens * 0.5)
          if (truncated.length < state.messages.length) {
            state.messages.length = 0
            state.messages.push(...truncated)
            log.info('Emergency truncation done, retrying LLM', { newMessageCount: state.messages.length })
            state.transition = { reason: 'reactive_compact_retry' }
            lastErr = null
            getObserver().onLLMEnd(llmSpan, false, 'reactive compact retry')
            break
          }
          log.error('Reactive compact and emergency truncation both failed to reduce messages')
          getObserver().onLLMEnd(llmSpan, false, 'context too long after compact and truncation')
          yield { type: 'error', message: '对话上下文过长，压缩后仍超限。请开始新对话。', code: AgentErrorCode.CONTEXT_TOO_LONG }
          yield { type: 'done', reason: 'prompt_too_long' }
          return
        }

        if (!isRetryableError(err) || attempt === MAX_LLM_RETRIES) break
        // 若服务端返回了 Retry-After，下一轮优先遵从它而非指数退避（对照 CC withRetry.ts:530）
        nextRetryAfterMs = err instanceof LLMError ? err.retryAfterMs : undefined
        log.warn('LLM call failed (retryable)', {
          attempt,
          error: err instanceof Error ? err.message : String(err),
          retryAfterMs: nextRetryAfterMs,
        })
      }
    }

    // 413 触发 reactive compact 后跳回循环头重试
    if (state.transition?.reason === 'reactive_compact_retry') {
      state.transition = undefined
      state.turnCount--
      continue
    }

    if (lastErr) {
      const agentErr = toAgentError(lastErr)
      log.error('LLM call failed', { duration: Date.now() - llmStart, error: agentErr.chain() })
      getObserver().onLLMEnd(llmSpan, false, agentErr.message)
      yield { type: 'error', ...agentErr.toEventPayload() }
      yield { type: 'done', reason: 'model_error' }
      return
    }

    // ── max_output_tokens 截断恢复 ──
    if (stopReason === 'max_tokens' || stopReason === 'length') {
      const hasActionableOutput = Boolean(content?.trim()) || toolCalls.length > 0
      // Provider 可能只返回 reasoning，或在生成工具调用之前耗尽预算。此时不能
      // 写入空 assistant 消息：OpenAI 兼容接口会收到既没有 content 也没有
      // tool_calls 的非法消息，下一次请求只会把真正的问题伪装成网络/模型失败。
      // 没有可继续的 assistant 内容时直接给出结构化终态，并保留原始用户消息。
      if (!hasActionableOutput) {
        log.warn('Output truncated before actionable response', {
          stopReason,
          recoveryAttempt: state.maxOutputRecoveryCount,
        })
        const truncationError = new AgentError(
          AgentErrorCode.LLM_OUTPUT_TRUNCATED,
          '模型在产生可执行结果前达到输出上限，尚未执行文件写入。请重试，或把任务拆成先创建文件、再补充动画两步。',
        )
        getObserver().onLLMEnd(llmSpan, false, truncationError.message)
        yield { type: 'error', ...truncationError.toEventPayload() }
        yield { type: 'done', reason: 'output_truncated' }
        return
      }
      if (state.maxOutputRecoveryCount < MAX_OUTPUT_RECOVERY_LIMIT) {
        state.maxOutputRecoveryCount++
        log.warn('Output truncated, attempting recovery', {
          recoveryAttempt: state.maxOutputRecoveryCount,
          contentLength: content?.length ?? 0,
        })
        // 若截断时伴随未完成的 toolCalls，不能直接将其推入历史再接 user 恢复消息（缺配对 tool 结果会触发 API 400）；
        // 剥离残缺 toolCalls，保留已有正文或简短占位提示模型拆分/重试。
        state.messages.push({
          id: `assistant-${state.turnCount}`,
          role: 'assistant',
          content: content?.trim() ? content : '[上次工具调用因输出上限被截断，尚未执行]',
          timestamp: Date.now(),
        })
        state.messages.push({
          id: `user-recovery-${state.turnCount}`,
          role: 'user',
          content: OUTPUT_RECOVERY_PROMPT,
          timestamp: Date.now(),
        })
        state.transition = { reason: 'max_output_recovery' }
        continue
      }
      log.warn('Max output recovery limit reached, proceeding with truncated content')
    }

    // ── 写入 assistant 消息 ──
    if (toolCalls.length > 0) {
      log.debug('Discarding companion text (Alice strategy)', {
        discardedLength: content?.length ?? 0,
        toolNames: toolCalls.map((tc) => tc.name),
      })
      state.messages.push({
        id: `assistant-${state.turnCount}`,
        role: 'assistant',
        content: '',
        timestamp: Date.now(),
        toolCalls,
      })
      yield { type: 'tool_calls', calls: toolCalls }
    } else {
      log.info('Loop complete — text response', { contentLength: content?.length ?? 0 })
      state.messages.push({
        id: `assistant-${state.turnCount}`,
        role: 'assistant',
        content: content || '',
        timestamp: Date.now(),
      })
      yield { type: 'done', reason: 'completed' }
      return
    }

    // ── Act: 执行工具 ──
    const results: ToolResult[] = []
    const skippedCallIds = new Set<string>()

    const parsedArgs = new Map<string, Record<string, unknown>>()
    const filePermissionApprovals: Record<string, object> = {}
    for (const call of toolCalls) {
      let args: Record<string, unknown> = {}
      try { args = JSON.parse(call.arguments || '{}') } catch { /* registry handles */ }
      parsedArgs.set(call.id, args)

      const effectiveSandbox = resolveEffectiveSandbox(effectiveExecutionMode)
      const canonical = registry.resolveName(call.name)
      // 目录是本次执行授权的输入，模型臆造的隐藏工具也进入统一拒绝、审计与熔断路径。
      const available = !filterTools || effectiveTools.some(tool => tool.name === canonical)
      const filePermission = available ? checkFileToolPermission(canonical, args, options.toolContext, effectiveSandbox, call.id) : null
      const permResult = available ? combineFilePermission(checkToolPermission(canonical), filePermission) : {
        allowed: false as const,
        reason: '本次执行没有授权此工具。',
        decisionType: 'sandbox-policy' as const,
        chain: 'session-tool-catalog -> deny',
      }
      const permissionStatus = permResult.allowed === false
        ? 'denied' as const
        : permResult.allowed === 'needs_approval'
          ? 'blocked' as const
          : 'success' as const
      void recordAssetUsages([
        {
          assetKey: PERMISSION_SANDBOX_ASSET_KEYS.decisionChain,
          relation: 'used',
          usageKind: 'permission-decision',
          spanId: state.interactionSpanId,
          sessionId: options.toolContext?.sessionId,
          status: permissionStatus,
          metadata: {
            toolName: call.name,
            outcome: String(permResult.allowed),
            decisionType: permResult.decisionType,
            chain: permResult.chain,
            matchedUserRule: Boolean(permResult.matchedRule),
          },
        },
        {
          assetKey: PERMISSION_SANDBOX_ASSET_KEYS.effectiveMode,
          relation: 'used',
          usageKind: 'permission-decision',
          spanId: state.interactionSpanId,
          sessionId: options.toolContext?.sessionId,
          status: permissionStatus,
          metadata: { toolName: call.name, executionMode: effectiveExecutionMode, sandboxMode: effectiveSandbox },
        },
      ])

      if (permResult.allowed === false) {
        log.info('Tool blocked by permission engine', { toolName: call.name, reasonHash: hashForLog(permResult.reason || ''), reasonLength: permResult.reason?.length ?? 0, chain: permResult.chain })
        const denyMsg = `[权限已拒绝] ${permResult.reason}`
        results.push({ callId: call.id, name: call.name, content: denyMsg, isError: true })
        yield { type: 'tool_end', callId: call.id, name: call.name, result: denyMsg, isError: true }
        skippedCallIds.add(call.id)
        if (!state.deniedTools.some(d => d.name === call.name)) {
          state.deniedTools.push({ name: call.name, reason: permResult.reason || '被策略阻止' })
        }
        // Deny-and-Continue 熔断计数：连续 + 累计（对照 Anthropic Auto Mode）
        state.consecutiveDenials++
        state.totalDenials++
        continue
      }

      const effectiveToolMetadata = registry.resolveEffectiveMetadata(call.name, args)

      // 只读执行作用域（如只读子 Agent）：结合动态元数据复验，拒绝任何非只读调用
      if (toolContext?.readOnly === true && effectiveToolMetadata?.isReadOnly !== true) {
        log.warn('Tool blocked by readOnly execution scope', {
          tool: call.name,
          callId: call.id,
          sessionId: toolContext.sessionId,
        })
        const msg = `当前处于只读执行边界，禁止调用可能产生副作用的工具（${call.name}）。`
        results.push({ callId: call.id, name: call.name, content: msg, isError: true })
        yield { type: 'tool_end', callId: call.id, name: call.name, result: msg, isError: true }
        skippedCallIds.add(call.id)
        state.consecutiveDenials++
        state.totalDenials++
        continue
      }

      const fileExplicitAllow = filePermission?.allowed === true && permResult.allowed === true
      const needsConfirm = permResult.allowed === 'needs_approval' || (!fileExplicitAllow && (
        effectiveExecutionMode === 'confirm-all' ||
        ((effectiveExecutionMode === 'auto' || effectiveExecutionMode === 'plan-first') && effectiveToolMetadata?.isDestructive)))

      if (needsConfirm && !confirmTool) {
        // 背景：子 Agent 或无交互后台 Loop 不传 confirmTool，若跳过审批会形成 Fail-Open 越权执行。
        // 设计意图：凡判定需要审批但缺少审批处理器时默认拒绝，确保权限边界不依赖下游工具各自兜底。
        // 关键约束：必须记入 skippedCallIds、产出 isError tool_end 并累加拒绝计数。
        log.warn('Tool requires approval but no confirmTool handler is available (fail-closed)', {
          tool: call.name,
          callId: call.id,
          executionMode: effectiveExecutionMode,
        })
        const msg = `工具 ${call.name} 需要用户审批，但当前执行上下文不支持交互审批，已默认拒绝执行。`
        results.push({ callId: call.id, name: call.name, content: msg, isError: true })
        yield { type: 'tool_end', callId: call.id, name: call.name, result: msg, isError: true }
        skippedCallIds.add(call.id)
        state.consecutiveDenials++
        state.totalDenials++
        continue
      }

      if (needsConfirm && confirmTool) {
        // G2: blocked_on_user 独立计时 — Alice Ch.13 核心要求
        const blockedSpan = startSpan(`blocked_${call.name}`, 'tool', 'tool_blocked', state.interactionSpanId, {
          toolName: call.name,
          assetKeys: [PERMISSION_SANDBOX_ASSET_KEYS.approvalFlow],
        })
        void recordAssetUsage({
          assetKey: PERMISSION_SANDBOX_ASSET_KEYS.approvalFlow,
          relation: 'triggered',
          usageKind: 'permission-decision',
          spanId: blockedSpan.id,
          parentSpanId: state.interactionSpanId,
          sessionId: options.toolContext?.sessionId,
          status: 'blocked',
          metadata: { toolName: call.name, executionMode: effectiveExecutionMode },
        })
        yield { type: 'tool_confirm', callId: call.id, name: call.name, args }
        const approved = await confirmTool(call.name, args)
        if (approved && filePermission?.allowed === 'needs_approval') {
          filePermissionApprovals[call.id] = createFilePermissionApproval(filePermission)
        }
        blockedSpan.setAttribute('decision', approved ? 'approved' : 'denied')
        void recordAssetUsage({
          assetKey: PERMISSION_SANDBOX_ASSET_KEYS.approvalFlow,
          relation: 'used',
          usageKind: 'permission-decision',
          spanId: blockedSpan.id,
          parentSpanId: state.interactionSpanId,
          sessionId: options.toolContext?.sessionId,
          status: approved ? 'success' : 'denied',
          metadata: { toolName: call.name, outcome: approved ? 'approved' : 'rejected' },
        })
        blockedSpan.end('ok')
        // shell_exec：把用户确认写入会话审批库，供 checkCommandPermission 第二层命中
        if (call.name === 'shell_exec' && typeof args.command === 'string' && args.command.trim()) {
          recordApproval(args.command, approved, 'session')
        }
        if (!approved) {
          log.info(`Tool rejected by user: ${call.name}`, { callId: call.id, executionMode })
          results.push({ callId: call.id, name: call.name, content: '用户拒绝执行此工具。不要重试完全相同的操作；请确认已收到该决定，然后换一种方式继续，或询问用户下一步怎么做。', isError: true })
          yield { type: 'tool_end', callId: call.id, name: call.name, result: '用户拒绝执行。', isError: true }
          skippedCallIds.add(call.id)
          // Deny-and-Continue 熔断计数
          state.consecutiveDenials++
          state.totalDenials++
        }
      }
    }

    const pendingCalls = toolCalls.filter((c) => !skippedCallIds.has(c.id))

    // Deny-and-Continue：本轮有工具真正执行 → 连续拒绝计数清零（累计计数不清）。
    // 连续计数衡量"一直撞墙"，一旦有成功推进就重置；累计计数衡量"整场撞墙总量"，不重置。
    if (pendingCalls.length > 0) {
      state.consecutiveDenials = 0
    } else {
      const modeChanged = maybeDowngradeExecutionMode()
      if (modeChanged) yield modeChanged
    }

    // ── abort 后合成 synthetic tool_result ──
    if (signal?.aborted) {
      log.warn('Loop cancelled before tool execution — synthesizing tool_results', { turn: state.turnCount })
      for (const call of pendingCalls) {
        const syntheticResult = '[用户已取消工具执行]'
        state.messages.push({
          id: `tool-${call.id}`,
          role: 'tool',
          content: syntheticResult,
          timestamp: Date.now(),
          toolCallId: call.id,
        })
        yield { type: 'tool_end', callId: call.id, name: call.name, result: syntheticResult, isError: true }
      }
      yield* terminateLoop(state, 'aborted')
      return
    }

    // 为每个 pending 工具创建 tool span
    const toolSpans = new Map<string, SpanHandle>()
    for (const call of pendingCalls) {
      const guardAssetKeys = call.name === 'shell_exec'
        ? [PERMISSION_SANDBOX_ASSET_KEYS.commandSafetyGrading, PERMISSION_SANDBOX_ASSET_KEYS.sandboxModes]
        : ['file_write', 'file_edit', 'file_delete', 'apply_patch'].includes(call.name)
          ? [PERMISSION_SANDBOX_ASSET_KEYS.pathBoundaries]
          : []
      const toolSpan = startSpan(`tool_${call.name}`, 'tool', 'tool', state.interactionSpanId, {
        toolName: call.name,
        assetKeys: [toolAssetKey(call.name), PERMISSION_SANDBOX_ASSET_KEYS.effectiveMode, ...guardAssetKeys],
        sandboxMode: resolveEffectiveSandbox(effectiveExecutionMode),
      })
      void recordAssetUsage({
        assetKey: toolAssetKey(call.name),
        relation: 'used',
        usageKind: 'tool-execution',
        spanId: toolSpan.id,
        parentSpanId: state.interactionSpanId,
        sessionId: options.toolContext?.sessionId,
        status: 'running',
        metadata: { toolName: call.name },
      })
      toolSpans.set(call.id, toolSpan)
      yield { type: 'tool_start', callId: call.id, name: call.name, args: parsedArgs.get(call.id)! }
    }

    // tool_execution span 覆盖实际执行时间
    const execSpan = startSpan('tool_batch_exec', 'tool', 'tool_execution', state.interactionSpanId, {
      batchSize: pendingCalls.length,
      toolNames: pendingCalls.map(c => c.name).join(','),
    })
    const effectiveSandboxMode = toolContext?.readOnly === true
      ? 'read-only' as const
      : resolveEffectiveSandbox(effectiveExecutionMode)
    const executionToolContext = toolContext
      ? {
          ...toolContext,
          executionMode: effectiveExecutionMode,
          sandboxMode: effectiveSandboxMode,
          filePermissionApprovals,
          assetUsageSpanIdByCall: Object.fromEntries(
            Array.from(toolSpans.entries()).map(([callId, span]) => [callId, span.id]),
          ),
        }
      : undefined
    const stepIdByCall = new Map<string, string>()
    if (turnId && toolContext?.sessionId) {
      for (const call of pendingCalls) {
        const stepId = `${turnId}:step:${++ledgerStepIndex}:${call.id}`
        stepIdByCall.set(call.id, stepId)
        const meta = registry.resolveEffectiveMetadata(call.name, parsedArgs.get(call.id) ?? {})
        try {
          await recordAgentTurnStep({
            stepId,
            turnId,
            sessionId: toolContext.sessionId,
            stepIndex: ledgerStepIndex,
            toolCallId: call.id,
            toolName: call.name,
            isReadOnly: meta?.isReadOnly === true,
            status: 'executing',
          })
        } catch {
          log.warn('Failed to persist step start in turn ledger', { turnId, callId: call.id })
        }
      }
    }
    const batchResults = await registry.executeAll(pendingCalls, executionToolContext)
    execSpan.end('ok')
    if (stepIdByCall.size > 0) {
      for (const result of batchResults) {
        const stepId = stepIdByCall.get(result.callId)
        if (!stepId) continue
        const stepStatus = result.errorCode === 'unknown_outcome'
          ? 'needs_verification'
          : result.errorCode === 'cancelled'
            ? 'aborted'
            : result.isError
              ? 'failed'
              : 'completed'
        try {
          await updateAgentTurnStep(stepId, { status: stepStatus, errorCode: result.errorCode })
        } catch {
          log.warn('Failed to persist step result in turn ledger', { turnId, callId: result.callId })
        }
      }
    }
    results.push(...batchResults)

    for (const result of batchResults) {
      const tSpan = toolSpans.get(result.callId)
      if (tSpan) {
        tSpan.setAttributes({
          isError: result.isError ?? false,
          resultLength: result.content.length,
        })
        void recordAssetUsage({
          assetKey: toolAssetKey(result.name),
          relation: 'used',
          usageKind: 'tool-execution',
          spanId: tSpan.id,
          parentSpanId: state.interactionSpanId,
          sessionId: options.toolContext?.sessionId,
          status: result.isError ? 'error' : 'success',
          metadata: { toolName: result.name, isError: Boolean(result.isError), resultLength: result.content.length },
        })
        tSpan.end(result.isError ? 'error' : 'ok')
      }
      log.info(`Tool finished: ${result.name}`, {
        callId: result.callId,
        isError: result.isError,
        resultLength: result.content.length,
      })
      yield {
        type: 'tool_end',
        callId: result.callId,
        name: result.name,
        result: result.content,
        isError: result.isError,
        ...(result.generatedImages?.length ? { generatedImages: result.generatedImages } : {}),
      }
    }

    // ── Observe: 工具结果写回上下文 ──
    for (const result of results) {
      state.messages.push({
        id: `tool-${result.callId}`,
        role: 'tool',
        content: prepareToolResultForModel(result.content),
        timestamp: Date.now(),
        toolCallId: result.callId,
        ...(result.generatedImages?.length ? { generatedImages: result.generatedImages } : {}),
      })

      // G2: 追踪被沙箱拦截的命令，避免 LLM 反复重试同一条被拦命令
      const call = pendingCalls.find(c => c.id === result.callId)
      if (call) {
        const blocked = extractBlockedCommand(call, result, parsedArgs)
        if (blocked && !state.deniedCommands.some(d => d.command === blocked.command)) {
          state.deniedCommands.push(blocked)
          log.info('Blocked command tracked for denial injection', { commandHash: hashForLog(blocked.command), commandLength: blocked.command.length, reasonCode: blocked.reason ? hashForLog(blocked.reason) : undefined })
        }
      }
    }

    // ── Deny-and-Continue 熔断：连续或累计拒绝过多 → 终止，防 AI 无限撞墙烧 turn ──
    // 对照 Anthropic Auto Mode：拒绝不中断，但撞墙到阈值必须停，把决定权交回用户。
    if (
      state.consecutiveDenials >= MAX_CONSECUTIVE_DENIALS ||
      state.totalDenials >= MAX_TOTAL_DENIALS
    ) {
      log.warn('Too many denials — terminating loop', {
        consecutive: state.consecutiveDenials,
        total: state.totalDenials,
      })
      yield {
        type: 'error',
        message: '连续多次操作被拒绝或需要授权，已停止本轮处理。请调整权限设置，或换一种方式告诉我你想怎么做。',
        code: AgentErrorCode.PERMISSION_DENIED,
      }
      yield { type: 'done', reason: 'too_many_denials' }
      return
    }

    log.debug('Context updated, entering next turn', {
      totalMessages: state.messages.length,
      turn: state.turnCount,
    })
  }

  log.warn(`Max turns reached (${maxIterations})`)
  yield {
    type: 'error',
    message: `Agent 已达到最大迭代次数 (${maxIterations})，停止处理。`,
    code: AgentErrorCode.MAX_TURNS_REACHED,
  }
  yield { type: 'done', reason: 'max_turns' }
}

async function* terminateLoop(
  state: LoopState,
  reason: TerminalReason,
): AsyncGenerator<AgentStreamEvent> {
  if (reason === 'aborted') {
    yield { type: 'error', message: 'Agent loop was cancelled', code: AgentErrorCode.ABORTED }
  }
  yield { type: 'done', reason }
}
