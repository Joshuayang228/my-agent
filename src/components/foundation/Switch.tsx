import { ActionButton } from './ActionButton'

interface SwitchTrackProps {
  checked: boolean
  size?: 'sm' | 'md'
}

/**
 * 背景：SettingSwitch、Playground 开关与动效开关各自重复编写滑块轨道 Tailwind 类与定位。
 * 设计意图：抽离纯视觉轨道原语 `SwitchTrack`，既供整行可点击容器复用（避免嵌套 `<button>`），也作为独立 `Switch` 的底层视觉。
 * 关键约束：仅负责轨道与滑块展示（`aria-hidden="true"`），交互语义与外边距占位稳定由外层按钮承担。
 */
export function SwitchTrack({ checked, size = 'md' }: SwitchTrackProps) {
  const trackSize = size === 'sm' ? 'h-4 w-7' : 'h-5 w-9'
  const thumbSize = size === 'sm' ? 'h-3 w-3' : 'h-4 w-4'
  const checkedLeft = size === 'sm' ? 'calc(100% - 0.875rem)' : 'calc(100% - 1.125rem)'

  return (
    <span
      className={`relative block ${trackSize} shrink-0 rounded-full transition`}
      style={{ background: checked ? 'var(--accent)' : 'var(--bg-tertiary)' }}
      aria-hidden="true"
    >
      <span
        className={`absolute top-0.5 ${thumbSize} rounded-full shadow-sm transition`}
        style={{ background: 'var(--input-bg)', left: checked ? checkedLeft : '0.125rem' }}
      />
    </span>
  )
}

interface SwitchProps {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  disabled?: boolean
  size?: 'sm' | 'md'
  showLabel?: boolean
  testId?: string
  className?: string
}

/**
 * 背景：开关曾长期分散于 SettingsFields 与 Playground 手写按钮，Foundation 目录缺少独立的通用开关原语。
 * 设计意图：复用 `ActionButton` + `SwitchTrack` 提供标准 `role="switch"` 基础控件，默认展示可见开关语义。
 */
export function Switch({
  checked,
  onChange,
  label,
  disabled = false,
  size = 'md',
  showLabel = false,
  testId,
  className = '',
}: SwitchProps) {
  return (
    <ActionButton
      role="switch"
      variant="plain"
      padding="none"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      data-testid={testId}
      onClick={() => onChange(!checked)}
      className={`!min-h-0 border-0 ${showLabel ? 'gap-2' : ''} ${className}`}
      style={{ borderColor: 'transparent', color: 'var(--text-secondary)' }}
    >
      <SwitchTrack checked={checked} size={size} />
      {showLabel && <span className="text-[12px]">{label}</span>}
    </ActionButton>
  )
}
