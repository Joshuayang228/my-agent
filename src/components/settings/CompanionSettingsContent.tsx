import type { ChangeEvent, ReactNode } from 'react'
import { Bell, ChevronRight, Eye, Heart } from 'lucide-react'
import { CompanionAvatar } from '../CompanionAvatar'
import { TextField } from '../foundation/TextField'
import { TimeSelect } from '../foundation/TimeSelect'
import { SelectField } from '../foundation/SelectField'
import { ActionButton } from '../foundation/ActionButton'
import { SettingCard, SettingRow } from './SettingsFields'
import { LAYOUT_CLASSES } from '../../shared/content-layout'

export type CompanionExpertise = 'auto' | 'novice' | 'intermediate' | 'expert'

export interface ActiveCompanionSummary {
  name: string
  description?: string
  avatarDataUrl?: string | null
  themeColor?: string | null
}

export interface CompanionSettingsContentProps {
  activeCompanion?: ActiveCompanionSummary | null
  expertise: CompanionExpertise
  onExpertiseChange: (value: CompanionExpertise) => void
  momentTipsMuted: boolean
  onMomentTipsMutedChange: (value: boolean) => void
  proactiveGreeting: boolean
  onProactiveGreetingChange: (value: boolean) => void
  /** @deprecated 已迁移至外观与界面设置，仅保留类型兼容。 */
  chatBackdropEnabled?: boolean
  /** @deprecated 已迁移至外观与界面设置，仅保留类型兼容。 */
  onChatBackdropEnabledChange?: (value: boolean) => void
  /** @deprecated 已迁移至外观与界面设置，仅保留类型兼容。 */
  chatBackdropOpacity?: number
  /** @deprecated 已迁移至外观与界面设置，仅保留类型兼容。 */
  onChatBackdropOpacityChange?: (value: number) => void
  quietStart: string
  quietEnd: string
  maxPerDay: string
  onQuietStartChange: (value: string) => void
  onQuietEndChange: (value: string) => void
  onMaxPerDayChange: (value: string) => void
  cadence?: 'manual' | 'low' | 'regular'
  visibility?: 'ai' | 'three_days' | 'private'
  onCadenceChange?: (value: 'manual' | 'low' | 'regular') => void
  onVisibilityChange?: (value: 'ai' | 'three_days' | 'private') => void
  /** 仅在已授权的候选预览或正式启用时展示自动发布策略控件。 */
  showPostingPolicy?: boolean
  postingMaxPerDay?: string
  cooldownMinutes?: string
  postingQuietStart?: string
  postingQuietEnd?: string
  imageMaxPerDay?: string
  imagePolicy?: 'never' | 'existing' | 'generated'
  interactionPolicy?: 'never' | 'occasional' | 'regular'
  onPostingMaxPerDayChange?: (value: string) => void
  onCooldownMinutesChange?: (value: string) => void
  onPostingQuietStartChange?: (value: string) => void
  onPostingQuietEndChange?: (value: string) => void
  onImageMaxPerDayChange?: (value: string) => void
  onImagePolicyChange?: (value: 'never' | 'existing' | 'generated') => void
  onInteractionPolicyChange?: (value: 'never' | 'occasional' | 'regular') => void
  saveFailed?: boolean
  onRetrySave?: () => void
  roleAction: ReactNode
  testIdPrefix?: string
  showHeader?: boolean
}

const ANSWERS: readonly [CompanionExpertise, string, string][] = [
  ['auto', '自动', '按问题难易自动调整详略'],
  ['novice', '详细教学', '讲清原理，一步步带你做'],
  ['intermediate', '重点优先', '直接给步骤与关键提醒'],
  ['expert', '极简直给', '跳过铺垫，直接给结论与参数'],
]

type ProactiveInteractionMode = 'silent' | 'tips' | 'proactive'

const PROACTIVE_MODES: readonly [ProactiveInteractionMode, string, string][] = [
  ['silent', '静默', '不主动弹窗，我自己去看'],
  ['tips', '轻提示', '有新动态时，在应用内轻轻提示'],
  ['proactive', '主动找我', '除动态提示外，允许主动打招呼'],
]

