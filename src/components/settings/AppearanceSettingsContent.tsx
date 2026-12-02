import type { ChangeEvent, MouseEvent } from 'react'
import { Check, ChevronRight, Globe, Image, Keyboard, RotateCcw, Type } from 'lucide-react'
import { DESIGN_THEME_ASSETS, FONT_SCALE_ASSETS, type ThemeId } from '../../shared/design-asset-registry'
import {
  APP_SHORTCUT_DEFINITIONS,
  DEFAULT_WAKE_SHORTCUT,
  resolveAppShortcut,
  type AppShortcutId,
  type CustomShortcutMap,
} from '../../shared/shortcuts'
import type { AppIconStatus } from '../../shared/types'
import { ActionButton } from '../foundation/ActionButton'
import { TextField } from '../foundation/TextField'
import { SettingCard, SettingRow, SettingsPageHeader, SettingSwitch } from './SettingsFields'
import { ShortcutRecorder } from './ShortcutRecorder'
import { LAYOUT_CLASSES } from '../../shared/content-layout'

export interface ThemeTransitionOrigin {
  x: number
  y: number
}

/**
 * 背景：正式与候选外观页复制选项按钮，资产同源仍无法防止交互分叉。
 * 意图：共享业务结构并直接组合基础按钮，状态与保存由各自宿主持有。
 * 约束：不访问 IPC 或本地存储；选中标记始终占位，切换和 hover 不改变控件尺寸。
 */
