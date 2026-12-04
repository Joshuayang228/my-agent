import { forwardRef, useEffect, useRef, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'

export interface AnchorRectLike {
  top: number
  right: number
  bottom: number
  left: number
}

export type ViewportPreferredSide = 'right' | 'left' | 'bottom' | 'top'

export interface ViewportSafePositionOptions {
  width: number
  estimatedHeight: number
  gap?: number
  margin?: number
  preferredSide?: ViewportPreferredSide
  viewport?: { width: number; height: number }
}

/**
 * 背景：下拉子菜单、批注弹层与工具菜单曾各自计算窗口边界，阈值与翻转策略不一且容易在窄屏越界或被裁切。
 * 设计意图：抽离纯函数根据触发框与首选展开方向自动检测剩余空间，空间不足时自动翻转对侧并 clamp 到安全视口内。
 * 关键约束：纯函数不依赖真实 DOM，可在单元测试中直接验证；返回值始终保证不超出 [margin, viewport - size - margin]。
 */
export function computeViewportSafePosition(
  anchor: AnchorRectLike,
  options: ViewportSafePositionOptions,
): { top: number; left: number; side: ViewportPreferredSide } {
  const vw = options.viewport?.width ?? (typeof window !== 'undefined' ? window.innerWidth : 1280)
  const vh = options.viewport?.height ?? (typeof window !== 'undefined' ? window.innerHeight : 800)
  const gap = options.gap ?? 6
  const margin = options.margin ?? 12
  const preferredSide = options.preferredSide ?? 'right'

  const clampX = (raw: number) => Math.max(margin, Math.min(Math.max(margin, vw - options.width - margin), Math.round(raw)))
  const clampY = (raw: number) => Math.max(margin, Math.min(Math.max(margin, vh - options.estimatedHeight - margin), Math.round(raw)))

  if (preferredSide === 'right' || preferredSide === 'left') {
    const fitsRight = anchor.right + gap + options.width <= vw - margin
    const fitsLeft = anchor.left - gap - options.width >= margin
    const side: ViewportPreferredSide = preferredSide === 'right'
      ? (fitsRight || !fitsLeft ? 'right' : 'left')
      : (fitsLeft || !fitsRight ? 'left' : 'right')
    const rawLeft = side === 'right' ? anchor.right + gap : anchor.left - options.width - gap
    return {
      side,
      left: clampX(rawLeft),
      top: clampY(anchor.top - 4),
    }
  }

  const fitsBottom = anchor.bottom + gap + options.estimatedHeight <= vh - margin
  const fitsTop = anchor.top - gap - options.estimatedHeight >= margin
  const side: ViewportPreferredSide = preferredSide === 'bottom'
    ? (fitsBottom || !fitsTop ? 'bottom' : 'top')
    : (fitsTop || !fitsBottom ? 'top' : 'bottom')
  const rawTop = side === 'bottom' ? anchor.bottom + gap : anchor.top - options.estimatedHeight - gap
  return {
    side,
    top: clampY(rawTop),
    left: clampX(anchor.left),
  }
}

export type PopoverPlacement = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'fixed'

const PLACEMENT_CLASSES: Record<PopoverPlacement, string> = {
  'top-left': 'absolute bottom-full left-0 mb-1.5',
  'top-right': 'absolute bottom-full right-0 mb-1.5',
  'bottom-left': 'absolute top-full left-0 mt-1',
  'bottom-right': 'absolute top-full right-0 mt-1',
  fixed: 'fixed',
}

interface PopoverSurfaceProps {
  open: boolean
  onClose?: () => void
  containerRef?: RefObject<HTMLElement | null>
  placement?: PopoverPlacement
  portal?: boolean
  anchorRect?: AnchorRectLike | null
  preferredSide?: ViewportPreferredSide
  width?: number
  estimatedHeight?: number
  gap?: number
  role?: 'menu' | 'dialog' | 'listbox'
  ariaLabel?: string
  ariaBusy?: boolean
  closeOnOutsideClick?: boolean
  closeOnEscape?: boolean
  stopPropagation?: boolean
  testId?: string
  className?: string
  style?: CSSProperties
  onMouseEnter?: () => void
  onMouseLeave?: () => void
  onKeyDown?: (event: ReactKeyboardEvent<HTMLDivElement>) => void
  children: ReactNode
}

/**
 * 背景：Chat、RightDock 与 Shell 曾各自手拼十余套 `var(--dropdown-bg)` 浮层壳、Portal 定位及外部点击/Esc 关闭逻辑。
 * 设计意图：Foundation 统一弹层表面 Token（圆角、边框、`var(--dropdown-bg)`、阴影与 `var(--z-popover)` 层级），提供可选 Portal + 碰边翻转定位与统一关闭事件。
 * 关键约束：默认不拦截 `aria-label` 与业务数据结构，外部可通过 `style` 或 `className` 微调宽高与内边距。
 */
export function PopoverSurface({
  open,
  onClose,
  containerRef,
  placement = 'bottom-left',
  portal = false,
  anchorRect,
  preferredSide = 'right',
  width = 240,
  estimatedHeight = 260,
  gap = 6,
  role,
  ariaLabel,
  ariaBusy,
  closeOnOutsideClick = true,
  closeOnEscape = true,
  stopPropagation = true,
  testId,
  className = '',
  style,
  onMouseEnter,
  onMouseLeave,
  onKeyDown,
  children,
}: PopoverSurfaceProps) {
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open || !onClose) return
    const handleMouseDown = (event: MouseEvent) => {
      if (!closeOnOutsideClick) return
      const target = event.target as Node | null
      if (!target) return
      if (panelRef.current?.contains(target)) return
      if (containerRef?.current?.contains(target)) return
      onClose()
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!closeOnEscape || event.key !== 'Escape') return
      event.stopPropagation()
      onClose()
    }
    if (closeOnOutsideClick) document.addEventListener('mousedown', handleMouseDown)
    if (closeOnEscape) window.addEventListener('keydown', handleKeyDown)
    return () => {
      if (closeOnOutsideClick) document.removeEventListener('mousedown', handleMouseDown)
      if (closeOnEscape) window.removeEventListener('keydown', handleKeyDown)
    }
  }, [open, onClose, containerRef, closeOnOutsideClick, closeOnEscape])

  if (!open) return null

  const computedPortalPos = portal && anchorRect
    ? computeViewportSafePosition(anchorRect, { width, estimatedHeight, gap, preferredSide })
    : null

  const placementClass = portal ? PLACEMENT_CLASSES.fixed : PLACEMENT_CLASSES[placement]

  const content = (
    <div
      ref={panelRef}
      role={role}
      aria-label={ariaLabel}
      aria-busy={ariaBusy}
      data-testid={testId}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onKeyDown={onKeyDown}
      onMouseDown={(event: ReactMouseEvent<HTMLDivElement>) => {
        if (stopPropagation) event.stopPropagation()
      }}
      onClick={(event: ReactMouseEvent<HTMLDivElement>) => {
        if (stopPropagation) event.stopPropagation()
      }}
      className={`${placementClass} motion-popover z-[var(--z-popover)] rounded-lg border p-1 shadow-lg ${className}`}
      style={{
        borderColor: 'var(--border-color)',
        background: 'var(--dropdown-bg)',
        ...(computedPortalPos ? { top: computedPortalPos.top, left: computedPortalPos.left, width } : {}),
        ...style,
      }}
    >
      {children}
    </div>
  )

  if (portal && typeof document !== 'undefined') {
    return createPortal(content, document.body)
  }
  return content
}

