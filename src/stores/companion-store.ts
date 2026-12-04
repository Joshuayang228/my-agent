/**
 * 伙伴全局视觉、身份与未读状态 Store（companion-store）。
 *
 * 背景：此前角色名称、头像/封面、状态摘要、主角列表与朋友圈未读数全部散落在 App.tsx 的十余个 useState 中，
 * 跨事件监听极易因 React 闭包过期读到旧的 activeRoleId。
 * 设计意图：收口至独立 Zustand Store，供 IPC 事件桥经 `getState()` 直接读取最新 activeRoleId 并精确更新，
 * 同时避免流式吐字与伙伴视觉更新互相牵连重渲染。
 * 关键约束：不反向依赖 App.tsx 或任何 UI 页面组件。
 */

import { create } from 'zustand'
import type { CompanionRoleVisuals } from '../shared/types'

export interface CompanionStatusMetrics {
  mood: number
  energy: number
  socialNeed: number
  relationshipSignal: number | null
  relationshipPhase: string | null
}

export interface CompanionActivePayload {
  id: string
  name: string
  description: string
  statusSummary?: string
  statusMetrics?: CompanionStatusMetrics
  firstContact?: { openingLine: string; quote?: string }
  avatarDataUrl?: string | null
  bannerDataUrl?: string | null
}

export interface CompanionStore {
  activeRoleId: string
  currentPersonaName: string
  companionBlurb: string
  companionStatusSummary: string | undefined
  companionStatusMetrics: CompanionStatusMetrics | undefined
  companionAvatar: string | null
  companionBanner: string | null
  companionFirstContact: { openingLine: string; quote?: string } | undefined
  protagonistNames: Record<string, string>
  protagonistList: Array<{ id: string; name: string }>
  roleAvatars: Record<string, string>
  roleBanners: Record<string, string>
  unreadMomentsCount: number
  applyActiveRole: (role: CompanionActivePayload | null | undefined) => void
  applyRoleVisuals: (visuals: CompanionRoleVisuals) => void
  applyProtagonists: (list: Array<{ id: string; name: string; avatarDataUrl?: string | null; bannerDataUrl?: string | null }>) => void
  mergeRoleNames: (map: Record<string, string>) => void
  setRoleAvatar: (roleId: string, dataUrl: string) => void
  setRoleBanner: (roleId: string, dataUrl: string) => void
  incrementUnreadMoments: (delta?: number) => void
  clearUnreadMoments: () => void
}

export const useCompanionStore = create<CompanionStore>((set) => ({
  activeRoleId: 'luffy',
  currentPersonaName: '路飞',
  companionBlurb: '自由、直率、重视伙伴的冒险伙伴',
  companionStatusSummary: undefined,
  companionStatusMetrics: undefined,
  companionAvatar: null,
  companionBanner: null,
  companionFirstContact: undefined,
  protagonistNames: { luffy: '路飞' },
  protagonistList: [],
  roleAvatars: {},
  roleBanners: {},
  unreadMomentsCount: 0,

  applyActiveRole: (p) => {
    if (!p) return
    set((s) => ({
      currentPersonaName: p.name || s.currentPersonaName,
      companionBlurb: p.description || s.companionBlurb,
      companionStatusSummary: p.statusSummary,
      companionStatusMetrics: p.statusMetrics,
      activeRoleId: p.id || s.activeRoleId,
      companionAvatar: p.avatarDataUrl ? p.avatarDataUrl : s.companionAvatar,
      companionBanner: p.bannerDataUrl ? p.bannerDataUrl : s.companionBanner,
      roleAvatars: p.id && p.avatarDataUrl ? { ...s.roleAvatars, [p.id]: p.avatarDataUrl } : s.roleAvatars,
      roleBanners: p.id && p.bannerDataUrl ? { ...s.roleBanners, [p.id]: p.bannerDataUrl } : s.roleBanners,
      companionFirstContact: p.firstContact
        ? { openingLine: p.firstContact.openingLine, quote: p.firstContact.quote }
        : undefined,
    }))
  },

  applyRoleVisuals: (visuals) => set((s) => {
    const isCurrent = visuals.roleId === s.activeRoleId
    return {
      roleAvatars: visuals.avatarDataUrl ? { ...s.roleAvatars, [visuals.roleId]: visuals.avatarDataUrl } : s.roleAvatars,
      roleBanners: visuals.bannerDataUrl ? { ...s.roleBanners, [visuals.roleId]: visuals.bannerDataUrl } : s.roleBanners,
      companionAvatar: isCurrent && visuals.avatarDataUrl ? visuals.avatarDataUrl : s.companionAvatar,
      companionBanner: isCurrent && visuals.bannerDataUrl ? visuals.bannerDataUrl : s.companionBanner,
    }
  }),

  applyProtagonists: (list) => set((s) => {
    const map: Record<string, string> = {}
    const avatars: Record<string, string> = {}
    const banners: Record<string, string> = {}
    for (const p of list) {
      map[p.id] = p.name
      if (p.avatarDataUrl) avatars[p.id] = p.avatarDataUrl
      if (p.bannerDataUrl) banners[p.id] = p.bannerDataUrl
    }
    return {
      protagonistNames: { ...s.protagonistNames, ...map },
      protagonistList: list.map((p) => ({ id: p.id, name: p.name })),
      roleAvatars: { ...s.roleAvatars, ...avatars },
      roleBanners: { ...s.roleBanners, ...banners },
    }
  }),

  mergeRoleNames: (map) => set((s) => ({ protagonistNames: { ...s.protagonistNames, ...map } })),
  setRoleAvatar: (roleId, dataUrl) => set((s) => ({ roleAvatars: { ...s.roleAvatars, [roleId]: dataUrl } })),
  setRoleBanner: (roleId, dataUrl) => set((s) => ({ roleBanners: { ...s.roleBanners, [roleId]: dataUrl } })),
  incrementUnreadMoments: (delta = 1) => set((s) => ({ unreadMomentsCount: s.unreadMomentsCount + delta })),
  clearUnreadMoments: () => set({ unreadMomentsCount: 0 }),
}))
