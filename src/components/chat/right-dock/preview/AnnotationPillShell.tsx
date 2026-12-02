import type { CSSProperties, FormEvent, ReactNode } from 'react'

interface AnnotationPillShellProps {
  leading?: ReactNode
  children: ReactNode
  trailing?: ReactNode
  className?: string
  style?: CSSProperties
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void
  role?: string
  ariaLabel?: string
  dataPlacement?: string
}

/**
 * 背景：新建批注与点击编号查看/编辑批注此前各自绘制多行卡片，重复展示原文摘录与冗余页眉，视觉沉重且遮挡正文。
 * 设计意图：抽象 Codex 同款 42px 高单行圆角悬浮胶囊容器，统一新建与编辑/详情两种批注态的壳体、留白与毛玻璃材质。
 * 关键约束：仅负责轻量胶囊壳体与插槽布局，具体输入/按钮必须由调用方传入 Foundation 控件（TextField/IconButton/Badge）。
 */
export function AnnotationPillShell({
  leading,
  children,
  trailing,
  className = '',
  style,
  onSubmit,
  role,
  ariaLabel,
  dataPlacement,
}: AnnotationPillShellProps) {
  const sharedClassName = `flex min-h-[42px] items-center gap-1.5 rounded-full border px-2.5 py-1 shadow-xl backdrop-blur-md ${className}`.trim()
  const sharedStyle: CSSProperties = {
    borderColor: 'var(--border-color)',
    background: 'color-mix(in srgb, var(--card-bg) 98%, transparent)',
    ...style,
  }

  const content = (
    <>
      {leading}
      {children}
      {trailing}
    </>
  )

  if (onSubmit) {
    return (
      <form
        className={sharedClassName}
        style={sharedStyle}
        role={role}
        aria-label={ariaLabel}
        data-placement={dataPlacement}
        onSubmit={onSubmit}
      >
        {content}
      </form>
    )
  }

  return (
    <div
      className={sharedClassName}
      style={sharedStyle}
      role={role}
      aria-label={ariaLabel}
      data-placement={dataPlacement}
    >
      {content}
    </div>
  )
}
