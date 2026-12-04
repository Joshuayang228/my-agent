import type { ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'

export interface DisclosureProps {
  summary: ReactNode
  children: ReactNode
  /** plain = 轻折叠行（用于白卡内部）；card = 带浅底边框的折叠块 */
  variant?: 'plain' | 'card'
  defaultOpen?: boolean
  summaryRight?: ReactNode
  className?: string
  summaryClassName?: string
  contentClassName?: string
}

/**
 * 统一折叠披露原语（Foundation）。
 *
 * 背景：全仓 Debug 面板多处直接使用原生 `<details><summary>`，浏览器默认渲染粗黑实心三角 `▸`，
 * 与整站 Lucide 纤细线条语言割裂。
 * 设计意图：保留原生 `<details>` 的无障碍与键盘折叠语义，隐藏默认 marker，统一使用 Lucide `ChevronRight` 旋转箭头。
 * 关键约束：仅负责折叠呈现，不承载业务数据；`card` 态复用 `--bg-primary` 与 `--border-subtle` 融入外层白卡。
 */
export function Disclosure({
  summary,
  children,
  variant = 'plain',
  defaultOpen = false,
  summaryRight,
  className = '',
  summaryClassName = '',
  contentClassName = 'mt-2',
}: DisclosureProps) {
  const isCard = variant === 'card'
  return (
    <details
      open={defaultOpen || undefined}
      data-foundation="disclosure"
      className={`group debug-custom-chevron ${
        isCard ? 'rounded-[var(--radius-md)] border px-3 py-2' : ''
      } ${className}`.trim()}
      style={isCard ? { borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)' } : undefined}
    >
      <summary
        className={`flex cursor-pointer list-none items-center justify-between gap-2 text-[length:var(--type-caption)] font-medium [&::-webkit-details-marker]:hidden ${summaryClassName}`.trim()}
        style={{ color: 'var(--text-secondary)' }}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <ChevronRight
            size={12}
            className="shrink-0 transition-transform group-open:rotate-90"
            style={{ color: 'var(--text-muted)' }}
            aria-hidden="true"
          />
          <span className="min-w-0 truncate">{summary}</span>
        </span>
        {summaryRight && <span className="shrink-0">{summaryRight}</span>}
      </summary>
      <div className={`motion-disclosure ${contentClassName}`.trim()}>{children}</div>
    </details>
  )
}
