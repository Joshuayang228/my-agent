/**
 * 最左侧 54px 极窄图标导轨（NavigationRail）。
 *
 * 背景：原单层侧栏底部塞入 4 个功能按钮，挤压会话列表且无法一键直达「朋友圈 / 日记 / 礼物」等高频生活面。
 * 设计意图：对齐 ChatGPT / Codex 双层侧栏质感：
 *   1. 顶部固定 36×36 伙伴头像切换入口，图标统一放大至 20px（38×38 圆角热区），行间距舒展透气；
 *   2. 悬停即时亮起圆角底色并在右侧 0 延迟浮现胶囊 Tooltip；
 *   3. 已有快捷入口时不再重复展示冗余的「人物世界」图标（仅在用户取消全部快捷入口时兜底显示）；
 *   4. 底部 Debug / Playground / 设置统一采用 20px 极简几何图标（Terminal / Layers / Settings）。
 * 关键约束：外层禁止 overflow-hidden 以免裁切自定义浮层与悬浮提示；快捷入口清单持久化于 localStorage。
 */

import { createElement, useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react'
import {
  ArrowUpRight,
  Check,
  Clock,
  GripVertical,
  Layers,
  MessageCircle,
  MoreHorizontal,
  Settings,
  Sparkles,
  Terminal,
} from 'lucide-react'
import type { ShellView } from './SecondaryNav'
import { isWorldView, type WorldTab } from './WorldHub'
import { CompanionAvatar } from '../CompanionAvatar'
import { ActionButton } from '../foundation/ActionButton'
import { Badge } from '../foundation/Badge'
import { PopoverSurface, computeViewportSafePosition, type AnchorRectLike } from '../foundation/PopoverSurface'
import { Tooltip } from '../foundation/Tooltip'
import { getWorldSurfaceIcon } from '../../shared/icon-registry'

export type RailShortcutId = 'scheduler' | WorldTab

export interface RailWorldShortcutOption {
  id: RailShortcutId
  label: string
  icon: ReactNode
}

export const RAIL_WORLD_SHORTCUT_OPTIONS: readonly RailWorldShortcutOption[] = [
  { id: 'scheduler', label: '定时任务', icon: createElement(Clock, { size: 20, strokeWidth: 1.65 }) },
  { id: 'moments', label: '朋友圈', icon: createElement(getWorldSurfaceIcon('moments'), { size: 20, strokeWidth: 1.65 }) },
  { id: 'journal', label: '日记', icon: createElement(getWorldSurfaceIcon('journal'), { size: 20, strokeWidth: 1.65 }) },
  { id: 'keepsakes', label: '礼物', icon: createElement(getWorldSurfaceIcon('keepsakes'), { size: 20, strokeWidth: 1.65 }) },
  { id: 'wardrobe', label: '衣柜', icon: createElement(getWorldSurfaceIcon('wardrobe'), { size: 20, strokeWidth: 1.65 }) },
  { id: 'culture', label: '文化角', icon: createElement(getWorldSurfaceIcon('culture'), { size: 20, strokeWidth: 1.65 }) },
  { id: 'home', label: '家居', icon: createElement(getWorldSurfaceIcon('home'), { size: 20, strokeWidth: 1.65 }) },
  { id: 'cast', label: '通讯录', icon: createElement(getWorldSurfaceIcon('cast'), { size: 20, strokeWidth: 1.65 }) },
  { id: 'footprints', label: '足迹', icon: createElement(getWorldSurfaceIcon('footprints'), { size: 20, strokeWidth: 1.65 }) },
]

export const DEFAULT_RAIL_WORLD_SHORTCUTS: readonly RailShortcutId[] = ['scheduler', 'moments', 'journal', 'keepsakes']
export const RAIL_WORLD_SHORTCUTS_STORAGE_KEY = 'my-agent:rail-world-shortcuts'
const RAIL_SCHEDULER_MIGRATED_KEY = 'my-agent:rail-scheduler-migrated-v1'

const VALID_SHORTCUT_IDS = new Set<RailShortcutId>(RAIL_WORLD_SHORTCUT_OPTIONS.map((o) => o.id))

export function loadRailWorldShortcuts(): RailShortcutId[] {
  try {
    const raw = localStorage.getItem(RAIL_WORLD_SHORTCUTS_STORAGE_KEY)
    if (!raw) return [...DEFAULT_RAIL_WORLD_SHORTCUTS]
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return [...DEFAULT_RAIL_WORLD_SHORTCUTS]
    const valid = Array.from(
      new Set(parsed.filter((id): id is RailShortcutId => typeof id === 'string' && VALID_SHORTCUT_IDS.has(id as RailShortcutId))),
    )
    // 一次性平滑迁移：老用户存量快捷列表不含 scheduler 时，自动插入「对话」正下方；后续取消勾选永久记住。
    if (!valid.includes('scheduler') && !localStorage.getItem(RAIL_SCHEDULER_MIGRATED_KEY)) {
      const migrated: RailShortcutId[] = ['scheduler', ...valid]
      localStorage.setItem(RAIL_SCHEDULER_MIGRATED_KEY, '1')
      localStorage.setItem(RAIL_WORLD_SHORTCUTS_STORAGE_KEY, JSON.stringify(migrated))
      return migrated
    }
    return valid
  } catch {
    return [...DEFAULT_RAIL_WORLD_SHORTCUTS]
  }
}

export function saveRailWorldShortcuts(shortcuts: readonly RailShortcutId[]): void {
  try {
    localStorage.setItem(RAIL_SCHEDULER_MIGRATED_KEY, '1')
    localStorage.setItem(RAIL_WORLD_SHORTCUTS_STORAGE_KEY, JSON.stringify(shortcuts))
  } catch {
    // 忽略受限环境存储失败
  }
}

export function reorderRailShortcuts(
  list: readonly RailShortcutId[],
  sourceId: RailShortcutId,
  targetId: RailShortcutId,
): RailShortcutId[] {
  if (sourceId === targetId) return [...list]
  const from = list.indexOf(sourceId)
  const to = list.indexOf(targetId)
  if (from === -1 || to === -1) return [...list]
  const next = [...list]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved)
  return next
}

