/**
 * 伙伴领域 IPC 启动水合与全局推送事件桥（companion-ipc-bridge）。
 *
 * 背景：此前 App.tsx 在单个 210 行 useEffect 内直接挂载 10+ 个 companion:* 监听并手写状态更新，
 * 多次因闭包过期读到旧的 activeRoleId / activeSessionId 导致头像不刷新、主动消息不刷新。
 * 设计意图：将水合与订阅收口至独立桥接模块，全部回调通过 Zustand `getState()` 读取实时真相源，
 * 从结构上根治闭包过期，并统一返回单个清理函数供外壳卸载时退订。
 * 关键约束：不反向依赖 App.tsx 或任何 UI 页面组件；所有异步 IPC 均带异常兜底，不产生未捕获 Promise。
 */

import { useCompanionStore } from '../stores/companion-store'
import { useSessionStore } from '../stores/session-store'
import { useChatTurnStore } from '../stores/chat-turn-store'

export interface CompanionBridgeToastFn {
  (
    message: string,
    variant?: 'info' | 'success' | 'warning' | 'error',
    opts?: { onClick?: () => void; onPresented?: () => void },
  ): void
}

export interface CompanionIpcBridgeDeps {
  toast: CompanionBridgeToastFn
  isViewingMoments: () => boolean
  navigateToChat: () => void
  navigateToWorld: (tab: 'moments' | 'culture' | 'keepsakes') => void
  onRoleSwitched?: (payload: {
    roleId: string
    reacquaint?: { title: string; body: string; toast: string }
  }) => void
}

/**
 * 启动期或关设置后水合伙伴基础态（当前主角、主角名册、配角头像预热）。
 */
export function hydrateCompanionState(): void {
  if (typeof window === 'undefined' || !window.electronAPI?.companion) return
  const companionApi = window.electronAPI.companion
  const store = useCompanionStore.getState()

  void companionApi.getActive().then((p) => {
    store.applyActiveRole(p)
  }).catch(() => {})

  void companionApi.listProtagonists().then((list) => {
    store.applyProtagonists(list)
  }).catch(() => {})

  void companionApi.getRoster?.().then((data) => {
    const map: Record<string, string> = {}
    for (const c of data.cast) {
      map[c.id] = c.name
      void companionApi.getRoleVisuals?.(c.id).then((visuals) => {
        if (visuals?.avatarDataUrl) useCompanionStore.getState().setRoleAvatar(c.id, visuals.avatarDataUrl)
        if (visuals?.bannerDataUrl) useCompanionStore.getState().setRoleBanner(c.id, visuals.bannerDataUrl)
      }).catch(() => {})
    }
    useCompanionStore.getState().mergeRoleNames(map)
  }).catch(() => { /* 旧 preload 无 getRoster */ })
}

/**
 * 挂载全部伙伴全局推送事件监听，返回统一退订函数。
 */
