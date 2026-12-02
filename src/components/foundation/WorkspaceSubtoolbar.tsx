import type { ReactNode } from 'react'
import { Check, Copy, ExternalLink, MousePointerClick, Save } from 'lucide-react'
import { ActionButton } from './ActionButton'
import { IconButton } from './IconButton'
import { Tooltip } from './Tooltip'

export interface WorkspaceSubtoolbarAnnotateAction {
  active: boolean
  onToggle: () => void
  hint?: string
}

export interface WorkspaceSubtoolbarSaveAction {
  dirty: boolean
  saving: boolean
  count?: number
  onSave: () => void
}

export interface WorkspaceSubtoolbarCopyAction {
  copied: boolean
  label?: string
  onCopy: () => void
}

export interface WorkspaceSubtoolbarProps {
  leading?: ReactNode
  center?: ReactNode
  trailing?: ReactNode
  /** Codex 风格批注模式开关：位于 leading 右侧，点击或按 Ctrl+Shift+. 开启/退出批注模式 */
  annotateAction?: WorkspaceSubtoolbarAnnotateAction
  /** 标准保存槽位：仅在 `dirty` 为真时显示，位于左侧模式切换/批注图标之后 */
  saveAction?: WorkspaceSubtoolbarSaveAction
  /** 标准复制槽位：位于自定义 `trailing` 之后、系统外开之前 */
  copyAction?: WorkspaceSubtoolbarCopyAction
  /** 标准系统外开槽位：固定处于工具栏最右侧，保持全工作区统一肌肉记忆 */
  onOpenExternal?: () => void
  children?: ReactNode
  className?: string
  testId?: string
}

/**
 * 工作区面板统一子工具栏（Foundation 原语）。
 *
 * 背景：右侧工作区预览器（Markdown/代码/HTML/PDF/Word/PPT/表格）与工具面板（审阅/终端/侧聊/浏览器）
 * 此前各自手写 `.workspace-subtoolbar` 容器、不同尺寸的小图标与动作顺序，导致保存位置飘忽、图标偏小不够精致且部分文件缺系统外开入口。
 * 设计意图：收口二级工具栏容器与动作契约：
 * - 左侧固定放模式切换 / 批注图标 / 保存（仅 dirty 时出现）；
 * - 中间按需居中放翻页控件（`center`）；
 * - 右侧固定顺序：`自定义 trailing → 复制 → ↗ 用系统应用打开`；
 * - 标准图标统一使用 `28px` 圆角操作槽 + `15px` / `strokeWidth={1.75}` 清晰描边。
 * 关键约束：复用 `.workspace-subtoolbar` Token 样式；若提供 `center` 则固定三列等分对齐，避免中间页码随左右文本长度抖动。
 */
export function WorkspaceSubtoolbar({
  leading,
  center,
  trailing,
  annotateAction,
  saveAction,
  copyAction,
  onOpenExternal,
  children,
  className = '',
  testId,
}: WorkspaceSubtoolbarProps) {
  const showSave = Boolean(saveAction?.dirty)
  const hasStandardTrailing = trailing != null || Boolean(copyAction) || Boolean(onOpenExternal)

  const pillControlStyle = {
    borderColor: 'color-mix(in srgb, var(--border-color) 65%, transparent)',
    background: 'color-mix(in srgb, var(--card-bg) 94%, transparent)',
    color: 'var(--text-secondary)',
  }

  const annotateButton = annotateAction ? (
    <Tooltip
      label={annotateAction.active ? '退出批注' : (annotateAction.hint ?? '批注')}
      shortcut="Ctrl+Shift+."
      side="bottom"
      align="start"
    >
      <IconButton
        label={annotateAction.active ? '退出批注 (Ctrl+Shift+.)' : `${annotateAction.hint ?? '批注'} (Ctrl+Shift+.)`}
        title=""
        aria-pressed={annotateAction.active}
        size={28}
        data-testid="workspace-annotate-toggle"
        className="!rounded-full border shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition"
        style={annotateAction.active
          ? {
              borderColor: 'color-mix(in srgb, var(--accent) 35%, transparent)',
              background: 'var(--accent-subtle)',
              color: 'var(--accent-fg)',
            }
          : pillControlStyle}
        onClick={annotateAction.onToggle}
      >
        <MousePointerClick size={15} strokeWidth={1.75} aria-hidden="true" />
      </IconButton>
    </Tooltip>
  ) : null

  const saveButton = showSave && saveAction ? (
    <ActionButton
      size="sm"
      tone="accent"
      className="!min-h-7 !rounded-full shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
      disabled={saveAction.saving}
      onClick={saveAction.onSave}
    >
      <Save size={13} strokeWidth={1.8} />
      <span>
        {saveAction.saving
          ? '保存中…'
          : saveAction.count && saveAction.count > 0
            ? `保存 (${saveAction.count})`
            : '保存'}
      </span>
    </ActionButton>
  ) : null

  const leadingNode = (leading != null || annotateButton != null || saveButton != null) ? (
    <>
      {leading}
      {annotateButton}
      {saveButton}
    </>
  ) : null

  const trailingNode = hasStandardTrailing ? (
    <>
      {trailing}
      {copyAction && (
        <IconButton
          label={copyAction.copied ? '已复制' : (copyAction.label ?? '复制')}
          size={28}
          className="!rounded-full border shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition"
          style={copyAction.copied
            ? {
                borderColor: 'color-mix(in srgb, var(--success) 35%, transparent)',
                background: 'color-mix(in srgb, var(--card-bg) 94%, transparent)',
                color: 'var(--success)',
              }
            : pillControlStyle}
          onClick={copyAction.onCopy}
        >
          {copyAction.copied ? <Check size={15} strokeWidth={1.75} /> : <Copy size={15} strokeWidth={1.75} />}
        </IconButton>
      )}
      {onOpenExternal && (
        <IconButton
          label="用系统应用打开"
          size={28}
          className="!rounded-full border shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition"
          style={pillControlStyle}
          onClick={onOpenExternal}
        >
          <ExternalLink size={15} strokeWidth={1.75} />
        </IconButton>
      )}
    </>
  ) : null

  if (children !== undefined) {
    return (
      <div
        data-foundation="workspace-subtoolbar"
        data-testid={testId}
        className={`workspace-subtoolbar relative z-[var(--z-sticky)] flex shrink-0 select-none items-center gap-2 px-4 text-[11px] ${className}`.trim()}
      >
        {children}
      </div>
    )
  }

  if (center !== undefined) {
    return (
      <div
        data-foundation="workspace-subtoolbar"
        data-testid={testId}
        className={`workspace-subtoolbar relative z-[var(--z-sticky)] grid shrink-0 select-none grid-cols-3 items-center gap-2 px-4 text-[11px] ${className}`.trim()}
      >
        <div className="flex min-w-0 items-center justify-start gap-2">{leadingNode}</div>
        <div className="flex items-center justify-center gap-1">{center}</div>
        <div className="flex min-w-0 items-center justify-end gap-1.5">{trailingNode}</div>
      </div>
    )
  }

  return (
    <div
      data-foundation="workspace-subtoolbar"
      data-testid={testId}
      className={`workspace-subtoolbar relative z-[var(--z-sticky)] flex shrink-0 select-none items-center justify-between gap-2 px-4 text-[11px] ${className}`.trim()}
    >
      <div className="flex min-w-0 items-center gap-2">{leadingNode}</div>
      {trailingNode != null && <div className="flex shrink-0 items-center gap-1.5">{trailingNode}</div>}
    </div>
  )
}
