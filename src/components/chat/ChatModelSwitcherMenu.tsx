import { useEffect, useRef, useState } from 'react'
import { Check, ChevronRight, Settings } from 'lucide-react'
import type { ChatModelOption } from '../../shared/model-routing'
import { FloatingMenuItem, PopoverSurface, type AnchorRectLike } from '../foundation/PopoverSurface'

interface ChatModelSwitcherMenuProps {
  open: boolean
  currentModel: string
  primaryModels: readonly ChatModelOption[]
  otherModels: readonly ChatModelOption[]
  activePrimary: ChatModelOption | null
  onSelectModel: (item: ChatModelOption) => void | Promise<void>
  onOpenSettings: () => void
  onClose: () => void
}

const SUBMENU_WIDTH = 240
const CLOSE_DELAY_MS = 140

/**
 * 背景：聊天输入区原先把所有连接下的模型平铺到“切换对话模型”，导致与设置页「主对话」路由不一致。
 * 设计意图：复用 Foundation `PopoverSurface` 与 `FloatingMenuItem`，主弹层严格只展示「主对话」已安排模型，右上角放置设置图标，底下收敛「其他可用模型」入口并 hover 向右拉起 Portal 二级菜单。
 * 关键约束：二级菜单通过 Portal 挂到 body 防止被父容器 overflow 裁切，由 `PopoverSurface` 统一处理碰边翻转与层级。
 */
export function ChatModelSwitcherMenu({
  open,
  currentModel,
  primaryModels,
  otherModels,
  activePrimary,
  onSelectModel,
  onOpenSettings,
  onClose,
}: ChatModelSwitcherMenuProps) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [submenuOpen, setSubmenuOpen] = useState(false)
  const [anchorRect, setAnchorRect] = useState<AnchorRectLike | null>(null)

  const clearCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
  }

  useEffect(() => {
    if (!open) {
      clearCloseTimer()
      setSubmenuOpen(false)
    }
    return () => clearCloseTimer()
  }, [open])

  if (!open) return null

  const estimatedSubmenuHeight = Math.min(264, 10 + otherModels.length * 46)

  const openSubmenu = () => {
    clearCloseTimer()
    const rect = triggerRef.current?.getBoundingClientRect()
    if (rect) {
      setAnchorRect({ top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left })
    }
    setSubmenuOpen(true)
  }

  const scheduleCloseSubmenu = () => {
    clearCloseTimer()
    closeTimerRef.current = setTimeout(() => {
      setSubmenuOpen(false)
      closeTimerRef.current = null
    }, CLOSE_DELAY_MS)
  }

  return (
    <PopoverSurface
      open={open}
      onClose={onClose}
      placement="top-right"
      role="menu"
      ariaLabel="主对话模型"
      closeOnOutsideClick={false}
      className="w-60"
    >
      <div className="flex items-center justify-between px-2.5 pb-1.5 pt-1">
        <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>主对话模型</span>
        <button
          type="button"
          data-testid="chat-model-settings-btn"
          aria-label="管理模型设置"
          title="管理模型设置"
          onClick={(e) => {
            e.stopPropagation()
            onClose()
            onOpenSettings()
          }}
          className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded text-[var(--text-muted)] transition hover:bg-[var(--hover-overlay)] hover:text-[var(--text-primary)]"
        >
          <Settings size={12} aria-hidden="true" />
        </button>
      </div>

      {primaryModels.length > 0 ? (
        <div className="max-h-56 overflow-y-auto">
          {primaryModels.map((item) => {
            const active = activePrimary
              ? activePrimary.connectionId === item.connectionId && activePrimary.model === item.model
              : currentModel === item.model
            return (
              <FloatingMenuItem
                key={`primary-${item.connectionId}::${item.model}`}
                active={active}
                description={item.connectionName}
                title={`${item.connectionName} · ${item.model}`}
                trailing={active ? <Check size={12} style={{ color: 'var(--accent-fg)' }} /> : undefined}
                onClick={(e) => {
                  e.stopPropagation()
                  void onSelectModel(item)
                }}
              >
                {item.model}
              </FloatingMenuItem>
            )
          })}
        </div>
      ) : (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onClose()
            onOpenSettings()
          }}
          className="flex w-full cursor-pointer items-center justify-between rounded-md px-2.5 py-2 text-left text-[11px] transition hover:bg-[var(--hover-overlay)]"
          style={{ color: 'var(--text-muted)' }}
        >
          <span>尚未安排主对话模型</span>
          <span style={{ color: 'var(--accent-fg)' }}>去设置</span>
        </button>
      )}

      {otherModels.length > 0 && (
        <>
          <div className="mx-1.5 my-1 h-px" style={{ background: 'var(--border-subtle)' }} />
          <FloatingMenuItem
            ref={triggerRef}
            testId="chat-other-models-trigger"
            active={submenuOpen}
            ariaHasPopup="menu"
            ariaExpanded={submenuOpen}
            onMouseEnter={openSubmenu}
            onMouseLeave={scheduleCloseSubmenu}
            onFocus={openSubmenu}
            trailing={<ChevronRight size={12} style={{ color: 'var(--text-muted)' }} />}
            onClick={(e) => {
              e.stopPropagation()
              if (submenuOpen) {
                clearCloseTimer()
                setSubmenuOpen(false)
              } else {
                openSubmenu()
              }
            }}
          >
            其他可用模型
          </FloatingMenuItem>
        </>
      )}

      <PopoverSurface
        open={submenuOpen && otherModels.length > 0}
        portal
        anchorRect={anchorRect}
        preferredSide="right"
        width={SUBMENU_WIDTH}
        estimatedHeight={estimatedSubmenuHeight}
        role="menu"
        ariaLabel="其他可用模型"
        testId="chat-other-models-submenu"
        closeOnOutsideClick={false}
        closeOnEscape={false}
        onMouseEnter={clearCloseTimer}
        onMouseLeave={scheduleCloseSubmenu}
        className="shadow-xl"
      >
        <div className="max-h-64 overflow-y-auto">
          {otherModels.map((item) => (
            <FloatingMenuItem
              key={`other-${item.connectionId}::${item.model}`}
              description={item.connectionName}
              title={`${item.connectionName} · ${item.model}`}
              onClick={(e) => {
                e.stopPropagation()
                void onSelectModel(item)
              }}
            >
              {item.model}
            </FloatingMenuItem>
          ))}
        </div>
      </PopoverSurface>
    </PopoverSurface>
  )
}
