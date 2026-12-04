import { generateSmartTitle } from './session-title-service'
import { completedTurnCheckpoint, conversationIndexId, resolveCompletedTurn } from './session-turn-recovery'
/**
 * Agent Runtime — 统一管理会话生命周期和后台任务。
 *
 * 职责：
 * - 维护 per-session 并发锁（AbortController）
 * - 编排 Agent Loop 执行（构建 prompt → 运行循环 → 消费事件）
 * - 管理后台 fire-and-forget 任务队列（画像提取、向量索引、智能标题）
 * - 提供统一的 start/abort 接口给 IPC 层
 *
 * Alice 方法论 Ch.2：Runtime 是编排层，持有 LLM/MCP/存储，chat() 统一入口。
 */

import { BrowserWindow, Notification } from 'electron'
import { randomUUID } from 'node:crypto'
import { hasLLMAuthentication } from '../../../src/shared/llm-connection-test'
import { agentLoop } from './loop'
import { characterDefinitionFromRolePack } from '../prompts/compiler'
import { buildSummonContextPrompt, buildActiveSkillPrompt } from '../prompts/runtime-context'
import { compileMainSystem, rehydratePersistedContextMessage } from '../prompts/registered-request'
import { loadConversationAssemblyInput, createConversationApplicationContext, attachConversationPromptContext, buildConversationContextEvidence, resolveConversationRelationshipHints, commitConversationCompletion, settleConversationCompletion, assertConversationSessionRole, resolveConversationCastPresence, formatConversationSummonScene, getConversationDelegationHint, registerConversationStreamingProbe } from './conversation-application-service'
import { getAgentHostContext, getHostConversationPolicy, loadHostConversationManifest, registerAgentHostTools, resolveAgentHostModel } from '../agent-host/host'
import { AgentHostScopedToolCatalog } from '../agent-host/scoped-catalog'
import type { AgentHostModelPolicy } from '../../../src/shared/agent-host'
import {
  formatExpertiseLevelForPrompt,
  resolveExpertiseLevel,
} from './expertise-level'
import { maybeExtractProfile } from './profile-extractor'
import { compressContext, estimateTokens, withQuerySource } from './context-manager'
import { checkBudget, recordDailyUsage } from './token-budget'
import { ToolRegistry } from '../tools/registry'
import * as store from '../storage/session-store'
import * as settings from '../storage/settings-store'
import * as memory from '../storage/memory-store'
import { markInterruptedAgentTurns, startAgentTurn, updateAgentTurn } from '../storage/agent-turn-ledger'
import {
  searchVectorStore,
  addToVectorStore,
  extractMemoryCitations,
  formatRecallForInjection,
} from '../memory/vector-store'
import type { MemoryCitation } from '../../../src/shared/types'
import { recordAssetUsage } from '../utils/asset-usage'
import { MEMORY_STRATEGY_ASSET_KEYS } from '../memory/asset-keys'
import { buildSkillSummaryForPrompt, getActiveSkill, getActiveSkillTrace, clearActiveSkill } from '../skills/registry'
import { clearSessionSubAgents, continueSubAgent } from './subagent-registry'
import { runSubAgent } from './subagent'
import { configureSubAgentExecutor } from '../tools/subagent-executor'
import { detectReplyStance, formatReplyStanceForPrompt } from './reply-stance'
import { formatToneControlForPrompt, resolveToneControl } from './tone-control'
import { getWorkspaceRoot } from '../workspace/workspace-root'
import { createLogger, hashForLog } from '../utils/logger'
import {
  DEFAULT_TRACE_USER_ID,
  runWithTraceContext,
  runWithTraceContextAsyncGen,
  updateTraceContext,
} from '../utils/trace-context'
import { startSpan } from '../utils/tracer'
import { AgentErrorCode, toAgentError } from '../errs'
import type { ChatMessage, CompactSessionResult, LLMConfig, ExecutionMode, AgentStreamEvent, ToolContext, WorkspaceChatContext, TerminalReason } from '../../../src/shared/types'
import { taskQueue } from '../services/task-queue'
import type { HeadlessExecutionContext } from '../scheduler'

const log = createLogger('Runtime')

/**
 * 决定 Runtime finally 是否需要补发 done。
 *
 * 背景：Agent Loop 本身已经会发出带 TerminalReason 的 done；Runtime 只应在
 * Loop 异常中断且尚未发出终态时补发一次，不能把 aborted / max_turns 改写成 completed。
 * 设计意图：把终态去重规则提取成纯函数，避免清理逻辑再次引入重复 done。
 * 关键约束：已有 done 永不重复发送；未收到终态的异常路径默认归为 model_error。
 */
export function resolveRuntimeDone(
  doneEmitted: boolean,
  terminalReason?: TerminalReason,
): { emit: boolean; reason: TerminalReason } {
  return {
    emit: !doneEmitted,
    reason: terminalReason ?? 'model_error',
  }
}

class AgentRuntime {
  private activeControllers = new Map<string, AbortController>()
  /** 运行期权限降级只属于当前会话，不改写全局默认设置。 */
  private sessionExecutionModes = new Map<string, ExecutionMode>()

  constructor() {
    // 供 Companion Orchestrator 门控换角，避免 companion import agent
    registerConversationStreamingProbe(() => this.activeControllers.size > 0)
    void markInterruptedAgentTurns().catch((error) => {
      log.warn('Failed to mark interrupted agent turns during startup', {
        error: error instanceof Error ? error.message : String(error),
      })
    })
  }

  /** 检查某会话是否正在执行 */
  isSessionActive(sessionId: string): boolean {
    return this.activeControllers.has(sessionId)
  }

  /** 是否存在任意进行中的流式会话 */
  hasAnyActiveSession(): boolean {
    return this.activeControllers.size > 0
  }

  /** 中断指定会话或全部会话 */
  abort(sessionId?: string): void {
    if (sessionId) {
      const ctrl = this.activeControllers.get(sessionId)
      if (ctrl) {
        log.info('Session aborted', { sessionId })
        ctrl.abort()
      }
    } else {
      log.info('All sessions aborted', { count: this.activeControllers.size })
      for (const ctrl of this.activeControllers.values()) ctrl.abort()
    }
  }

