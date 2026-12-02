import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'

export type ActionButtonTone = 'accent' | 'neutral' | 'danger'
export type ActionButtonVariant = 'default' | 'plain' | 'solid'

interface ActionButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode
  tone?: ActionButtonTone
  size?: 'sm' | 'md'
  variant?: ActionButtonVariant
  padding?: 'default' | 'none'
}

/**
 * 背景：正式工作区、设置和 Playground 曾各自声明文字按钮，导致导航动作、实心主保存按钮的 hover、主题和窄宽几何漂移。
 * 设计意图：Foundation 统一文字动作的固定操作槽与三种明确表面：默认操作按钮、低强调导航按钮（plain）和实心主操作按钮（solid）。
 * 关键约束：按钮的最小高度、内边距和字号在 hover、focus、disabled 时保持不变；plain 保留 hover 背景与占位；solid 仅用于明确主动作；危险色只能由调用方明确选择。
 */
export const ActionButton = forwardRef<HTMLButtonElement, ActionButtonProps>(function ActionButton({ children, tone = 'neutral', size = 'sm', variant = 'default', padding = 'default', className = '', style, ...props }, ref) {
  const colors = variant === 'solid'
    ? tone === 'accent'
      ? { color: 'var(--bg-primary)', background: 'var(--accent-emphasis)', borderColor: 'transparent' }
      : tone === 'danger'
        ? { color: 'var(--bg-primary)', background: 'var(--danger)', borderColor: 'transparent' }
        : { color: 'var(--bg-primary)', background: 'var(--text-primary)', borderColor: 'transparent' }
    : tone === 'accent'
      ? { color: 'var(--accent-fg)', background: 'var(--accent-subtle)', borderColor: 'transparent' }
      : tone === 'danger'
        ? { color: 'var(--danger)', background: 'color-mix(in srgb, var(--danger) 10%, transparent)', borderColor: 'color-mix(in srgb, var(--danger) 35%, transparent)' }
        : variant === 'plain'
          ? { color: 'var(--text-secondary)', borderColor: 'transparent' }
          : { color: 'var(--text-secondary)', borderColor: 'var(--border-color)' }
  const interactiveHover = variant === 'solid'
    ? 'hover:brightness-95'
    : tone === 'neutral'
      ? 'bg-transparent hover:bg-[var(--hover-overlay)] hover:text-[var(--text-primary)] focus-visible:bg-[var(--hover-overlay)]'
      : ''
  return <button {...props} ref={ref} type={props.type ?? 'button'}
    className={`foundation-action-button inline-flex shrink-0 cursor-pointer items-center justify-center rounded border text-[11px] transition ${interactiveHover} disabled:cursor-not-allowed disabled:opacity-45 ${size === 'md' ? 'min-h-8' : 'min-h-7'} ${padding === 'none' ? 'p-0' : size === 'md' ? 'px-3' : 'px-2.5'} ${className}`}
    style={{ ...colors, ...style }}>
    {children}
  </button>
})
