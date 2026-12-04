/**
 * Chat 回合流式状态机与分领域 Store（chat-turn-store）。
 *
 * 背景：此前对话消息、流式片段、工具状态、思考过程、排队消息与权限确认全部散落在 3,000+ 行 App.tsx 的
 * 多个 useState/Ref 中，既导致流式吐字拖累整页重渲染，又造成新建/切换/删除会话三处重复清理易漏。
 * 设计意图：以 Zustand 独立托管回合态，并把事件流归约抽为纯函数 `reduceAgentStreamEvent`，
 * 配合唯一重置原语 `resetChatTurnState` 保证跨会话零残影与可独立进行 fast-check 乱序属性测试。
 * 关键约束：不反向依赖 App.tsx 或任何 UI 页面组件；事件必须先校验 `streamingSessionId` 归属才允许落地。
 */

import { create } from 'zustand'
import type { AgentStreamEvent, ChatMessage, MemoryCitation } from '../shared/types'
import { formatCompanionErrorBubble } from '../shared/companion-error-voice'
import {
  appendToolResultMessage,
  applyContentEvent,
  applyReasoningEvent,
  applyToolEvent,
  completeReasoning,
  resetReasoning,
  type ReasoningCallbackState,
  type ToolCallbackItem,
} from '../components/chat/callbacks'

export interface ChatConfirmItem {
  requestId: string
  name: string
  args: Record<string, unknown>
}

export interface ChatQueuedMessage {
  id: string
  text: string
}

export interface ChatEventLogEntry {
  time: number
  type: string
  detail: string
}

export interface ChatTurnStateData {
  messages: ChatMessage[]
  isStreaming: boolean
  streamingSessionId: string | null
  bgStreamingSessionId: string | null
  activeTools: ToolCallbackItem[]
  toolCollapse: Record<string, boolean>
  reasoning: ReasoningCallbackState
  thinkingExpanded: boolean
  usage: { promptTokens: number; completionTokens: number } | null
  confirmQueue: ChatConfirmItem[]
  queuedMessages: ChatQueuedMessage[]
  modeChangeNotice: string | null
  eventLog: ChatEventLogEntry[]
  turnCitations: MemoryCitation[]
  manualAbort: boolean
}

export interface ReduceStreamEventDeps {
  roleId?: string
  genId: () => string
  now?: () => number
  onExecutionModeChanged?: (mode: string, reason: string) => void
}

export function createInitialChatTurnData(): ChatTurnStateData {
  return {
    messages: [],
    isStreaming: false,
    streamingSessionId: null,
    bgStreamingSessionId: null,
    activeTools: [],
    toolCollapse: {},
    reasoning: resetReasoning(),
    thinkingExpanded: false,
    usage: null,
    confirmQueue: [],
    queuedMessages: [],
    modeChangeNotice: null,
    eventLog: [],
    turnCitations: [],
    manualAbort: false,
  }
}

export function formatStreamEventDetail(ev: AgentStreamEvent): string {
  if (ev.type === 'text') return ev.content.slice(0, 80)
  if (ev.type === 'tool_start') return `${ev.name}(${JSON.stringify(ev.args).slice(0, 60)})`
  if (ev.type === 'tool_end') return `${ev.name} → ${ev.isError ? 'ERR' : 'OK'}`
  if (ev.type === 'error') return ev.message
  if (ev.type === 'process') return ev.message
  if (ev.type === 'execution_mode_changed') return `${ev.mode}: ${ev.reason}`
  if (ev.type === 'compact') return `${ev.level} ${ev.preTokens}→${ev.postTokens}t [${ev.trigger}${ev.usedLLM ? ' LLM' : ''}]`
  if (ev.type === 'usage') return `in:${ev.promptTokens} out:${ev.completionTokens}`
  if (ev.type === 'thinking') return ev.content.slice(0, 80)
  if (ev.type === 'memory_citations') return `${ev.items.length} refs`
  return ''
}

/**
 * 纯函数流式事件状态机归约器。
 * 输入当前回合状态与一条 AgentStreamEvent，返回下一个完整一致的回合状态。
 */
export function reduceAgentStreamEvent(
  state: ChatTurnStateData,
  ev: AgentStreamEvent,
  deps: ReduceStreamEventDeps,
): ChatTurnStateData {
  const now = deps.now ? deps.now() : Date.now()
  const eventLog = [...state.eventLog.slice(-500), { time: now, type: ev.type, detail: formatStreamEventDetail(ev) }]

  if (ev.type === 'thinking') {
    const nextReasoning = applyReasoningEvent(state.reasoning, ev) ?? state.reasoning
    return { ...state, eventLog, reasoning: nextReasoning }
  }

  if (ev.type === 'memory_citations' || ev.type === 'text' || ev.type === 'tool_calls') {
    const turnCitations = ev.type === 'memory_citations' ? ev.items : state.turnCitations
    const nextMessages = applyContentEvent(state.messages, ev, { genId: deps.genId, citations: turnCitations }) ?? state.messages
    return { ...state, eventLog, turnCitations, messages: nextMessages }
  }

  if (ev.type === 'tool_call_delta' || ev.type === 'tool_start' || ev.type === 'tool_end') {
    const nextTools = applyToolEvent(state.activeTools, ev, { keepExpanded: false }) ?? state.activeTools
    const nextMessages = ev.type === 'tool_end' ? appendToolResultMessage(state.messages, ev) : state.messages
    return { ...state, eventLog, activeTools: nextTools, messages: nextMessages }
  }

  switch (ev.type) {
    case 'usage':
      return { ...state, eventLog, usage: { promptTokens: ev.promptTokens, completionTokens: ev.completionTokens } }

    case 'error': {
      const presentation = formatCompanionErrorBubble({
        code: ev.code,
        message: ev.message,
        roleId: deps.roleId,
      })
      const last = state.messages[state.messages.length - 1]
      const nextMessages: ChatMessage[] = last?.role === 'assistant' && !last.content
        ? [...state.messages.slice(0, -1), { ...last, content: presentation.displayMarkdown }]
        : [...state.messages, { id: deps.genId(), role: 'assistant', content: presentation.displayMarkdown, timestamp: now }]
      return {
        ...state,
        eventLog,
        messages: nextMessages,
        modeChangeNotice: presentation.noticeText || state.modeChangeNotice,
        reasoning: completeReasoning(state.reasoning),
      }
    }

    case 'execution_mode_changed':
      deps.onExecutionModeChanged?.(ev.mode, ev.reason)
      return { ...state, eventLog, modeChangeNotice: ev.reason }

    case 'process':
      return { ...state, eventLog, modeChangeNotice: ev.message }

    case 'done':
      return {
        ...state,
        eventLog,
        activeTools: [],
        reasoning: completeReasoning(state.reasoning),
      }

    case 'compact':
    default:
      return { ...state, eventLog }
  }
}

