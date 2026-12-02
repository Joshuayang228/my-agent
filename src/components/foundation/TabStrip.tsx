import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'

export interface TabStripItem {
  id: string
  label: string
  /** 可选原生悬停提示（如完整文件路径）；未提供时默认使用 label。 */
  title?: string
  icon?: ReactNode
  panelId?: string
  testId?: string
  separatorBefore?: boolean
  badge?: ReactNode
  /** 融合单排顶栏专用：未激活时收成图标态（保留 sr-only 语义名），选中后展开全文与关闭位。 */
  compactWhenInactive?: boolean
}

interface TabStripProps {
  label: string
  items: readonly TabStripItem[]
  activeId: string | null
  onSelect: (id: string) => void
  onClose?: (id: string) => void
  itemTestId?: string
  variant?: 'underline' | 'surface' | 'pill'
  /** 为 true 时按内容自然收缩（不占满剩余宽度），便于 `+` 按钮紧跟最后一个标签末尾 */
  shrink?: boolean
}

/**
 * 背景：基础故事、工作区和文件预览曾各自实现标签，关闭位与键盘行为发生漂移，窄宽多标签也会直接硬裁切。
 * 设计意图：基础层统一呈现、键盘焦点、融合图标态与横向溢出边缘渐隐/滚轮浏览；实例数据、关闭后的选择及资源释放由业务层负责。
 * 关键约束：常规标签关闭位固定且常驻（非激活态弱化透明度）；紧凑图标态必须保留 sr-only 中文标签供无障碍与键盘定位，不能嵌套 button。
 */
