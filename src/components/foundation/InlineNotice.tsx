import type { ReactNode } from 'react'

export type InlineNoticeTone = 'danger' | 'warning' | 'success' | 'info'

interface InlineNoticeProps {
  tone?: InlineNoticeTone
  role?: 'alert' | 'status'
  action?: ReactNode
  testId?: string
  className?: string
  children: ReactNode
}

const TONE_STYLES: Record<InlineNoticeTone, { background: string; borderColor: string; color: string }> = {
  danger: {
    background: 'color-mix(in srgb, var(--danger) 10%, transparent)',
    borderColor: 'color-mix(in srgb, var(--danger) 35%, transparent)',
    color: 'var(--danger)',
  },
  warning: {
    background: 'color-mix(in srgb, var(--warning) 10%, transparent)',
    borderColor: 'color-mix(in srgb, var(--warning) 35%, transparent)',
    color: 'var(--warning)',
  },
  success: {
    background: 'var(--accent-subtle)',
    borderColor: 'color-mix(in srgb, var(--accent) 30%, transparent)',
    color: 'var(--accent-fg)',
  },
  info: {
    background: 'var(--accent-subtle)',
    borderColor: 'color-mix(in srgb, var(--accent) 28%, transparent)',
    color: 'var(--accent-fg)',
  },
}

/**
 * 背景：错误提示、成功反馈与能力边界提示此前在十余个业务组件内分别拼装 `color-mix(..., var(--danger))` 与圆角边框，透明度与内边距漂移。
 * 设计意图：Foundation 统一行内状态 / 警告 / 错误提示条的语义表面、边框对比度与可选尾部恢复动作槽。
 * 关键约束：`danger` 默认使用 `role="alert"`，其余语义默认 `role="status"`；允许调用方按场景显式指定 `role`。
 */
export function InlineNotice({
  tone = 'info',
  role,
  action,
  testId,
  className = '',
  children,
}: InlineNoticeProps) {
  const resolvedRole = role ?? (tone === 'danger' ? 'alert' : 'status')
  const palette = TONE_STYLES[tone]

  return (
    <div
      role={resolvedRole}
      data-testid={testId}
      className={`break-words rounded-[var(--radius-md)] border px-3 py-2 text-[12px] leading-5 ${action ? 'flex flex-wrap items-center justify-between gap-2' : ''} ${className}`}
      style={palette}
    >
      <div className="min-w-0 flex-1">{children}</div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  )
}