export interface ChatTurnStore extends ChatTurnStateData {
  setMessages: (updater: ChatMessage[] | ((prev: ChatMessage[]) => ChatMessage[])) => void
  setIsStreaming: (value: boolean) => void
  setStreamingSessionId: (sid: string | null) => void
  setBgStreamingSessionId: (updater: string | null | ((prev: string | null) => string | null)) => void
  setActiveTools: (updater: ToolCallbackItem[] | ((prev: ToolCallbackItem[]) => ToolCallbackItem[])) => void
  setToolCollapse: (updater: Record<string, boolean> | ((prev: Record<string, boolean>) => Record<string, boolean>)) => void
  setReasoning: (updater: ReasoningCallbackState | ((prev: ReasoningCallbackState) => ReasoningCallbackState)) => void
  setThinkingExpanded: (updater: boolean | ((prev: boolean) => boolean)) => void
  setUsage: (usage: { promptTokens: number; completionTokens: number } | null) => void
  setConfirmQueue: (updater: ChatConfirmItem[] | ((prev: ChatConfirmItem[]) => ChatConfirmItem[])) => void
  setQueuedMessages: (updater: ChatQueuedMessage[] | ((prev: ChatQueuedMessage[]) => ChatQueuedMessage[])) => void
  setModeChangeNotice: (notice: string | null) => void
  setEventLog: (updater: ChatEventLogEntry[] | ((prev: ChatEventLogEntry[]) => ChatEventLogEntry[])) => void
  setTurnCitations: (citations: MemoryCitation[]) => void
  setManualAbort: (value: boolean) => void
  applyStreamEvent: (ev: AgentStreamEvent, deps: ReduceStreamEventDeps) => void
  /** 唯一会话/回合状态重置原语：消除新建、切换、删除会话三处重复手写清理。 */
  resetChatTurnState: (opts?: { keepMessages?: boolean; clearQueue?: boolean; clearEventLog?: boolean }) => void
}

export const useChatTurnStore = create<ChatTurnStore>((set) => ({
  ...createInitialChatTurnData(),
  setMessages: (updater) => set((s) => ({ messages: typeof updater === 'function' ? updater(s.messages) : updater })),
  setIsStreaming: (isStreaming) => set({ isStreaming }),
  setStreamingSessionId: (streamingSessionId) => set({ streamingSessionId }),
  setBgStreamingSessionId: (updater) => set((s) => ({
    bgStreamingSessionId: typeof updater === 'function' ? updater(s.bgStreamingSessionId) : updater,
  })),
  setActiveTools: (updater) => set((s) => ({ activeTools: typeof updater === 'function' ? updater(s.activeTools) : updater })),
  setToolCollapse: (updater) => set((s) => ({ toolCollapse: typeof updater === 'function' ? updater(s.toolCollapse) : updater })),
  setReasoning: (updater) => set((s) => ({ reasoning: typeof updater === 'function' ? updater(s.reasoning) : updater })),
  setThinkingExpanded: (updater) => set((s) => ({ thinkingExpanded: typeof updater === 'function' ? updater(s.thinkingExpanded) : updater })),
  setUsage: (usage) => set({ usage }),
  setConfirmQueue: (updater) => set((s) => ({ confirmQueue: typeof updater === 'function' ? updater(s.confirmQueue) : updater })),
  setQueuedMessages: (updater) => set((s) => ({ queuedMessages: typeof updater === 'function' ? updater(s.queuedMessages) : updater })),
  setModeChangeNotice: (modeChangeNotice) => set({ modeChangeNotice }),
  setEventLog: (updater) => set((s) => ({ eventLog: typeof updater === 'function' ? updater(s.eventLog) : updater })),
  setTurnCitations: (turnCitations) => set({ turnCitations }),
  setManualAbort: (manualAbort) => set({ manualAbort }),
  applyStreamEvent: (ev, deps) => set((s) => reduceAgentStreamEvent(s, ev, deps)),
  resetChatTurnState: (opts) => set((s) => ({
    messages: opts?.keepMessages ? s.messages : [],
    isStreaming: false,
    streamingSessionId: null,
    activeTools: [],
    toolCollapse: {},
    reasoning: resetReasoning(),
    thinkingExpanded: false,
    usage: null,
    turnCitations: [],
    manualAbort: false,
    queuedMessages: opts?.clearQueue === false ? s.queuedMessages : [],
    eventLog: opts?.clearEventLog === false ? s.eventLog : [],
  })),
}))