export function TabStrip({ label, items, activeId, onSelect, onClose, itemTestId, variant = 'surface', shrink = false }: TabStripProps) {
  const prefix = useId()
  const buttons = useRef(new Map<string, HTMLButtonElement>())
  const list = useRef<HTMLDivElement>(null)
  const restoreFocus = useRef(false)
  const [canScrollLeft, setCanScrollLeft] = useState(false)
  const [canScrollRight, setCanScrollRight] = useState(false)

  useLayoutEffect(() => {
    if (!restoreFocus.current) return
    restoreFocus.current = false
    const target = buttons.current.get(activeId ?? '') ?? buttons.current.get(items[0]?.id ?? '')
    ;(target ?? list.current)?.focus()
  }, [items, activeId])

  useEffect(() => {
    const el = list.current
    if (!el) return
    const updateOverflow = () => {
      const overflow = el.scrollWidth - el.clientWidth > 1
      setCanScrollLeft(overflow && el.scrollLeft > 1)
      setCanScrollRight(overflow && el.scrollLeft + el.clientWidth < el.scrollWidth - 1)
    }
    updateOverflow()
    const onWheel = (event: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return
      if (Math.abs(event.deltaY) > Math.abs(event.deltaX) && event.deltaY !== 0) {
        el.scrollLeft += event.deltaY
        event.preventDefault()
      }
    }
    el.addEventListener('scroll', updateOverflow, { passive: true })
    el.addEventListener('wheel', onWheel, { passive: false })
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateOverflow) : null
    observer?.observe(el)
    return () => {
      el.removeEventListener('scroll', updateOverflow)
      el.removeEventListener('wheel', onWheel)
      observer?.disconnect()
    }
  }, [items.length, activeId])

  useEffect(() => {
    if (!activeId) return
    buttons.current.get(activeId)?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' })
  }, [activeId])

  const close = (id: string) => {
    restoreFocus.current = true
    onClose?.(id)
  }

  const maskImage = canScrollLeft && canScrollRight
    ? 'linear-gradient(to right, transparent 0, black 16px, black calc(100% - 16px), transparent 100%)'
    : canScrollLeft
      ? 'linear-gradient(to right, transparent 0, black 16px, black 100%)'
      : canScrollRight
        ? 'linear-gradient(to right, black 0, black calc(100% - 16px), transparent 100%)'
        : undefined

  return <div ref={list} role="tablist" aria-label={label} tabIndex={items.length ? -1 : 0}
    data-foundation="tabs" data-tab-variant={variant}
    className={`no-scrollbar flex min-w-0 ${shrink ? 'flex-initial' : 'flex-1'} select-none items-center gap-1 overflow-x-auto`}
    style={maskImage ? { maskImage, WebkitMaskImage: maskImage } : undefined}>
    {items.map((item, index) => {
      const active = item.id === activeId
      const compact = Boolean(item.compactWhenInactive && !active)
      return <Fragment key={item.id}>
        {item.separatorBefore && <span aria-hidden="true" className="mx-1 h-3.5 w-px shrink-0" style={{ background: 'var(--border-subtle)' }} />}
        <div role="presentation" data-testid={itemTestId} data-active={active ? 'true' : undefined}
        className={`group/tab flex shrink-0 items-center transition-colors ${variant === 'pill' ? 'rounded-full' : variant === 'underline' ? 'rounded-t-lg rounded-b-none px-1 hover:bg-[var(--hover-overlay)]' : compact ? 'rounded-lg px-0.5 hover:bg-[var(--hover-overlay)]' : 'rounded-lg px-1 hover:bg-[var(--hover-overlay)]'}`}
        style={{
          background: variant === 'surface' && active
            ? 'var(--card-bg)'
            : variant === 'pill' && active
              ? 'var(--accent-subtle)'
              : undefined,
          boxShadow: variant === 'surface' && active
            ? '0 1px 2px color-mix(in srgb, var(--text-primary) 5%, transparent)'
            : undefined,
        }}>
        <button ref={(node) => { if (node) buttons.current.set(item.id, node); else buttons.current.delete(item.id) }}
          id={prefix + '-tab-' + index} type="button" role="tab" aria-selected={active}
          aria-controls={item.panelId} tabIndex={active || (!items.some((entry) => entry.id === activeId) && index === 0) ? 0 : -1}
          title={item.title ?? (compact ? item.label : undefined)} data-testid={item.testId} data-instance-id={item.id}
          className={`inline-flex h-8 min-w-0 cursor-pointer items-center outline-offset-[-2px] transition-colors ${active ? 'font-medium' : ''} ${compact ? 'w-7 justify-center rounded px-0' : variant === 'pill' ? `max-w-52 gap-1.5 rounded-full px-3 text-[12px] ${active ? '' : 'hover:bg-[var(--hover-overlay)]'}` : variant === 'underline' ? 'max-w-52 gap-2 rounded-t rounded-b-none px-2 text-[12px]' : 'max-w-52 gap-2 rounded px-2 text-[12px]'}`}
          style={{
            color: variant === 'pill'
              ? (active ? 'var(--accent-fg)' : 'var(--text-muted)')
              : (active ? 'var(--text-primary)' : 'var(--text-muted)'),
            borderBottom: variant === 'underline' ? '2px solid' : undefined,
            borderColor: variant === 'underline' ? (active ? 'var(--accent-fg)' : 'transparent') : undefined,
          }}
          onClick={() => onSelect(item.id)}
          onAuxClick={(event) => {
            if (event.button === 1 && onClose) {
              event.preventDefault()
              close(item.id)
            }
          }}
          onKeyDown={(event) => {
            const offset = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
            const nextIndex = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (index + offset + items.length) % items.length
            if (offset || event.key === 'Home' || event.key === 'End') {
              event.preventDefault()
              onSelect(items[nextIndex].id)
              buttons.current.get(items[nextIndex].id)?.focus()
            } else if (event.key === 'Delete' && onClose) {
              event.preventDefault()
              close(item.id)
            }
          }}>
          {item.icon && <span className="flex shrink-0" aria-hidden="true">{item.icon}</span>}
          {compact ? (
            <span className="sr-only">{item.label}</span>
          ) : (
            <>
              <span className="truncate">{item.label}</span>
              {item.badge}
            </>
          )}
        </button>
        {onClose && !compact && <button type="button" aria-label={'关闭' + item.label} title={'关闭' + item.label}
          className={`flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded transition-opacity hover:bg-[var(--hover-overlay)] ${active ? 'opacity-75 hover:opacity-100' : 'opacity-40 group-hover/tab:opacity-90'}`}
          style={{ color: 'var(--text-muted)' }} onClick={() => close(item.id)}><X size={14} /></button>}
      </div></Fragment>
    })}
  </div>
}
