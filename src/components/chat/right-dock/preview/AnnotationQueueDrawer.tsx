import { useEffect, useMemo, useRef, useState, type ChangeEvent, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { Eye, EyeOff, SlidersHorizontal, Trash2, X } from 'lucide-react'
import { ActionButton } from '../../../foundation/ActionButton'
import { IconButton } from '../../../foundation/IconButton'
import { TextField } from '../../../foundation/TextField'
import { Z_INDEX } from '../../../../shared/content-layout'
import { getActiveAppShortcut, matchesShortcutEvent } from '../../../../shared/shortcuts'
import { diffHtmlInlineStyles, type AnnotationQueueItem, type HtmlInlineStyleSnapshot } from './annotation-format'
import { HtmlStyleInspectorBody } from './HtmlStyleInspectorBody'
import {
  clearAllFileAnnotateModes,
  emitHtmlStylePreview,
  setActiveWorkspaceAnnotationId,
  setFileAnnotateMode,
  toggleFileAnnotateMode,
  toggleWorkspacePinsVisible,
  updateWorkspaceAnnotation,
  useFileAnnotateMode,
  useWorkspaceAnnotationState,
  type WorkspaceAnnotationAnchorRect,
} from './annotation-store'

function computePinPopoverStyle(anchor: WorkspaceAnnotationAnchorRect, expanded: boolean): CSSProperties {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800
  const popoverWidth = Math.min(340, vw - 24)
  const estimatedHeight = expanded ? 320 : 98
  const gap = 8
  const preferBelow = anchor.bottom + gap + estimatedHeight <= vh - 108
  const top = preferBelow
    ? Math.round(anchor.bottom + gap)
    : Math.max(52, Math.round(anchor.top - estimatedHeight - gap))
  const rawLeft = anchor.left - popoverWidth * 0.72
  const left = Math.max(12, Math.min(vw - popoverWidth - 12, Math.round(rawLeft)))
  return {
    position: 'fixed',
    top,
    left,
    width: popoverWidth,
    zIndex: Z_INDEX.popover,
  }
}

interface AnnotationQueueDrawerProps {
  items: AnnotationQueueItem[]
  /** 当前右侧工作区激活的文件路径；传入时按文件绑定批注模式与过滤底部胶囊统计 */
  activeFilePath?: string | null
  /** 当前宿主面板是否可见且允许响应全局批注开关快捷键（默认 true） */
  shortcutActive?: boolean
  onRemove: (id: string) => void
  onClear: () => void
  onSendAll: () => void
  onUpdate?: (id: string, comment: string, styleDraft?: HtmlInlineStyleSnapshot) => void
}

/**
 * 背景：顶部通栏与详情卡内重复 `#N` 徽标、原文卡片和底部数字球在有清晰页面编号图钉后形成视觉冗余。
 * 设计意图：对齐 Codex 双行编辑卡 + 极简底栏：
 * - 点击正文实心数字圆标在旁弹出双行圆角卡（上行全宽输入 + 可选 HTML 样式开关，下行左垃圾桶 + 右取消/实心保存）；
 * - 底部悬浮条仅展示 `正在批注 · N` + 显隐眼睛 + 丢弃 + 发送 + `×`（退出批注模式但不清空已记注释）。
 * 关键约束：保留 data-testid 与 Foundation 控件绑定（ActionButton/IconButton/TextField）；Playground 无 activeFilePath 时兼容回退。
 */
export function AnnotationQueueDrawer({
  items,
  activeFilePath,
  shortcutActive = true,
  onRemove,
  onClear,
  onSendAll,
  onUpdate,
}: AnnotationQueueDrawerProps) {
  const { pinsVisible, activeAnnotationId, activeAnnotationAnchorRect } = useWorkspaceAnnotationState()
  const fileAnnotateMode = useFileAnnotateMode(activeFilePath)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editingDraft, setEditingDraft] = useState('')
  const [styleOpen, setStyleOpen] = useState(false)
  const [editingStyleDraft, setEditingStyleDraft] = useState<HtmlInlineStyleSnapshot | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const editInputRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null)

  const indexedItems = useMemo(
    () => items.map((item, idx) => ({ item, num: idx + 1 })),
    [items],
  )
  const visibleItems = useMemo(
    () => (activeFilePath ? indexedItems.filter(({ item }) => item.filePath === activeFilePath) : indexedItems),
    [activeFilePath, indexedItems],
  )

  // 应用内快捷键（默认 Ctrl+Shift+.）一键开关当前激活文件的批注模式，支持设置页自定义
  useEffect(() => {
    if (!shortcutActive) return
    const handleShortcut = (event: KeyboardEvent) => {
      if (matchesShortcutEvent(event, getActiveAppShortcut('toggleAnnotateMode'))) {
        if (!activeFilePath) return
        event.preventDefault()
        toggleFileAnnotateMode(activeFilePath)
      }
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [activeFilePath, shortcutActive])

  useEffect(() => {
    setSelectedId(null)
    setStyleOpen(false)
    setEditingStyleDraft(null)
  }, [activeFilePath])

  // 当页面内点击某个编号圆标时，同步弹出对应详情卡片
  useEffect(() => {
    if (!activeAnnotationId) return
    const target = visibleItems.find(({ item }) => item.id === activeAnnotationId)
    if (target) {
      setSelectedId(target.item.id)
      setEditingDraft(target.item.comment)
      setEditingStyleDraft(target.item.styleDraft ?? target.item.baseStyles ?? null)
      setStyleOpen(false)
    }
  }, [activeAnnotationId, visibleItems])

  useEffect(() => {
    if (!selectedId) return
    const target = visibleItems.find(({ item }) => item.id === selectedId)
    if (!target) {
      setSelectedId(null)
      setActiveWorkspaceAnnotationId(null)
      return
    }
    setEditingDraft(target.item.comment)
    setEditingStyleDraft(target.item.styleDraft ?? target.item.baseStyles ?? null)
    setStyleOpen(false)
  }, [selectedId, visibleItems])

  const activeEntry = selectedId ? visibleItems.find(({ item }) => item.id === selectedId) ?? null : null
  const activeItem = activeEntry?.item ?? null
  const activeNum = activeEntry?.num ?? 0

  useEffect(() => {
    if (!selectedId) return
    const revertPreviewAndClose = () => {
      if (activeItem?.selector && activeItem.baseStyles) {
        emitHtmlStylePreview({
          filePath: activeItem.filePath,
          selector: activeItem.selector,
          draft: activeItem.styleDraft ?? null,
        })
      }
      setSelectedId(null)
      setStyleOpen(false)
      setActiveWorkspaceAnnotationId(null)
    }
    const handlePointerDown = (event: MouseEvent) => {
      if (rootRef.current?.contains(event.target as Node)) return
      revertPreviewAndClose()
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') revertPreviewAndClose()
    }
    const raf = requestAnimationFrame(() => editInputRef.current?.focus())
    document.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [selectedId, activeItem])

  if (activeFilePath !== undefined && (!activeFilePath || !fileAnnotateMode)) {
    return null
  }
  if (visibleItems.length === 0) {
    return null
  }

  const hasStyleEditor = Boolean(activeItem?.baseStyles && activeItem?.selector && editingStyleDraft)
  const anchoredPopoverStyle = activeItem && activeAnnotationAnchorRect
    ? computePinPopoverStyle(activeAnnotationAnchorRect, styleOpen && hasStyleEditor)
    : null
  const trimmedDraft = editingDraft.trim()
  const styleDiffs = activeItem?.baseStyles && editingStyleDraft
    ? diffHtmlInlineStyles(activeItem.baseStyles, editingStyleDraft)
    : []
  const savedStyleDiffs = activeItem?.baseStyles && activeItem.styleDraft
    ? diffHtmlInlineStyles(activeItem.baseStyles, activeItem.styleDraft)
    : []
  const styleDirty = JSON.stringify(styleDiffs) !== JSON.stringify(savedStyleDiffs)
  const isCommentDirty = Boolean(activeItem && trimmedDraft && trimmedDraft !== activeItem.comment)
  const canSave = Boolean(activeItem && (trimmedDraft || styleDiffs.length > 0))

  const handleCancel = () => {
    if (activeItem?.selector && activeItem.baseStyles) {
      emitHtmlStylePreview({
        filePath: activeItem.filePath,
        selector: activeItem.selector,
        draft: activeItem.styleDraft ?? null,
      })
    }
    setSelectedId(null)
    setStyleOpen(false)
    setActiveWorkspaceAnnotationId(null)
  }

  const handleSaveEdit = () => {
    if (!activeItem) return
    const nextComment = trimmedDraft || (styleDiffs.length > 0 ? activeItem.comment : '')
    if (!nextComment && styleDiffs.length === 0) return
    if (isCommentDirty || styleDirty) {
      if (onUpdate) {
        onUpdate(activeItem.id, nextComment, editingStyleDraft ?? undefined)
      } else {
        updateWorkspaceAnnotation(activeItem.id, nextComment, editingStyleDraft ?? undefined)
      }
    }
    setSelectedId(null)
    setStyleOpen(false)
    setActiveWorkspaceAnnotationId(null)
  }

  return (
    <div
      ref={rootRef}
      className="pointer-events-none absolute inset-x-0 bottom-14 z-20 flex flex-col items-center px-3"
      data-testid="workspace-annotation-queue"
    >
      {activeItem && (
        <form
          className={anchoredPopoverStyle
            ? 'pointer-events-auto rounded-2xl border p-2.5 shadow-xl backdrop-blur-md'
            : 'pointer-events-auto mb-2 w-[340px] max-w-[90vw] rounded-2xl border p-2.5 shadow-xl backdrop-blur-md'}
          style={{
            ...(anchoredPopoverStyle ?? {}),
            borderColor: 'var(--border-color)',
            background: 'color-mix(in srgb, var(--dropdown-bg) 98%, transparent)',
          }}
          data-placement={anchoredPopoverStyle ? 'anchored' : 'docked'}
          role="dialog"
          aria-label={`注释 #${activeNum} 详情`}
          onSubmit={(e) => {
            e.preventDefault()
            handleSaveEdit()
          }}
        >
          <div className="flex items-center gap-1.5">
            {hasStyleEditor && (
              <IconButton
                type="button"
                label="样式试调"
                title="调整文本与样式"
                aria-pressed={styleOpen}
                size={28}
                className="!rounded-full border transition"
                style={{
                  borderColor: styleOpen ? 'color-mix(in srgb, var(--accent) 45%, transparent)' : 'var(--border-subtle)',
                  background: styleOpen ? 'var(--accent-subtle)' : 'var(--bg-secondary)',
                  color: styleOpen ? 'var(--accent-fg)' : 'var(--text-secondary)',
                }}
                onClick={() => setStyleOpen((prev) => !prev)}
              >
                <SlidersHorizontal size={13} aria-hidden="true" />
              </IconButton>
            )}
            <TextField
              ref={editInputRef}
              appearance="embedded"
              aria-label={`编辑注释 #${activeNum}`}
              placeholder="输入修改说明…"
              value={editingDraft}
              className="h-7 min-w-0 flex-1 px-1 text-[13px]"
              onChange={(e: ChangeEvent<HTMLInputElement>) => setEditingDraft(e.target.value)}
              onKeyDown={(e: ReactKeyboardEvent<HTMLInputElement>) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  handleSaveEdit()
                }
              }}
            />
          </div>

          {styleOpen && activeItem.baseStyles && activeItem.selector && editingStyleDraft && (
            <HtmlStyleInspectorBody
              tagName={activeItem.tagName}
              baseStyles={activeItem.baseStyles}
              draft={editingStyleDraft}
              onChange={(next) => {
                setEditingStyleDraft(next)
                emitHtmlStylePreview({
                  filePath: activeItem.filePath,
                  selector: activeItem.selector!,
                  draft: next,
                })
              }}
              onReset={() => {
                const base = { ...activeItem.baseStyles! }
                setEditingStyleDraft(base)
                emitHtmlStylePreview({
                  filePath: activeItem.filePath,
                  selector: activeItem.selector!,
                  draft: null,
                })
              }}
            />
          )}

          <div className="mt-2 flex items-center justify-between gap-2 pt-0.5">
            <IconButton
              type="button"
              label="删除注释"
              title="删除注释"
              size={28}
              style={{ color: 'var(--text-secondary)' }}
              onClick={() => {
                if (activeItem.selector && activeItem.baseStyles) {
                  emitHtmlStylePreview({
                    filePath: activeItem.filePath,
                    selector: activeItem.selector,
                    draft: null,
                  })
                }
                onRemove(activeItem.id)
                setSelectedId(null)
                setStyleOpen(false)
                setActiveWorkspaceAnnotationId(null)
              }}
            >
              <Trash2 size={14} aria-hidden="true" />
            </IconButton>

            <div className="flex items-center gap-1.5">
              <ActionButton
                type="button"
                variant="plain"
                size="sm"
                className="!min-h-7 !rounded-full border !px-3.5 !text-[12px]"
                style={{
                  borderColor: 'var(--border-subtle)',
                  background: 'transparent',
                  color: 'var(--text-secondary)',
                }}
                onClick={handleCancel}
              >
                取消
              </ActionButton>
              <ActionButton
                type="submit"
                variant="solid"
                size="sm"
                tone="accent"
                disabled={!canSave}
                className="!min-h-7 !rounded-full !px-3.5 !text-[12px] font-medium"
              >
                保存
              </ActionButton>
            </div>
          </div>
        </form>
      )}

      <div
        className="pointer-events-auto flex max-w-full items-center gap-1.5 rounded-full border px-3 py-1.5 shadow-lg backdrop-blur-md"
        style={{
          borderColor: 'color-mix(in srgb, var(--border-color) 85%, transparent)',
          background: 'color-mix(in srgb, var(--card-bg) 94%, transparent)',
          color: 'var(--text-primary)',
        }}
      >
        <span className="shrink-0 pl-0.5 text-[11.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
          正在批注 · {visibleItems.length}
        </span>

        <span className="h-3.5 w-[1px] shrink-0" style={{ background: 'var(--border-subtle)' }} aria-hidden="true" />

        <IconButton
          label={pinsVisible ? '隐藏页面图钉' : '显示页面图钉'}
          title={pinsVisible ? '隐藏页面图钉' : '显示页面图钉'}
          size={24}
          style={{ color: pinsVisible ? 'var(--text-secondary)' : 'var(--text-muted)' }}
          onClick={() => toggleWorkspacePinsVisible()}
        >
          {pinsVisible ? <Eye size={13} /> : <EyeOff size={13} />}
        </IconButton>

        <IconButton
          label="丢弃批注"
          title="丢弃批注"
          size={24}
          style={{ color: 'var(--text-muted)' }}
          onClick={() => {
            setSelectedId(null)
            setStyleOpen(false)
            setActiveWorkspaceAnnotationId(null)
            onClear()
          }}
        >
          <Trash2 size={13} />
        </IconButton>

        <ActionButton
          type="button"
          size="sm"
          tone="accent"
          className="!min-h-7 shrink-0 !rounded-full !px-3 !text-[11.5px] font-medium"
          data-testid="workspace-annotation-queue-send-all"
          onClick={() => {
            setSelectedId(null)
            setStyleOpen(false)
            setActiveWorkspaceAnnotationId(null)
            clearAllFileAnnotateModes()
            onSendAll()
          }}
        >
          发送
        </ActionButton>

        <IconButton
          label="退出批注"
          title="退出批注 (Ctrl+Shift+.)"
          size={24}
          style={{ color: 'var(--text-muted)' }}
          onClick={() => {
            handleCancel()
            if (activeFilePath) setFileAnnotateMode(activeFilePath, false)
          }}
        >
          <X size={13} />
        </IconButton>
      </div>
    </div>
  )
}
