/**
 * 会话目录与切换生命周期 Store（session-store）。
 *
 * 背景：此前 createNewSession / switchSession / deleteSession 在 App.tsx 中各自手写一套 14 行状态清理，
 * 新增任何聊天回合状态都容易漏清导致跨会话残影。
 * 设计意图：收口会话列表、活跃会话 ID、置顶/预览状态与全部会话生命周期动作，统一调用
 * `useChatTurnStore.getState().resetChatTurnState()` 保证跨会话切换零残影。
 * 关键约束：不反向依赖 App.tsx 或任何 UI 页面组件；切换会话前校验最新 activeSessionId 防乱序覆写。
 */

import { create } from 'zustand'
import { useChatTurnStore } from './chat-turn-store'

export interface SessionSummary {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  messageCount: number
  roleId?: string
  sessionKind?: 'main' | 'summon'
}

export interface SessionStore {
  sessions: SessionSummary[]
  activeSessionId: string | null
  pinnedIds: string[]
  sessionPreviews: Record<string, string>
  setSessions: (updater: SessionSummary[] | ((prev: SessionSummary[]) => SessionSummary[])) => void
  setActiveSessionId: (sid: string | null) => void
  setPinnedIds: (updater: string[] | ((prev: string[]) => string[])) => void
  setSessionPreviews: (updater: Record<string, string> | ((prev: Record<string, string>) => Record<string, string>)) => void
  loadSessions: () => Promise<void>
  createNewSession: (opts?: { onReset?: () => void }) => void
  switchSession: (sessionId: string, opts?: { onReset?: () => void }) => Promise<void>
  deleteSession: (sessionId: string, opts?: { onReset?: () => void }) => Promise<void>
  togglePin: (sessionId: string) => Promise<void>
}

export const useSessionStore = create<SessionStore>((set, get) => ({
  sessions: [],
  activeSessionId: null,
  pinnedIds: [],
  sessionPreviews: {},
  setSessions: (updater) => set((s) => ({ sessions: typeof updater === 'function' ? updater(s.sessions) : updater })),
  setActiveSessionId: (activeSessionId) => set({ activeSessionId }),
  setPinnedIds: (updater) => set((s) => ({ pinnedIds: typeof updater === 'function' ? updater(s.pinnedIds) : updater })),
  setSessionPreviews: (updater) => set((s) => ({
    sessionPreviews: typeof updater === 'function' ? updater(s.sessionPreviews) : updater,
  })),

  loadSessions: async () => {
    if (typeof window === 'undefined' || !window.electronAPI?.session?.list) return
    const list = await window.electronAPI.session.list()
    set({ sessions: list })
  },

  createNewSession: (opts) => {
    // 仅切回空白草稿态，推迟 session.create() 到首条消息发出时，避免历史列表堆积空对话。
    opts?.onReset?.()
    useChatTurnStore.getState().resetChatTurnState({ keepMessages: false, clearQueue: true, clearEventLog: true })
    set({ activeSessionId: null })
  },

  switchSession: async (sessionId, opts) => {
    if (sessionId === get().activeSessionId) return
    opts?.onReset?.()
    useChatTurnStore.getState().resetChatTurnState({ keepMessages: false, clearQueue: true, clearEventLog: true })
    set({ activeSessionId: sessionId })

    if (typeof window === 'undefined' || !window.electronAPI?.session?.get) return
    const session = await window.electronAPI.session.get(sessionId)
    if (session && get().activeSessionId === sessionId) {
      useChatTurnStore.getState().setMessages(session.messages)
    }
  },

  deleteSession: async (sessionId, opts) => {
    if (typeof window !== 'undefined' && window.electronAPI?.session?.delete) {
      await window.electronAPI.session.delete(sessionId)
    }
    if (get().activeSessionId === sessionId) {
      opts?.onReset?.()
      useChatTurnStore.getState().resetChatTurnState({ keepMessages: false, clearQueue: true, clearEventLog: false })
      set({ activeSessionId: null })
    }
    await get().loadSessions()
  },

  togglePin: async (sessionId) => {
    const prev = get().pinnedIds
    const next = prev.includes(sessionId) ? prev.filter((id) => id !== sessionId) : [...prev, sessionId]
    set({ pinnedIds: next })
    if (typeof window !== 'undefined' && window.electronAPI?.settings?.set) {
      await window.electronAPI.settings.set('pinnedSessions', JSON.stringify(next))
    }
  },
}))
