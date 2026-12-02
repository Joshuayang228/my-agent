import type { ReactNode } from 'react'

interface KbdProps {
  children: ReactNode
  className?: string
}

/**
 * 背景：工作区工具条、批注引导与快捷键设置曾各自声明 `<kbd>` 键帽样式。
 * 设计意图：抽离 `Kbd` 统一等宽字体、字号与语义底色，禁止散落硬编码键帽样式。
 */
export function Kbd({ children, className = '' }: KbdProps) {
  return (
    <kbd
      className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${className}`}
      style={{ background: 'var(--bg-secondary)', color: 'var(--text-secondary)' }}
    >
      {children}
    </kbd>
  )
}

interface TooltipProps {
  label: string
  shortcut?: string
  side?: 'top' | 'bottom' | 'right' | 'left'
  align?: 'start' | 'center' | 'end'
  disabled?: boolean
  className?: string
  children: ReactNode
}

const POSITION_MAP: Record<NonNullable<TooltipProps['side']>, Record<NonNullable<TooltipProps['align']>, string>> = {
  bottom: {
    start: 'left-0 top-full mt-1.5',
    center: 'left-1/2 top-full mt-1.5 -translate-x-1/2',
    end: 'right-0 top-full mt-1.5',
  },
  top: {
    start: 'bottom-full left-0 mb-1.5',
    center: 'bottom-full left-1/2 mb-1.5 -translate-x-1/2',
    end: 'bottom-full right-0 mb-1.5',
  },
  right: {
    start: 'left-full top-0 ml-2',
    center: 'left-full top-1/2 ml-2 -translate-y-1/2',
    end: 'bottom-0 left-full ml-2',
  },
  left: {
    start: 'right-full top-0 mr-2',
    center: 'right-full top-1/2 mr-2 -translate-y-1/2',
    end: 'bottom-0 right-full mr-2',
  },
}

/**
 * 背景：原生浏览器 `title` 会弹出过宽失控的黑色或白底提示框，而各图标栏自写的 `group-hover` 提示又重复维护圆角、毛玻璃与快捷键徽标。
 * 设计意图：Foundation 提供轻量零 JS 延迟紧凑提示浮层（同时响应 hover 与键盘 `focus-within`），可附加 `<Kbd>` 快捷键提示。
 * 关键约束：仅作为视觉/快捷键辅助，不得替代被包裹按钮自身的可访问名称（`aria-label`）；文案保持 2~6 字短语。
 */
export function Tooltip({
  label,
  shortcut,
  side = 'bottom',
  align = 'start',
  disabled = false,
  className = '',
  children,
}: TooltipProps) {
  const posClass = POSITION_MAP[side][align]
  return (
    <div className={`group/tooltip relative inline-flex items-center ${className}`}>
      {children}
      {!disabled && (
        <div
          role="tooltip"
          className={`pointer-events-none absolute z-[var(--z-popover)] hidden items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-sm)] border px-2 py-1 text-[11px] font-medium shadow-md backdrop-blur-md group-hover/tooltip:inline-flex group-focus-within/tooltip:inline-flex ${posClass}`}
          style={{
            borderColor: 'var(--border-color)',
            background: 'color-mix(in srgb, var(--dropdown-bg, var(--card-bg)) 96%, transparent)',
            color: 'var(--text-primary)',
          }}
        >
          <span>{label}</span>
          {shortcut && <Kbd>{shortcut}</Kbd>}
        </div>
      )}
    </div>
  )
}
