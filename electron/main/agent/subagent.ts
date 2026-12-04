/**
 * Sub-Agent 系统 — 支持父 Agent 委派任务给专职子 Agent。
 *
 * Alice 方法论 Ch.6 三种模式中的第一种：Subagent 工具模式。
 * - 子 Agent 作为 tool_call 执行，结果作为 tool_result 返回
 * - 独立上下文（不污染父 Agent 的消息历史）
 * - 受限工具集（只给子 Agent 需要的工具）
 * - 只读子 Agent 可并发（isConcurrencySafe=true）
 *
 * 权限：只降不升。子 Agent 的工具集是父 Agent 工具集的子集。
 */

import { buildSubAgentPrompt } from '../prompts/agent-behaviors'
import { randomUUID } from 'node:crypto'
import { agentLoop } from './loop'
import { summonWorkerSystemAddon } from '../companion/cast/summon-delegation'
import { ToolRegistry } from '../tools/registry'
import { createLogger, hashForLog } from '../utils/logger'
import { startSpan } from '../utils/tracer'
import { llmDebugStore } from '../storage/llm-debug-store'
import { compileSubagentSystem } from '../prompts/registered-request'
import { registerSubAgent } from './subagent-registry'
import { resolveEffectiveSandbox } from '../sandbox/effective-sandbox'
import { AGENT_ROLES, getSubAgentRoleAsset } from './subagent-asset-registry'
import type { AgentRole } from './subagent-asset-registry'
import { recordAssetUsage } from '../utils/asset-usage'
import type {
  ChatMessage,
  LLMConfig,
  ToolDefinition,
  AgentStreamEvent,
  ToolContext,
  ExecutionMode,
} from '../../../src/shared/types'

const log = createLogger('SubAgent')

import type { SubAgentConfig, SubAgentResult } from '../tools/subagent-executor'
export type { SubAgentConfig, SubAgentResult } from '../tools/subagent-executor'

/**
 * 预设角色（Alice Ch.6 Agent 角色系统）。
 * 匹配到预设时，用其默认工具集和只读性；显式 allowedTools/readOnly 仍可覆盖。
 * 不匹配预设的 role 按自由字符串处理（向后兼容）。
 */
export { AGENT_ROLES }
export type { AgentRole }


/** 模式严格程度序（数字越大越严）——用于权限只降不升比较 */
const MODE_STRICTNESS: Record<ExecutionMode, number> = {
  'full-access': -1,
  'auto': 0,
  'confirm-all': 1,
  'plan-first': 2,
}

/**
 * 子 Agent 权限只降不升：取父模式和 'auto' 中更严的那个，但不超过父模式。
 * 即子 Agent 默认想用 auto（省确认），但若父级更严（confirm-all/plan-first），
 * 子 Agent 必须继承父级的严格度，不能逃逸到更宽松。
 * 纯函数，便于测试。
 */
export function resolveChildExecutionMode(parentMode: ExecutionMode | undefined): ExecutionMode {
  if (!parentMode) return 'auto'
  // 子 Agent 期望 auto，但不能比父级更宽松 → 取更严的
  return MODE_STRICTNESS['auto'] >= MODE_STRICTNESS[parentMode] ? 'auto' : parentMode
}

/** 取两个执行模式中更严格的一方（用于子 Agent 续跑时与父级当前模式求交集，只降不升） */
export function resolveStricterExecutionMode(
  a: ExecutionMode,
  b: ExecutionMode | undefined,
): ExecutionMode {
  if (!b) return a
  return MODE_STRICTNESS[a] >= MODE_STRICTNESS[b] ? a : b
}

/**
 * 构建子 Agent system prompt。
 * sessionKind=summon 时追加 M26 任务工边界（不是卡司人设）。
 */
export function buildSubAgentSystemPrompt(
  role: string,
  opts?: { sessionKind?: string },
): string {
  const preset = AGENT_ROLES[role]
  // 预设角色用其专业化描述；自由字符串直接作为角色描述
  const roleDesc = preset ? preset.systemPromptAddon : role
  const summonAddon = summonWorkerSystemAddon(opts?.sessionKind)
  const boundary = summonAddon ? `\n\n${summonAddon}` : ''
  return buildSubAgentPrompt(roleDesc, boundary)
}

/**
 * 执行子 Agent — 独立上下文 + 受限工具集。
 * 跑完后把状态注册进 subagent-registry，返回 agentId 供 continue_task 续跑。
 */
