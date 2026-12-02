import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type CSSProperties, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import { ArrowUp, Check, MousePointerClick, X } from 'lucide-react'
import { ActionButton } from '../../../foundation/ActionButton'
import { IconButton } from '../../../foundation/IconButton'
import { TextField } from '../../../foundation/TextField'
import { useFileAnnotateMode } from './annotation-store'
import { AnnotationPillShell } from './AnnotationPillShell'
import { getActiveAppShortcut, matchesShortcutEvent } from '../../../../shared/shortcuts'

export interface AnnotationAnchorRect {
  top: number
  left: number
  bottom: number
  right: number
  width: number
  height: number
}

interface AnnotationBarProps {
  /** 关联文件路径，用于读取当前文件绑定的批注开关 */
  filePath?: string
  /** 显式覆盖批注激活态（优先级高于按 filePath 读取） */
  annotateActive?: boolean
  /** 当前选中的位置/锚点标签，例如 Sheet1!B2:D5、button.cta 或 第 2 页 */
  anchorLabel: string | null
  /** 选中内容的简短摘要，辅助用户确认没有选错 */
  excerpt?: string
  /** 选中目标的视口矩形坐标；传入时胶囊精准长在目标附近，未传时自动尝试读取浏览器选区坐标 */
  anchorRect?: AnnotationAnchorRect | null
  /** 没有选中任何锚点时的引导提示 */
  emptyHint: string
  placeholder?: string
  /** 是否受批注模式门控并采用两段式（先轻胶囊提示，点击再展开评论框）（默认 true）。 */
  collapsible?: boolean
  /** 浏览态快捷展开按钮文案（例如「批注全文」「批注本页」）；仅在开启批注模式且无选区时出现。 */
  quickTriggerLabel?: string
  /** 显式告知是否存在主动选区；用于 Word/PDF/PPT 等即使未划词也自带全文/页码锚点的场景。 */
  selectionActive?: boolean
  /** 可选：输入框左侧工具按钮（例如 HTML 样式试调开关） */
  leadingAction?: ReactNode
  /** 可选：在输入框与底部保存条之间展开的辅助面板（例如 HTML 内联样式调试） */
  expandedPanel?: ReactNode
  /** 当存在样式试调改动时允许免写文字直接提交 */
  allowEmptyComment?: boolean
  onClearAnchor?: () => void
  /** 直接发送该条批注给 AI */
  onSubmit: (comment: string) => void
  /** 记为一条带编号的注释（自动同步左侧 `N 条注释` 芯片、底部悬浮胶囊与 HTML 图钉） */
  onAddToQueue?: (comment: string) => void
  testId?: string
}

function readSelectionViewportRect(): AnnotationAnchorRect | null {
  if (typeof window === 'undefined') return null
  const sel = window.getSelection()
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null
  const rect = sel.getRangeAt(0).getBoundingClientRect()
  if (rect.width === 0 && rect.height === 0) return null
  return {
    top: rect.top,
    left: rect.left,
    bottom: rect.bottom,
    right: rect.right,
    width: rect.width,
    height: rect.height,
  }
}

function computeAnchoredStyle(rect: AnnotationAnchorRect, mode: 'prompt' | 'editing', expanded = false): CSSProperties {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800
  const gap = 8

  if (mode === 'prompt') {
    const promptWidth = 224
    const promptHeight = 36
    const left = Math.max(12, Math.min(vw - promptWidth - 12, Math.round(rect.left)))
    // 对齐 Codex：轻提示胶囊优先浮在选区正上方 8px，顶部空间不够时落到选区正下方
    const preferAbove = rect.top - gap - promptHeight >= 52
    const top = preferAbove
      ? Math.round(rect.top - promptHeight - gap)
      : Math.min(vh - 108 - promptHeight, Math.round(rect.bottom + gap))
    return {
      position: 'fixed',
      top,
      left,
      zIndex: 50,
    }
  }

  const popoverWidth = Math.min(340, vw - 24)
  const estimatedHeight = expanded ? 310 : 46
  const centerX = rect.left + rect.width / 2
  const left = Math.max(12, Math.min(vw - popoverWidth - 12, Math.round(centerX - popoverWidth / 2)))
  const preferBelow = rect.bottom + gap + estimatedHeight <= vh - 108
  const top = preferBelow
    ? Math.max(12, Math.round(rect.bottom + gap))
    : Math.max(52, Math.round(rect.top - estimatedHeight - gap))

  return {
    position: 'fixed',
    top,
    left,
    width: popoverWidth,
    zIndex: 50,
  }
}