  /** 附图理解与普通对话均使用主用途；image 用途只供独立生图工具使用。 */
  async getLLMConfig(policy: AgentHostModelPolicy = 'main'): Promise<LLMConfig> {
    return resolveAgentHostModel(policy)
  }

  /** 获取辅助任务 LLM 配置（唯一入口：loadAuxLLMConfig，含 thinking 策略） */
  async getAuxLLMConfig(): Promise<LLMConfig> {
    const { loadAuxLLMConfig } = await import('../llm/aux-config')
    return loadAuxLLMConfig()
  }

  /**
   * 主入口 — 启动会话的 Agent 循环。
   * 返回 AsyncGenerator 让 IPC 层消费事件并转发到渲染进程。
   */
  /**
   * 会话中心化入口：只接收本轮用户消息，历史从 session-store 加载。
   * UI 不再作为会话真相源（M13/架构：会话 Runtime 中心化）。
   */
  async *chat(
    sessionId: string,
    userMessage: ChatMessage,
    toolRegistry: ToolRegistry,
    confirmTool?: (name: string, args: Record<string, unknown>) => Promise<boolean>,
    workspaceContext?: WorkspaceChatContext,
    headless?: { universeId?: string; workspaceRoot?: string; allowWorkspaceWrites?: boolean },
  ): AsyncGenerator<AgentStreamEvent & { sessionId: string }> {
    if (this.activeControllers.has(sessionId)) {
      yield { type: 'error', message: '该会话正在处理中，请等待完成或先中断', code: AgentErrorCode.SESSION_BUSY, sessionId }
      yield { type: 'done', reason: 'model_error', sessionId }
      return
    }
    // 初始化和收尾也会访问会话存储，因此在首次 await 前占位，并只在生成器退出后释放。
    // 取消不能提前释放，否则新请求和删除会与尚未完成的旧请求交错。
    const abortController = new AbortController()
    this.activeControllers.set(sessionId, abortController)
    try {
      // 受控外部评测在显式提供隔离 workspaceRoot 且允许写入时，需启用完整工作区工具策略，
      // 但定时任务等常规 headless 仍保持 unattended-readonly。
      const hostPolicy = getHostConversationPolicy(Boolean(headless && !headless.allowWorkspaceWrites))
      const llmConfig = await this.getLLMConfig(hostPolicy.modelPolicyKey)
      if (abortController.signal.aborted) {
        yield { type: 'done', reason: 'aborted', sessionId }
        return
      }

      if (!hasLLMAuthentication(llmConfig)) {
        log.error('No authenticated model route configured')
        yield { type: 'error', message: '请先在设置中添加可用连接，并为主对话安排模型。', code: AgentErrorCode.CONFIG_MISSING_API_KEY, sessionId }
        yield { type: 'done', reason: 'model_error', sessionId }
        return
      }

      const budgetCheck = await checkBudget(sessionId)
      if (abortController.signal.aborted) {
        yield { type: 'done', reason: 'aborted', sessionId }
        return
      }
      if (!budgetCheck.allowed) {
        log.warn('Budget exceeded', { sessionId, reason: budgetCheck.reason })
        yield { type: 'error', message: budgetCheck.reason!, code: AgentErrorCode.BUDGET_EXCEEDED, sessionId }
        yield { type: 'done', reason: 'model_error', sessionId }
        return
      }

      // M14：整段对话在 TraceContext 内，子 span / Observer 自动带 sessionId·userId
      yield* runWithTraceContextAsyncGen(
        { sessionId, userId: DEFAULT_TRACE_USER_ID },
        () => this.chatTracked(sessionId, userMessage, toolRegistry, abortController, llmConfig, hostPolicy, confirmTool, workspaceContext, headless),
      )
    } finally {
      this.activeControllers.delete(sessionId)
    }
  }

