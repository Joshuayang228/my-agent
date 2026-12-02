import { useEffect, useRef, useState } from 'react'
import { RotateCcw, X } from 'lucide-react'
import { IconButton } from '../foundation/IconButton'
import {
  formatShortcutLabel,
  normalizeShortcutAccelerator,
  shortcutFromKeyboardEvent,
} from '../../shared/shortcuts'

export interface ShortcutRecorderProps {
  value: string
  defaultValue: string
  label: string
  onChange: (next: string) => void
  /** 返回冲突项名称（如「新建对话」）；返回 null 表示无冲突 */
  findConflict?: (accelerator: string) => string | null
  disabled?: boolean
  testId?: string
}

/**
 * 快捷键自由录制控件（ShortcutRecorder）。
 *
 * 背景：固定下拉菜单无法满足用户避开系统/截图软件冲突的自由按键习惯。
 * 设计意图：点击进入录制态并直接捕获键盘组合键，自动校验合法性与冲突；支持 Esc 取消、Backspace 清除为关闭、一键恢复默认。
 * 关键约束：录制期间必须阻止事件冒泡与默认行为，避免误触发应用内已有快捷键或关闭设置页。
 */
export function ShortcutRecorder({
  value,
  defaultValue,
  label,
  onChange,
  findConflict,
  disabled = false,
  testId,
}: ShortcutRecorderProps) {
  const [recording, setRecording] = useState(false)
  const [notice, setNotice] = useState('')
  const buttonRef = useRef<HTMLButtonElement>(null)

  const normalizedValue = normalizeShortcutAccelerator(value) ?? defaultValue
  const isDefault = normalizedValue === defaultValue
  const isOff = normalizedValue === 'off'

  useEffect(() => {
    if (!recording) return
    const handleKeyDown = (event: KeyboardEvent) => {
      event.preventDefault()
      event.stopPropagation()

      if (event.key === 'Escape') {
        setRecording(false)
        setNotice('')
        return
      }

      if ((event.key === 'Backspace' || event.key === 'Delete') && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
        onChange('off')
        setRecording(false)
        setNotice('')
        return
      }

      const recorded = shortcutFromKeyboardEvent(event)
      if (!recorded) {
        if (!['Control', 'Shift', 'Alt', 'Meta', 'OS'].includes(event.key)) {
          setNotice('请配合 Ctrl 或 Alt 组合按键')
        }
        return
      }

      const conflictLabel = findConflict?.(recorded) ?? null
      if (conflictLabel) {
        setNotice(`与「${conflictLabel}」冲突`)
        return
      }

      onChange(recorded)
      setRecording(false)
      setNotice('')
    }

    const handlePointerDown = (event: MouseEvent) => {
      if (buttonRef.current && !buttonRef.current.contains(event.target as Node)) {
        setRecording(false)
        setNotice('')
      }
    }

    window.addEventListener('keydown', handleKeyDown, true)
    window.addEventListener('mousedown', handlePointerDown, true)
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true)
      window.removeEventListener('mousedown', handlePointerDown, true)
    }
  }, [recording, findConflict, onChange])

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-1">
        <button
          ref={buttonRef}
          type="button"
          disabled={disabled}
          aria-label={recording ? `正在录制 ${label} 快捷键，按 Esc 取消` : `录制 ${label} 快捷键，当前 ${formatShortcutLabel(normalizedValue)}`}
          data-testid={testId}
          data-recording={recording ? 'true' : undefined}
          onClick={() => {
            if (disabled) return
            setNotice('')
            setRecording((prev) => !prev)
          }}
          className="inline-flex h-8 min-w-[132px] items-center justify-center rounded-[var(--radius-md)] border px-3 font-mono text-[12px] transition select-none"
          style={{
            borderColor: recording ? 'var(--accent)' : 'var(--border-subtle)',
            background: recording ? 'var(--accent-subtle)' : 'var(--bg-secondary)',
            color: recording ? 'var(--accent-fg)' : isOff ? 'var(--text-muted)' : 'var(--text-primary)',
          }}
        >
          {recording ? '按下组合键…' : formatShortcutLabel(normalizedValue)}
        </button>

        {!isOff && !recording && (
          <IconButton
            size={28}
            label={`关闭 ${label} 快捷键`}
            disabled={disabled}
            onClick={() => { setNotice(''); onChange('off') }}
            className="text-[var(--text-muted)] hover:bg-[var(--hover-overlay)] hover:text-[var(--text-primary)]"
          >
            <X size={12} />
          </IconButton>
        )}

        {!isDefault && !recording && (
          <IconButton
            size={28}
            label={`恢复 ${label} 默认快捷键`}
            disabled={disabled}
            onClick={() => { setNotice(''); onChange(defaultValue) }}
            className="text-[var(--text-muted)] hover:bg-[var(--hover-overlay)] hover:text-[var(--text-primary)]"
          >
            <RotateCcw size={12} />
          </IconButton>
        )}
      </div>

      {notice && (
        <span role="status" className="text-[11px]" style={{ color: 'var(--danger)' }}>
          {notice}
        </span>
      )}
    </div>
  )
}