export function AppearanceSettingsContent({
  theme,
  fontScale,
  onThemeChange,
  onFontScaleChange,
  chatBackdropEnabled,
  onChatBackdropEnabledChange,
  chatBackdropOpacity,
  onChatBackdropOpacityChange,
  appIcon,
  appIconBusy = false,
  appIconTooltip,
  onAppIconTooltipChange,
  onPickAppIcon,
  onResetAppIcon,
  sendShortcut = 'enter',
  onSendShortcutChange,
  globalWakeShortcut = DEFAULT_WAKE_SHORTCUT,
  onGlobalWakeShortcutChange,
  customShortcuts = {},
  onCustomShortcutsChange,
  closeToTray,
  onCloseToTrayChange,
  autoStartOnLogin,
  onAutoStartOnLoginChange,
  prefix = 'settings',
  testIdPrefix = '',
  showHeader = true,
}: {
  theme?: string
  fontScale: string
  onThemeChange?: (theme: ThemeId, origin?: ThemeTransitionOrigin) => void
  onFontScaleChange: (scale: string) => void
  chatBackdropEnabled?: boolean
  onChatBackdropEnabledChange?: (value: boolean) => void
  chatBackdropOpacity?: number
  onChatBackdropOpacityChange?: (value: number) => void
  appIcon?: AppIconStatus | null
  appIconBusy?: boolean
  appIconTooltip?: string
  onAppIconTooltipChange?: (value: string) => void
  onPickAppIcon?: () => void
  onResetAppIcon?: () => void
  sendShortcut?: 'enter' | 'ctrl-enter'
  onSendShortcutChange?: (value: 'enter' | 'ctrl-enter') => void
  globalWakeShortcut?: string
  onGlobalWakeShortcutChange?: (value: string) => void
  customShortcuts?: CustomShortcutMap
  onCustomShortcutsChange?: (next: CustomShortcutMap) => void
  closeToTray?: boolean
  onCloseToTrayChange?: (value: boolean) => void
  autoStartOnLogin?: boolean
  onAutoStartOnLoginChange?: (value: boolean) => void
  prefix?: string
  testIdPrefix?: string
  showHeader?: boolean
}) {
  const findShortcutConflict = (candidate: string, currentKey: 'globalWake' | AppShortcutId): string | null => {
    if (!candidate || candidate === 'off') return null
    if (currentKey !== 'globalWake' && globalWakeShortcut === candidate) {
      return '全局唤出快捷键'
    }
    for (const def of APP_SHORTCUT_DEFINITIONS) {
      if (def.id === currentKey) continue
      if (resolveAppShortcut(def.id, customShortcuts) === candidate) {
        return def.label
      }
    }
    return null
  }

  const updateAppShortcut = (id: AppShortcutId, value: string) => {
    if (!onCustomShortcutsChange) return
    const def = APP_SHORTCUT_DEFINITIONS.find((item) => item.id === id)
    const next: CustomShortcutMap = { ...customShortcuts }
    if (!def || value === def.defaultValue) {
      delete next[id]
    } else {
      next[id] = value
    }
    onCustomShortcutsChange(next)
  }

  const hasCustomAppShortcuts = Object.keys(customShortcuts).length > 0
  const handleSelectTheme = (assetId: ThemeId, event: MouseEvent<HTMLButtonElement>) => {
    if (!onThemeChange) return
    if (event.clientX > 0 || event.clientY > 0) {
      onThemeChange(assetId, { x: event.clientX, y: event.clientY })
      return
    }
    const anchor = event.currentTarget.querySelector('[data-theme-swatch]') ?? event.currentTarget
    const rect = anchor.getBoundingClientRect()
    onThemeChange(assetId, { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 })
  }

  return <div className={LAYOUT_CLASSES.section} data-testid={`${prefix}-section-appearance`}>
    {showHeader && <SettingsPageHeader title="外观与界面" />}

    <div className="space-y-2.5">
      <div className="px-0.5">
        <h3 className="text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}>主题</h3>
      </div>
      <div className="grid gap-2.5 sm:grid-cols-2" data-testid={`${prefix}-theme-card`}>
        {DESIGN_THEME_ASSETS.map(asset => {
          const selected = theme === asset.id
          return <ActionButton key={asset.id} data-testid={`${prefix}-theme-${asset.id}`} aria-pressed={selected}
            data-selected={selected ? 'true' : undefined} onClick={(event) => handleSelectTheme(asset.id, event)}
            className="min-w-0 text-left" style={{ display: 'block', padding: '12px 14px', borderRadius: 'var(--radius-lg)', borderColor: selected ? 'var(--accent)' : 'var(--border-subtle)', background: selected ? 'var(--accent-subtle)' : 'var(--card-bg)' }}>
            <span className="flex items-center gap-2.5">
              <span data-theme-swatch className="flex h-5 w-5 shrink-0 overflow-hidden rounded-full border" style={{ borderColor: 'var(--border-color)' }} aria-hidden="true">
                <span className="h-full w-1/2" style={{ background: asset.colors.app }} />
                <span className="h-full w-1/2" style={{ background: asset.colors.accent }} />
              </span>
              <span className="text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}>{asset.labelZh}</span>
              <Check size={14} aria-hidden="true" className={`ml-auto shrink-0 ${selected ? 'visible' : 'invisible'}`} style={{ color: 'var(--accent-fg)' }} />
            </span>
            <span className="mt-1.5 block text-[11.5px]" style={{ color: 'var(--text-muted)' }}>{asset.descriptionZh}</span>
          </ActionButton>
        })}
      </div>
    </div>

    <SettingCard>
      <SettingRow label="字体大小" icon={<Type size={15} />}>
        <div className="inline-flex rounded-[var(--radius-md)] border p-0.5" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-secondary)' }} role="group" aria-label="字体大小">
          {FONT_SCALE_ASSETS.map(scale => {
            const selected = fontScale === scale.id
            return <ActionButton key={scale.id} size="sm" variant="plain" data-testid={`${prefix}-font-${scale.id}`} aria-pressed={selected}
              data-selected={selected ? 'true' : undefined} onClick={() => onFontScaleChange(scale.id)}
              title={scale.descriptionZh}
              className="min-h-7 rounded-[var(--radius-sm)] border-0 px-3 text-[12px]"
              style={selected ? { background: 'var(--card-bg)', color: 'var(--text-primary)', fontWeight: 500, boxShadow: '0 1px 2px color-mix(in srgb, var(--text-primary) 6%, transparent)' } : { color: 'var(--text-secondary)' }}>
              {scale.labelZh}
            </ActionButton>
          })}
        </div>
      </SettingRow>

      <div className="mt-3.5 border-t pt-3.5" style={{ borderColor: 'var(--border-subtle)' }}>
        <SettingRow label="界面语言" icon={<Globe size={15} />}>
          <span className="text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>简体中文</span>
        </SettingRow>
      </div>

      {onChatBackdropEnabledChange && (
        <div className="mt-3.5 border-t pt-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
          <SettingSwitch
            checked={chatBackdropEnabled !== false}
            label="对话氛围壁纸"
            onChange={onChatBackdropEnabledChange}
            testId={`${testIdPrefix}settings-switch-chat-backdrop`}
          />
          {chatBackdropEnabled !== false && onChatBackdropOpacityChange && (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-4 border-t pt-3" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="min-w-0">
                <div className="text-[12.5px] font-medium" style={{ color: 'var(--text-primary)' }}>壁纸透明度</div>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <TextField
                  type="range"
                  min={0}
                  max={35}
                  step={1}
                  aria-label="壁纸透明度"
                  value={chatBackdropOpacity ?? 12}
                  onChange={(e: ChangeEvent<HTMLInputElement>) => onChatBackdropOpacityChange(Number(e.target.value))}
                  className="w-28 cursor-pointer accent-[var(--accent)]"
                  data-testid={`${testIdPrefix}settings-range-chat-backdrop-opacity`}
                />
                <span className="w-9 text-right text-[12px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                  {chatBackdropOpacity ?? 12}%
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </SettingCard>

    {onPickAppIcon && (
      <SettingCard>
        <div className="space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3">
              <div
                className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border"
                style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-secondary)' }}
              >
                {appIcon?.dataUrl ? (
                  <img src={appIcon.dataUrl} alt="当前应用图标" className="h-full w-full object-cover" />
                ) : (
                  <Image size={18} style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-[13.5px] font-medium" style={{ color: 'var(--text-primary)' }}>应用图标</div>
                <p className="mt-0.5 truncate text-[12px]" style={{ color: 'var(--text-muted)' }}>
                  {appIcon?.sourceLabel ? `当前：${appIcon.sourceLabel}` : '默认跟随当前激活伙伴的圆形头像'}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {appIcon?.isCustom && onResetAppIcon && (
                <ActionButton onClick={onResetAppIcon} disabled={appIconBusy} data-testid={`${testIdPrefix}settings-app-icon-reset`}>
                  <RotateCcw size={13} aria-hidden="true" />
                  恢复默认
                </ActionButton>
              )}
              <ActionButton onClick={onPickAppIcon} disabled={appIconBusy} data-testid={`${testIdPrefix}settings-app-icon-pick`}>
                更换图标
              </ActionButton>
            </div>
          </div>
          {onAppIconTooltipChange && (
            <div className="border-t pt-3.5" style={{ borderColor: 'var(--border-subtle)' }}>
              <SettingRow label="托盘悬停文案">
                <TextField
                  aria-label="托盘悬停文案"
                  value={appIconTooltip ?? ''}
                  placeholder={appIcon?.tooltip || 'My Agent'}
                  maxLength={80}
                  onChange={(e: ChangeEvent<HTMLInputElement>) => onAppIconTooltipChange(e.target.value)}
                  className="theme-input w-56 max-w-full rounded-[var(--radius-sm)] border px-2.5 py-1.5 text-[12.5px]"
                  data-testid={`${testIdPrefix}settings-app-icon-tooltip`}
                />
              </SettingRow>
            </div>
          )}
        </div>
      </SettingCard>
    )}

    {(onSendShortcutChange || onCloseToTrayChange || onAutoStartOnLoginChange) && (
      <SettingCard>
        <div className="space-y-3">
          {onSendShortcutChange && (
            <SettingRow label="发送消息快捷键" icon={<Keyboard size={15} />}>
              <div className="inline-flex rounded-[var(--radius-md)] border p-0.5" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-secondary)' }} role="group" aria-label="发送消息快捷键">
                {([
                  ['enter', 'Enter 发送'],
                  ['ctrl-enter', 'Ctrl+Enter 发送'],
                ] as const).map(([id, label]) => {
                  const selected = sendShortcut === id
                  return (
                    <ActionButton
                      key={id}
                      size="sm"
                      variant="plain"
                      data-testid={`${testIdPrefix}settings-send-shortcut-${id}`}
                      aria-pressed={selected}
                      data-selected={selected ? 'true' : undefined}
                      onClick={() => onSendShortcutChange(id)}
                      className="min-h-7 rounded-[var(--radius-sm)] border-0 px-3 text-[12px]"
                      style={selected ? { background: 'var(--card-bg)', color: 'var(--text-primary)', fontWeight: 500, boxShadow: '0 1px 2px color-mix(in srgb, var(--text-primary) 6%, transparent)' } : { color: 'var(--text-secondary)' }}
                    >
                      {label}
                    </ActionButton>
                  )
                })}
              </div>
            </SettingRow>
          )}
          {onGlobalWakeShortcutChange && (
            <div className={onSendShortcutChange ? 'border-t pt-3' : ''} style={{ borderColor: 'var(--border-subtle)' }}>
              <SettingRow label="全局唤出快捷键">
                <ShortcutRecorder
                  value={globalWakeShortcut}
                  defaultValue={DEFAULT_WAKE_SHORTCUT}
                  label="全局唤出快捷键"
                  onChange={onGlobalWakeShortcutChange}
                  findConflict={(candidate) => findShortcutConflict(candidate, 'globalWake')}
                  testId={`${testIdPrefix}settings-global-wake-shortcut`}
                />
              </SettingRow>
            </div>
          )}
          {onCloseToTrayChange && (
            <div className={(onSendShortcutChange || onGlobalWakeShortcutChange) ? 'border-t pt-2.5' : ''} style={{ borderColor: 'var(--border-subtle)' }}>
              <SettingSwitch
                checked={closeToTray !== false}
                label="关闭窗口时最小化到托盘"
                onChange={onCloseToTrayChange}
                testId={`${testIdPrefix}settings-switch-close-to-tray`}
              />
            </div>
          )}
          {onAutoStartOnLoginChange && (
            <div className={(onSendShortcutChange || onGlobalWakeShortcutChange || onCloseToTrayChange) ? 'border-t pt-2.5' : ''} style={{ borderColor: 'var(--border-subtle)' }}>
              <SettingSwitch
                checked={Boolean(autoStartOnLogin)}
                label="开机自动启动"
                onChange={onAutoStartOnLoginChange}
                testId={`${testIdPrefix}settings-switch-auto-start`}
              />
            </div>
          )}
          <details className="group border-t pt-3" style={{ borderColor: 'var(--border-subtle)' }}>
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-[13px] font-medium select-none [&::-webkit-details-marker]:hidden" style={{ color: 'var(--text-primary)' }}>
              <span>快捷键一览</span>
              <ChevronRight size={14} className="shrink-0 transition group-open:rotate-90" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
            </summary>
            <div className="mt-3 space-y-2.5 text-[12px]">
              {[
                ['发送消息', sendShortcut === 'ctrl-enter' ? 'Ctrl + Enter' : 'Enter'],
                ['输入框换行', sendShortcut === 'ctrl-enter' ? 'Enter' : 'Shift + Enter'],
              ].map(([action, keyLabel]) => (
                <div key={action} className="flex items-center justify-between gap-3 py-0.5">
                  <span style={{ color: 'var(--text-secondary)' }}>{action}</span>
                  <kbd className="rounded border px-2 py-0.5 font-mono text-[11px]" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}>
                    {keyLabel}
                  </kbd>
                </div>
              ))}
              {APP_SHORTCUT_DEFINITIONS.map((def) => {
                const value = resolveAppShortcut(def.id, customShortcuts)
                return (
                  <div key={def.id} className="flex items-center justify-between gap-3 py-0.5">
                    <span style={{ color: 'var(--text-secondary)' }}>{def.label}</span>
                    {onCustomShortcutsChange ? (
                      <ShortcutRecorder
                        value={value}
                        defaultValue={def.defaultValue}
                        label={`${def.label}快捷键`}
                        onChange={(next) => updateAppShortcut(def.id, next)}
                        findConflict={(candidate) => findShortcutConflict(candidate, def.id)}
                        testId={`${testIdPrefix}settings-shortcut-${def.id}`}
                      />
                    ) : (
                      <kbd className="rounded border px-2 py-0.5 font-mono text-[11px]" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}>
                        {value === 'off' ? '已关闭' : value.replace('CommandOrControl', 'Ctrl').replace(/\+/g, ' + ')}
                      </kbd>
                    )}
                  </div>
                )
              })}
              {onCustomShortcutsChange && hasCustomAppShortcuts && (
                <div className="flex justify-end border-t pt-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
                  <ActionButton
                    size="sm"
                    onClick={() => onCustomShortcutsChange({})}
                    data-testid={`${testIdPrefix}settings-shortcuts-reset-all`}
                  >
                    <RotateCcw size={12} aria-hidden="true" />
                    全部恢复默认
                  </ActionButton>
                </div>
              )}
            </div>
          </details>
        </div>
      </SettingCard>
    )}
  </div>
}
