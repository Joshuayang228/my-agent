import { useRef, useState, type ReactNode } from 'react'
import { Plus } from 'lucide-react'
import { IconButton } from './IconButton'
import { FloatingMenuItem, PopoverSurface } from './PopoverSurface'

export interface WorkspaceToolMenuItem {
  id: string
  label: string
  icon: ReactNode
}

/**
 * 背景：正式右坞和 Playground 候选都需要新增工作区工具，重复实现会让键盘行为、焦点回收和操作槽逐渐漂移。
 * 设计意图：Foundation 复用 `PopoverSurface` + `FloatingMenuItem` 统一菜单行为与几何，调用方继续决定实例创建、隔离状态与真实资源生命周期；不把业务菜单数据写进基础层。
 * 关键约束：打开后首项可聚焦，ArrowUp/Down 循环，Escape 回到触发器；选择后关闭并恢复触发器焦点，触发器尺寸固定。
 */
export function WorkspaceToolMenu({ items, onSelect, testId }: {
  items: readonly WorkspaceToolMenuItem[]
  onSelect: (id: string) => void
  testId?: string
}) {
  const [open, setOpen] = useState(false)
  const [alignRight, setAlignRight] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const toggleMenu = () => {
    setOpen((value) => {
      const next = !value
      if (next && triggerRef.current && typeof window !== 'undefined') {
        const rect = triggerRef.current.getBoundingClientRect()
        // 优先从 + 按钮左侧向右展开；仅当右侧空间不足放下 160px 菜单时才翻转为右对齐向左展开
        setAlignRight(window.innerWidth - rect.left < 176)
      }
      return next
    })
  }
  const choose = (id: string) => {
    setOpen(false)
    onSelect(id)
    triggerRef.current?.focus()
  }
  return <div ref={rootRef} className="relative shrink-0" onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false) }}
    onKeyDown={(event) => { if (event.key === 'Escape' && open) { event.stopPropagation(); setOpen(false); triggerRef.current?.focus() } }}>
    <IconButton ref={triggerRef} label="添加工作区内容" size={28} aria-haspopup="menu" aria-expanded={open}
      onClick={toggleMenu} data-testid={testId}><Plus size={15} strokeWidth={1.8} aria-hidden="true" /></IconButton>
    <PopoverSurface
      open={open}
      onClose={() => setOpen(false)}
      containerRef={rootRef}
      placement={alignRight ? 'bottom-right' : 'bottom-left'}
      role="menu"
      ariaLabel="添加工作区内容"
      closeOnEscape={false}
      className="w-40"
      onKeyDown={(event) => {
        const menuItems = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role=menuitem]'))
        const index = menuItems.indexOf(document.activeElement as HTMLButtonElement)
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); menuItems[(index + (event.key === 'ArrowDown' ? 1 : menuItems.length - 1)) % menuItems.length]?.focus() }
      }}
    >
      {items.map((item, index) => (
        <FloatingMenuItem
          key={item.id}
          autoFocus={index === 0}
          icon={item.icon}
          onClick={() => choose(item.id)}
        >
          {item.label}
        </FloatingMenuItem>
      ))}
    </PopoverSurface>
  </div>
}
