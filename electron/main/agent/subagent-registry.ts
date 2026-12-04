/**
 * Sub-Agent 实例注册表 — 支持 Coordinator continue 机制。
 *
 * 子 Agent 跑完后不立即销毁，而是把状态（messages 历史 + 工具集 + 配置）
 * 存进注册表，返回 agentId。父 Agent 之后可通过 continue_task(agentId, message)
 * 对同一子 Agent 追加消息续跑——复用其上下文，对应 CC 的 SendMessage。
 *
 * 生命周期：实例按 sessionId 分组，会话结束时 clearSessionSubAgents 清理。
 * 单一主对话流场景下，continue 是同步的（在父 Agent 的工具调用里跑完）。
 */

import { agentLoop } from './loop'
import { resolveEffectiveSandbox } from '../sandbox/effective-sandbox'
import type { SubAgentContinueCallerContext } from '../tools/subagent-executor'
import { compileSubagentSystem } from '../prompts/registered-request'
import { ToolRegistry } from '../tools/registry'
import { createLogger, hashForLog } from '../utils/logger'
import { startSpan } from '../utils/tracer'
import type { ChatMessage, LLMConfig, ExecutionMode, ToolContext } from '../../../src/shared/types'

const log = createLogger('SubAgentRegistry')

interface SubAgentInstance {
  agentId: string
  sessionId: string
  role: string
  messages: ChatMessage[]
  childRegistry: ToolRegistry
  llmConfig: LLMConfig
  executionMode: ExecutionMode
  maxIterations: number
  parentSpanId?: string
  /** Debug 查询用的子会话 ID；业务 sessionId 仍保持父会话，用于生命周期清理 */
  debugSessionId?: string
  toolContext?: ToolContext
  createdAt: number
}

const instances = new Map<string, SubAgentInstance>()
let counter = 0

function generateAgentId(): string {
  return `subagent-${++counter}-${Date.now().toString(36)}`
}

/** 注册一个跑完的子 Agent 实例，返回 agentId */
export function registerSubAgent(params: {
  sessionId: string
  role: string
  messages: ChatMessage[]
  childRegistry: ToolRegistry
  llmConfig: LLMConfig
  executionMode: ExecutionMode
  maxIterations: number
  parentSpanId?: string
  debugSessionId?: string
  toolContext?: ToolContext
}): string {
  const agentId = generateAgentId()
  instances.set(agentId, { agentId, createdAt: Date.now(), ...params })
  log.info('Sub-agent registered', { agentId, roleHash: hashForLog(params.role), roleLength: params.role.length, sessionId: params.sessionId })
  return agentId
}

export function getSubAgent(agentId: string): SubAgentInstance | undefined {
  return instances.get(agentId)
}

export interface ContinueResult {
  success: boolean
  content: string
  toolsUsed: string[]
  iterations: number
}

const runningAgentIds = new Set<string>()

const MODE_STRICTNESS: Record<ExecutionMode, number> = {
  'full-access': -1,
  'auto': 0,
  'confirm-all': 1,
  'plan-first': 2,
}

function intersectExecutionMode(current: ExecutionMode, caller?: ExecutionMode): ExecutionMode {
  if (!caller) return current
  return MODE_STRICTNESS[current] >= MODE_STRICTNESS[caller] ? current : caller
}

/**
 * 对已有子 Agent 追加一条消息并续跑（Coordinator continue / CC SendMessage）。
 * 复用实例的 messages 历史与工具集，同时强校验调用方 sessionId 归属，并按父级当前权限只降不升。
 */
