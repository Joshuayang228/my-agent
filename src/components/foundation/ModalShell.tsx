import { useEffect, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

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