export function CompanionSettingsContent(props: CompanionSettingsContentProps) {
  const testIdPrefix = props.testIdPrefix ?? ''
  const companion = props.activeCompanion
  const interactionMode: ProactiveInteractionMode = props.momentTipsMuted
    ? 'silent'
    : props.proactiveGreeting
      ? 'proactive'
      : 'tips'

  const handleInteractionModeChange = (mode: ProactiveInteractionMode) => {
    if (mode === 'silent') {
      props.onMomentTipsMutedChange(true)
      props.onProactiveGreetingChange(false)
    } else if (mode === 'tips') {
      props.onMomentTipsMutedChange(false)
      props.onProactiveGreetingChange(false)
    } else {
      props.onMomentTipsMutedChange(false)
      props.onProactiveGreetingChange(true)
    }
  }
  return <div className={LAYOUT_CLASSES.section} data-testid="settings-companion-content">
    {props.showHeader !== false && <header className="mb-5"><div className="mb-2 flex items-center gap-2 text-[11px] font-semibold tracking-[0.12em]" style={{ color: 'var(--accent-fg)' }}><Heart size={14} />伙伴设置</div><h2 className="text-[20px] font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>伙伴与相处</h2></header>}

    <SettingCard>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <CompanionAvatar src={companion?.avatarDataUrl} name={companion?.name} size="md" framed themeColor={companion?.themeColor} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>{companion?.name || '当前伙伴'}</span>
              {companion?.name && <span className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>当前主角</span>}
            </div>
            <p className="mt-0.5 line-clamp-1 text-[12px]" style={{ color: 'var(--text-muted)' }}>
              {companion?.description || '朋友圈、衣柜和对话都会跟随当前主角。'}
            </p>
          </div>
        </div>
        <div className="shrink-0">{props.roleAction}</div>
      </div>

      <div className="mt-4 border-t pt-4" style={{ borderColor: 'var(--border-subtle)' }}>
        <SettingRow label="回答方式" icon={<Eye size={15} />} stacked>
          <div className="grid gap-2.5 sm:grid-cols-2">{ANSWERS.map(([value, label, summary]) => <ActionButton key={value} type="button" aria-pressed={props.expertise === value} onClick={() => props.onExpertiseChange(value)} className="block min-w-0 whitespace-normal rounded-[var(--radius-md)] border text-left transition" style={{ display: 'block', padding: '11px 14px', borderColor: props.expertise === value ? 'var(--accent)' : 'var(--border-subtle)', background: props.expertise === value ? 'var(--accent-subtle)' : 'transparent' }}><div className="text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}>{label}</div><div className="mt-1 text-[11.5px] leading-4" style={{ color: 'var(--text-muted)' }}>{summary}</div></ActionButton>)}</div>
        </SettingRow>
      </div>
    </SettingCard>

    <SettingCard>
      <div className="space-y-4">
        <SettingRow label="主动互动方式" icon={<Bell size={15} />} stacked>
          <div className="grid gap-2.5 sm:grid-cols-3">
            {PROACTIVE_MODES.map(([value, label, summary]) => (
              <ActionButton
                key={value}
                type="button"
                aria-pressed={interactionMode === value}
                data-testid={`${testIdPrefix}settings-proactive-mode-${value}`}
                onClick={() => handleInteractionModeChange(value)}
                className="block min-w-0 whitespace-normal rounded-[var(--radius-md)] border text-left transition"
                style={{
                  display: 'block',
                  padding: '11px 14px',
                  borderColor: interactionMode === value ? 'var(--accent)' : 'var(--border-subtle)',
                  background: interactionMode === value ? 'var(--accent-subtle)' : 'transparent',
                }}
              >
                <div className="text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}>{label}</div>
                <div className="mt-1 text-[11.5px] leading-4" style={{ color: 'var(--text-muted)' }}>{summary}</div>
              </ActionButton>
            ))}
          </div>
        </SettingRow>
        {interactionMode !== 'silent' && (
          <>
            <div className="border-t pt-3.5" style={{ borderColor: 'var(--border-subtle)' }}>
              <SettingRow label="勿扰时段">
                <div className="flex items-center gap-2">
                  <TimeSelect aria-label="勿扰开始" value={props.quietStart} onChange={(event: ChangeEvent<HTMLSelectElement>) => props.onQuietStartChange(event.target.value)} className="w-[96px] text-[12.5px]" />
                  <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>至</span>
                  <TimeSelect aria-label="勿扰结束" value={props.quietEnd} onChange={(event: ChangeEvent<HTMLSelectElement>) => props.onQuietEndChange(event.target.value)} className="w-[96px] text-[12.5px]" />
                </div>
              </SettingRow>
            </div>
            <details className="group border-t pt-3.5" style={{ borderColor: 'var(--border-subtle)' }}>
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-[13px] font-medium select-none [&::-webkit-details-marker]:hidden" style={{ color: 'var(--text-primary)' }}>
                <span>高级提醒设置</span>
                <ChevronRight size={14} className="shrink-0 transition group-open:rotate-90" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
              </summary>
              <div className="mt-3.5">
                <SettingRow label="每日提醒上限" description="0 为不限">
                  <div className="flex items-center gap-2">
                    <TextField
                      type="number"
                      min="0"
                      aria-label="每日最多"
                      value={props.maxPerDay}
                      onChange={(event: ChangeEvent<HTMLInputElement>) => props.onMaxPerDayChange(event.target.value)}
                      className="theme-input w-[76px] rounded-[var(--radius-sm)] border px-2.5 py-1.5 text-center text-[12.5px]"
                    />
                    <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>条 / 天</span>
                  </div>
                </SettingRow>
              </div>
            </details>
          </>
        )}
      </div>
    </SettingCard>

    <SettingCard>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-[12px]" style={{ color: 'var(--text-muted)' }}>朋友圈更新节奏<SelectField aria-label="朋友圈更新节奏" value={props.cadence ?? 'regular'} onChange={(e) => props.onCadenceChange?.(e.target.value as 'manual' | 'low' | 'regular')} className="mt-1.5 text-[12.5px]"><option value="manual">只在明确发生时更新</option><option value="low">偶尔更新</option><option value="regular">按日程自然更新</option></SelectField></label>
          <label className="text-[12px]" style={{ color: 'var(--text-muted)' }}>动态可见范围<SelectField aria-label="动态可见范围" value={props.visibility ?? 'ai'} onChange={(e) => props.onVisibilityChange?.(e.target.value as 'ai' | 'three_days' | 'private')} className="mt-1.5 text-[12.5px]"><option value="ai">跟随人物状态</option><option value="three_days">最多保留最近三天</option><option value="private">仅人物自己可见</option></SelectField></label>
        </div>
        {props.showPostingPolicy && (
          <details className="group border-t pt-3.5" style={{ borderColor: 'var(--border-subtle)' }}>
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-[13px] font-medium select-none [&::-webkit-details-marker]:hidden" style={{ color: 'var(--text-primary)' }}>
              <span>高级发布策略</span>
              <ChevronRight size={14} className="shrink-0 transition group-open:rotate-90" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
            </summary>
            <div className="mt-3.5 grid gap-3 sm:grid-cols-2">
              <label className="text-[12px]" style={{ color: 'var(--text-muted)' }}>自动发帖上限<SelectField aria-label="自动发帖上限" value={props.postingMaxPerDay ?? '3'} onChange={(e) => props.onPostingMaxPerDayChange?.(e.target.value)} className="mt-1.5 text-[12.5px]"><option value="1">每天最多 1 条</option><option value="3">每天最多 3 条</option><option value="5">每天最多 5 条</option></SelectField></label>
              <label className="text-[12px]" style={{ color: 'var(--text-muted)' }}>发帖最短间隔<SelectField aria-label="发帖最短间隔" value={props.cooldownMinutes ?? '240'} onChange={(e) => props.onCooldownMinutesChange?.(e.target.value)} className="mt-1.5 text-[12.5px]"><option value="120">至少间隔 2 小时</option><option value="240">至少间隔 4 小时</option><option value="480">至少间隔 8 小时</option></SelectField></label>
              <label className="text-[12px]" style={{ color: 'var(--text-muted)' }}>自动发帖勿扰开始<TimeSelect aria-label="自动发帖勿扰开始" value={props.postingQuietStart ?? '23'} onChange={(e: ChangeEvent<HTMLSelectElement>) => props.onPostingQuietStartChange?.(e.target.value)} className="mt-1.5 w-full text-[12.5px]" /></label>
              <label className="text-[12px]" style={{ color: 'var(--text-muted)' }}>自动发帖勿扰结束<TimeSelect aria-label="自动发帖勿扰结束" value={props.postingQuietEnd ?? '7'} onChange={(e: ChangeEvent<HTMLSelectElement>) => props.onPostingQuietEndChange?.(e.target.value)} className="mt-1.5 w-full text-[12.5px]" /></label>
              <label className="text-[12px]" style={{ color: 'var(--text-muted)' }}>自动配图偏好<SelectField aria-label="自动配图偏好" value={props.imagePolicy ?? 'never'} onChange={(e) => props.onImagePolicyChange?.(e.target.value as 'never' | 'existing' | 'generated')} className="mt-1.5 text-[12.5px]"><option value="never">不自动配图</option><option value="existing">有现成图片时才带</option><option value="generated">允许自动生成图片</option></SelectField></label>
              <label className="text-[12px]" style={{ color: 'var(--text-muted)' }}>每日自动图片上限<SelectField aria-label="每日自动图片上限" value={props.imageMaxPerDay ?? '1'} onChange={(e) => props.onImageMaxPerDayChange?.(e.target.value)} className="mt-1.5 text-[12.5px]"><option value="1">每天最多 1 张</option><option value="2">每天最多 2 张</option><option value="3">每天最多 3 张</option></SelectField></label>
              <label className="text-[12px]" style={{ color: 'var(--text-muted)' }}>自动互动频率<SelectField aria-label="自动互动频率" value={props.interactionPolicy ?? 'occasional'} onChange={(e) => props.onInteractionPolicyChange?.(e.target.value as 'never' | 'occasional' | 'regular')} className="mt-1.5 text-[12.5px]"><option value="never">不自动互动</option><option value="occasional">偶尔互动</option><option value="regular">按动态互动</option></SelectField></label>
            </div>
          </details>
        )}
      </div>
    </SettingCard>

    <div className="flex h-9 min-w-0 items-center justify-between gap-2" data-testid="settings-save-status" aria-live="polite">
      <span className="truncate text-xs" style={{ color: 'var(--text-muted)' }}>{props.saveFailed ? '修改尚未保存，请重试' : ''}</span>
      <ActionButton onClick={props.onRetrySave} disabled={!props.saveFailed} tabIndex={props.saveFailed ? 0 : -1} aria-hidden={!props.saveFailed} className={props.saveFailed ? '' : 'invisible'}>重试保存</ActionButton>
    </div>
  </div>
}
