import { useEffect, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ActionButton } from './ActionButton'

interface ModalShellProps {
  open: boolean
  onClose: () => void
  ariaLabel: string
  closeOnBackdrop?: boolean
  closeOnEscape?: boolean
  backdropTone?: 'subtle' | 'dim'
  /** 当子内容自带完整卡片外框（如 PermissionConfirmCard）时跳过默认面板包装，防止双重边框。 */
  barePanel?: boolean
  testId?: string
  className?: string
  panelClassName?: string
  panelStyle?: CSSProperties
  children: ReactNode
}

/**
 * 背景：未保存提醒、礼物弹窗与权限确认此前各自声明 `fixed inset-0 z-50`、`window` Esc 监听与遮罩点击关闭，导致层级不统一且易遗漏焦点/关闭策略。
 * 设计意图：Foundation 统一经 Portal 挂载到 `document.body`，集中管理 `--z-modal` 层级、遮罩点击关闭与 `Escape` 行为。
 * 关键约束：高风险确认或带不可逆操作/保存中状态必须显式传入 `closeOnBackdrop={false}` 与 `closeOnEscape={false}`。
 */
export function ModalShell({
  open,
  onClose,
  ariaLabel,
  closeOnBackdrop = true,
  closeOnEscape = true,
  backdropTone = 'subtle',
  barePanel = false,
  testId,
  className = '',
  panelClassName = '',
  panelStyle,
  children,
}: ModalShellProps) {
  useEffect(() => {
    if (!open || !closeOnEscape) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, closeOnEscape, onClose])

  if (!open) return null

  const backdropStyle: CSSProperties = backdropTone === 'dim'
    ? { background: 'rgba(0, 0, 0, 0.56)' }
    : { background: 'color-mix(in srgb, #000 38%, transparent)' }

  const modal = (
    <div
      className={`fixed inset-0 z-[var(--z-modal)] flex items-center justify-center p-4 backdrop-blur-sm ${className}`}
      style={backdropStyle}
      data-testid={testId}
      onMouseDown={(event) => {
        if (closeOnBackdrop && event.target === event.currentTarget) {
          onClose()
        }
      }}
    >
      {barePanel ? (
        <div role="dialog" aria-modal="true" aria-label={ariaLabel} className={panelClassName} style={panelStyle}>
          {children}
        </div>
      ) : (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel}
          className={`w-full rounded-[var(--radius-card)] border shadow-2xl ${panelClassName}`}
          style={{
            borderColor: 'var(--border-color)',
            background: 'var(--card-bg)',
            color: 'var(--text-primary)',
            ...panelStyle,
          }}
        >
          {children}
        </div>
      )}
    </div>
  )

  if (typeof document !== 'undefined') {
    return createPortal(modal, document.body)
  }
  return modal
}

export type ConfirmDialogTone = 'accent' | 'warning' | 'danger'

export interface ConfirmDialogProps {
  open: boolean
  onClose: () => void
  onConfirm: () => void
  title: string
  description?: ReactNode
  icon?: ReactNode
  tone?: ConfirmDialogTone
  confirmLabel?: string
  cancelLabel?: string
  confirmIcon?: ReactNode
  confirmDisabled?: boolean
  closeOnBackdrop?: boolean
  closeOnEscape?: boolean
  footerLeft?: ReactNode
  testId?: string
  maxWidthClassName?: string
  children?: ReactNode
}

/**
 * 背景：主进程高风险确认、质量验收费用确认与 MCP 输入确认原本各自手写 ModalShell 内部排版，
 *       容易出现图标尺寸、标题字号、间距与按钮顺序漂移。
 * 设计意图：在 ModalShell 同源导出标准确认弹窗组合体，统一圆形语义徽标、标题/描述、
 *           可选中间内容槽与底部右对齐「取消 + 实心主动作」布局。
 * 关键约束：复用 ModalShell 遮罩与 Esc 策略，高风险场景由调用方显式传 `closeOnBackdrop={false}`。
 */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  icon,
  tone = 'accent',
  confirmLabel = '确认',
  cancelLabel = '取消',
  confirmIcon,
  confirmDisabled = false,
  closeOnBackdrop = true,
  closeOnEscape = true,
  footerLeft,
  testId,
  maxWidthClassName = 'max-w-[440px]',
  children,
}: ConfirmDialogProps) {
  const iconColor = tone === 'danger'
    ? 'var(--danger)'
    : tone === 'warning'
      ? 'var(--warning)'
      : 'var(--accent)'

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      ariaLabel={title}
      closeOnBackdrop={closeOnBackdrop}
      closeOnEscape={closeOnEscape}
      testId={testId}
      panelClassName={`${maxWidthClassName} p-5 shadow-xl`}
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          {icon && (
            <span
              className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
              style={{
                background: `color-mix(in srgb, ${iconColor} 12%, transparent)`,
                color: iconColor,
              }}
              aria-hidden="true"
            >
              {icon}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <h3 className="text-[14px] font-semibold leading-snug" style={{ color: 'var(--text-primary)' }}>
              {title}
            </h3>
            {description && (
              <div className="mt-1.5 text-[12.5px] leading-5" style={{ color: 'var(--text-secondary)' }}>
                {description}
              </div>
            )}
          </div>
        </div>

        {children}

        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="min-w-0 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {footerLeft}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <ActionButton size="sm" variant="default" onClick={onClose}>
              {cancelLabel}
            </ActionButton>
            <ActionButton
              size="sm"
              variant="solid"
              tone={tone === 'danger' ? 'danger' : 'accent'}
              disabled={confirmDisabled}
              onClick={onConfirm}
            >
              {confirmIcon}
              <span>{confirmLabel}</span>
            </ActionButton>
          </div>
        </div>
      </div>
    </ModalShell>
  )
}