/**
 * 背景：每次选中文字就直接弹出大评论输入框会打断连续阅读与重新划词，抢占焦点。
 * 设计意图：对齐 Codex 两段式就地批注流：
 * 1) 未开启批注模式（annotateMode=false）时彻底隐藏；
 * 2) 开启批注模式并选中内容后，先在选区正上方浮出一颗极轻的「提出修改要求  Ctrl Shift X」胶囊提示（不抢焦点）；
 * 3) 点击该提示或按 Ctrl+Shift+X 后，原地展开评论输入框并自动聚焦；回车 / ✓ 记为编号注释，↑ 直接发送给 AI。
 * 关键约束：保留 data-testid、data-state 与 Foundation 控件规范（ActionButton/Badge/IconButton/TextField）。
 */
export function AnnotationBar({
  filePath,
  annotateActive,
  anchorLabel,
  excerpt,
  anchorRect,
  emptyHint,
  placeholder = '添加评论…（回车记为注释）',
  collapsible = true,
  quickTriggerLabel,
  selectionActive,
  leadingAction,
  expandedPanel,
  allowEmptyComment = false,
  onClearAnchor,
  onSubmit,
  onAddToQueue,
  testId = 'workspace-annotation-bar',
}: AnnotationBarProps) {
  const fileAnnotateMode = useFileAnnotateMode(filePath)
  const annotateMode = annotateActive ?? fileAnnotateMode
  const [comment, setComment] = useState('')
  const [manualOpen, setManualOpen] = useState(false)
  /** 两段式开关：选中后先展示轻提示胶囊，点击或按 Ctrl+Shift+X 后才展开评论输入框 */
  const [composerOpen, setComposerOpen] = useState(false)
  const [capturedRect, setCapturedRect] = useState<AnnotationAnchorRect | null>(null)
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null)

  // 退出批注模式时重置所有展开态
  useEffect(() => {
    if (collapsible && !annotateMode) {
      setManualOpen(false)
      setComposerOpen(false)
      setCapturedRect(null)
    }
  }, [collapsible, annotateMode])

  const hasSelection = selectionActive !== undefined ? selectionActive : Boolean(anchorLabel)
  const isVisible = !collapsible || (annotateMode && (manualOpen || hasSelection))
  const isEditing = !collapsible || manualOpen || composerOpen
  const canSubmit = Boolean(anchorLabel && (comment.trim() || allowEmptyComment))

  // 选区变化时先回到「轻提示胶囊」状态，并立即冻结捕获选区坐标
  useLayoutEffect(() => {
    if (!isVisible || !hasSelection) {
      setCapturedRect(null)
      setComposerOpen(false)
      return
    }
    if (collapsible && !manualOpen) {
      setComposerOpen(false)
    }
    if (anchorRect) {
      setCapturedRect(anchorRect)
      return
    }
    const selRect = readSelectionViewportRect()
    if (selRect) setCapturedRect(selRect)
  }, [isVisible, hasSelection, anchorLabel, excerpt, anchorRect, collapsible, manualOpen])

  // 处于轻提示态时，支持按自定义快捷键（默认 Ctrl+Shift+X）展开评论框，或按 Esc 关闭提示
  useEffect(() => {
    if (!isVisible || isEditing) return
    const handleShortcut = (event: globalThis.KeyboardEvent) => {
      if (matchesShortcutEvent(event, getActiveAppShortcut('quickAnnotateSelection'))) {
        event.preventDefault()
        setComposerOpen(true)
        return
      }
      if (event.key === 'Escape') {
        setCapturedRect(null)
        onClearAnchor?.()
      }
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [isVisible, isEditing, onClearAnchor])

  // 仅在真正展开评论输入框后才自动聚焦
  useEffect(() => {
    if (!isVisible || !isEditing || !anchorLabel) return
    const raf = requestAnimationFrame(() => inputRef.current?.focus())
    return () => cancelAnimationFrame(raf)
  }, [isVisible, isEditing, anchorLabel])

  const handleOpenManual = () => {
    setManualOpen(true)
    setComposerOpen(true)
    setCapturedRect(null)
    requestAnimationFrame(() => inputRef.current?.focus())
  }

  const handleCollapseOrClear = () => {
    setManualOpen(false)
    setComposerOpen(false)
    setCapturedRect(null)
    setComment('')
    onClearAnchor?.()
  }

  const handleRecordAnnotation = () => {
    if (!canSubmit) return
    const trimmed = comment.trim()
    if (onAddToQueue) {
      onAddToQueue(trimmed)
      setComment('')
      setManualOpen(false)
      setComposerOpen(false)
      setCapturedRect(null)
      onClearAnchor?.()
      return
    }
    onSubmit(trimmed)
    setComment('')
    setManualOpen(false)
    setComposerOpen(false)
    setCapturedRect(null)
    onClearAnchor?.()
  }

  const handleDirectSend = () => {
    if (!canSubmit) return
    const trimmed = comment.trim()
    onSubmit(trimmed)
    setComment('')
    setManualOpen(false)
    setComposerOpen(false)
    setCapturedRect(null)
    onClearAnchor?.()
  }

  const handleFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    handleRecordAnnotation()
  }

  if (!isVisible) {
    if (!annotateMode || !quickTriggerLabel || !anchorLabel) return null
    return (
      <div
        className={collapsible
          ? 'pointer-events-none absolute bottom-[104px] right-4 z-20 flex items-center justify-end gap-2'
          : 'pointer-events-none shrink-0 flex items-center justify-end gap-2 px-3 pb-3 pt-1'}
        data-testid={testId}
        data-state="collapsed"
      >
        <ActionButton
          type="button"
          variant="plain"
          size="sm"
          className="pointer-events-auto !min-h-7 gap-1.5 rounded-full border !px-3 !text-[11px] font-medium shadow-sm backdrop-blur-md"
          style={{
            borderColor: 'var(--border-subtle)',
            background: 'color-mix(in srgb, var(--card-bg) 92%, transparent)',
            color: 'var(--text-secondary)',
          }}
          onClick={handleOpenManual}
        >
          <span>{quickTriggerLabel}</span>
        </ActionButton>
      </div>
    )
  }

  const effectiveRect = anchorRect ?? capturedRect
  const isAnchored = Boolean(effectiveRect && (effectiveRect.width > 0 || effectiveRect.height > 0))

  // 阶段 1：选区出现后的 Codex 风格轻提示胶囊（「提出修改要求  Ctrl Shift X」）
  if (!isEditing) {
    const promptStyle = isAnchored && effectiveRect ? computeAnchoredStyle(effectiveRect, 'prompt') : undefined
    const promptButton = (
      <ActionButton
        type="button"
        variant="plain"
        size="sm"
        data-testid={`${testId}-trigger`}
        className="!min-h-8 gap-2 rounded-full border !px-3 !py-1 !text-[12px] font-medium shadow-lg backdrop-blur-md transition hover:brightness-95"
        style={{
          borderColor: 'var(--border-color)',
          background: 'color-mix(in srgb, var(--card-bg) 98%, transparent)',
          color: 'var(--text-primary)',
        }}
        onMouseDown={(e) => {
          // 阻止 mousedown 提前清除浏览器选区高亮
          e.preventDefault()
        }}
        onClick={() => setComposerOpen(true)}
      >
        <MousePointerClick size={13} style={{ color: 'var(--text-secondary)' }} aria-hidden="true" />
        <span>提出修改要求</span>
        <kbd
          className="rounded px-1.5 py-0.5 font-sans text-[10.5px] font-normal"
          style={{ background: 'var(--bg-secondary)', color: 'var(--text-muted)' }}
        >
          Ctrl Shift X
        </kbd>
      </ActionButton>
    )

    if (isAnchored && promptStyle) {
      return (
        <div
          style={promptStyle}
          data-testid={testId}
          data-state="prompt"
          data-placement="anchored"
        >
          {promptButton}
        </div>
      )
    }

    return (
      <div
        className={collapsible
          ? 'pointer-events-none absolute inset-x-3 bottom-[104px] z-20 flex justify-center'
          : 'shrink-0 flex justify-center px-3 py-2'}
        data-testid={testId}
        data-state="prompt"
        data-placement="docked"
      >
        <div className="pointer-events-auto">{promptButton}</div>
      </div>
    )
  }

  // 阶段 2：点击提示后原地展开的评论输入框
  const floatingStyle = isAnchored && effectiveRect
    ? computeAnchoredStyle(effectiveRect, 'editing', Boolean(expandedPanel))
    : undefined

  const cardContent = collapsible ? (
    expandedPanel ? (
      <div
        className="rounded-2xl border p-2.5 shadow-xl backdrop-blur-md"
        style={{
          borderColor: 'var(--border-color)',
          background: 'color-mix(in srgb, var(--dropdown-bg) 98%, transparent)',
        }}
      >
        <form onSubmit={handleFormSubmit}>
          <div className="flex items-center gap-1.5">
            {leadingAction}
            <TextField
              ref={inputRef}
              appearance="embedded"
              aria-label="批注内容"
              placeholder={placeholder}
              value={comment}
              disabled={!anchorLabel}
              className="h-7 min-w-0 flex-1 pl-1 pr-0.5 text-[12.5px]"
              onChange={(event: ChangeEvent<HTMLInputElement>) => setComment(event.target.value)}
              onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
                if (event.key === 'Escape') {
                  event.preventDefault()
                  handleCollapseOrClear()
                }
              }}
            />
          </div>
          {expandedPanel}
          <div className="mt-2 flex items-center justify-end gap-1.5 pt-0.5">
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
              onClick={handleCollapseOrClear}
            >
              取消
            </ActionButton>
            <ActionButton
              type="submit"
              variant="solid"
              size="sm"
              tone="accent"
              disabled={!canSubmit}
              data-testid={onAddToQueue ? `${testId}-queue` : `${testId}-send`}
              className="!min-h-7 !rounded-full !px-3.5 !text-[12px] font-medium"
            >
              保存
            </ActionButton>
          </div>
        </form>
      </div>
    ) : (
      <AnnotationPillShell
        onSubmit={handleFormSubmit}
        leading={leadingAction}
        trailing={(
          <IconButton
            type="submit"
            label={onAddToQueue ? '添加编号注释' : '直接发送到对话'}
            title={onAddToQueue ? '添加批注 (Enter)' : '发送到对话'}
            size={28}
            disabled={!canSubmit}
            data-testid={onAddToQueue ? `${testId}-queue` : `${testId}-send`}
            className={`!rounded-full transition ${canSubmit ? 'shadow-sm hover:brightness-95' : ''}`}
            style={{
              background: canSubmit ? 'var(--accent-emphasis)' : 'var(--bg-tertiary)',
              color: canSubmit ? 'var(--bg-primary)' : 'var(--text-muted)',
              opacity: canSubmit ? 1 : 0.55,
            }}
          >
            {onAddToQueue ? <Check size={14} aria-hidden="true" /> : <ArrowUp size={14} aria-hidden="true" />}
          </IconButton>
        )}
      >
        <TextField
          ref={inputRef}
          appearance="embedded"
          aria-label="批注内容"
          placeholder={placeholder}
          value={comment}
          disabled={!anchorLabel}
          className={`h-7 min-w-0 flex-1 ${leadingAction ? 'pl-1' : 'pl-2'} pr-0.5 text-[12.5px]`}
          onChange={(event: ChangeEvent<HTMLInputElement>) => setComment(event.target.value)}
          onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              handleCollapseOrClear()
            }
          }}
        />
      </AnnotationPillShell>
    )
  ) : (
    <div
      className="rounded-2xl border px-3 py-2 shadow-2xl backdrop-blur-md"
      style={{
        borderColor: 'var(--border-color)',
        background: 'color-mix(in srgb, var(--card-bg) 97%, transparent)',
      }}
    >
      <div className="mb-1 flex min-w-0 select-none items-center gap-2">
        {anchorLabel ? (
          <>
            <span
              className="h-3 w-[2px] shrink-0 rounded-full"
              style={{ background: 'var(--accent)' }}
              aria-hidden="true"
            />
            <span
              className="shrink-0 text-[11px] font-medium"
              style={{ color: 'var(--accent-fg)' }}
            >
              {anchorLabel}
            </span>
            {excerpt && (
              <span
                className="min-w-0 flex-1 truncate text-[11px]"
                style={{ color: 'var(--text-muted)' }}
                title={excerpt}
              >
                {excerpt}
              </span>
            )}
            {onClearAnchor && (
              <IconButton
                label="取消标注"
                size={24}
                style={{ color: 'var(--text-muted)' }}
                onClick={handleCollapseOrClear}
              >
                <X size={12} />
              </IconButton>
            )}
          </>
        ) : (
          <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {emptyHint}
          </span>
        )}
      </div>

      <form className="flex items-center gap-1.5" onSubmit={handleFormSubmit}>
        <TextField
          ref={inputRef}
          appearance="embedded"
          aria-label="批注内容"
          placeholder={placeholder}
          value={comment}
          disabled={!anchorLabel}
          className="h-7 min-w-0 flex-1 px-0.5 text-[12.5px]"
          onChange={(event: ChangeEvent<HTMLInputElement>) => setComment(event.target.value)}
          onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              handleCollapseOrClear()
            }
          }}
        />
        {onAddToQueue && (
          <IconButton
            type="submit"
            label="添加编号注释"
            title="添加批注 (Enter)"
            size={28}
            disabled={!canSubmit}
            data-testid={`${testId}-queue`}
            className={`!rounded-full transition ${canSubmit ? 'shadow-sm hover:brightness-95' : ''}`}
            style={{
              background: canSubmit ? 'var(--accent-emphasis)' : 'var(--bg-tertiary)',
              color: canSubmit ? 'var(--bg-primary)' : 'var(--text-muted)',
            }}
          >
            <Check size={14} aria-hidden="true" />
          </IconButton>
        )}
        <IconButton
          type={onAddToQueue ? 'button' : 'submit'}
          label="直接发送到对话"
          title="发送到对话"
          size={28}
          disabled={!canSubmit}
          data-testid={`${testId}-send`}
          className="!rounded-full transition"
          style={{
            background: !onAddToQueue && canSubmit ? 'var(--accent-emphasis)' : 'var(--bg-tertiary)',
            color: !onAddToQueue && canSubmit
              ? 'var(--bg-primary)'
              : canSubmit
                ? 'var(--text-primary)'
                : 'var(--text-muted)',
            opacity: canSubmit ? 1 : 0.45,
          }}
          onClick={onAddToQueue ? handleDirectSend : undefined}
        >
          <ArrowUp size={14} aria-hidden="true" />
        </IconButton>
      </form>
    </div>
  )

  if (isAnchored && floatingStyle) {
    return (
      <div
        style={floatingStyle}
        data-testid={testId}
        data-state="expanded"
        data-placement="anchored"
      >
        {cardContent}
      </div>
    )
  }

  return (
    <div
      className={collapsible ? 'pointer-events-none absolute inset-x-3 bottom-[104px] z-20' : 'shrink-0 px-3 py-2'}
      data-testid={testId}
      data-state="expanded"
      data-placement="docked"
    >
      <div className="pointer-events-auto mx-auto max-w-[440px]">
        {cardContent}
      </div>
    </div>
  )
}