export async function continueSubAgent(
  agentId: string,
  message: string,
  signal?: AbortSignal,
  callerContext?: SubAgentContinueCallerContext,
): Promise<ContinueResult> {
  const inst = instances.get(agentId)
  if (!inst) {
    return { success: false, content: `[错误] 未找到子 Agent“${agentId}”。它可能已过期，或所在会话已经结束。`, toolsUsed: [], iterations: 0 }
  }
  // 背景：全局 instances Map 跨会话共享，若不校验调用方归属，其他会话或匿名调用可越权续跑并读取上下文。
  // 设计意图：要求调用方显式提供 sessionId 且与注册时的父 sessionId 完全一致（Fail-Closed）。
  // 关键约束：即使 agentId 合法，无归属或跨会话续跑必须直接拒绝且不触发 LLM 调用。
  const callerSessionId = callerContext?.sessionId?.trim()
  if (!callerSessionId || callerSessionId !== inst.sessionId) {
    log.warn('Sub-agent continue rejected due to session ownership mismatch', {
      agentId,
      ownerSessionId: inst.sessionId,
      callerSessionId: callerSessionId ?? '(missing)',
    })
    return { success: false, content: `[错误] 无权续跑子 Agent“${agentId}”：当前会话不是该子 Agent 的创建者。`, toolsUsed: [], iterations: 0 }
  }
  if (runningAgentIds.has(agentId)) {
    return { success: false, content: `[错误] 子 Agent“${agentId}”正在执行中，请等待本轮完成后再继续。`, toolsUsed: [], iterations: 0 }
  }

  const effectiveExecutionMode = intersectExecutionMode(inst.executionMode, callerContext?.executionMode)
  const effectiveReadOnly = inst.toolContext?.readOnly === true || callerContext?.readOnly === true
  const effectiveSandboxMode = effectiveReadOnly
    ? 'read-only' as const
    : resolveEffectiveSandbox(effectiveExecutionMode)
  const effectiveParentSpanId = callerContext?.parentSpanId ?? inst.parentSpanId
  const effectiveToolContext: ToolContext | undefined = inst.toolContext
    ? {
        ...inst.toolContext,
        signal: signal ?? inst.toolContext.signal,
        parentSpanId: effectiveParentSpanId,
        executionMode: effectiveExecutionMode,
        sandboxMode: effectiveSandboxMode,
        readOnly: effectiveReadOnly,
      }
    : undefined

  runningAgentIds.add(agentId)
  const prevLen = inst.messages.length
  // 追加用户新消息到已有历史（失败或非正常结束时回滚，避免留下悬空 user 消息）
  inst.messages.push({ id: `cont-user-${Date.now()}`, role: 'user', content: message, timestamp: Date.now() })

  const subSpan = startSpan('subagent_continue', 'subagent', 'subagent', effectiveParentSpanId, {
    agentId,
    roleHash: hashForLog(inst.role),
    roleLength: inst.role.length,
    messageHash: hashForLog(message),
    messageLength: message.length,
  })

  let content = ''
  const toolsUsed: string[] = []
  let iterations = 0
  let hadError = false
  let lastErrorMessage = ''
  let terminalReason: string | undefined

  try {
    const stream = agentLoop(
      {
        config: inst.llmConfig,
        systemPrompt: compileSubagentSystem(inst.role, effectiveToolContext?.sessionKind),
        messages: inst.messages,
        tools: inst.childRegistry.getAll(),
        maxIterations: inst.maxIterations,
        signal,
        executionMode: effectiveExecutionMode,
        toolContext: effectiveToolContext,
        interactionSpanId: subSpan.id,
      },
      inst.childRegistry,
    )

    for await (const ev of stream) {
      if (ev.type === 'text') content += ev.content
      if (ev.type === 'tool_start') { toolsUsed.push(ev.name); iterations++ }
      if (ev.type === 'error') {
        hadError = true
        lastErrorMessage = ev.message
        log.warn('Sub-agent continue error', { agentId, errorType: 'agent_event', errorLength: ev.message.length })
        if (!content) content = `SubAgent error: ${ev.message}`
      }
      if (ev.type === 'done') {
        terminalReason = ev.reason
      }
    }

    const failed = hadError || (terminalReason !== undefined && terminalReason !== 'completed')
    if (failed) {
      const reason = terminalReason && terminalReason !== 'completed' ? terminalReason : 'error'
      inst.messages.length = prevLen
      subSpan.setAttributes({ iterations, toolsUsed: toolsUsed.join(','), contentLength: content.length, terminalReason: reason })
      subSpan.end('error', reason)
      log.warn('Sub-agent continue ended unsuccessfully', { agentId, reason, iterations })
      return {
        success: false,
        content: content || lastErrorMessage || `子 Agent 未正常完成（${reason}）`,
        toolsUsed,
        iterations,
      }
    }

    // 记录本轮 assistant 回复，保留完整历史供再次 continue
    inst.messages.push({ id: `cont-assistant-${Date.now()}`, role: 'assistant', content, timestamp: Date.now() })

    subSpan.setAttributes({ iterations, toolsUsed: toolsUsed.join(','), contentLength: content.length })
    subSpan.end('ok')

    log.info('Sub-agent continued', { agentId, iterations, contentLength: content.length })
    return { success: true, content, toolsUsed, iterations }
  } catch (err) {
    inst.messages.length = prevLen
    const errMsg = err instanceof Error ? err.message : String(err)
    log.error('Sub-agent continue failed', {
      agentId,
      errorType: err instanceof Error ? err.name : 'unknown',
      errorLength: errMsg.length,
    })
    subSpan.end('error', err instanceof Error ? err.name : 'unknown')
    return { success: false, content: '子 Agent 继续执行失败，请检查配置或稍后重试。', toolsUsed, iterations }
  } finally {
    runningAgentIds.delete(agentId)
  }
}

/** 会话结束时清理该会话的所有子 Agent 实例 */
export function clearSessionSubAgents(sessionId: string): void {
  let cleared = 0
  for (const [id, inst] of instances) {
    if (inst.sessionId === sessionId) {
      instances.delete(id)
      cleared++
    }
  }
  if (cleared > 0) log.info('Session sub-agents cleared', { sessionId, cleared })
}

/** 测试辅助：清空所有实例 */
export function clearAllSubAgents(): void {
  instances.clear()
}

/** 当前存活实例数（调试/测试用） */
export function getSubAgentCount(): number {
  return instances.size
}
