import type { CSSProperties } from 'react'

export type MetricStripTone = 'default' | 'accent' | 'success' | 'danger'
export type MetricStripVariant = 'card' | 'flush'

export interface MetricStripItem {
  label: string
  value: string
  subValue?: string
  title?: string
  tone?: MetricStripTone
}

export interface MetricStripProps {
  items: readonly MetricStripItem[]
  /** card=独立圆角白卡；flush=无外框轻分割嵌入已有 SurfaceCard 内部，避免框中框 */
  variant?: MetricStripVariant
  /** 窄抽屉等固定窄容器可显式锁定列数，避免 4 列强挤截断模型名 */
  columns?: 2 | 3 | 4
  className?: string
  style?: CSSProperties
  'aria-label'?: string
  'data-testid'?: string
}

const VALUE_TONE_COLOR: Record<MetricStripTone, string> = {
  default: 'var(--text-primary)',
  accent: 'var(--accent-fg)',
  success: 'var(--success)',
  danger: 'var(--danger)',
}

function gridColsClass(count: number, columns?: 2 | 3 | 4): string {
  if (columns === 2) return 'grid-cols-2'
  if (columns === 3) return 'grid-cols-2 sm:grid-cols-3'
  if (columns === 4) return 'grid-cols-2 sm:grid-cols-4'
  if (count <= 1) return 'grid-cols-1'
  if (count === 2) return 'grid-cols-2'
  if (count === 3) return 'grid-cols-2 sm:grid-cols-3'
  return 'grid-cols-2 sm:grid-cols-4'
}

/**
 * 单层无竖线横排指标条（Foundation 2.0 原语）。
 *
 * 背景：四面封死的竖线网格在高密度页面中易产生视觉压迫感，且全 0 指标空占列位。
 * 设计意图：对齐设置 2.0 的「留白分组、无竖线、线不封死」语言，按有效项数自动适配 2/3/4 列；`flush` 态以轻内缩横线融入父卡。
 * 关键约束：仅承载只读数值展示，不画竖线方格；明暗四套主题保持可读对比度。
 */
export function MetricStrip({
  items,
  variant = 'card',
  columns,
  className = '',
  style,
  'aria-label': ariaLabel,
  'data-testid': testId,
}: MetricStripProps) {
  if (items.length === 0) return null
  const isFlush = variant === 'flush'
  return (
    <div
      role={ariaLabel ? 'region' : undefined}
      aria-label={ariaLabel}
      data-testid={testId}
      className={`grid ${gridColsClass(items.length, columns)} gap-x-6 gap-y-3 ${
        isFlush
          ? 'border-y py-3.5'
          : 'rounded-[var(--radius-card)] border px-5 py-4'
      } ${className}`.trim()}
      style={{
        borderColor: 'var(--border-subtle)',
        background: isFlush ? 'transparent' : 'var(--card-bg)',
        ...style,
      }}
    >
      {items.map((item) => (
        <div key={item.label} className="min-w-0" title={item.title}>
          <div className="truncate text-[12px]" style={{ color: 'var(--text-muted)' }}>
            {item.label}
          </div>
          <div className="mt-1 flex flex-wrap items-baseline gap-1.5">
            <span
              className="max-w-full truncate text-[15px] font-semibold tracking-tight tabular-nums"
              style={{ color: VALUE_TONE_COLOR[item.tone ?? 'default'] }}
            >
              {item.value}
            </span>
            {item.subValue && (
              <span className="text-[12px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {item.subValue}
              </span>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}