interface FloatingMenuItemProps {
  active?: boolean
  danger?: boolean
  disabled?: boolean
  icon?: ReactNode
  trailing?: ReactNode
  title?: string
  description?: string
  role?: 'menuitem' | 'menuitemradio' | 'option'
  ariaChecked?: boolean
  ariaExpanded?: boolean
  ariaHasPopup?: 'menu' | 'listbox' | 'dialog' | boolean
  autoFocus?: boolean
  onClick?: (event: ReactMouseEvent<HTMLButtonElement>) => void
  onMouseEnter?: () => void
  onMouseLeave?: () => void
  onFocus?: () => void
  testId?: string
  className?: string
  children: ReactNode
}

/**
 * 背景：业务下拉菜单行曾重复编写 `onMouseEnter` 改写 `style.background` 与杂散间距/选中高亮。
 * 设计意图：统一菜单行按钮交互状态（纯 Tailwind `hover:bg-[var(--hover-overlay)]` + 语义选中/危险态），支持可选副标题描述与左右插槽。
 */
export const FloatingMenuItem = forwardRef<HTMLButtonElement, FloatingMenuItemProps>(function FloatingMenuItem(
  {
    active = false,
    danger = false,
    disabled = false,
    icon,
    trailing,
    title,
    description,
    role = 'menuitem',
    ariaChecked,
    ariaExpanded,
    ariaHasPopup,
    autoFocus,
    onClick,
    onMouseEnter,
    onMouseLeave,
    onFocus,
    testId,
    className = '',
    children,
  },
  ref,
) {
  const color = danger
    ? 'var(--danger)'
    : active
      ? 'var(--accent-fg)'
      : 'var(--text-secondary)'
  const background = active
    ? danger
      ? 'color-mix(in srgb, var(--danger) 12%, transparent)'
      : 'var(--accent-subtle)'
    : undefined

  return (
    <button
      ref={ref}
      type="button"
      role={role}
      aria-checked={ariaChecked}
      aria-expanded={ariaExpanded}
      aria-haspopup={ariaHasPopup}
      disabled={disabled}
      autoFocus={autoFocus}
      data-testid={testId}
      title={title}
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onFocus={onFocus}
      className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[12px] transition focus-visible:bg-[var(--hover-overlay)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45 ${active ? '' : 'hover:bg-[var(--hover-overlay)] hover:text-[var(--text-primary)]'} ${className}`}
      style={{ color, background }}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {icon && <span className="shrink-0">{icon}</span>}
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">{children}</div>
          {description && (
            <div className="truncate text-[10px]" style={{ color: 'var(--text-muted)' }}>
              {description}
            </div>
          )}
        </div>
      </div>
      {trailing && <span className="shrink-0">{trailing}</span>}
    </button>
  )
})
