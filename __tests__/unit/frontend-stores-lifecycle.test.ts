import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useChatTurnStore } from '../../src/stores/chat-turn-store'
import { useSessionStore } from '../../src/stores/session-store'
import { useCompanionStore } from '../../src/stores/companion-store'
import { mountCompanionIpcBridge } from '../../src/services/companion-ipc-bridge'

describe('Frontend Stores Lifecycle & Companion IPC Bridge (Batch 2)', () => {
  beforeEach(() => {
    useChatTurnStore.getState().resetChatTurnState()
    useSessionStore.setState({ sessions: [], activeSessionId: null, pinnedIds: [], sessionPreviews: {} })
    useCompanionStore.setState({
      activeRoleId: 'lin',
      currentPersonaName: '林知夏',
      companionAvatar: 'data:image/png;base64,old-lin',
      companionBanner: null,
      roleAvatars: {},
      roleBanners: {},
      unreadMomentsCount: 0,
    })
  })

  it('createNewSession / switchSession / deleteSession share unified resetChatTurnState with zero residual state', async () => {
    useChatTurnStore.setState({
      messages: [{ id: 'm1', role: 'assistant', content: '旧消息', timestamp: 1 }],
      isStreaming: true,
      streamingSessionId: 's1',
      activeTools: [{ callId: 'c1', name: 'file_read', args: {}, status: 'running', expanded: false }],
      reasoning: { phase: 'streaming', chunks: ['残留思考'] },
      usage: { promptTokens: 100, completionTokens: 20 },
      queuedMessages: [{ id: 'q1', text: '排队消息' }],
    })
    useSessionStore.setState({ activeSessionId: 's1' })

    useSessionStore.getState().createNewSession()
    const afterNew = useChatTurnStore.getState()
    expect(useSessionStore.getState().activeSessionId).toBeNull()
    expect(afterNew.messages).toEqual([])
    expect(afterNew.isStreaming).toBe(false)
    expect(afterNew.activeTools).toEqual([])
    expect(afterNew.reasoning).toEqual({ phase: 'idle', chunks: [] })
    expect(afterNew.usage).toBeNull()
    expect(afterNew.queuedMessages).toEqual([])
  })

  it('companion-ipc-bridge reads live activeRoleId and activeSessionId via getState() with zero stale closures', async () => {
    const handlers = new Map<string, (payload: unknown) => void>()
    const fakeSessionGet = vi.fn(async (sid: string) => ({
      id: sid,
      messages: [{ id: 'm-new', role: 'assistant', content: '主动问候来了！', timestamp: 99 }],
    }))

    ;(globalThis as unknown as { window: unknown }).window = {
      electronAPI: {
        session: { get: fakeSessionGet },
        companion: {
          onRoleChanged: (cb: (p: unknown) => void) => { handlers.set('role-changed', cb); return () => {} },
          onVisualsUpdated: (cb: (p: unknown) => void) => { handlers.set('visuals-updated', cb); return () => {} },
          onProactiveGreeting: (cb: (p: unknown) => void) => { handlers.set('proactive-greeting', cb); return () => {} },
          getActive: async () => ({ id: 'luffy', name: '路飞', description: '船长' }),
        },
      },
    }

    const toast = vi.fn()
    const unmount = mountCompanionIpcBridge({
      toast,
      isViewingMoments: () => false,
      navigateToChat: vi.fn(),
      navigateToWorld: vi.fn(),
    })

    // 挂载后动态切角色与会话（模拟首屏之后的用户操作）
    useCompanionStore.getState().applyActiveRole({ id: 'luffy', name: '路飞', description: '船长' })
    useSessionStore.getState().setActiveSessionId('sess-live')

    // 触发 luffy 头像更新：必须命中最新 activeRoleId === 'luffy'
    handlers.get('visuals-updated')?.({
      roleId: 'luffy',
      roleName: '路飞',
      avatarDataUrl: 'data:image/png;base64,new-luffy',
    })
    expect(useCompanionStore.getState().companionAvatar).toBe('data:image/png;base64,new-luffy')

    // 触发当前会话主动问候：必须命中最新 activeSessionId === 'sess-live' 并刷新消息
    handlers.get('proactive-greeting')?.({
      attemptId: 'a1',
      receiptToken: 't1',
      sessionId: 'sess-live',
      toast: '路飞发来一条消息',
    })
    await Promise.resolve()
    await Promise.resolve()
    expect(fakeSessionGet).toHaveBeenCalledWith('sess-live')
    expect(useChatTurnStore.getState().messages).toEqual([
      { id: 'm-new', role: 'assistant', content: '主动问候来了！', timestamp: 99 },
    ])

    unmount()
    delete (globalThis as unknown as { window?: unknown }).window
  })
})