export async function runSubAgent(
  config: SubAgentConfig,
  llmConfig: LLMConfig,
  parentRegistry: ToolRegistry,
  signal?: AbortSignal,
): Promise<SubAgentResult> {
  const startTime = Date.now()
  const maxIterations = config.maxIterations ?? 10

  const childRegistry = buildChildRegistry(parentRegistry, config)
  const effectiveReadOnly = config.readOnly ?? AGENT_ROLES[config.role]?.defaultReadOnly ?? false
  // G4 权限只降不升：子 Agent 执行模式不能比父级宽松
  const executionMode = resolveChildExecutionMode(config.parentExecutionMode)
  const effectiveSandboxMode = effectiveReadOnly ? 'read-only' as const : resolveEffectiveSandbox(executionMode)

  const debugSessionId = config.toolContext?.sessionId
    ? `subagent-${randomUUID()}`
    : undefined
  const childToolContext: ToolContext | undefined = config.toolContext
    ? {
        ...config.toolContext,
        sessionId: debugSessionId ?? config.toolContext.sessionId,
        executionMode,
        sandboxMode: effectiveSandboxMode,
        readOnly: effectiveReadOnly,
        skillState: {},
        skillActivations: [],
      }
    : undefined

  const systemPrompt = compileSubagentSystem(config.role, config.toolContext?.sessionKind)
  const messages: ChatMessage[] = [
    { id: 'sub-user', role: 'user', content: config.task, timestamp: Date.now() },
  ]

  log.info('SubAgent started', {
    roleHash: hashForLog(config.role),
    roleLength: config.role.length,
    taskHash: hashForLog(config.task),
    taskLength: config.task.length,
    toolCount: childRegistry.getAll().length,
    readOnly: config.readOnly ?? false,
    executionMode,
  })

  const subSpan = startSpan(
    'subagent',
    'subagent',
    'subagent',
    config.parentSpanId,  // G1 修复：使用父 span ID，让子 Agent 挂到调用链树
    {
      roleHash: hashForLog(config.role),
      roleLength: config.role.length,
      taskHash: hashForLog(config.task),
      taskLength: config.task.length,
      toolCount: childRegistry.getAll().length,
    }
  )
  if (getSubAgentRoleAsset(config.role)) {
    void recordAssetUsage({
      assetKey: `subagent-role:${config.role}`,
      relation: 'used',
      usageKind: 'subagent-role',
      spanId: subSpan.id,
      parentSpanId: config.parentSpanId,
      sessionId: config.toolContext?.sessionId,
      interactionSpanId: subSpan.id,
      status: 'running',
      metadata: {
        role: config.role,
        defaultReadOnly: AGENT_ROLES[config.role].defaultReadOnly,
        toolCount: childRegistry.getAll().length,
      },
    })
  }

  if (debugSessionId) {
    void llmDebugStore.registerSubagentSession(
      debugSessionId,
      config.toolContext?.sessionId,
      config.role,
      subSpan.id,
    )
  }

  let content = ''
  const toolsUsed: string[] = []
  let iterations = 0
  let hadError = false
  let lastErrorMessage = ''
  let terminalReason: string | undefined

  try {
    const stream = agentLoop(
      {
        config: llmConfig,
        messages,
        tools: childRegistry.getAll(),
        systemPrompt,
        maxIterations,
        signal,
        executionMode,           // G4：只降不升后的模式
        toolContext: childToolContext,  // G5：子 Agent 工具拿到 workdir/sessionId/signal
        interactionSpanId: subSpan.id,
      },
      childRegistry,
    )

    for await (const ev of stream) {
      if (ev.type === 'text') {
        content += ev.content
      }
      if (ev.type === 'tool_start') {
        toolsUsed.push(ev.name)
        iterations++
      }
      if (ev.type === 'error') {
        hadError = true
        lastErrorMessage = ev.message
        log.warn('SubAgent error', { errorType: 'agent_event', errorLength: ev.message.length })
        if (!content) content = `SubAgent error: ${ev.message}`
      }
      if (ev.type === 'done') {
        terminalReason = ev.reason
      }
    }

    // 背景：agentLoop 遇到 LLM 错误、中止或超限时会 yield error / done(reason !== 'completed') 后正常结束流而非抛异常。
    // 设计意图：只有无 error 事件且终态为 completed（或未显式报告非完成态）时才判定成功并注册续跑实例。
    // 关键约束：失败/中止的 SubAgent 不得写入 subAgentRegistry，避免 continue_task 续跑残缺状态。
    const failed = hadError || (terminalReason !== undefined && terminalReason !== 'completed')
    if (failed) {
      const reason = terminalReason && terminalReason !== 'completed' ? terminalReason : 'error'
      log.warn('SubAgent ended unsuccessfully', {
        reason,
        hadError,
        duration: Date.now() - startTime,
        contentLength: content.length,
        toolsUsed,
        iterations,
      })
      subSpan.setAttributes({ iterations, toolsUsed: toolsUsed.join(','), contentLength: content.length, terminalReason: reason })
      if (getSubAgentRoleAsset(config.role)) {
        void recordAssetUsage({
          assetKey: `subagent-role:${config.role}`,
          relation: 'used', usageKind: 'subagent-role', spanId: subSpan.id,
          parentSpanId: config.parentSpanId, sessionId: config.toolContext?.sessionId,
          interactionSpanId: subSpan.id, status: 'error',
          metadata: { role: config.role, iterations, toolsUsed, reason },
        })
      }
      subSpan.end('error', reason)
      return {
        success: false,
        content: content || lastErrorMessage || `子 Agent 未正常完成（${reason}）`,
        toolsUsed,
        iterations,
        agentId: '',
      }
    }

    // 记录本轮产出的 assistant 回复到 messages（供 continue 时保留完整历史）
    messages.push({ id: `sub-assistant-${Date.now()}`, role: 'assistant', content, timestamp: Date.now() })

    // 注册实例，返回 agentId 供 continue_task 续跑
    const agentId = registerSubAgent({
      sessionId: config.toolContext?.sessionId ?? '',
      role: config.role,
      messages,
      childRegistry,
      llmConfig,
      executionMode,
      maxIterations,
      parentSpanId: config.parentSpanId,
      debugSessionId,
      toolContext: childToolContext,
    })

    log.info('SubAgent completed', {
      agentId,
      duration: Date.now() - startTime,
      contentLength: content.length,
      toolsUsed,
      iterations,
    })

    subSpan.setAttributes({ agentId, iterations, toolsUsed: toolsUsed.join(','), contentLength: content.length })
    if (getSubAgentRoleAsset(config.role)) {
      void recordAssetUsage({
        assetKey: `subagent-role:${config.role}`,
        relation: 'used', usageKind: 'subagent-role', spanId: subSpan.id,
        parentSpanId: config.parentSpanId, sessionId: config.toolContext?.sessionId,
        interactionSpanId: subSpan.id, status: 'success',
        metadata: { role: config.role, iterations, toolsUsed },
      })
    }
    subSpan.end('ok')

    return { success: true, content, toolsUsed, iterations, agentId }
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err)
    log.error('SubAgent failed', {
      errorType: err instanceof Error ? err.name : 'unknown',
      errorLength: errMsg.length,
    })
    if (getSubAgentRoleAsset(config.role)) {
      void recordAssetUsage({
        assetKey: `subagent-role:${config.role}`,
        relation: 'used', usageKind: 'subagent-role', spanId: subSpan.id,
        parentSpanId: config.parentSpanId, sessionId: config.toolContext?.sessionId,
        interactionSpanId: subSpan.id, status: 'error',
        metadata: { role: config.role, iterations, toolsUsed },
      })
    }
    subSpan.end('error', err instanceof Error ? err.name : 'unknown')
    return { success: false, content: '子 Agent 执行失败，请检查配置或稍后重试。', toolsUsed, iterations, agentId: '' }
  }
}

