/**
 * Foundation 主题化日期选择控件（DateField）。
 *
 * 背景：原生 `<input type="date">` 在 Windows Chromium 下呈生硬系统样式且弹窗不跟随瓷青/曜石等主题，
 *       此前 5 处 Debug 过滤栏各自套用 `<TextField type="date" />`。
 * 设计意图：保留真实文本 `<input>`（兼容键盘输入 YYYY-MM-DD、Playwright `getByRole('textbox')` / `fill` / `toHaveValue`），
 *           点击右侧日历按钮或输入框展开基于 `PopoverSurface` 的主题化月历弹层，支持翻月、选日、`今天` 与 `清除`。
 * 关键约束：受控字符串格式为 `YYYY-MM-DD` 或 `''`；手工输入非法日期时暂存输入文本但不污染日历高亮。
 */

import { forwardRef, useCallback, useImperativeHandle, useRef, useState, type ChangeEvent } from 'react'
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react'
import { ActionButton } from './ActionButton'
import { IconButton } from './IconButton'
import { PopoverSurface, type AnchorRectLike } from './PopoverSurface'

export interface ParsedIsoDate {
  year: number
  month: number
  day: number
}

export interface CalendarCell {
  iso: string
  day: number
  inMonth: boolean
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'] as const

export function formatIsoDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

export function parseIsoDate(value: string): ParsedIsoDate | null {
  const match = ISO_DATE_RE.exec(value.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const probe = new Date(year, month - 1, day)
  if (
    probe.getFullYear() !== year
    || probe.getMonth() !== month - 1
    || probe.getDate() !== day
  ) {
    return null
  }
  return { year, month, day }
}

/**
 * 构建周一至周日对齐的 6×7（42 格）月历网格。
 */
export function buildCalendarGrid(year: number, month: number): CalendarCell[] {
  const firstDay = new Date(year, month - 1, 1)
  const startOffset = (firstDay.getDay() + 6) % 7
  const cells: CalendarCell[] = []
  for (let i = 0; i < 42; i += 1) {
    const d = new Date(year, month - 1, 1 - startOffset + i)
    const cy = d.getFullYear()
    const cm = d.getMonth() + 1
    const cd = d.getDate()
    cells.push({
      iso: formatIsoDate(cy, cm, cd),
      day: cd,
      inMonth: cy === year && cm === month,
    })
  }
  return cells
}

function getTodayIso(): string {
  const now = new Date()
  return formatIsoDate(now.getFullYear(), now.getMonth() + 1, now.getDate())
}

export interface DateFieldProps {
  value: string
  onChange: (value: string) => void
  id?: string
  name?: string
  placeholder?: string
  disabled?: boolean
  className?: string
  'aria-label'?: string
}

export const DateField = forwardRef<HTMLInputElement, DateFieldProps>(function DateField(
  {
    value,
    onChange,
    id,
    name,
    placeholder = '选择日期',
    disabled = false,
    className = '',
    'aria-label': ariaLabel,
  },
  forwardedRef,
) {
  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  useImperativeHandle(forwardedRef, () => inputRef.current as HTMLInputElement)

  const [open, setOpen] = useState(false)
  const [anchorRect, setAnchorRect] = useState<AnchorRectLike | null>(null)
  const todayIso = getTodayIso()
  const initial = parseIsoDate(value) ?? parseIsoDate(todayIso)!
  const [viewYear, setViewYear] = useState(initial.year)
  const [viewMonth, setViewMonth] = useState(initial.month)

  const openPopover = useCallback(() => {
    if (disabled) return
    const target = parseIsoDate(value) ?? parseIsoDate(getTodayIso())!
    setViewYear(target.year)
    setViewMonth(target.month)
    const rect = containerRef.current?.getBoundingClientRect()
    if (rect) {
      setAnchorRect({ top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left })
    }
    setOpen(true)
  }, [disabled, value])

  const closePopover = useCallback(() => {
    setOpen(false)
  }, [])

  const stepMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth - 1 + delta, 1)
    setViewYear(next.getFullYear())
    setViewMonth(next.getMonth() + 1)
  }

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const nextValue = event.target.value
    onChange(nextValue)
    const parsed = parseIsoDate(nextValue)
    if (parsed) {
      setViewYear(parsed.year)
      setViewMonth(parsed.month)
    }
  }

  const selectedParsed = parseIsoDate(value)
  const selectedIso = selectedParsed ? formatIsoDate(selectedParsed.year, selectedParsed.month, selectedParsed.day) : ''
  const cells = buildCalendarGrid(viewYear, viewMonth)