export function mountCompanionIpcBridge(deps: CompanionIpcBridgeDeps): () => void {
  if (typeof window === 'undefined' || !window.electronAPI?.companion) {
    return () => {}
  }
  const companionApi = window.electronAPI.companion
  const sessionApi = window.electronAPI.session

  const unsubRoleChanged = companionApi.onRoleChanged?.((payload) => {
    void companionApi.getActive().then((p) => {
      useCompanionStore.getState().applyActiveRole(p)
      const sid = useSessionStore.getState().activeSessionId
      if (sid && sessionApi?.get) {
        void sessionApi.get(sid).then((s) => {
          if (s && useSessionStore.getState().activeSessionId === sid) {
            useChatTurnStore.getState().setMessages(s.messages)
          }
        }).catch(() => {})
      }
    }).catch(() => {})
    deps.onRoleSwitched?.(payload)
  })

  const unsubVisuals = companionApi.onVisualsUpdated?.((visuals) => {
    useCompanionStore.getState().applyRoleVisuals(visuals)
  })

  const unsubMilestone = companionApi.onMilestone?.((payload) => {
    if (payload.toast) deps.toast(payload.toast, 'info')
  })

  const unsubMomentTip = companionApi.onMomentTip?.((payload) => {
    if (payload.toast) {
      if (!deps.isViewingMoments()) {
        useCompanionStore.getState().incrementUnreadMoments(payload.published || 1)
      }
      deps.toast(payload.toast, 'info', {
        onClick: () => deps.navigateToWorld('moments'),
      })
    }
  })

  const unsubMomentUpdated = companionApi.onMomentUpdated?.((payload) => {
    if (payload.reply) {
      if (!deps.isViewingMoments()) {
        useCompanionStore.getState().incrementUnreadMoments(1)
      }
      deps.toast(`${payload.reply.actorName} 回复了评论：“${payload.reply.text}”`, 'info', {
        onClick: () => deps.navigateToWorld('moments'),
      })
    }
  })

  const unsubLifeResonance = companionApi.onLifeResonanceCreated?.((payload) => {
    if (payload.message) {
      deps.toast(payload.message, 'info', {
        onClick: () => deps.navigateToWorld(payload.resonance.kind === 'culture_wish' ? 'culture' : 'moments'),
      })
    }
  })

  const unsubResonanceCompleted = companionApi.onResonanceCompleted?.((payload) => {
    if (payload.message) {
      deps.toast(payload.message, 'info', {
        onClick: () => deps.navigateToWorld('culture'),
      })
    }
  })

  const unsubGreeting = companionApi.onProactiveGreeting?.((payload) => {
    if (payload.toast) {
      deps.toast(payload.toast, 'info', {
        onPresented: () => {
          void companionApi.acknowledgeProactiveGreeting?.({
            attemptId: payload.attemptId,
            receiptToken: payload.receiptToken,
          }).catch(() => console.warn('[Companion] 问候呈现记录未保存'))
        },
        onClick: () => {
          if (payload.sessionId) {
            deps.navigateToChat()
            void useSessionStore.getState().switchSession(payload.sessionId)
          }
        },
      })
      if (payload.sessionId && useSessionStore.getState().activeSessionId === payload.sessionId && sessionApi?.get) {
        void sessionApi.get(payload.sessionId).then((s) => {
          if (s && useSessionStore.getState().activeSessionId === payload.sessionId) {
            useChatTurnStore.getState().setMessages(s.messages)
          }
        }).catch(() => {})
      }
    }
  })

  const unsubSpontaneousImpulse = companionApi.onSpontaneousImpulse?.((payload) => {
    if (payload.toastMessage) {
      deps.toast(payload.toastMessage, 'info', {
        onClick: () => {
          if (payload.sessionId) {
            deps.navigateToChat()
            void useSessionStore.getState().switchSession(payload.sessionId)
          }
        },
      })
    }
    if (payload.sessionId && useSessionStore.getState().activeSessionId === payload.sessionId && sessionApi?.get) {
      void sessionApi.get(payload.sessionId).then((s) => {
        if (s && useSessionStore.getState().activeSessionId === payload.sessionId) {
          useChatTurnStore.getState().setMessages(s.messages)
        }
      }).catch(() => {})
    }
  })

  const unsubKeepsakeGifted = companionApi.onKeepsakeGifted?.((payload) => {
    if (payload.toastTitle) {
      deps.toast(`🎁 ${payload.toastTitle}：${payload.keepsake.name}`, 'info', {
        onClick: () => deps.navigateToWorld('keepsakes'),
      })
    }
  })

  return () => {
    unsubRoleChanged?.()
    unsubVisuals?.()
    unsubMilestone?.()
    unsubMomentTip?.()
    unsubMomentUpdated?.()
    unsubLifeResonance?.()
    unsubResonanceCompleted?.()
    unsubGreeting?.()
    unsubSpontaneousImpulse?.()
    unsubKeepsakeGifted?.()
  }
}