/** 子 Agent 不允许使用的工具 — 防止递归和越权 */
const SUBAGENT_TOOL_BLACKLIST = new Set([
  'delegate_task',  // 防止无限递归
  'continue_task',  // 子 Agent 不能 continue 别的子 Agent（防递归）
  'remember',       // 不应修改主 Agent 记忆
  'forget',         // 不应删除主 Agent 记忆
  'task_plan',      // 不应操作主 Agent 的任务计划
])

/**
 * 为子 Agent 构建受限的工具注册表。
 * 工具集来源优先级：显式 allowedTools > 角色预设默认 > 父 Agent 只读工具。
 * 只读性：显式 readOnly > 角色预设 defaultReadOnly。
 * 导出供 continue_task 复用（continue 时用同样的工具集）。
 */
export function buildChildRegistry(parentRegistry: ToolRegistry, config: SubAgentConfig): ToolRegistry {
  const childRegistry = new ToolRegistry()
  const parentTools = parentRegistry.getAll()
  const preset = AGENT_ROLES[config.role]

  // 工具集：显式 allowedTools > 角色预设 > 父只读工具
  const allowedNames = config.allowedTools ?? preset?.defaultAllowedTools
  let allowedTools: ToolDefinition[]
  if (allowedNames) {
    const allowedSet = new Set(allowedNames)
    allowedTools = parentTools.filter(t => allowedSet.has(t.name))
  } else {
    allowedTools = parentTools.filter(t => t.metadata.isReadOnly)
  }

  // 只读性：显式 readOnly 优先，否则用角色预设 defaultReadOnly
  const effectiveReadOnly = config.readOnly ?? preset?.defaultReadOnly ?? false
  if (effectiveReadOnly) {
    // 背景：非破坏性（!isDestructive）不等于只读，记忆/状态写入等非破坏性工具仍会产生副作用。
    // 设计意图：只读子 Agent 必须使用显式 isReadOnly === true 白名单语义，并与 Loop 执行期动态复验配合。
    // 关键约束：禁止退回 !isDestructive 过滤。
    allowedTools = allowedTools.filter(t => t.metadata.isReadOnly === true)
  }

  allowedTools = allowedTools.filter(t => !SUBAGENT_TOOL_BLACKLIST.has(t.name))

  for (const tool of allowedTools) {
    childRegistry.register(tool)
  }

  log.debug('Child registry built', {
    role: config.role,
    matchedPreset: !!preset,
    parentToolCount: parentTools.length,
    childToolCount: allowedTools.length,
    effectiveReadOnly,
  })

  return childRegistry
}
