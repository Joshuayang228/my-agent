import type { ReactNode } from 'react'

interface EmptyStateProps {
  title: string
  description: string
  action?: ReactNode
  icon?: ReactNode
  variant?: 'card' | 'minimal'
  as?: 'section' | 'div'
  testId?: string
  className?: string
  centerWithoutAction?: boolean
}

/**
 * 背景：正式工作区和人物架在没有数据时都需要解释原因并给出下一步，不能各自维护一块空白提示。
 * 设计意图：基础层统一提供卡片态（默认）与工作区极简无边框居中态（minimal），并在无 action 时自动上下等分预留防文字顶偏。
 * 关键约束：默认 variant='card' 与 as='section' 保持所有人物架与既有单测零破坏；minimal 态不使用外框或重背景压迫阅读区。
 */
export function EmptyState({
  title,
  description,
  action,
  icon,
  variant = 'card',
  as = 'section',
  testId,
  className = '',
  centerWithoutAction = true,
}: EmptyStateProps) {
  const Tag = as
  if (variant === 'minimal') {
    return (
      <Tag
        className={`my-auto flex flex-col items-center justify-center px-6 py-10 text-center select-none ${className}`}
        aria-label={title}
        data-testid={testId}
      >
        {icon && (
          <div
            className="mb-3 flex h-10 w-10 items-center justify-center rounded-full"
            style={{
              background: 'color-mix(in srgb, var(--bg-secondary) 85%, transparent)',
              color: 'var(--text-muted)',
            }}
            aria-hidden="true"
          >
            {icon}
          </div>
        )}
        <p className="text-[13.5px] font-medium" style={{ color: 'var(--text-primary)' }}>{title}</p>
        <p className="mt-1.5 max-w-sm whitespace-pre-wrap break-words text-[12px] leading-5" style={{ color: 'var(--text-muted)' }}>
          {description}
        </p>
        {action && (
          <div className="mt-4 flex min-h-7 items-center justify-center gap-2">
            {action}
          </div>
        )}
      </Tag>
    )
  }

  const balanced = centerWithoutAction && !action
  return <Tag className={`flex min-h-28 flex-col items-center justify-center rounded-xl border px-6 py-8 text-center ${className}`}
    style={{ borderColor: 'var(--border-color)', background: 'var(--bg-secondary)' }} aria-label={title} data-testid={testId}>
    {balanced && <div aria-hidden="true" className="h-[22px] shrink-0" />}
    {icon && (
      <div
        className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-full"
        style={{ background: 'color-mix(in srgb, var(--bg-tertiary) 75%, transparent)', color: 'var(--text-muted)' }}
        aria-hidden="true"
      >
        {icon}
      </div>
    )}
    <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>{title}</p>
    <p className="mt-1 max-w-xl whitespace-pre-wrap break-words text-[12px] leading-5" style={{ color: 'var(--text-muted)' }}>{description}</p>
    {balanced ? <div aria-hidden="true" className="h-[22px] shrink-0" /> : <div className="mt-4 flex min-h-7 items-center justify-center gap-2">{action}</div>}
  </Tag>
}
