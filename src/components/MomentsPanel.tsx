/**
 * 活跃主角朋友圈时间线（生活面卡片）
 * 仅展示当前 activeRole 的 moments；切换主角后列表随 IPC 变。
 */

import { useCallback, useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react'
import { Heart, MapPin, MessageCircle, MessageSquareShare, MoreHorizontal, Newspaper, RefreshCw, X, ZoomIn } from 'lucide-react'
import { ActionButton } from './foundation/ActionButton'
import { ImageViewer } from './foundation/ImageViewer'
import { IconButton } from './foundation/IconButton'
import { TextField } from './foundation/TextField'
import { ErrorState } from './foundation/ErrorState'
import { LAYOUT_CLASSES, readingContentStyle } from '../shared/content-layout'
import { MomentImageGrid } from './world/MomentImageGrid'
import { CompanionAvatar } from './CompanionAvatar'
import {
  emptyMomentSocial,
  mergeMomentComments,
  normalizeMomentCommentText,
  parseCastInteractions,
  type MomentSocialView,
} from '../shared/moment-user-interactions'
import { invalidateWorldPanelCache, readWorldPanelCache, writeWorldPanelCache } from '../shared/world-panel-cache'

interface MomentsCachePayload {
  roleId: string
  roleName: string
  items: MomentItem[]
  summary: string
  socialByMomentId: Record<string, MomentSocialView>
}

export interface MomentItem {
  id: string
  roleId: string
  eventId: string
  publishedAt: number
  text: string
  meta: Record<string, unknown>
  /** Playground / 已解析产品数据可附带的展示图片；生产事件仍以 meta 为唯一生活事实。 */
  media?: MomentMediaItem[]
  imageIds?: string[]
}

export interface MomentMediaItem {
  src: string
  alt: string
}

export interface MomentsPreviewData {
  roleId: string
  roleName: string
  items: MomentItem[]
  summary?: string
}

interface MomentsPanelProps {
  roleId?: string
  onClose: () => void
  /** 组合页工具栏触发正式朋友圈重新读取；Playground 仍由本地状态切换驱动。 */
  refreshToken?: number
  onLoadingChange?: (loading: boolean) => void
  /** Playground / 测试专用只读朋友圈样张；存在时跳过 companion IPC。 */
  previewData?: MomentsPreviewData
  /** Playground 可显式切换为更接近微信朋友圈的社交流展示。 */
  appearance?: 'default' | 'social-feed' | 'alice-feed'
  /** 页面组合里已有 WorldHub 标题时隐藏重复的 Moments 标题行。 */
  hideHeader?: boolean
  /** Playground 仍用本地夹具互动；正式页只要没有 previewData 就走真实赞 / 评论。 */
  showSocialActions?: boolean
  compactClosedComposer?: boolean
  /** 仅供 Debug 证据面按需打开生活切片；朋友圈产品态不展示该入口。 */
  onMomentSelect?: (moment: MomentItem) => void
  /** 正式与隔离样张共享图片预览，真实图片仍由生产数据提供。 */
  enableImagePreview?: boolean
  /** 已确认的精简装饰；正式人物世界与隔离样张显式采用。 */
  previewChrome?: 'minimal'
  avatarSrc?: string | null
  onTakeToChat?: (opts: { text: string }) => void
}

const TYPE_DOT: Record<string, string> = {
  daily: 'var(--companion-accent-warm)',
  social: 'var(--accent-fg)',
  work: 'var(--warning)',
  mood: 'var(--success)',
  outfit: '#a78bfa',
}

function formatWhen(ms: number): string {
  const d = new Date(ms)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${y}-${m}-${day} ${hh}:${mm}`
}

function formatRelativeWhen(ms: number): string {
  const delta = Math.max(0, Date.now() - ms)
  const minutes = Math.floor(delta / 60_000)
  if (minutes < 1) return '刚刚'
  if (minutes < 60) return `${minutes} 分钟前`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} 小时前`
  const days = Math.floor(hours / 24)
  return `${days} 天前`
}

function typeColor(type: unknown): string {
  if (typeof type !== 'string' || !type) return 'var(--companion-accent-warm)'
  const key = type.toLowerCase()
  return TYPE_DOT[key] || 'var(--companion-accent-warm)'
}


export function MomentsPanel({ roleId: expectedRoleId, onClose, refreshToken, onLoadingChange, previewData, appearance = 'default', hideHeader = false, showSocialActions = false, compactClosedComposer = false, onMomentSelect, enableImagePreview = false, previewChrome, avatarSrc, onTakeToChat }: MomentsPanelProps) {
  const minimalPreviewChrome = previewChrome === 'minimal'
  const isSocialFeed = appearance === 'social-feed' || appearance === 'alice-feed'
  const isAliceFeed = appearance === 'alice-feed'
  const initialCached = !previewData ? readWorldPanelCache<MomentsCachePayload>('moments', expectedRoleId) : null
  const [roleId, setRoleId] = useState(() => previewData?.roleId ?? initialCached?.roleId ?? '')
  const [roleName, setRoleName] = useState(() => previewData?.roleName ?? initialCached?.roleName ?? '')
  const [items, setItems] = useState<MomentItem[]>(() => previewData?.items ?? initialCached?.items ?? [])
  const [summary, setSummary] = useState(() => previewData?.summary ?? initialCached?.summary ?? '')

  const [socialByMomentId, setSocialByMomentId] = useState<Record<string, MomentSocialView>>(() => initialCached?.socialByMomentId ?? {})
  const hasCachedRef = useRef(initialCached !== null)
  const [commentFocusId, setCommentFocusId] = useState<string | null>(null)
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({})
  const [commentErrors, setCommentErrors] = useState<Record<string, string>>({})
  const [replyTargetByMomentId, setReplyTargetByMomentId] = useState<Record<string, { commentId: string; actorName: string } | null>>({})
  const [pendingLikeIds, setPendingLikeIds] = useState<Set<string>>(new Set())
  const [pendingCommentIds, setPendingCommentIds] = useState<Set<string>>(new Set())
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({})

  /**
   * 微信式评论区回复交互：
   * 背景：用户在朋友圈回复特定人物时，微信交互习惯是直接点击评论条目即可进入回复，而非额外放置视觉杂乱的回复按钮。
   * 设计意图：使整条评论项具备按钮角色与点击响应，点击后自动切换对应动态的回复目标并聚焦输入框；放弃独立按钮降低视觉负担。
   * 关键约束：必须保留 aria-label 与键盘无障碍触发，保持评论作者和回复引用高亮；切换时同步输入框 placeholder。
   */
  const handleStartReply = useCallback((momentId: string, target: { commentId: string; actorName: string }) => {
    setReplyTargetByMomentId((current) => ({ ...current, [momentId]: target }))
    setCommentFocusId(momentId)
    setTimeout(() => {
      inputRefs.current[momentId]?.focus()
    }, 50)
  }, [])

  // 点击评论输入区以外任意位置自动收起输入框，同时保留 commentDrafts 内存草稿以便再次点开续写
  useEffect(() => {
    if (!commentFocusId) return
    const handlePointerDownOutside = (event: globalThis.MouseEvent) => {
      const target = event.target as HTMLElement | null
      if (!target) return
      if (target.closest('[data-testid="moment-comment-composer"], [data-testid="moment-comment-button"], [data-testid="moment-comment"]')) {
        return
      }
      setCommentFocusId(null)
    }
    document.addEventListener('mousedown', handlePointerDownOutside)
    return () => document.removeEventListener('mousedown', handlePointerDownOutside)
  }, [commentFocusId])
  const [previewImage, setPreviewImage] = useState<{ items: MomentMediaItem[]; index: number } | null>(null)
  const pendingLikeLock = useRef(new Set<string>())
  const pendingCommentLock = useRef(new Set<string>())
  const [loading, setLoading] = useState(false)
  const lastRefreshToken = useRef(refreshToken)
  useEffect(() => { onLoadingChange?.(loading) }, [loading, onLoadingChange])
  const [loadError, setLoadError] = useState('')
  const readEpoch = useRef(0)
  const roleEpoch = useRef(0)
  const socialEnabled = previewData ? showSocialActions : true

  const openImagePreview = useCallback((items: MomentMediaItem[], index: number) => {
    if (!enableImagePreview) return
    setPreviewImage({ items, index })
  }, [enableImagePreview])

  const load = useCallback(async (opts?: { silent?: boolean }) => {
    const epoch = ++readEpoch.current
    if (previewData) {
      setRoleId(previewData.roleId)
      setRoleName(previewData.roleName)
      setItems(previewData.items)
      setSummary(previewData.summary ?? '')
      setSocialByMomentId(Object.fromEntries(previewData.items.map((item) => [item.id, emptyMomentSocial()])))
      setLoading(false)
      return
    }
    if (!window.electronAPI?.companion) {
      setLoadError('朋友圈需要桌面连接，请重新打开应用后重试。')
      setLoading(false)
      return
    }
    const silent = Boolean(opts?.silent && hasCachedRef.current)
    if (!silent) setLoading(true)
    setLoadError('')
    try {
      const [active, moments, status] = await Promise.all([
        window.electronAPI.companion.getActive(),
        window.electronAPI.companion.getMoments({ limit: 80 }),
        window.electronAPI.companion.catchupStatus(),
      ])
      const current = await window.electronAPI.companion.getActive()
      if (epoch !== readEpoch.current) return
      if (active.id !== moments.roleId || current.id !== moments.roleId
        || moments.items.some((item) => item.roleId !== moments.roleId)) {
        invalidateWorldPanelCache('moments')
        hasCachedRef.current = false
        setItems([])
        setSocialByMomentId({})
        setPreviewImage(null)
        setLoadError('人物已切换，请重新读取朋友圈。')
        return
      }
      const nextSocial = moments.socialByMomentId ?? {}
      const nextSummary = status.catchupSummary || ''
      setRoleId(moments.roleId)
      setRoleName(active.name)
      setItems(moments.items)
      setSummary(nextSummary)
      setSocialByMomentId(nextSocial)
      writeWorldPanelCache<MomentsCachePayload>('moments', moments.roleId, {
        roleId: moments.roleId,
        roleName: active.name,
        items: moments.items,
        summary: nextSummary,
        socialByMomentId: nextSocial,
      })
      hasCachedRef.current = true
    } catch {
      if (epoch === readEpoch.current && !silent) setLoadError('朋友圈读取失败，请重试。')
    } finally {
      if (epoch === readEpoch.current && !silent) setLoading(false)
    }
  }, [previewData])

  useEffect(() => {
    void load({ silent: hasCachedRef.current })
    return () => { readEpoch.current++; roleEpoch.current++ }
  }, [load])

  useEffect(() => {
    if (refreshToken === undefined || refreshToken === lastRefreshToken.current) return
    lastRefreshToken.current = refreshToken
    void load()
  }, [load, refreshToken])

  useEffect(() => {
    if (previewData || !window.electronAPI?.companion.onRoleChanged) return
    return window.electronAPI.companion.onRoleChanged(() => {
      roleEpoch.current++
      invalidateWorldPanelCache('moments')
      hasCachedRef.current = false
      setItems([])
      setRoleId('')
      setRoleName('')
      setSummary('')

      setSocialByMomentId({})
      setCommentFocusId(null)
      setCommentDrafts({})
      setCommentErrors({})
      setPreviewImage(null)
      pendingLikeLock.current.clear()
      pendingCommentLock.current.clear()
      setPendingLikeIds(new Set())
      setPendingCommentIds(new Set())
      void load()
    })
  }, [load, previewData])

  useEffect(() => {
    if (previewData || !window.electronAPI?.companion.onMomentUpdated) return
    return window.electronAPI.companion.onMomentUpdated((payload) => {
      if (roleId && payload.roleId && payload.roleId !== roleId) return
      void load()
    })
  }, [load, previewData, roleId])

  useEffect(() => {
    if (previewData || !window.electronAPI?.companion.onMomentTip) return
    return window.electronAPI.companion.onMomentTip((payload) => {
      if (roleId && payload.roleId && payload.roleId !== roleId) return
      void load()
    })
  }, [load, previewData, roleId])

  const patchSocial = useCallback((momentId: string, social: MomentSocialView) => {
    setSocialByMomentId((current) => ({ ...current, [momentId]: social }))
  }, [])

  const handleToggleLike = useCallback(async (momentId: string) => {
    if (!socialEnabled || pendingLikeLock.current.has(momentId)) return
    if (previewData) {
      setSocialByMomentId((current) => {
        const prev = current[momentId] ?? emptyMomentSocial()
        const liked = !prev.liked
        return {
          ...current,
          [momentId]: {
            ...prev,
            liked,
            likeCount: liked ? 1 : 0,
            like: liked ? { id: `preview-like-${momentId}`, createdAt: Date.now() } : undefined,
          },
        }
      })
      return
    }
    if (!window.electronAPI?.companion.toggleMomentLike) return
    pendingLikeLock.current.add(momentId)
    const epoch = roleEpoch.current
    setPendingLikeIds((current) => new Set(current).add(momentId))
    try {
      const result = await window.electronAPI.companion.toggleMomentLike(momentId)
      if (epoch !== roleEpoch.current) return
      if (!result.ok) {
        setCommentErrors((current) => ({ ...current, [momentId]: result.error }))
        return
      }
      setCommentErrors((current) => ({ ...current, [momentId]: '' }))
      patchSocial(momentId, result.social)
    } catch {
      if (epoch === roleEpoch.current) setCommentErrors((current) => ({ ...current, [momentId]: '点赞未完成，请重试。' }))
    } finally {
      if (epoch === roleEpoch.current) {
        pendingLikeLock.current.delete(momentId)
        setPendingLikeIds((current) => {
          const next = new Set(current)
          next.delete(momentId)
          return next
        })
      }
    }
  }, [patchSocial, previewData, socialEnabled])

  const handleSubmitComment = useCallback(async (momentId: string) => {
    if (!socialEnabled || pendingCommentLock.current.has(momentId)) return
    const draft = commentDrafts[momentId] ?? ''
    const replyTarget = replyTargetByMomentId[momentId]
    if (previewData) {
      const normalized = normalizeMomentCommentText(draft)
      if (!normalized.ok) {
        setCommentErrors((current) => ({ ...current, [momentId]: normalized.error }))
        return
      }
      const text = normalized.text
      setSocialByMomentId((current) => {
        const prev = current[momentId] ?? emptyMomentSocial()
        const comments = [
          ...prev.comments,
          {
            id: `preview-comment-${Date.now()}`,
            actorName: '我',
            replyToActorName: replyTarget?.actorName ?? null,
            parentInteractionId: replyTarget?.commentId ?? null,
            text,
            createdAt: Date.now(),
          },
        ]
        return { ...current, [momentId]: { ...prev, comments, commentCount: comments.length } }
      })
      setCommentDrafts((current) => ({ ...current, [momentId]: '' }))
      setCommentErrors((current) => ({ ...current, [momentId]: '' }))
      setReplyTargetByMomentId((current) => ({ ...current, [momentId]: null }))
      setCommentFocusId((current) => (current === momentId ? null : current))
      return
    }
    if (!window.electronAPI?.companion.addMomentComment) return
    pendingCommentLock.current.add(momentId)
    const epoch = roleEpoch.current
    setPendingCommentIds((current) => new Set(current).add(momentId))
    try {
      const result = await window.electronAPI.companion.addMomentComment(momentId, draft, {
        parentInteractionId: replyTarget?.commentId ?? null,
        replyToActorName: replyTarget?.actorName ?? null,
      })
      if (epoch !== roleEpoch.current) return
      if (!result.ok) {
        setCommentErrors((current) => ({ ...current, [momentId]: result.error }))
        return
      }
      patchSocial(momentId, result.social)
      setCommentDrafts((current) => ({ ...current, [momentId]: '' }))
      setCommentErrors((current) => ({ ...current, [momentId]: '' }))
      setReplyTargetByMomentId((current) => ({ ...current, [momentId]: null }))
      setCommentFocusId((current) => (current === momentId ? null : current))
    } catch {
      if (epoch === roleEpoch.current) setCommentErrors((current) => ({ ...current, [momentId]: '评论未发送，请重试。' }))
    } finally {
      if (epoch === roleEpoch.current) {
        pendingCommentLock.current.delete(momentId)
        setPendingCommentIds((current) => {
          const next = new Set(current)
          next.delete(momentId)
          return next
        })
      }
    }
  }, [commentDrafts, patchSocial, previewData, replyTargetByMomentId, socialEnabled])

  const handleCommentKey = useCallback((event: KeyboardEvent<HTMLInputElement>, momentId: string) => {
    if (event.key === 'Backspace' && !(commentDrafts[momentId] ?? '') && replyTargetByMomentId[momentId]) {
      // 微信交互对齐：草稿为空时按退格键取消对特定人物的回复，恢复为对动态的根评论
      setReplyTargetByMomentId((current) => ({ ...current, [momentId]: null }))
      return
    }
    if (event.key === 'Escape') {
      setReplyTargetByMomentId((current) => ({ ...current, [momentId]: null }))
      setCommentFocusId((current) => (current === momentId ? null : current))
      return
    }
    if (event.key !== 'Enter' || event.shiftKey) return
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    event.preventDefault()
    void handleSubmitComment(momentId)
  }, [commentDrafts, handleSubmitComment, replyTargetByMomentId])

  return (
    <div className={`flex h-full flex-col ${isSocialFeed ? 'moments-social-feed' : ''} ${isAliceFeed ? 'moments-alice-feed' : ''}`} data-testid="moments-panel">
      {!hideHeader && (
        <div className="flex items-center justify-between border-b px-4 py-3" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="flex items-center gap-2">
            <Newspaper size={16} style={{ color: 'var(--companion-accent-warm)' }} />
            <div>
              <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>朋友圈</div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {roleName || roleId || '活跃主角'} · 最近生活
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <IconButton size={28} label="刷新朋友圈" onClick={() => void load()} className="transition hover:bg-[var(--hover-overlay)]" style={{ color: 'var(--text-muted)' }}>
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            </IconButton>
            <IconButton size={28} label="关闭朋友圈" onClick={onClose} className="transition hover:bg-[var(--hover-overlay)]" style={{ color: 'var(--text-muted)' }}>
              <X size={14} />
            </IconButton>
          </div>
        </div>
      )}

      <div className={loadError ? `flex-1 ${hideHeader ? '' : 'overflow-y-auto scrollbar-hover '}${LAYOUT_CLASSES.gutter} ${LAYOUT_CLASSES.block}` : isSocialFeed ? `flex-1 ${hideHeader ? '' : 'overflow-y-auto scrollbar-hover '}px-[var(--layout-gutter-small,1.25rem)] py-4` : `flex-1 ${hideHeader ? '' : 'overflow-y-auto scrollbar-hover '}px-4 py-3`} data-testid="moments-content-scroll">
        <div style={isSocialFeed ? readingContentStyle('world') : undefined}>

        {!isSocialFeed && summary ? (
          <div className="mb-4 rounded-lg border px-3 py-2.5 text-[12px] leading-relaxed" style={{ borderColor: 'var(--companion-catchup-border)', background: 'var(--companion-catchup-bg)', color: 'var(--text-secondary)' }}>
            <div className="mb-1 text-[10px] font-medium uppercase tracking-wide" style={{ color: 'var(--companion-accent-warm)' }}>最近的生活</div>
            {summary}
          </div>
        ) : null}

        {loadError ? <ErrorState className="mb-4" title="朋友圈未能读取" description={loadError}
          action={<ActionButton onClick={() => void load()} disabled={loading}>重新读取朋友圈</ActionButton>} /> : null}
        {items.length === 0 && !loading && !loadError ? (
          <div className="flex min-h-28 items-center justify-center py-8 text-center text-[13px]" style={{ color: 'var(--text-muted)' }}>还没有新的动态。</div>
        ) : (
          <ul className={isSocialFeed ? 'space-y-[var(--layout-section,1.25rem)]' : 'space-y-3'}>
            {items.map((m) => {
              const type = typeof m.meta?.type === 'string' ? m.meta.type : ''
              const location = typeof m.meta?.location === 'string' ? m.meta.location : ''
              const interactions = parseCastInteractions(m.meta || {})
              const social = socialByMomentId[m.id] ?? emptyMomentSocial()
              const comments = mergeMomentComments(interactions, social.comments)
              const commentOpen = commentFocusId === m.id
              const likePending = pendingLikeIds.has(m.id)
              const commentPending = pendingCommentIds.has(m.id)
              if (isSocialFeed) {
                return (
                  <li key={m.id} data-testid={isAliceFeed ? 'moment-post' : undefined} className={isAliceFeed ? 'moments-alice-post' : 'border-b pb-5'} style={isAliceFeed ? { padding: 'var(--layout-post-padding,1.15rem 1.25rem 1rem)' } : { borderColor: 'var(--border-subtle)' }}>
                    <div className="flex items-start gap-2.5">
                      <CompanionAvatar
                        src={avatarSrc}
                        name={roleName || '伙伴'}
                        role="assistant"
                        size={isAliceFeed ? 'md' : 'sm'}
                        className="shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-[13px] font-semibold" style={{ color: isAliceFeed ? 'var(--text-primary)' : 'var(--accent-fg)' }}>{roleName || '小林'}</div>
                          {!isAliceFeed ? (
                            <IconButton size={28} label="动态选项" className="transition hover:bg-[var(--hover-overlay)]" style={{ color: 'var(--text-muted)' }}>
                              <MoreHorizontal size={14} />
                            </IconButton>
                          ) : null}
                        </div>
                        <div className="mt-0.5 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                          {isAliceFeed ? formatRelativeWhen(m.publishedAt) : formatWhen(m.publishedAt)}{!isAliceFeed && location ? ` · ${location}` : ''}
                        </div>
                        <p className="mt-2 text-[13px] leading-6" style={{ color: 'var(--text-primary)' }}>{m.text}</p>
                        {!previewData && m.imageIds?.length ? <MomentImageGrid momentId={m.id} imageIds={m.imageIds} enabled={enableImagePreview} /> : previewData && m.media?.length ? (
                          <div
                            className={`moments-alice-media mt-2.5 grid gap-1.5 ${m.media.length === 1 ? 'grid-cols-1' : m.media.length === 2 ? 'grid-cols-2' : 'grid-cols-3'}`}
                            data-testid="moment-media"
                          >
                            {m.media.slice(0, 9).map((media, index) => (
                              <button
                                key={`${media.src}-${index}`}
                                type="button"
                                className="group relative block w-full min-w-0 appearance-none border-0 bg-transparent p-0 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent-fg)]"
                                aria-label={enableImagePreview ? `预览图片：${media.alt}` : media.alt}
                                data-testid="moment-media-trigger"
                                onClick={() => openImagePreview(m.media!.slice(0, 9), index)}
                              >
                                <img
                                  src={media.src}
                                  alt={media.alt}
                                  loading="lazy"
                                  decoding="async"
                                  className="moments-alice-media-image block w-full object-cover"
                                  data-testid="moment-media-image"
                                />
                                {enableImagePreview ? (
                                  <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/0 text-white opacity-0 transition group-hover:bg-black/15 group-hover:opacity-100 group-focus-visible:opacity-100">
                                    {!minimalPreviewChrome && <ZoomIn size={18} strokeWidth={1.8} aria-hidden="true" />}
                                  </span>
                                ) : null}
                              </button>
                            ))}
                          </div>
                        ) : null}
                        {isAliceFeed && location ? (
                          <div className="moments-alice-location mt-1.5 inline-flex items-center gap-1 text-[10px]" data-testid="moment-location" style={{ color: 'var(--text-muted)' }}>
                            <MapPin size={11} strokeWidth={1.8} aria-hidden="true" />
                            <span>{location}</span>
                          </div>
                        ) : null}
                        {onMomentSelect ? (
                          <div className="mt-3">
                            <ActionButton
                              variant="plain"
                              data-testid="moment-life-slice-button"
                              onClick={() => onMomentSelect(m)}
                              className="gap-1 px-0 text-[11px]"
                            >
                              查看生活切片
                              <span aria-hidden="true">›</span>
                            </ActionButton>
                          </div>
                        ) : null}
                        {(social.liked || comments.length > 0) ? (
                          <div className="mt-2.5 space-y-1.5 rounded-lg px-3 py-2 text-[11px]" style={{ background: 'var(--bg-secondary)', color: 'var(--text-secondary)' }}>
                            {social.liked && (
                              <div className="flex items-center gap-1.5 text-[11px]">
                                <Heart size={12} fill="currentColor" style={{ color: 'var(--danger)' }} aria-hidden="true" />
                                <span className="font-medium" style={{ color: 'var(--accent-fg)' }}>我</span>
                              </div>
                            )}
                            {social.liked && comments.length > 0 && (
                              <div className="border-t" style={{ borderColor: 'color-mix(in srgb, var(--border-subtle) 65%, transparent)' }} />
                            )}
                            {comments.length > 0 && (
                              <ul className="space-y-1">
                                {comments.map((c) => (
                                  <li
                                    key={c.key}
                                    data-testid="moment-comment"
                                    data-comment-source={c.source}
                                    role={socialEnabled ? 'button' : undefined}
                                    tabIndex={socialEnabled ? 0 : undefined}
                                    aria-label={socialEnabled ? `回复 ${c.actorName}` : undefined}
                                    title={socialEnabled ? `回复 ${c.actorName}` : undefined}
                                    onClick={socialEnabled ? () => handleStartReply(m.id, { commentId: c.id ?? c.key, actorName: c.actorName }) : undefined}
                                    onKeyDown={socialEnabled ? (event) => {
                                      if (event.key === 'Enter' || event.key === ' ') {
                                        event.preventDefault()
                                        handleStartReply(m.id, { commentId: c.id ?? c.key, actorName: c.actorName })
                                      }
                                    } : undefined}
                                    className={`leading-snug break-words ${socialEnabled ? 'cursor-pointer rounded px-1.5 -mx-1.5 py-0.5 transition-colors hover:bg-[var(--hover-overlay)] active:opacity-75 focus-visible:outline focus-visible:outline-1 focus-visible:outline-[var(--accent-fg)]' : ''}`}
                                  >
                                    <span style={{ color: 'var(--accent-fg)', fontWeight: 500 }}>{c.actorName}</span>
                                    {c.replyToActorName ? (
                                      <>
                                        <span className="mx-1 text-[10px]" style={{ color: 'var(--text-muted)' }}>回复</span>
                                        <span style={{ color: 'var(--accent-fg)' }}>@{c.replyToActorName}</span>
                                      </>
                                    ) : null}
                                    <span>：{c.text || '赞'}</span>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        ) : null}
                        {socialEnabled && (
                          <div className="moments-alice-actions mt-3 border-t pt-2" data-testid="moment-social-actions" style={{ borderColor: 'color-mix(in srgb, var(--border-subtle) 65%, transparent)' }}>
                            <div className="flex items-center justify-start gap-1">
                              <ActionButton
                                variant="plain"
                                aria-label={social.liked ? '取消赞' : '赞'}
                                data-testid="moment-like-button"
                                disabled={likePending}
                                onClick={() => void handleToggleLike(m.id)}
                                className={`moments-alice-action moments-alice-action-like gap-1.5 rounded-lg${social.liked ? ' is-active' : ''}`}
                              >
                                <Heart size={13} fill={social.liked ? 'currentColor' : 'none'} aria-hidden="true" />
                                <span aria-hidden="true">{social.liked ? '1' : '赞'}</span>
                              </ActionButton>
                              <ActionButton
                                variant="plain"
                                aria-label="评论"
                                aria-pressed={commentOpen}
                                data-testid="moment-comment-button"
                                onClick={() => {
                                  setCommentFocusId((current) => {
                                    if (current === m.id) {
                                      if (replyTargetByMomentId[m.id]) {
                                        setReplyTargetByMomentId((cur) => ({ ...cur, [m.id]: null }))
                                        setTimeout(() => inputRefs.current[m.id]?.focus(), 50)
                                        return m.id
                                      }
                                      return null
                                    }
                                    setReplyTargetByMomentId((cur) => ({ ...cur, [m.id]: null }))
                                    setTimeout(() => inputRefs.current[m.id]?.focus(), 50)
                                    return m.id
                                  })
                                }}
                                className={`moments-alice-action gap-1.5 rounded-lg${commentOpen ? ' is-active' : ''}`}
                              >
                                <MessageCircle size={13} aria-hidden="true" />
                                <span aria-hidden="true">{comments.length || '评论'}</span>
                              </ActionButton>
                              {onTakeToChat && (
                                <ActionButton
                                  variant="plain"
                                  aria-label="和TA聊聊"
                                  data-testid="moment-chat-button"
                                  onClick={() => {
                                    const excerpt = m.text.trim().slice(0, 36)
                                    onTakeToChat({ text: `关于动态「${excerpt}${m.text.trim().length > 36 ? '...' : ''}」：` })
                                  }}
                                  className="moments-alice-action moments-alice-action-chat gap-1.5 rounded-lg"
                                >
                                  <MessageSquareShare size={13} aria-hidden="true" />
                                  <span aria-hidden="true">聊聊</span>
                                </ActionButton>
                              )}
                            </div>
                            {(!compactClosedComposer || commentOpen) && (
                              <div
                                className="mt-2 flex items-center gap-2 rounded-xl border px-3 py-1.5"
                                style={{
                                  background: commentOpen ? 'var(--bg-secondary)' : 'transparent',
                                  borderColor: commentOpen ? 'var(--border-subtle)' : 'transparent',
                                  visibility: commentOpen ? 'visible' : 'hidden',
                                  pointerEvents: commentOpen ? 'auto' : 'none',
                                }}
                                data-testid="moment-comment-composer"
                              >
                                {replyTargetByMomentId[m.id] && (
                                  <span className="shrink-0 whitespace-nowrap text-xs font-medium" style={{ color: 'var(--accent-fg)' }}>
                                    回复 {replyTargetByMomentId[m.id]!.actorName}：
                                  </span>
                                )}
                                <TextField
                                  appearance="embedded"
                                  ref={(el: HTMLInputElement | null) => { inputRefs.current[m.id] = el }}
                                  value={commentDrafts[m.id] ?? ''}
                                  onChange={(event: ChangeEvent<HTMLInputElement>) => setCommentDrafts((current) => ({ ...current, [m.id]: event.target.value }))}
                                  onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => handleCommentKey(event, m.id)}
                                  placeholder={replyTargetByMomentId[m.id] ? '写下回复…' : '写评论…'}
                                  disabled={commentPending}
                                  aria-hidden={!commentOpen}
                                  tabIndex={commentOpen ? 0 : -1}
                                  data-testid="moment-comment-input"
                                  className="h-7 min-w-0 flex-1 text-xs"
                                />
                                <ActionButton
                                  size="sm"
                                  tone="accent"
                                  onClick={() => void handleSubmitComment(m.id)}
                                  disabled={commentPending || !(commentDrafts[m.id] ?? '').trim()}
                                  aria-hidden={!commentOpen}
                                  tabIndex={commentOpen ? 0 : -1}
                                  data-testid="moment-comment-submit"
                                >
                                  发送
                                </ActionButton>
                              </div>
                            )}

                            {commentOpen && commentErrors[m.id] && <p className="mt-1 text-[10px]" data-testid="moment-comment-error" style={{ color: 'var(--danger)' }}>{commentErrors[m.id]}</p>}
                          </div>
                        )}
                      </div>
                    </div>
                  </li>
                )
              }
              return (
                <li key={m.id} className="companion-life-card rounded-xl border px-3.5 py-3" style={{ borderColor: 'var(--card-border)', background: 'var(--card-bg)', boxShadow: 'var(--companion-shadow-card)' }}>
                  <div className="mb-1.5 flex items-center gap-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    <span className="inline-block h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: typeColor(type) }} aria-hidden />
                    <span>{formatWhen(m.publishedAt)}</span>
                    {type ? <span>· {type}</span> : null}
                    {location ? <span>· {location}</span> : null}
                  </div>
                  <div className="text-[13px] leading-relaxed" style={{ color: 'var(--text-primary)' }}>{m.text}</div>
                  {comments.length ? (
                    <ul className="mt-2 space-y-1 border-t pt-2" style={{ borderColor: 'var(--border-subtle)' }}>
                      {comments.map((c) => (
                        <li
                          key={c.key}
                          data-testid="moment-comment"
                          data-comment-source={c.source}
                          role={socialEnabled ? 'button' : undefined}
                          tabIndex={socialEnabled ? 0 : undefined}
                          aria-label={socialEnabled ? `回复 ${c.actorName}` : undefined}
                          onClick={socialEnabled ? () => handleStartReply(m.id, { commentId: c.id ?? c.key, actorName: c.actorName }) : undefined}
                          onKeyDown={socialEnabled ? (event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault()
                              handleStartReply(m.id, { commentId: c.id ?? c.key, actorName: c.actorName })
                            }
                          } : undefined}
                          className={`text-[11px] leading-snug break-words ${socialEnabled ? 'cursor-pointer rounded px-1.5 -mx-1.5 py-0.5 transition-colors hover:bg-[var(--hover-overlay)] active:opacity-75 focus-visible:outline focus-visible:outline-1 focus-visible:outline-[var(--companion-accent-warm)]' : ''}`}
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          <span style={{ color: 'var(--companion-accent-warm)', fontWeight: 500 }}>{c.actorName}</span>
                          {c.replyToActorName ? (
                            <>
                              <span className="mx-1 text-[10px]" style={{ color: 'var(--text-muted)' }}>回复</span>
                              <span style={{ color: 'var(--companion-accent-warm)' }}>@{c.replyToActorName}</span>
                            </>
                          ) : null}
                          <span>：{c.text || '赞'}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              )
            })}
          </ul>
        )}
        {isSocialFeed && !minimalPreviewChrome && <p className="pt-5 text-center text-[10px]" style={{ color: 'var(--text-muted)' }}>最近的生活动态</p>}
        </div>
      </div>
      <ImageViewer
        items={previewImage?.items ?? []}
        initialIndex={previewImage?.index ?? 0}
        open={enableImagePreview && previewImage !== null}
        onClose={() => setPreviewImage(null)}
      />
    </div>
  )
}