export function NavigationRail({
  personaName,
  avatarSrc,
  activeRoleId,
  statusSummary,
  statusMetrics,
  protagonists = [],
  onSwitchRole,
  activeView,
  activeWorldTab,
  worldShortcuts,
  onChangeWorldShortcuts,
  onOpenShelf,
  onNavigate,
  onOpenWorldTab,
  developerMode = false,
  unreadMomentsCount = 0,
  activeBgTaskCount = 0,
  frosted = false,
  showRightBorder = false,
}: {
  personaName: string
  avatarSrc?: string | null
  activeRoleId?: string
  statusSummary?: string
  statusMetrics?: {
    mood: number
    energy: number
    socialNeed: number
    relationshipSignal: number | null
    relationshipPhase: string | null
  }
  protagonists?: ReadonlyArray<{ id: string; name: string; avatarSrc?: string | null }>
  onSwitchRole?: (roleId: string) => void
  activeView: ShellView
  activeWorldTab: WorldTab
  worldShortcuts: readonly RailShortcutId[]
  onChangeWorldShortcuts: (next: RailShortcutId[]) => void
  onOpenShelf: () => void
  onNavigate: (view: ShellView) => void
  onOpenWorldTab: (tab: WorldTab) => void
  developerMode?: boolean
  unreadMomentsCount?: number
  activeBgTaskCount?: number
  frosted?: boolean
  /** 旁侧会话栏展开时不画中间分割竖线，两栏同底色自然融为一体；仅在会话栏收起时显式画右边界 */
  showRightBorder?: boolean
}) {
  const [customizeOpen, setCustomizeOpen] = useState(false)
  const [anchorRect, setAnchorRect] = useState<AnchorRectLike | null>(null)
  const [avatarHoverOpen, setAvatarHoverOpen] = useState(false)
  const [avatarPinned, setAvatarPinned] = useState(false)
  const [avatarAnchorRect, setAvatarAnchorRect] = useState<AnchorRectLike | null>(null)
  const [draggingId, setDraggingId] = useState<RailShortcutId | null>(null)
  const [draftOrder, setDraftOrder] = useState<RailShortcutId[] | null>(null)
  const draftOrderRef = useRef<RailShortcutId[] | null>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const avatarTriggerRef = useRef<HTMLDivElement>(null)
  const avatarCloseTimerRef = useRef<number | null>(null)

  const avatarCardOpen = avatarHoverOpen || avatarPinned

  const cancelAvatarClose = () => {
    if (avatarCloseTimerRef.current !== null) {
      window.clearTimeout(avatarCloseTimerRef.current)
      avatarCloseTimerRef.current = null
    }
  }

  const openAvatarHover = () => {
    cancelAvatarClose()
    setAvatarHoverOpen(true)
  }

  const scheduleAvatarHoverClose = () => {
    cancelAvatarClose()
    if (avatarPinned) return
    avatarCloseTimerRef.current = window.setTimeout(() => {
      setAvatarHoverOpen(false)
      avatarCloseTimerRef.current = null
    }, 180)
  }

  const closeAvatarCard = () => {
    cancelAvatarClose()
    setAvatarHoverOpen(false)
    setAvatarPinned(false)
  }

  useEffect(() => () => cancelAvatarClose(), [])

  useEffect(() => {
    if (!avatarCardOpen) {
      setAvatarAnchorRect(null)
      return
    }
    const updateAvatarAnchor = () => {
      const rect = avatarTriggerRef.current?.getBoundingClientRect()
      if (rect) setAvatarAnchorRect({ top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left })
    }
    updateAvatarAnchor()
    window.addEventListener('resize', updateAvatarAnchor)
    return () => window.removeEventListener('resize', updateAvatarAnchor)
  }, [avatarCardOpen])

  const setLiveDraft = (next: RailShortcutId[] | null) => {
    draftOrderRef.current = next
    setDraftOrder(next)
  }

  useEffect(() => {
    if (!customizeOpen) {
      setAnchorRect(null)
      return
    }
    const updateAnchor = () => {
      const rect = popoverRef.current?.getBoundingClientRect()
      if (rect) setAnchorRect({ top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left })
    }
    updateAnchor()
    window.addEventListener('resize', updateAnchor)
    return () => window.removeEventListener('resize', updateAnchor)
  }, [customizeOpen, worldShortcuts.length])

  useEffect(() => {
    if (!draggingId) return
    const clearDrag = () => {
      setDraggingId(null)
      setLiveDraft(null)
    }
    window.addEventListener('dragend', clearDrag)
    window.addEventListener('blur', clearDrag)
    return () => {
      window.removeEventListener('dragend', clearDrag)
      window.removeEventListener('blur', clearDrag)
    }
  }, [draggingId])

  const activeShortcuts = draftOrder ?? worldShortcuts

  const shortcutItems = activeShortcuts
    .map((id) => RAIL_WORLD_SHORTCUT_OPTIONS.find((opt) => opt.id === id))
    .filter((item): item is RailWorldShortcutOption => Boolean(item))

  const hasWorldShortcut = shortcutItems.some((item) => item.id !== 'scheduler')
  const inWorld = isWorldView(activeView)

  // 弹层清单：已勾选的按当前导轨顺序排在前面（可拖拽调整顺序），未勾选的按默认顺序排在后面。
  const orderedPopoverOptions: RailWorldShortcutOption[] = [
    ...shortcutItems,
    ...RAIL_WORLD_SHORTCUT_OPTIONS.filter((opt) => !activeShortcuts.includes(opt.id)),
  ]

  const toggleShortcut = (id: RailShortcutId) => {
    const exists = worldShortcuts.includes(id)
    const next = exists
      ? worldShortcuts.filter((item) => item !== id)
      : [...worldShortcuts, id]
    onChangeWorldShortcuts(next)
  }

  const startDrag = (id: RailShortcutId, event: DragEvent<HTMLElement>) => {
    setDraggingId(id)
    setLiveDraft([...worldShortcuts])
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', id)
  }

  const previewReorder = (targetId: RailShortcutId, event: DragEvent<HTMLElement>) => {
    if (!draggingId) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    if (draggingId === targetId) return
    const current = draftOrderRef.current ?? [...worldShortcuts]
    const next = reorderRailShortcuts(current, draggingId, targetId)
    if (next.some((id, index) => id !== current[index])) {
      setLiveDraft(next)
    }
  }

  const commitDrag = () => {
    const committed = draftOrderRef.current
    if (committed && committed.some((id, index) => id !== worldShortcuts[index])) {
      onChangeWorldShortcuts(committed)
    }
    setDraggingId(null)
    setLiveDraft(null)
  }

  const cancelDrag = () => {
    setDraggingId(null)
    setLiveDraft(null)
  }

  return (
    <nav
      aria-label="主导航导轨"
      data-testid="navigation-rail"
      className={`relative z-[var(--z-floating)] flex w-[54px] shrink-0 flex-col items-center py-3.5 ${showRightBorder ? 'border-r' : ''}`}
      style={{
        background: frosted
          ? 'color-mix(in srgb, var(--card-bg) 22%, transparent)'
          : 'color-mix(in srgb, var(--bg-primary) 42%, var(--card-bg))',
        backdropFilter: frosted ? 'blur(20px) saturate(1.45)' : undefined,
        WebkitBackdropFilter: frosted ? 'blur(20px) saturate(1.45)' : undefined,
        borderColor: 'var(--border-subtle)',
      }}
    >
      {/* 最顶部：当前伙伴头像（Hover 轻浮出状态与换角轻卡，Click 锁定常驻） */}
      <div
        ref={avatarTriggerRef}
        className="relative mb-3.5"
        onMouseEnter={openAvatarHover}
        onMouseLeave={scheduleAvatarHoverClose}
      >
        <button
          type="button"
          onClick={() => {
            cancelAvatarClose()
            setAvatarPinned((prev) => {
              const next = !prev
              if (!next) setAvatarHoverOpen(false)
              return next
            })
          }}
          aria-label={`伙伴状态与切换（当前：${personaName || '伙伴'}）`}
          aria-expanded={avatarCardOpen}
          data-testid="rail-avatar-button"
          className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full transition-transform duration-150 hover:scale-105 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-fg)]"
          style={{
            background: avatarCardOpen ? 'var(--sidebar-hover)' : undefined,
          }}
        >
          <CompanionAvatar
            src={avatarSrc}
            name={personaName || '伙伴'}
            role="assistant"
            size="md"
          />
        </button>

        {(() => {
          const otherRoles = protagonists.filter((role) => role.id !== activeRoleId)
          const safePos = avatarAnchorRect
            ? computeViewportSafePosition(avatarAnchorRect, {
                width: 256,
                estimatedHeight: 240,
                gap: 10,
                margin: 12,
                preferredSide: 'right',
              })
            : null
          const energyPct = statusMetrics ? Math.max(0, Math.min(100, Math.round(statusMetrics.energy))) : null
          const moodPct = statusMetrics ? Math.max(0, Math.min(100, Math.round(statusMetrics.mood))) : null
          return (
            <PopoverSurface
              open={avatarCardOpen}
              onClose={closeAvatarCard}
              containerRef={avatarTriggerRef}
              portal
              anchorRect={avatarAnchorRect}
              preferredSide="right"
              width={256}
              estimatedHeight={240}
              gap={10}
              role="dialog"
              ariaLabel="当前伙伴状态与切换"
              testId="rail-companion-card"
              className="rounded-[var(--radius-card)] p-3 backdrop-blur-md"
              style={{
                background: 'color-mix(in srgb, var(--dropdown-bg, var(--card-bg)) 96%, transparent)',
                ...(safePos ? { top: safePos.top, left: safePos.left, width: 256 } : {}),
              }}
            >
              <div
                onMouseEnter={openAvatarHover}
                onMouseLeave={scheduleAvatarHoverClose}
                className="space-y-3"
              >
                {/* 上半区：当前伙伴此刻状态 */}
                <div className="space-y-2">
                  <div className="flex items-center gap-2.5">
                    <CompanionAvatar
                      src={avatarSrc}
                      name={personaName || '伙伴'}
                      role="assistant"
                      size="md"
                      className="shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                          {personaName || '伙伴'}
                        </span>
                        {statusMetrics?.relationshipPhase && (
                          <Badge tone="neutral">{statusMetrics.relationshipPhase}</Badge>
                        )}
                      </div>
                    </div>
                  </div>

                  {statusSummary && (
                    <p className="text-[12px] leading-5" style={{ color: 'var(--text-secondary)' }}>
                      {statusSummary}
                    </p>
                  )}

                  {energyPct !== null && moodPct !== null && (
                    <div className="grid grid-cols-2 gap-2.5 pt-0.5">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] tabular-nums">
                          <span style={{ color: 'var(--text-muted)' }}>活力</span>
                          <span style={{ color: 'var(--text-secondary)' }}>{energyPct}</span>
                        </div>
                        <div className="h-1 overflow-hidden rounded-full" style={{ background: 'var(--bg-secondary)' }}>
                          <div
                            className="h-full rounded-full transition-all"
                            style={{ width: `${energyPct}%`, background: 'var(--accent)' }}
                          />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] tabular-nums">
                          <span style={{ color: 'var(--text-muted)' }}>心情</span>
                          <span style={{ color: 'var(--text-secondary)' }}>{moodPct}</span>
                        </div>
                        <div className="h-1 overflow-hidden rounded-full" style={{ background: 'var(--bg-secondary)' }}>
                          <div
                            className="h-full rounded-full transition-all"
                            style={{ width: `${moodPct}%`, background: 'var(--success)' }}
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* 下半区：快捷切换伙伴 + 角色架入口 */}
                <div className="space-y-1.5 border-t pt-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
                  {otherRoles.length > 0 && onSwitchRole && (
                    <div className="space-y-1">
                      <div className="px-1 text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                        切换伙伴
                      </div>
                      <div className="space-y-0.5">
                        {otherRoles.slice(0, 5).map((role) => (
                          <ActionButton
                            key={role.id}
                            variant="plain"
                            size="sm"
                            onClick={() => {
                              closeAvatarCard()
                              onSwitchRole(role.id)
                            }}
                            className="w-full !justify-start gap-2 rounded-[var(--radius-sm)] px-1.5 py-1.5 text-[12px]"
                          >
                            <CompanionAvatar
                              src={role.avatarSrc}
                              name={role.name}
                              role="assistant"
                              size="sm"
                              className="shrink-0"
                            />
                            <span className="truncate font-medium" style={{ color: 'var(--text-primary)' }}>
                              {role.name}
                            </span>
                          </ActionButton>
                        ))}
                      </div>
                    </div>
                  )}

                  <ActionButton
                    variant="plain"
                    size="sm"
                    onClick={() => {
                      closeAvatarCard()
                      onOpenShelf()
                    }}
                    data-testid="rail-open-shelf-button"
                    className="w-full !justify-between rounded-[var(--radius-sm)] px-1.5 py-1.5 text-[12px]"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <span>管理角色架</span>
                    <ArrowUpRight size={13} aria-hidden="true" />
                  </ActionButton>
                </div>
              </div>
            </PopoverSurface>
          )
        })()}
      </div>

      {/* 核心导航区：38×38 圆角热区 + 20px 几何图标 + 避免朋友圈与人物世界重复 */}
      <div
        className="flex flex-col items-center gap-2"
        onDragOver={(e) => {
          if (!draggingId) return
          e.preventDefault()
          e.dataTransfer.dropEffect = 'move'
        }}
        onDrop={(e) => {
          if (!draggingId) return
          e.preventDefault()
          commitDrag()
        }}
      >
        <RailIconBtn
          active={activeView === 'chat'}
          label="对话"
          onClick={() => onNavigate('chat')}
          testId="rail-nav-chat"
        >
          <MessageCircle
            size={20}
            strokeWidth={activeView === 'chat' ? 2 : 1.7}
            fill={activeView === 'chat' ? 'currentColor' : 'none'}
          />
        </RailIconBtn>

        {shortcutItems.map((item) => {
          const isScheduler = item.id === 'scheduler'
          const active = isScheduler ? activeView === 'scheduler' : inWorld && activeWorldTab === item.id
          const showBadge = item.id === 'moments' && unreadMomentsCount > 0
          const isDragging = draggingId === item.id
          return (
            <div
              key={item.id}
              draggable
              onDragStart={(e) => startDrag(item.id, e)}
              onDragOver={(e) => previewReorder(item.id, e)}
              onDrop={(e) => {
                e.preventDefault()
                commitDrag()
              }}
              onDragEnd={cancelDrag}
              className={`rounded-[var(--radius-md)] transition-all duration-150 ${isDragging ? 'scale-[0.94]' : ''}`}
              style={{
                opacity: isDragging ? 0.35 : 1,
              }}
            >
              <RailIconBtn
                active={active}
                label={item.label}
                onClick={() => {
                  if (isScheduler) {
                    onNavigate(activeView === 'scheduler' ? 'chat' : 'scheduler')
                  } else {
                    onOpenWorldTab(item.id as WorldTab)
                  }
                }}
                testId={`rail-shortcut-${item.id}`}
                badgeCount={showBadge ? unreadMomentsCount : 0}
                hideTooltip={Boolean(draggingId)}
              >
                {item.icon}
              </RailIconBtn>
            </div>
          )
        })}

        {/* 仅在用户取消了全部世界快捷入口时，才兜底显示一颗「人物世界」总入口，避免与「朋友圈」重复 */}
        {!hasWorldShortcut && (
          <RailIconBtn
            active={inWorld}
            label="人物世界"
            onClick={() => onNavigate('world')}
            testId="rail-nav-world"
            badgeCount={unreadMomentsCount > 0 ? unreadMomentsCount : 0}
          >
            <Sparkles size={20} strokeWidth={1.7} />
          </RailIconBtn>
        )}

        {/* 自定义快捷入口浮层（采用 Codex 同款 ··· 图标） */}
        <div className="relative" ref={popoverRef}>
          <RailIconBtn
            active={customizeOpen}
            label="自定义快捷入口"
            onClick={() => setCustomizeOpen((open) => !open)}
            testId="rail-customize-shortcuts"
            hideTooltip={customizeOpen}
          >
            <MoreHorizontal size={20} strokeWidth={1.75} />
          </RailIconBtn>

          {(() => {
            const safePos = anchorRect
              ? computeViewportSafePosition(anchorRect, {
                  width: 208,
                  estimatedHeight: 344,
                  gap: 10,
                  margin: 44,
                  preferredSide: 'right',
                })
              : null
            return (
              <PopoverSurface
                open={customizeOpen}
                onClose={() => setCustomizeOpen(false)}
                containerRef={popoverRef}
                portal
                anchorRect={anchorRect}
                preferredSide="right"
                width={208}
                estimatedHeight={344}
                gap={10}
                role="dialog"
                ariaLabel="自定义左侧快捷入口"
                testId="rail-shortcuts-popover"
                className="max-h-[calc(100vh-56px)] overflow-y-auto rounded-[var(--radius-md)] p-2 backdrop-blur-md"
                style={{
                  background: 'color-mix(in srgb, var(--dropdown-bg, var(--card-bg)) 96%, transparent)',
                  ...(safePos ? { top: safePos.top, left: safePos.left, width: 208 } : {}),
                }}
              >
                <div className="mb-1.5 flex items-center justify-between px-1.5">
                  <span className="text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    左侧快捷入口
                  </span>
                  <button
                    type="button"
                    onClick={() => onChangeWorldShortcuts([...DEFAULT_RAIL_WORLD_SHORTCUTS])}
                    className="cursor-pointer text-[11px] transition hover:underline"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    恢复默认
                  </button>
                </div>
                <div
                  className="flex flex-col gap-0.5"
                  onDragOver={(e) => {
                    if (!draggingId) return
                    e.preventDefault()
                    e.dataTransfer.dropEffect = 'move'
                  }}
                  onDrop={(e) => {
                    if (!draggingId) return
                    e.preventDefault()
                    commitDrag()
                  }}
                >
                  {orderedPopoverOptions.map((opt) => {
                    const checked = activeShortcuts.includes(opt.id)
                    const isDragging = checked && draggingId === opt.id
                    return (
                      <div
                        key={opt.id}
                        draggable={checked}
                        onDragStart={(e) => {
                          if (!checked) return
                          startDrag(opt.id, e)
                        }}
                        onDragOver={(e) => {
                          if (!checked) return
                          previewReorder(opt.id, e)
                        }}
                        onDrop={(e) => {
                          e.preventDefault()
                          e.stopPropagation()
                          if (checked) commitDrag()
                        }}
                        onDragEnd={cancelDrag}
                        className="transition-all duration-150"
                        style={{
                          opacity: isDragging ? 0.35 : 1,
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => toggleShortcut(opt.id)}
                          data-testid={`rail-shortcut-toggle-${opt.id}`}
                          className="flex w-full cursor-pointer items-center justify-between rounded-[var(--radius-sm)] px-1.5 py-1.5 text-left text-[12px] transition hover:bg-[var(--hover-overlay)]"
                          style={{
                            color: checked ? 'var(--text-primary)' : 'var(--text-secondary)',
                          }}
                        >
                          <span className="flex items-center gap-1.5">
                            <span
                              className={checked ? 'cursor-grab opacity-55 hover:opacity-100' : 'opacity-0'}
                              style={{ color: 'var(--text-muted)' }}
                              aria-hidden="true"
                            >
                              <GripVertical size={12} />
                            </span>
                            <span style={{ color: checked ? 'var(--accent-fg)' : 'var(--text-muted)' }}>
                              {opt.icon}
                            </span>
                            <span>{opt.label}</span>
                          </span>
                          <span
                            className="flex h-4 w-4 items-center justify-center rounded border"
                            style={{
                              borderColor: checked ? 'var(--accent-fg)' : 'var(--border-color)',
                              background: checked ? 'var(--accent-subtle)' : 'transparent',
                              color: 'var(--accent-fg)',
                            }}
                          >
                            {checked && <Check size={11} strokeWidth={2.4} />}
                          </span>
                        </button>
                      </div>
                    )
                  })}
                </div>
              </PopoverSurface>
            )
          })()}
        </div>
      </div>

      {/* 中间弹性留白 */}
      <div className="flex-1" />

      {/* 底部系统与开发入口：统一 20px 极简几何图标（Terminal / Layers / Settings） */}
      <div className="flex flex-col items-center gap-2">
        {activeBgTaskCount > 0 && (
          <span
            title={`${activeBgTaskCount} 个后台任务运行中`}
            aria-label={`${activeBgTaskCount} 个后台任务运行中`}
            className="mb-1 flex h-5 w-5 items-center justify-center rounded-full"
            style={{ background: 'var(--accent-subtle)' }}
          >
            <span className="h-2 w-2 animate-pulse rounded-full" style={{ background: 'var(--accent)' }} />
          </span>
        )}
        {developerMode && (
          <>
            <div data-testid="rail-nav-debug">
              <RailIconBtn
                active={activeView === 'debug'}
                label="Debug"
                onClick={() => onNavigate(activeView === 'debug' ? 'chat' : 'debug')}
                testId="open-global-debug"
              >
                <Terminal size={20} strokeWidth={1.7} />
              </RailIconBtn>
            </div>
            <RailIconBtn
              active={activeView === 'playground'}
              label="Playground"
              onClick={() => onNavigate(activeView === 'playground' ? 'chat' : 'playground')}
              testId="rail-nav-playground"
            >
              <Layers size={20} strokeWidth={1.7} />
            </RailIconBtn>
          </>
        )}
        <RailIconBtn
          active={activeView === 'settings'}
          label="设置"
          onClick={() => onNavigate(activeView === 'settings' ? 'chat' : 'settings')}
          testId="rail-nav-settings"
        >
          <Settings size={20} strokeWidth={1.7} />
        </RailIconBtn>
      </div>
    </nav>
  )
}