  return (
    <div
      ref={containerRef}
      className={`foundation-date-field relative inline-flex h-8 w-[138px] items-center rounded-[var(--radius-md)] border transition ${
        disabled ? 'cursor-not-allowed opacity-50' : ''
      } ${className}`}
      style={{
        borderColor: open ? 'var(--accent)' : 'var(--border-color)',
        background: 'transparent',
      }}
    >
      <input
        ref={inputRef}
        id={id}
        name={name}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        aria-label={ariaLabel}
        onChange={handleInputChange}
        onClick={() => { if (!open) openPopover() }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && !open) {
            event.preventDefault()
            openPopover()
          } else if (event.key === 'Escape' && open) {
            event.preventDefault()
            closePopover()
          }
        }}
        className="h-full min-w-0 flex-1 bg-transparent pl-2.5 pr-1 text-[12px] tabular-nums outline-none placeholder:text-[var(--text-muted)] disabled:cursor-not-allowed"
        style={{ color: 'var(--text-primary)' }}
      />
      <IconButton
        label={ariaLabel ? `打开${ariaLabel}日历` : '打开日历'}
        size={24}
        disabled={disabled}
        onMouseDown={(event) => event.preventDefault()}
        onClick={(event) => {
          event.preventDefault()
          if (open) closePopover()
          else openPopover()
        }}
        className="mr-0.5 shrink-0"
        style={{ color: open ? 'var(--accent-fg)' : 'var(--text-muted)' }}
      >
        <Calendar size={13} />
      </IconButton>

      <PopoverSurface
        open={open}
        onClose={closePopover}
        containerRef={containerRef}
        portal
        anchorRect={anchorRect}
        preferredSide="bottom"
        width={260}
        estimatedHeight={296}
        role="dialog"
        ariaLabel={ariaLabel ? `${ariaLabel}面板` : '选择日期'}
        className="p-3"
      >
        <div className="mb-2 flex items-center justify-between gap-1">
          <IconButton label="上个月" size={24} onClick={() => stepMonth(-1)} style={{ color: 'var(--text-secondary)' }}>
            <ChevronLeft size={14} />
          </IconButton>
          <span className="text-[12.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
            {viewYear}年 {viewMonth}月
          </span>
          <IconButton label="下个月" size={24} onClick={() => stepMonth(1)} style={{ color: 'var(--text-secondary)' }}>
            <ChevronRight size={14} />
          </IconButton>
        </div>

        <div className="mb-1 grid grid-cols-7 gap-0.5 text-center text-[11px]" style={{ color: 'var(--text-muted)' }}>
          {WEEKDAYS.map((day) => (
            <span key={day} className="py-1">{day}</span>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-0.5">
          {cells.map((cell) => {
            const isSelected = cell.iso === selectedIso
            const isToday = cell.iso === todayIso
            return (
              <button
                key={cell.iso}
                type="button"
                aria-label={cell.iso}
                aria-pressed={isSelected}
                onClick={() => {
                  onChange(cell.iso)
                  closePopover()
                }}
                className="flex h-8 w-full cursor-pointer items-center justify-center rounded-[var(--radius-md)] text-[12px] tabular-nums transition hover:bg-[var(--hover-overlay)] focus-visible:outline-none"
                style={isSelected
                  ? { background: 'var(--accent-emphasis)', color: 'var(--bg-primary)', fontWeight: 600 }
                  : isToday
                    ? { background: 'var(--accent-subtle)', color: 'var(--accent-fg)', fontWeight: 600 }
                    : { color: cell.inMonth ? 'var(--text-primary)' : 'var(--text-muted)', opacity: cell.inMonth ? 1 : 0.45 }}
              >
                {cell.day}
              </button>
            )
          })}
        </div>

        <div className="mt-2.5 flex items-center justify-between border-t pt-2" style={{ borderColor: 'var(--border-subtle)' }}>
          <ActionButton
            variant="plain"
            size="sm"
            onClick={() => {
              onChange(todayIso)
              closePopover()
            }}
            style={{ color: 'var(--accent-fg)' }}
          >
            今天
          </ActionButton>
          <ActionButton
            variant="plain"
            size="sm"
            disabled={!value}
            onClick={() => {
              onChange('')
              closePopover()
            }}
          >
            清除
          </ActionButton>
        </div>
      </PopoverSurface>
    </div>
  )
})
