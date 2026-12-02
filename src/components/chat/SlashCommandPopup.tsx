import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Clock,
  Cpu,
  ImagePlus,
  ListChecks,
  Minimize2,
  Plus,
  Sparkles,
  Target,
} from 'lucide-react'
import { ActionButton } from '../foundation/ActionButton'
import {
  filterSlashCommands,
  type SlashCommandItem,
} from '../../shared/slash-commands'

interface SlashCommandPopupProps {
  query: string
  commands: readonly SlashCommandItem[]
  onSelect: (item: SlashCommandItem) => void
  onClose: () => void
}

function SlashCommandIcon({ item }: { item: SlashCommandItem }) {
  if (item.group === 'skill') {
    return <Sparkles size={14} className="shrink-0" style={{ color: 'var(--accent-fg)' }} aria-hidden="true" />
  }
  switch (item.command) {
    case 'goal':
      return <Target size={14} className="shrink-0" style={{ color: 'var(--accent-fg)' }} aria-hidden="true" />
    case 'plan':
      return <ListChecks size={14} className="shrink-0" style={{ color: 'var(--accent-fg)' }} aria-hidden="true" />
    case 'compact':
      return <Minimize2 size={14} className="shrink-0" style={{ color: 'var(--text-secondary)' }} aria-hidden="true" />
    case 'new':
      return <Plus size={14} className="shrink-0" style={{ color: 'var(--text-secondary)' }} aria-hidden="true" />
    case 'image':
      return <ImagePlus size={14} className="shrink-0" style={{ color: 'var(--text-secondary)' }} aria-hidden="true" />
    case 'schedule':
      return <Clock size={14} className="shrink-0" style={{ color: 'var(--text-secondary)' }} aria-hidden="true" />
    case 'model':
      return <Cpu size={14} className="shrink-0" style={{ color: 'var(--text-secondary)' }} aria-hidden="true" />
    default:
      return <Sparkles size={14} className="shrink-0" style={{ color: 'var(--text-secondary)' }} aria-hidden="true" />
  }
}

/**
 * 斜杠命令弹出补全面板（`/` 触发）。
 *
 * 背景：Chat 内建能力（目标模式、先计划、压缩上下文、定时任务等）与已启用 Skills 此前缺少统一快捷入口。
 * 设计意图：复用 Foundation `ActionButton` 与语义浮层 Token，在输入框正上方提供键盘可控的命令/技能补全列表。
 * 关键约束：尊重 IME 组合输入（`isComposing` 时不拦截键盘）；不引入原生 `<button>`；不直接调用 IPC。
 */
export function SlashCommandPopup({
  query,
  commands,
  onSelect,
  onClose,
}: SlashCommandPopupProps) {
  const filtered = useMemo(() => filterSlashCommands(commands, query), [commands, query])
  const [activeIndex, setActiveIndex] = useState(0)
  const popupRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setActiveIndex(0)
  }, [query, commands])

  useEffect(() => {
    const activeEl = listRef.current?.querySelector<HTMLElement>(`[data-slash-index="${activeIndex}"]`)
    activeEl?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex])

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.isComposing) return
    if (e.key === 'ArrowDown') {
      if (filtered.length === 0) return
      e.preventDefault()
      e.stopPropagation()
      setActiveIndex((idx) => (idx + 1) % filtered.length)
    } else if (e.key === 'ArrowUp') {
      if (filtered.length === 0) return
      e.preventDefault()
      e.stopPropagation()
      setActiveIndex((idx) => (idx - 1 + filtered.length) % filtered.length)
    } else if ((e.key === 'Enter' || e.key === 'Tab') && filtered.length > 0) {
      e.preventDefault()
      e.stopPropagation()
      onSelect(filtered[Math.min(activeIndex, filtered.length - 1)])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      onClose()
    }
  }, [filtered, activeIndex, onSelect, onClose])

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown, true)
    return () => window.removeEventListener('keydown', handleKeyDown, true)
  }, [handleKeyDown])

  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      if (popupRef.current && !popupRef.current.contains(e.target as Node)) {
        onClose()
      }
    }
    document.addEventListener('mousedown', handlePointerDown)
    return () => document.removeEventListener('mousedown', handlePointerDown)
  }, [onClose])

  const builtinItems = filtered.filter((item) => item.group === 'builtin')
  const skillItems = filtered.filter((item) => item.group === 'skill')

  return (
    <div
      ref={popupRef}
      role="listbox"
      aria-label="斜杠命令"
      data-testid="slash-command-popup"
      className="absolute bottom-full left-0 z-[var(--z-popover)] mb-2 w-[min(380px,100%)] overflow-hidden rounded-[var(--radius-overlay)] border shadow-lg backdrop-blur-md"
      style={{
        background: 'color-mix(in srgb, var(--dropdown-bg, var(--card-bg)) 96%, transparent)',
        borderColor: 'var(--border-color)',
      }}
    >
      <div ref={listRef} className="max-h-72 overflow-y-auto p-1.5">
        {filtered.length === 0 ? (
          <div className="px-2.5 py-3 text-center text-[12px]" style={{ color: 'var(--text-muted)' }}>
            没有匹配的命令或技能
          </div>
        ) : (
          <>
            {builtinItems.length > 0 && (
              <div className="mb-1">
                <div className="px-2 py-1 text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                  命令
                </div>
                {builtinItems.map((item) => {
                  const globalIndex = filtered.indexOf(item)
                  const active = globalIndex === activeIndex
                  return (
                    <ActionButton
                      key={item.id}
                      variant="plain"
                      role="option"
                      aria-selected={active}
                      data-slash-index={globalIndex}
                      onMouseEnter={() => setActiveIndex(globalIndex)}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => onSelect(item)}
                      className="flex w-full !min-h-0 !justify-start gap-2.5 rounded-[var(--radius-sm)] border-0 !px-2.5 !py-2 text-left"
                      style={active ? { background: 'var(--hover-overlay)', color: 'var(--text-primary)' } : undefined}
                    >
                      <SlashCommandIcon item={item} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="font-mono text-[12px] font-medium" style={{ color: 'var(--text-primary)' }}>
                            /{item.command}
                          </span>
                          <span className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                            {item.label}
                          </span>
                        </span>
                        <span className="mt-0.5 block truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          {item.description}
                        </span>
                      </span>
                    </ActionButton>
                  )
                })}
              </div>
            )}
            {skillItems.length > 0 && (
              <div>
                <div className="px-2 py-1 text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                  技能
                </div>
                {skillItems.map((item) => {
                  const globalIndex = filtered.indexOf(item)
                  const active = globalIndex === activeIndex
                  return (
                    <ActionButton
                      key={item.id}
                      variant="plain"
                      role="option"
                      aria-selected={active}
                      data-slash-index={globalIndex}
                      onMouseEnter={() => setActiveIndex(globalIndex)}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => onSelect(item)}
                      className="flex w-full !min-h-0 !justify-start gap-2.5 rounded-[var(--radius-sm)] border-0 !px-2.5 !py-2 text-left"
                      style={active ? { background: 'var(--hover-overlay)', color: 'var(--text-primary)' } : undefined}
                    >
                      <SlashCommandIcon item={item} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="font-mono text-[12px] font-medium" style={{ color: 'var(--text-primary)' }}>
                            /{item.command}
                          </span>
                        </span>
                        <span className="mt-0.5 block truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          {item.description}
                        </span>
                      </span>
                    </ActionButton>
                  )
                })}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