  /** chat 主体（须在 TraceContext 内调用） */
  private async *chatTracked(
    sessionId: string,
    userMessage: ChatMessage,
    toolRegistry: ToolRegistry,
    abortController: AbortController,
    llmConfig: LLMConfig,
    hostPolicy: ReturnType<typeof getHostConversationPolicy>,
    confirmTool?: (name: string, args: Record<string, unknown>) => Promise<boolean>,
    workspaceContext?: WorkspaceChatContext,
    headless?: { universeId?: string; workspaceRoot?: string; allowWorkspaceWrites?: boolean },
  ): AsyncGenerator<AgentStreamEvent & { sessionId: string }> {
    const skillState = {}

    // 先落盘用户消息，再从 DB 组装完整历史（避免 UI 本地数组与库不一致）
    if (userMessage.role === 'user') {
      await store.saveMessage(sessionId, userMessage)
    }
    const session = await store.getSession(sessionId)
    const messages = (session?.messages ?? [userMessage]).map(rehydratePersistedContextMessage)
    const lastUserMsg = userMessage.role === 'user'
      ? userMessage
      : messages.filter(m => m.role === 'user').at(-1)
    await store.autoTitle(sessionId)

    let assistantContent = ''
    let assistantSaved = false
    let terminalReason: TerminalReason | undefined
    let doneEmitted = false
    let errorSpan: ReturnType<typeof startSpan> | undefined
    let pendingFeedbackId: string | undefined
    const turnId = randomUUID()
    let turnStarted = false

    try {
      // ── 构建上下文 ──
      const customPrompt = await settings.getSetting('systemPrompt')
      const executionMode = (hostPolicy.permissionPolicyKey === 'unattended-readonly'
        ? 'confirm-all'
        : headless?.allowWorkspaceWrites
          ? 'auto'
          : (this.sessionExecutionModes.get(sessionId) ?? (await settings.getSetting('executionMode') || 'auto'))) as ExecutionMode
      const expertiseOverride = await settings.getSetting('userExpertiseLevel')
      // 会话绑定 role_id 优先；与 active 不一致时仍按会话组装（禁止中途换角偷换人设）
      const sessionMeta = await store.getSession(sessionId)
      try {
        await startAgentTurn({
          turnId,
          sessionId,
          model: llmConfig.model,
          requestFingerprint: `${sessionId}:${userMessage.id}:${messages.length}:${llmConfig.model}`,
        })
        turnStarted = true
      } catch (error) {
        // 运行时账本是恢复增强层，不能让诊断表暂不可用阻断本轮对话。
        log.warn('Agent turn ledger unavailable; continuing without checkpoint', {
          sessionId,
          error: error instanceof Error ? error.message : String(error),
        })
      }
      const { assembleRoleId, activeRoleId, mismatch } = await assertConversationSessionRole(sessionMeta?.roleId)
      const agentManifest = loadHostConversationManifest(assembleRoleId, hostPolicy)
      const isSummon = sessionMeta?.sessionKind === 'summon'
      const isWorkspace = sessionMeta?.sessionKind === 'workspace'
      if (mismatch) {
        log.warn('Session role differs from activeRoleId; assembling with session binding', {
          sessionId,
          sessionRoleId: assembleRoleId,
          activeRoleId,
        })
      }
      // feedback 按会话主角分桶注入（M22-G2）
      const userProfile = isWorkspace ? null : await memory.buildUserProfile(assembleRoleId)
      const domainInput = await loadConversationAssemblyInput(assembleRoleId, headless?.universeId)
      const {
        pack,
        mutableBody,
        catchupSummary,
        worldSlice,
        recentMomentsSlice,
        bookshelfSlice,
        lifeAssetsSlice,
        conversationImpulse,
        pendingResonanceFeedbackId,
        rosterLines,
        relationshipSummary,
        emotionSummary,
      } = domainInput
      pendingFeedbackId = pendingResonanceFeedbackId
      const character = characterDefinitionFromRolePack(pack, mutableBody)

      const chatSpan = startSpan('chat', 'main', 'interaction', undefined, { sessionId, roleId: character.id, model: llmConfig.model })
      errorSpan = chatSpan
      const applicationContext = createConversationApplicationContext({
        agentId: character.id,
        sessionId,
        sessionKind: sessionMeta?.sessionKind || 'main',
        traceId: chatSpan.id,
        permissionPolicyKey: agentManifest.permissionPolicyKey,
        executionMode,
        domain: domainInput,
      })
      // 供后台 task linked span 追溯（非父子，不拉长主对话耗时）
      updateTraceContext({ interactionSpanId: chatSpan.id, roleId: character.id })

      log.info('Chat started', {
        sessionId,
        messageCount: messages.length,
        model: llmConfig.model,
        roleId: character.id,
        activeRoleId,
        roleMismatch: mismatch,
        sessionKind: sessionMeta?.sessionKind || 'main',
      })

      const { text: vectorContext, citations: memoryCitations } = (isWorkspace || isSummon)
        ? { text: undefined, citations: [] }
        : await this.safeVectorSearch(lastUserMsg?.content, llmConfig, assembleRoleId)
      if (!isWorkspace && !isSummon && memoryCitations.length > 0) {
        yield { type: 'memory_citations', items: memoryCitations, sessionId }
      }

      let skillSummary: string | undefined
      let activeSkillBody: string | undefined
      let activeSkillTrace = getActiveSkillTrace(skillState)
      try {
        skillSummary = buildSkillSummaryForPrompt(agentManifest.skillKeys) || undefined
        const active = getActiveSkill(skillState)
        if (active) {
          activeSkillBody = buildActiveSkillPrompt(active.meta.name, active.body)
          activeSkillTrace = getActiveSkillTrace(skillState)
        }
      } catch { /* skill system not ready */ }

      let summonNote: string | undefined
      if (isSummon) {
        let presenceLine = ''
        try {
          const presence = await resolveConversationCastPresence(assembleRoleId)
          if (presence) {
            presenceLine = presence
          }
        } catch { /* ignore */ }
        // M26-G3：互动/执行场景组（NPC 有专文；主角走派生默认）
        let sceneBlock = ''
        try {
          sceneBlock = formatConversationSummonScene(assembleRoleId)
        } catch { /* ignore */ }
        summonNote = buildSummonContextPrompt(presenceLine, getConversationDelegationHint(), sceneBlock)
      }
      const sessionInfoParts = [summonNote].filter(Boolean)
      if (isWorkspace) {
        const parent = workspaceContext?.parentSessionId
          ? await store.getSession(workspaceContext.parentSessionId)
          : null
        const recent = parent?.messages
          .filter((message) => message.role === 'user' || message.role === 'assistant')
          .slice(-6) ?? []
        const transcript = recent
          .map((message) => `${message.role === 'user' ? '用户' : '伙伴'}：${message.content.slice(0, 1_000)}`)
          .join('\n')
        const project = workspaceContext?.projectPath?.trim()
        try {
          const hostContext = await getAgentHostContext(agentManifest, {
            roleId: assembleRoleId,
            sessionId,
            traceId: chatSpan.id,
            runId: chatSpan.id,
            signal: abortController.signal,
            domainKeys: ['workspace'],
            workspaceRoot: project,
            workspaceTranscript: transcript,
            workspaceFocus: workspaceContext?.focus,
          })
          if (hostContext.length > 0) sessionInfoParts.push(...hostContext)
        } catch (error) {
          log.warn('Workspace Agent Host context provider failed', { sessionId, errorType: error instanceof Error ? error.name : 'unknown' })
        }
      } else if (!isSummon) {
        try {
          const hostContext = await getAgentHostContext(agentManifest, {
            roleId: assembleRoleId,
            sessionId,
            traceId: chatSpan.id,
            runId: chatSpan.id,
            signal: abortController.signal,
            domainKeys: worldSlice ? agentManifest.domainKeys.filter(key => key !== 'companion') : agentManifest.domainKeys,
          })
          if (hostContext.length > 0) sessionInfoParts.push(`Agent Host 动态上下文：\n${hostContext.join('\n')}`)
        } catch (error) {
          log.warn('Agent Host context provider failed', { roleId: assembleRoleId, errorType: error instanceof Error ? error.name : 'unknown' })
        }
      }

      // M27-G1/G3：立场 + 语气收放（不拦 Loop）
      const userText = lastUserMsg?.content ?? ''
      const recentAssistantTurns = messages
        .filter((m) => m.role === 'assistant' && Boolean(m.content?.trim()))
        .slice(-4)
        .map((m) => m.content || '')
      const stance = detectReplyStance(userText, { executionMode })
      const replyStanceHint = formatReplyStanceForPrompt(stance) || undefined
      const tone = resolveToneControl({
        stance: stance.primary,
        executionMode,
        sessionKind: isSummon ? 'summon' : 'main',
        userText,
        recentAssistantTurns,
      })
      const toneControlHint = formatToneControlForPrompt(tone)
      // M28-G1：关系阶段（召唤强制陌生客人）
      let relationshipStageHint: string | undefined
      let milestoneHint: string | undefined
      let expertiseHint: string | undefined
      try {
        const relationshipHints = await resolveConversationRelationshipHints({
          roleId: assembleRoleId,
          sessionKind: isSummon ? 'summon' : 'main',
          roleDisplayName: character.name,
        })
        relationshipStageHint = relationshipHints.relationshipStageHint
        milestoneHint = relationshipHints.milestoneHint
        // M30-G3：专家度 → 解释粒度
        const profileText = userProfile
          ? [userProfile.identity, userProfile.workflow, userProfile.voice].filter(Boolean).join('\n')
          : ''
        const recentUserTexts = messages
          .filter((m) => m.role === 'user')
          .slice(-6)
          .map((m) => m.content || '')
        const expertise = resolveExpertiseLevel({
          override: expertiseOverride,
          profileText,
          recentUserTexts,
        })
        expertiseHint = formatExpertiseLevelForPrompt(expertise)
        log.debug('Reply stance / tone / relationship / expertise', {
          stance: stance.primary,
          tone: tone.register,
          aside: tone.asidePolicy,
          relationship: relationshipStageHint,
          expertise: expertise.level,
        })
      } catch (err) {
        log.warn('Relationship stage resolve failed', { err })
        log.debug('Reply stance / tone', {
          stance: stance.primary,
          tone: tone.register,
          aside: tone.asidePolicy,
        })
      }

      const promptContextEvidence = [
        ...(userProfile ? [{ key: 'memory.user-profile', source: 'memory.user-profile', scope: 'turn' as const, maxChars: 4000 }] : []),
        ...buildConversationContextEvidence({
          domain: applicationContext.domain,
          includeLifeContext: !isSummon,
          hasSessionContext: sessionInfoParts.length > 0,
          sessionContextSource: isWorkspace ? 'workspace.session-context' : 'agent-host.context-providers',
        }),
      ]
      const promptContext = attachConversationPromptContext(applicationContext, promptContextEvidence)
      const systemPrompt = compileMainSystem(pack, mutableBody, {
        platform: {
          toolNames: toolRegistry.getAll().map(t => t.name),
          goalMode: Boolean(workspaceContext?.goalMode),
          executionMode,
        },
        behavior: {
          customInstructions: customPrompt ?? undefined,
          replyStance: replyStanceHint,
          toneControl: toneControlHint,
          relationshipStage: relationshipStageHint,
          milestone: milestoneHint,
          expertise: expertiseHint,
          skillSummary,
          activeSkillBody,
        },
        situation: {
          userProfile: userProfile ?? undefined,
          memories: vectorContext,
          sessionInfo: sessionInfoParts.length ? sessionInfoParts.join('\n\n') : undefined,
          // 召唤不注入生活追赶 / 世界薄片 / 近 Moment（不启用对方生活世界）
          catchupSummary: isSummon ? undefined : catchupSummary,
          worldSlice: isSummon ? undefined : worldSlice,
          recentMomentsSlice: isSummon ? undefined : recentMomentsSlice,
          bookshelfSlice: isSummon ? undefined : bookshelfSlice,
          lifeAssetsSlice: isSummon ? undefined : lifeAssetsSlice,
          conversationImpulse: isSummon ? undefined : conversationImpulse,
          rosterLines,
          relationshipSummary,
          emotionSummary: isSummon ? undefined : emotionSummary,
          contextEvidence: promptContext.prompt.contextEvidence,
        },
        currentDate: new Date().toLocaleDateString('sv-SE'),
        suppressAside: tone.asidePolicy === 'discourage',
      }, isSummon ? 'summon' : isWorkspace ? 'workspace' : 'main')

      // ── 运行 Agent Loop ──
      // 背景：外部评测需要在独立目录运行工具，不能污染全局 getWorkspaceRoot()。
      // 设计意图：默认保持全局 getWorkspaceRoot() 绑定；仅当显式传入 headless.workspaceRoot 时切换到隔离目录。
      // 关键约束：workdir 与 workspaceRoot 必须保持同源，确保沙箱路径边界与相对路径解析一致。
      const isolatedWorkspaceRoot = headless?.workspaceRoot?.trim() || undefined
      const toolContext: ToolContext = {
        agentManifest,
        runId: chatSpan.id,
        workdir: getWorkspaceRoot() || process.cwd(),
        workspaceRoot: getWorkspaceRoot(),
        sessionId,
        signal: abortController.signal,
        parentSpanId: chatSpan.id,  // 调用链嵌套（子 Agent span 可挂到父 span）
        registry: toolRegistry,     // 工具注册表（delegate_task 需要）
        executionMode,              // 父执行模式（子 Agent 权限只降不升，G4）
        roleId: assembleRoleId,     // feedback 记忆分桶（M22-G2）
        sessionKind: sessionMeta?.sessionKind || 'main', // M26-G2：子 Agent 任务工边界；workspace 禁止长期记忆副作用
        skillActivations: activeSkillTrace ? [activeSkillTrace] : [],
        skillState,
        assetUsageReporter: (report) => {
          void recordAssetUsage({
            ...report,
            sessionId,
            interactionSpanId: chatSpan.id,
            parentSpanId: chatSpan.id,
          })
        },
      }
      if (isolatedWorkspaceRoot) {
        toolContext.workdir = isolatedWorkspaceRoot
        toolContext.workspaceRoot = isolatedWorkspaceRoot
      }

      const stream = agentLoop(
        {
          config: llmConfig,
          messages,
          tools: toolRegistry.getAll(),
          confirmTool,
          systemPrompt,
          signal: abortController.signal,
          maxIterations: workspaceContext?.goalMode ? 80 : undefined,
          executionMode,
          toolContext,
          interactionSpanId: chatSpan.id,  // 传入父 span ID，使 loop 内的子 span 形成调用链树
          turnId: turnStarted ? turnId : undefined,
          filterTools: (allTools) => {
            const active = getActiveSkill(skillState)
            return new AgentHostScopedToolCatalog(agentManifest)
              .filter(allTools, active?.meta.allowed_tools)
          },
        },
        toolRegistry,
      )

      // ── 消费事件流 ──
      for await (const ev of stream) {
        let completedReply: ChatMessage | undefined
        if (ev.type === 'execution_mode_changed') {
          // 安全降级只跨当前会话生效，不能把一次会话的拒绝扩散到其他窗口或人物。
          this.sessionExecutionModes.set(sessionId, ev.mode)
          log.warn('Execution mode scoped to session after runtime downgrade', {
            sessionId,
            mode: ev.mode,
            reason: ev.reason,
          })
        }
        if (ev.type === 'done') {
          terminalReason = ev.reason
          if (ev.reason === 'completed' && assistantContent && !assistantSaved) {
            const reply: ChatMessage = {
              id: `assistant-${randomUUID()}`,
              role: 'assistant',
              content: assistantContent,
              timestamp: Date.now(),
            }
            const saveReply = () => store.saveMessage(sessionId, reply)
            if (!isWorkspace && !isSummon && !headless) {
              await commitConversationCompletion({
                roleId: assembleRoleId,
                sessionId,
                assistantMessageId: reply.id,
                occurredAt: reply.timestamp,
                pendingFeedbackId,
                saveReply,
              })
            } else await saveReply()
            assistantSaved = true
            completedReply = reply
            chatSpan.setAttribute('assistantContentLength', assistantContent.length)
            chatSpan.end('ok')
          }
          doneEmitted = true
        }
        // 生图预览收到 tool_end 就会按会话读取图片引用；先发布会读到尚未保存的记录。
        // 因此工具消息必须保存成功后才能发布；失败交给外层错误通道，不能展示成功结果。
        if (ev.type === 'tool_end') {
          await store.saveMessage(sessionId, {
            id: `tool-${ev.callId}`,
            role: 'tool',
            content: ev.result,
            timestamp: Date.now(),
            toolCallId: ev.callId,
            ...(ev.generatedImages?.length ? { generatedImages: ev.generatedImages } : {}),
          })
        }
        yield { ...ev, sessionId } as AgentStreamEvent & { sessionId: string }

        if (ev.type === 'text') {
          assistantContent += ev.content
        }
        if (ev.type === 'usage') {
          store.addTokenUsage(sessionId, ev.promptTokens, ev.completionTokens).catch(() => {})
          recordDailyUsage(ev.promptTokens, ev.completionTokens)
        }
        if (ev.type === 'tool_calls') {
          // 工具前的说明属于过程文本，Loop 不会把它作为最终 assistant turn 提交。
          // 清掉 Runtime 的展示累加器，避免“我先处理一下”被持久化成最终回复。
          assistantContent = ''
          await store.saveMessage(sessionId, {
            id: `assistant-tc-${randomUUID()}`,
            role: 'assistant',
            content: '',
            timestamp: Date.now(),
            toolCalls: ev.calls,
          })
        }
        if (completedReply && !isWorkspace && !headless) {
          if (!isSummon) settleConversationCompletion()
          const auxConfig = await this.getAuxLLMConfig()
          await this.enqueuePostTasks(
            sessionId,
            messages,
            completedReply,
            lastUserMsg,
            auxConfig,
            {
              roleId: assembleRoleId,
              embeddingConfig: llmConfig,
            },
          )
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      if (abortController.signal.aborted) {
        terminalReason = 'aborted'
        log.info('Chat aborted', { sessionId, assistantContentLength: assistantContent.length })
        errorSpan?.end('ok')
      } else {
        terminalReason = 'model_error'
        log.error('Chat unhandled error', { sessionId, error: message })
        errorSpan?.end('error', message)
        yield { type: 'error', ...toAgentError(err).toEventPayload(), sessionId }
      }
    } finally {
      // 只在真正 completed 时保存完整 assistant 回复；取消 / 错误 / 超限不能把半截内容伪装成成功回复。
      if (terminalReason === 'completed' && assistantContent && !assistantSaved) {
        assistantSaved = true
        await store.saveMessage(sessionId, {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          content: assistantContent,
          timestamp: Date.now(),
        }).catch(() => {})
      }
      const runtimeDone = resolveRuntimeDone(doneEmitted, terminalReason)
      if (runtimeDone.emit) {
        yield { type: 'done', reason: runtimeDone.reason, sessionId }
      }
      clearActiveSkill(skillState)
      // 清理本会话的子 Agent 实例（continue 机制的实例生命周期绑定会话）
      try { clearSessionSubAgents(sessionId) } catch { /* ok */ }

      if (terminalReason === 'completed') this.sendDesktopNotification(assistantContent)
      if (turnStarted) {
        const status = terminalReason === 'completed'
          ? 'completed'
          : terminalReason === 'aborted'
            ? 'aborted'
            : terminalReason
              ? 'failed'
              : 'needs_recovery'
        await updateAgentTurn(turnId, {
          status,
          terminalReason: terminalReason ?? 'runtime_interrupted',
        }).catch((error) => {
          log.warn('Failed to finalize agent turn ledger', {
            sessionId,
            turnId,
            error: error instanceof Error ? error.message : String(error),
          })
        })
      }
    }
  }

  /**
   * 安全的向量搜索（失败静默）。
   * 同时返回注入文本与可指认芯片（M29-G1）。
   */
  private async safeVectorSearch(
    query: string | undefined,
    llmConfig: LLMConfig,
    roleId?: string,
  ): Promise<{ text?: string; citations: MemoryCitation[] }> {
    if (!query) return { citations: [] }
    try {
      const results = await searchVectorStore(query, llmConfig, { topK: 5, minScore: 0.6, roleId })
      void recordAssetUsage({
        assetKey: MEMORY_STRATEGY_ASSET_KEYS.vectorRecall,
        relation: 'used',
        usageKind: 'memory-operation',
        status: 'success',
        metadata: { attempted: true, resultCount: results.length },
      })
      // G5 去重（排除 SQLite 镜像）+ G2 老化告警，逻辑抽在 formatRecallForInjection 纯函数
      const output = formatRecallForInjection(results)
      const citations = extractMemoryCitations(results)
      if (output) {
        log.info('Vector recall', {
          query: query.slice(0, 50),
          resultCount: results.length,
          citationCount: citations.length,
        })
        return { text: output, citations }
      }
      return { citations: [] }
    } catch (err) {
      log.warn('Vector search skipped', { error: String(err) })
      void recordAssetUsage({
        assetKey: MEMORY_STRATEGY_ASSET_KEYS.vectorRecall,
        relation: 'used', usageKind: 'memory-operation', status: 'error',
        metadata: { attempted: true, resultCount: 0 },
      })
    }
    return { citations: [] }
  }

  /** 将对话完成后的后台任务加入 TaskQueue（M09 任务生命周期） */
  private async enqueuePostTasks(
    sessionId: string,
    messages: ChatMessage[],
    reply: ChatMessage,
    lastUserMsg: ChatMessage | undefined,
    llmConfig: LLMConfig,
    companion?: { roleId: string; embeddingConfig?: LLMConfig },
  ): Promise<void> {
    const checkpoint = completedTurnCheckpoint(reply, lastUserMsg)
    await taskQueue.enqueue(sessionId, 'profile-extract', async () => {
      await withQuerySource('memory', async () => {
        await maybeExtractProfile(messages, llmConfig, reply.content, {
          roleId: companion?.roleId,
          sessionId,
        })
      })
    }, checkpoint)

    await taskQueue.enqueue(sessionId, 'smart-title', async () => {
      await withQuerySource('title', async () => {
        await generateSmartTitle(sessionId, lastUserMsg?.content || '', reply.content, llmConfig)
      })
    }, checkpoint)

    if (lastUserMsg?.content && lastUserMsg.content.length > 20) {
      const embeddingConfig = companion?.embeddingConfig ?? llmConfig
      await taskQueue.enqueue(sessionId, 'vector-index-user', () => addToVectorStore({
        id: conversationIndexId(sessionId, lastUserMsg.id),
        text: lastUserMsg.content.slice(0, 500),
        category: 'conversation',
        sessionId,
        roleId: companion?.roleId,
        timestamp: lastUserMsg.timestamp,
      }, embeddingConfig, { retryOnFailure: true }), checkpoint)
    }

    // G1 自我强化循环修复：不再把 assistant 原始回复写入向量库。
    // 只索引用户消息作为语义召回源（Alice Ch.5 陷阱）。

  }

  /** 窗口失焦时发送桌面通知 */
  private sendDesktopNotification(content: string): void {
    if (!content) return
    const win = BrowserWindow.getAllWindows()[0]
    if (win && !win.isFocused() && Notification.isSupported()) {
      const n = new Notification({
        title: 'My Agent',
        body: '回复已完成，点击查看。',
        silent: false,
      })
      n.on('click', () => { win.show(); win.focus() })
      n.show()
    }
  }

  /**
   * Headless 执行 — 无 UI 运行 Agent（用于定时任务/后台任务）。
   * 创建临时会话，执行 Agent Loop，收集结果文本并返回。
   */
  async runHeadless(prompt: string, taskName?: string, executionContext?: HeadlessExecutionContext): Promise<string> {
    const label = taskName || 'headless'
    const labelMeta = { labelHash: hashForLog(label), labelLength: label.length }
    if (executionContext?.roleId && executionContext.universeId) {
      const { isKnownProtagonist } = await import('../companion/identity/loader')
      if (!isKnownProtagonist(executionContext.roleId, executionContext.universeId)) {
        throw new Error('定时任务绑定的人物已不可用。')
      }
    }
    const session = await store.createSession(executionContext?.roleId)
    const sessionId = session.id
    log.info('Headless run starting', { sessionId, ...labelMeta, runId: executionContext?.runId, traceId: executionContext?.traceId, idempotencyKey: executionContext?.idempotencyKey })

    const userMsg: ChatMessage = {
      id: `headless-user-${Date.now()}`,
      role: 'user',
      content: prompt,
      timestamp: Date.now(),
    }

    const toolRegistry = new ToolRegistry()
    const { builtinTools } = await import('../tools/builtins/index')
    for (const tool of builtinTools) {
      toolRegistry.register(tool)
    }
    registerAgentHostTools(toolRegistry)

    let resultText = ''
    let terminalReason: TerminalReason | undefined
    let hadError = false

    // Headless 没有可交互的确认框：只放行明确只读工具，shell / 子 Agent / 继续任务
    // 等能力即使元数据看似只读，也可能间接产生写入或扩大权限，统一拒绝。
    const headlessConfirm = async (name: string, args: Record<string, unknown>) => {
      const metadata = toolRegistry.resolveEffectiveMetadata(name, args)
      const allowed = shouldAutoApproveHeadlessTool(name, metadata)
      if (!allowed) {
        log.warn('Headless denied non-read-only tool', { toolName: name, ...labelMeta })
      }
      return allowed
    }

    try {
      await runWithTraceContext({ sessionId, userId: DEFAULT_TRACE_USER_ID, traceId: executionContext?.traceId }, async () => {
          for await (const event of this.chat(sessionId, userMsg, toolRegistry, headlessConfirm, undefined, { universeId: executionContext?.universeId })) {
          if (event.type === 'text') resultText += event.content
          if (event.type === 'done') terminalReason = event.reason
          if (event.type === 'error') {
            hadError = true
            const errorMessage = String((event as Record<string, unknown>).message || '')
            log.error('Headless agent event error', { ...labelMeta, errorType: 'agent_event', errorLength: errorMessage.length, traceId: executionContext?.traceId })
          }
        }
      })
      if (hadError || terminalReason !== 'completed') throw new Error('后台任务未完成，请查看运行记录后重试。')
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err)
      log.error('Headless run failed', { ...labelMeta, errorType: err instanceof Error ? err.name : 'unknown', errorLength: errorMessage.length })
      throw err
    }

    log.info('Headless run completed', { ...labelMeta, resultLength: resultText.length })
    return resultText
  }

  /**
   * 受控外部评测执行入口（仅供 MY_AGENT_EVAL_CONTROLLER=1 本机评测 Controller 调用）。
   *
   * 背景：Agent Context Benchmark、RepoBench 等外部 Harness 评测需要在隔离工作区读写文件，
   *       并在同一会话内连续执行多轮（如 session-resume、compaction）并采集工具与压缩指标。
   * 设计意图：独立于生产定时任务 runHeadless，不放松定时任务的只读边界；复走真实 chat() 与
   *           ToolRegistry 链路，确保测到的是生产 Runtime 行为。
   * 关键约束：仅当显式传入 workspaceRoot 且 allowWorkspaceWrites=true 时才放行工作区读写工具，
   *           所有路径与命令边界仍由工具内置沙箱强制校验；多轮复用 sessionId 时必须存在对应会话。
   */
  async runExternalEvalTurn(options: {
    prompt: string
    taskName?: string
    sessionId?: string
    workspaceRoot?: string
    allowWorkspaceWrites?: boolean
    mcpServers?: Array<{
      id: string
      command: string
      args: string[]
      cwd?: string
      env?: Record<string, string>
    }>
  }): Promise<{
    sessionId: string
    result: string
    terminalReason: TerminalReason
    toolCalls: Array<{ name: string; ok: boolean }>
    usage: { promptTokens: number; completionTokens: number }
    compactEvents: number
    durationMs: number
  }> {
    const startedAt = Date.now()
    const label = options.taskName || 'external-eval'
    const labelMeta = { labelHash: hashForLog(label), labelLength: label.length }
    const requestedSessionId = options.sessionId?.trim()
    let sessionId: string
    if (requestedSessionId) {
      const existing = await store.getSession(requestedSessionId)
      if (!existing) throw new Error(`评测会话不存在: ${requestedSessionId}`)
      sessionId = existing.id
    } else {
      const session = await store.createSession()
      sessionId = session.id
    }

    const userMsg: ChatMessage = {
      id: `eval-user-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      role: 'user',
      content: options.prompt,
      timestamp: Date.now(),
    }

    const toolRegistry = new ToolRegistry()
    const { builtinTools } = await import('../tools/builtins/index')
    for (const tool of builtinTools) {
      toolRegistry.register(tool)
    }
    registerAgentHostTools(toolRegistry)

    const evalWorkspaceRoot = options.workspaceRoot?.trim() || undefined
    const allowWorkspaceWrites = Boolean(evalWorkspaceRoot && options.allowWorkspaceWrites)
    const evalWorkspaceTools = new Set([
      'file_read',
      'file_write',
      'file_edit',
      'file_delete',
      'apply_patch',
      'list_dir',
      'code_search',
      'shell_exec',
      'git_status',
      'git_diff',
      'git_log',
    ])

    const evalMcpClients: Array<{ close: () => Promise<void> }> = []
    const evalMcpToolNames = new Set<string>()
    if (evalWorkspaceRoot && options.mcpServers && options.mcpServers.length > 0) {
      const [{ StdioClientTransport }, { createMcpClient }, { mcpToolToDefinition }, { buildSafeChildProcessEnv }] = await Promise.all([
        import('@modelcontextprotocol/sdk/client/stdio.js'),
        import('../mcp/client'),
        import('../mcp/bridge'),
        import('../utils/safe-process-env'),
      ])
      for (const server of options.mcpServers) {
        const client = createMcpClient()
        const transport = new StdioClientTransport({
          command: server.command,
          args: server.args,
          cwd: server.cwd || evalWorkspaceRoot,
          env: Object.fromEntries(
            Object.entries(buildSafeChildProcessEnv(server.env))
              .filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
          ),
        })
        await client.connect(transport)
        evalMcpClients.push(client)
        const { tools } = await client.listTools()
        for (const tool of tools) {
          const baseDef = mcpToolToDefinition({
            serverId: server.id,
            serverName: server.id,
            name: tool.name,
            description: tool.description || '',
            inputSchema: (tool.inputSchema || { type: 'object', properties: {} }) as Record<string, unknown>,
          })
          toolRegistry.register({
            ...baseDef,
            execute: async (args, context) => {
              const res = await client.callTool(
                { name: tool.name, arguments: args },
                undefined,
                { signal: context?.signal },
              )
              const content = Array.isArray(res.content) ? res.content : []
              const text = content
                .map((part: Record<string, unknown>) => (typeof part.text === 'string' ? part.text : JSON.stringify(part)))
                .join('\n')
              if (res.isError) throw new Error(text || 'MCP tool call failed')
              return text || '(empty)'
            },
          })
          evalMcpToolNames.add(baseDef.name)
        }
      }
    }

    const confirmTool = async (name: string, args: Record<string, unknown>) => {
      const metadata = toolRegistry.resolveEffectiveMetadata(name, args)
      if (shouldAutoApproveHeadlessTool(name, metadata)) return true
      if (allowWorkspaceWrites && evalWorkspaceTools.has(name)) return true
      if (evalMcpToolNames.has(name)) return true
      log.warn('External eval denied tool', { toolName: name, ...labelMeta })
      return false
    }

    let resultText = ''
    let terminalReason: TerminalReason = 'completed'
    let hadError = false
    let errorMessage = ''
    const toolCalls: Array<{ name: string; ok: boolean }> = []
    let promptTokens = 0
    let completionTokens = 0
    let compactEvents = 0

    try {
      await runWithTraceContext({ sessionId, userId: DEFAULT_TRACE_USER_ID }, async () => {
        for await (const event of this.chat(
          sessionId,
          userMsg,
          toolRegistry,
          confirmTool,
          undefined,
          { workspaceRoot: evalWorkspaceRoot, allowWorkspaceWrites },
        )) {
          if (event.type === 'text') resultText += event.content
          if (event.type === 'tool_end') {
            toolCalls.push({ name: event.name, ok: !event.isError })
          }
          if (event.type === 'usage') {
            promptTokens += event.promptTokens
            completionTokens += event.completionTokens
          }
          if (event.type === 'compact') {
            compactEvents += 1
          }
          if (event.type === 'done') terminalReason = event.reason
          if (event.type === 'error') {
            hadError = true
            errorMessage = String((event as Record<string, unknown>).message || '评测执行出错')
          }
        }
      })
    } finally {
      for (const client of evalMcpClients) {
        await client.close().catch(() => undefined)
      }
    }

    if (hadError && terminalReason !== 'completed') {
      throw new Error(errorMessage || `评测任务未完成 (${terminalReason})`)
    }

    return {
      sessionId,
      result: resultText,
      terminalReason,
      toolCalls,
      usage: { promptTokens, completionTokens },
      compactEvents,
      durationMs: Date.now() - startedAt,
    }
  }

  /** 手动压缩指定会话的历史上下文并持久化，供 `/compact` 斜杠命令调用。 */
  async compactSession(sessionId: string): Promise<CompactSessionResult> {
    if (this.activeControllers.has(sessionId)) {
      return { ok: false, error: '当前会话正在回复中，请完成后再压缩' }
    }
    const compactController = new AbortController()
    this.activeControllers.set(sessionId, compactController)
    try {
      const session = await store.getSession(sessionId)
      if (!session) {
        return { ok: false, error: '未找到当前会话' }
      }
      if (session.messages.length < 4) {
        return { ok: false, error: '当前对话较短，暂无需压缩' }
      }
      const preTokens = estimateTokens(session.messages)
      const hostPolicy = getHostConversationPolicy(false)
      const llmConfig = await this.getLLMConfig(hostPolicy.modelPolicyKey)
      const targetBudget = Math.max(800, Math.floor(preTokens * 0.45))
      const compressed = await compressContext(session.messages, {
        llmConfig: hasLLMAuthentication(llmConfig) ? llmConfig : undefined,
        maxTokens: targetBudget,
        querySource: 'main',
      })
      const postTokens = estimateTokens(compressed)
      if (compressed.length === session.messages.length && postTokens >= preTokens) {
        return {
          ok: false,
          error: '当前上下文已经足够精简，无需进一步压缩',
          preTokens,
          postTokens,
          beforeCount: session.messages.length,
          afterCount: compressed.length,
        }
      }
      await store.replaceSessionMessages(sessionId, compressed)
      return {
        ok: true,
        preTokens,
        postTokens,
        beforeCount: session.messages.length,
        afterCount: compressed.length,
        messages: compressed,
      }
    } finally {
      this.activeControllers.delete(sessionId)
    }
  }

  /** 优雅关闭 — 中断所有活跃会话，等待后台任务完成 */
  async shutdown(): Promise<void> {
    log.info('Runtime shutting down')
    this.abort()
    await taskQueue.shutdown()
    log.info('Runtime shutdown complete')
  }
}

configureSubAgentExecutor({ run: runSubAgent, continue: continueSubAgent })

export const runtime = new AgentRuntime()

function registerTaskRecoveryHandlers(): void {
  taskQueue.registerRecoveryHandler('smart-title', async task => {
    const session = await store.getSession(task.sessionId)
    const turn = session && resolveCompletedTurn(session, task.checkpoint)
    if (!turn) return null
    const llmConfig = await runtime.getAuxLLMConfig()
    return async () => generateSmartTitle(task.sessionId, turn.user?.content ?? '', turn.reply.content, llmConfig)
  })

  taskQueue.registerRecoveryHandler('profile-extract', async task => {
    const session = await store.getSession(task.sessionId)
    const turn = session && resolveCompletedTurn(session, task.checkpoint)
    if (!session || !turn) return null
    const llmConfig = await runtime.getAuxLLMConfig()
    return async () => maybeExtractProfile(turn.messages, llmConfig, turn.reply.content, { roleId: session.roleId, sessionId: task.sessionId })
  })

  taskQueue.registerRecoveryHandler('vector-index-user', async task => {
    const session = await store.getSession(task.sessionId)
    const user = session && resolveCompletedTurn(session, task.checkpoint)?.user
    if (!user || user.content.length <= 20) return null
    const embeddingConfig = await runtime.getLLMConfig('main')
    return async () => addToVectorStore({
      id: conversationIndexId(task.sessionId, user.id),
      text: user.content.slice(0, 500),
      category: 'conversation',
      sessionId: task.sessionId,
      roleId: session.roleId,
      timestamp: user.timestamp,
    }, embeddingConfig, { retryOnFailure: true })
  })

  taskQueue.registerRecoveryHandler('persona-reflection', async task => {
    const session = await store.getSession(task.sessionId)
    const { roleId, universeId, assistantMessageId } = task.checkpoint?.payload ?? {}
    if (!session || typeof roleId !== 'string' || session.roleId !== roleId || typeof universeId !== 'string' ||
      typeof assistantMessageId !== 'string' || !session.messages.some(message => message.id === assistantMessageId && message.role === 'assistant')) return null
    const llmConfig = await runtime.getAuxLLMConfig()
    return async () => {
      const { runReflectionNow } = await import('../companion/growth/reflection-service')
      await runReflectionNow(roleId, llmConfig, { universeId })
    }
  })
}

// Register headless runner with Scheduler
import { setHeadlessRunner } from '../scheduler/index'
import { shouldAutoApproveHeadlessTool } from '../tools/headless-policy'
registerTaskRecoveryHandlers()
setHeadlessRunner((prompt, taskName, executionContext) => runtime.runHeadless(prompt, taskName, executionContext))