function RailIconBtn({
  active,
  label,
  onClick,
  testId,
  badgeCount = 0,
  hideTooltip = false,
  children,
}: {
  active: boolean
  label: string
  onClick: () => void
  testId?: string
  badgeCount?: number
  hideTooltip?: boolean
  children: ReactNode
}) {
  const [hovered, setHovered] = useState(false)
  return (
    <div
      className="relative"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <Tooltip label={label} side="right" align="center" disabled={hideTooltip}>
        <button
          type="button"
          aria-label={label}
          data-testid={testId}
          onClick={onClick}
          className="flex h-[38px] w-[38px] cursor-pointer items-center justify-center rounded-[11px] transition-all duration-150 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-fg)]"
          style={{
            color: active || hovered ? 'var(--text-primary)' : 'var(--text-secondary)',
            background: active
              ? 'var(--sidebar-active)'
              : hovered
                ? 'var(--sidebar-hover)'
                : undefined,
          }}
        >
          {children}
        </button>
      </Tooltip>
      {badgeCount > 0 && (
        <span
          data-testid="world-unread-badge"
          className="pointer-events-none absolute right-0.5 top-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full px-1 text-[9px] font-bold text-white shadow-sm"
          style={{ background: 'var(--danger, #ef4444)' }}
          aria-label={`有 ${badgeCount} 条未读动态`}
        >
          {badgeCount > 99 ? '99+' : badgeCount}
        </span>
      )}
    </div>
  )
}
