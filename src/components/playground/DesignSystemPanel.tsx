/**
 * Foundation Design Language Playground：把“高级感”拆成可判断的视觉变量。
 *
 * 设计意图：高级不是堆颜色、阴影或玻璃效果，而是让材质、层级、比例和动效
 * 在同一套真实样张中形成稳定秩序。所有候选仍是 Playground-only fixture。
 * 关键约束：不写入正式主题、不修改 documentElement、不复制生产设计资产。
 */

import { useState, type CSSProperties } from 'react'
import { AdoptionMark } from './AdoptionMark'
import { THEME_STUDIES } from './foundation-themes'
import { ActionButton } from '../foundation/ActionButton'
import { SwitchTrack } from '../foundation/Switch'
import { TabStrip } from '../foundation/TabStrip'
import { LayoutLanguageSamples, OpacityLanguageSamples } from './LayoutLanguageSamples'

const COLORS = [
  ['--bg-primary', '主底', '画布与页面背景'],
  ['--bg-secondary', '次底', '侧栏与辅助面'],
  ['--bg-tertiary', '三级底', '控件与代码块'],
  ['--bg-inset', '内凹底', '输入区与嵌套内容'],
  ['--text-primary', '主文本', '标题与正文'],
  ['--text-secondary', '次文本', '说明与辅助内容'],
  ['--text-muted', '弱文本', '低频信息与占位'],
  ['--accent-emphasis', '强调色', '主要操作与选中'],
  ['--accent-subtle', '强调浅底', 'hover 与轻提示'],
  ['--border-color', '边界色', '卡片与控件边界'],
  ['--success', '成功', '完成与可用'],
  ['--danger', '危险', '失败与拒绝'],
  ['--warning', '警告', '需要留意'],
] as const

const RADII = [
  { name: '--radius-control', label: '控件', usage: '文字按钮 / 图标按钮' },
  { name: '--radius-input', label: '输入', usage: '独立输入 / 选择器' },
  { name: '--radius-card', label: '卡片', usage: '内容卡 / 独立样张' },
  { name: '--radius-overlay', label: '弹层', usage: '对话框 / 浮层' },
  { name: '--radius-pill', label: '胶囊', usage: '状态标签 / 开关' },
] as const

const MOTIONS = [
  { name: '--motion-fast', label: '微交互', usage: 'hover、按钮、开关', easing: 'standard' },
  { name: '--motion-normal', label: '内容变化', usage: '展开、筛选、切换', easing: 'entrance' },
  { name: '--motion-slow', label: '大范围变化', usage: '面板、重要提示', easing: 'exit' },
] as const

const MOTION_EASINGS = {
  standard: { label: '标准', value: 'cubic-bezier(0.2, 0, 0.38, 0.9)' },
  entrance: { label: '进入', value: 'cubic-bezier(0, 0, 0.38, 0.9)' },
  exit: { label: '退出', value: 'cubic-bezier(0.2, 0, 1, 0.9)' },
} as const


type Sub = 'colors' | 'themes' | 'layout' | 'opacity' | 'radius'
type MotionEasing = keyof typeof MOTION_EASINGS

type ThemeStyle = CSSProperties & Record<`--study-${string}`, string>

function SectionHeading({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h3 className="text-[13px] font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>{title}</h3>
      {hint && <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>{hint}</span>}
    </div>
  )
}

function ThemeStudyCard({ study }: { study: typeof THEME_STUDIES[number] }) {
  const { colors } = study
  const style: ThemeStyle = {
    '--study-app': colors.app,
    '--study-panel': colors.panel,
    '--study-card': colors.card,
    '--study-text': colors.text,
    '--study-muted': colors.muted,
    '--study-accent': colors.accent,
    '--study-accent-hover': colors.accentHover,
    '--study-border': colors.border,
    '--study-success': colors.success,
    '--study-warning': colors.warning,
    '--study-danger': colors.danger,
  }

  return (
    <article
      className="group overflow-hidden rounded-2xl border transition-all"
      data-testid={`theme-study-${study.id}`}
      style={{
        ...style,
        borderColor: 'var(--border-subtle)',
        background: 'var(--study-app)',
        color: 'var(--study-text)',
        boxShadow: '0 0.75rem 2rem color-mix(in srgb, var(--study-text) 6%, transparent)',
      }}
    >
      <div className="flex items-start justify-between gap-3 px-4 pb-3 pt-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h4 className="font-display text-[17px] leading-none tracking-tight">{study.label}</h4>
            <span className="rounded-full border px-1.5 py-0.5 text-[9px]" style={{ borderColor: 'var(--study-border)', color: 'var(--study-muted)' }}>{study.mode}</span>
          </div>
          <p className="mt-1 truncate text-[10px]" style={{ color: 'var(--study-muted)' }}>{study.description}</p>
        </div>
      </div>

      <div className="flex h-1.5" aria-hidden="true">
        <span className="flex-1" style={{ background: 'var(--study-app)' }} />
        <span className="flex-1" style={{ background: 'var(--study-panel)' }} />
        <span className="flex-1" style={{ background: 'var(--study-card)' }} />
        <span className="flex-1" style={{ background: 'var(--study-accent)' }} />
      </div>

      <div className="grid min-h-[14rem] grid-cols-[4.5rem_1fr]" style={{ background: 'var(--study-card)' }}>
        <div className="space-y-3 border-r px-3 py-4" style={{ background: 'var(--study-panel)', borderColor: 'var(--study-border)' }}>
          <div className="h-1.5 w-8 rounded-full" style={{ background: 'var(--study-accent)' }} />
          {['Chat', '世界', '设置'].map((label, index) => (
            <div key={label} className="truncate text-[9px]" style={{ color: index === 0 ? 'var(--study-text)' : 'var(--study-muted)', fontWeight: index === 0 ? 600 : 400 }}>{label}</div>
          ))}
        </div>
        <div className="space-y-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="h-2 w-24 rounded-full" style={{ background: 'var(--study-text)', opacity: 0.82 }} />
            <span className="rounded-full px-2 py-0.5 text-[8px]" style={{ background: 'color-mix(in srgb, var(--study-success) 15%, transparent)', color: 'var(--study-success)' }}>在线</span>
          </div>
          <div className="rounded-xl border p-3" style={{ borderColor: 'var(--study-border)', background: 'var(--study-app)' }}>
            <div className="h-1.5 w-32 max-w-full rounded-full" style={{ background: 'var(--study-text)', opacity: 0.7 }} />
            <div className="mt-2 h-1.5 w-44 max-w-full rounded-full" style={{ background: 'var(--study-muted)', opacity: 0.42 }} />
            <div className="mt-3 flex items-center gap-2">
              <span className="inline-block rounded-lg px-2.5 py-1.5 text-[9px]" style={{ background: 'var(--study-accent)', color: study.mode === '深色' ? '#1b1b1b' : '#fff' }}>继续</span>
              <span className="rounded-lg border px-2.5 py-1.5 text-[9px]" style={{ borderColor: 'var(--study-border)', color: 'var(--study-muted)' }}>稍后</span>
            </div>
          </div>
          <div className="flex items-center gap-2 pt-0.5">
            <span className="h-1.5 flex-1 rounded-full" style={{ background: 'var(--study-accent)' }} />
            <span className="h-1.5 w-7 rounded-full" style={{ background: 'var(--study-warning)' }} />
            <span className="h-1.5 w-7 rounded-full" style={{ background: 'var(--study-danger)' }} />
          </div>
        </div>
      </div>
      <div className="flex items-center border-t px-4 py-2" style={{ borderColor: 'var(--study-border)', color: 'var(--study-muted)' }}>
        <span className="truncate text-[9px]">{study.material}</span>
      </div>
    </article>
  )
}

function MotionTokenSample({ name, label, usage, value, easing, playing }: { name: string; label: string; usage: string; value: string; easing: MotionEasing; playing: boolean }) {
  const easingValue = MOTION_EASINGS[easing].value
  // 构建压缩可将 150ms 改为 .15s；展示和放慢演示都按毫秒换算，不能把小数秒截断为整数。
  const tokenDuration = Number.parseFloat(value) * (value.trim().endsWith('ms') ? 1 : 1000)
  const demoDuration = Number.isFinite(tokenDuration) ? `${Math.max(tokenDuration * 5, 700)}ms` : '1100ms'
  return (
    <div className="min-w-[13rem] flex-1 rounded-xl border p-3" data-testid={`motion-sample-${name.replaceAll('--', '')}`} style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-mono text-[10px]" style={{ color: 'var(--text-primary)' }}>{name}</span>
        <span className="font-mono text-[10px]" style={{ color: 'var(--text-muted)' }}>{Number.isFinite(tokenDuration) ? `${Math.round(tokenDuration)}ms` : value || '—'}</span>
      </div>
      <div className="mt-1 text-[10px]" style={{ color: 'var(--text-secondary)' }}>{label} · {usage}</div>
      <div className="relative mt-3 h-2 overflow-hidden rounded-full" style={{ background: 'var(--bg-tertiary)' }}>
        <span className="absolute left-0 top-0 block h-full w-1/3 rounded-full" data-testid="motion-sample-bar" style={{ background: 'var(--accent-emphasis)', animation: playing ? `playground-motion-sweep ${demoDuration} ${easingValue} infinite alternate` : 'none' }} />
      </div>
    </div>
  )
}

function MaterialPreview({ kind, title, note, children }: { kind: string; title: string; note: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border p-3" data-testid={`material-${kind}`} style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }}>
      <div className="flex items-baseline justify-between gap-2">
        <h4 className="text-[11px] font-semibold" style={{ color: 'var(--text-primary)' }}>{title}</h4>
        <span className="text-[9px]" style={{ color: 'var(--text-muted)' }}>{note}</span>
      </div>
      <div className="relative mt-3 flex min-h-[7.5rem] items-center justify-center overflow-hidden rounded-xl border" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-secondary)' }}>
        {children}
      </div>
    </div>
  )
}

export function DesignSystemPanel() {
  const [sub, setSub] = useState<Sub>('colors')
  const [motionPlaying, setMotionPlaying] = useState(true)
  const [motionEasing, setMotionEasing] = useState<MotionEasing>('standard')

  const read = (name: string) => {
    if (typeof document === 'undefined') return ''
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  }

  const subs: { id: Sub; label: string }[] = [
    { id: 'colors', label: '颜色' },
    { id: 'themes', label: '主题对照' },
    { id: 'layout', label: '布局与间距' },
    { id: 'opacity', label: '透明度' },
    { id: 'radius', label: '形态与动效' },
  ]

  return (
    <div className="playground-panel w-full space-y-6" data-testid="design-system-panel">
      <TabStrip label="设计语言分类" items={subs} activeId={sub} onSelect={value => setSub(value as Sub)} />
      {sub === 'layout' && <LayoutLanguageSamples />}
      {sub === 'opacity' && <OpacityLanguageSamples />}

      {sub === 'colors' && (
        <div className="space-y-5">
          <SectionHeading title="颜色变量" />

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4" data-testid="production-color-tokens">
            {COLORS.map(([name, label, usage]) => {
              const value = read(name)
              return (
                <div key={name} className="playground-token-card group overflow-hidden rounded-2xl border" style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }} title={`${name} · ${usage}`}>
                  <div className="playground-token-swatch h-8 group-hover:scale-[1.02]" style={{ background: `var(${name})` }} />
                  <div className="space-y-1 px-3 py-2">
                    <div className="flex items-center gap-1.5"><span className="min-w-0 truncate font-mono text-[10px]" style={{ color: 'var(--text-primary)' }}>{name}</span><AdoptionMark /></div>
                    <div className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>{label}</div>
                    <div className="truncate font-mono text-[9px]" style={{ color: 'var(--text-muted)' }}>{value || '—'}</div>
                  </div>
                </div>
              )
            })}
          </div>

          <section className="rounded-2xl border p-4" style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }}>
            <h4 className="text-[11px] font-semibold" style={{ color: 'var(--text-primary)' }}>状态如何借颜色表达</h4>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="color-interaction-matrix">
              {[['默认', 'var(--accent-subtle)', '--accent-subtle'], ['hover', 'color-mix(in srgb, var(--accent) 18%, var(--bg-secondary))', '--accent-hover'], ['pressed', 'var(--accent-emphasis)', '--accent-emphasis'], ['focus / disabled', 'var(--bg-tertiary)', '--bg-tertiary']].map(([label, background, token]) => (
                <div key={label} className="rounded-xl border px-3 py-2.5 text-[10px]" style={{ borderColor: label.startsWith('focus') ? 'var(--accent-fg)' : 'var(--border-subtle)', background, color: label === 'pressed' ? 'var(--accent-fg)' : 'var(--text-secondary)' }}>
                  <span>{label}</span><span className="mt-1 block font-mono text-[9px]" style={{ color: 'var(--text-muted)' }}>{token}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {sub === 'themes' && (
        <div className="space-y-5">
          <SectionHeading title="主题对照" />
          <div className="grid gap-4 xl:grid-cols-2" data-testid="theme-study-grid">
            {THEME_STUDIES.map((study) => <ThemeStudyCard key={study.id} study={study} />)}
          </div>
        </div>
      )}

      {sub === 'radius' && (
        <div className="space-y-5">
          <SectionHeading title="形态、材质与动效" />
          <section className="rounded-2xl border p-4" style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }}>
            <h4 className="text-[12px] font-semibold">圆角规范</h4>
            <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-5" data-testid="radius-role-grid">
              {RADII.map((item) => <div key={item.name} className="text-center"><div className="mx-auto mb-2 h-14 w-14 border" style={{ borderColor: 'var(--accent-fg)', background: 'var(--accent-subtle)', borderRadius: `var(${item.name})` }} /><div className="text-[10px] font-medium" style={{ color: 'var(--text-secondary)' }}>{item.label}</div><div className="mt-0.5 font-mono text-[9px]" style={{ color: 'var(--text-muted)' }}>{read(item.name) || '—'}</div><div className="mt-1 text-[9px]" style={{ color: 'var(--text-muted)' }}>{item.usage}</div></div>)}
            </div>
          </section>

          <section className="space-y-3" data-testid="material-studies">
            <h4 className="text-[12px] font-semibold" style={{ color: 'var(--text-primary)' }}>材质与蒙版</h4>
            <div className="grid gap-3 md:grid-cols-3">
              <MaterialPreview kind="solid" title="纯面" note="默认" >
                <div className="h-16 w-40 rounded-xl border" style={{ borderColor: 'var(--border-color)', background: 'var(--card-bg)', boxShadow: '0 1rem 2rem color-mix(in srgb, var(--text-primary) 7%, transparent)' }} />
              </MaterialPreview>
              <MaterialPreview kind="soft" title="柔面" note="轻微层次">
                <div className="h-16 w-40 rounded-xl border" style={{ borderColor: 'var(--border-subtle)', background: 'linear-gradient(135deg, var(--card-bg), var(--bg-secondary))', boxShadow: 'inset 0 1px 0 color-mix(in srgb, white 55%, transparent), 0 1rem 2rem color-mix(in srgb, var(--text-primary) 7%, transparent)' }} />
              </MaterialPreview>
              <MaterialPreview kind="mask" title="蒙版" note="仅浮层">
                <div className="absolute inset-0" style={{ background: 'color-mix(in srgb, var(--accent-subtle) 35%, transparent)' }} />
                <div className="relative h-16 w-40 rounded-xl border p-2 backdrop-blur-md" style={{ borderColor: 'color-mix(in srgb, var(--border-color) 65%, white 35%)', background: 'color-mix(in srgb, var(--card-bg) 70%, transparent)', boxShadow: '0 1rem 2rem color-mix(in srgb, var(--text-primary) 12%, transparent)' }}><div className="h-1.5 w-20 rounded-full" style={{ background: 'var(--text-primary)', opacity: 0.45 }} /><div className="mt-2 h-1.5 w-28 rounded-full" style={{ background: 'var(--text-muted)', opacity: 0.35 }} /></div>
              </MaterialPreview>
            </div>
          </section>

          <section className="space-y-3" data-testid="motion-samples">
            <div className="flex flex-wrap items-center gap-2"><h4 className="text-[12px] font-semibold" style={{ color: 'var(--text-primary)' }}>动效节奏</h4>{(Object.keys(MOTION_EASINGS) as MotionEasing[]).map((easing) => <ActionButton key={easing} variant="plain" size="sm" onClick={() => setMotionEasing(easing)} className="!min-h-0 rounded-full border px-2.5 py-1 text-[10px]" style={{ borderColor: motionEasing === easing ? 'var(--accent-fg)' : 'var(--border-subtle)', color: motionEasing === easing ? 'var(--accent-fg)' : 'var(--text-muted)', background: motionEasing === easing ? 'var(--accent-subtle)' : undefined }}>{MOTION_EASINGS[easing].label}</ActionButton>)}<ActionButton variant="plain" size="sm" role="switch" aria-checked={motionPlaying} aria-label="动效播放" onClick={() => setMotionPlaying((playing) => !playing)} className="ml-auto !min-h-0 flex items-center gap-2 rounded-full border px-2.5 py-1 text-[10px]" style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)', color: 'var(--text-secondary)' }}><SwitchTrack checked={motionPlaying} size="sm" />动效 {motionPlaying ? '开' : '关'}</ActionButton></div>
            <div className="flex flex-wrap gap-3">{MOTIONS.map((item) => <MotionTokenSample key={item.name} {...item} value={read(item.name)} easing={motionEasing} playing={motionPlaying} />)}</div>
            <MotionPrimitivesShowcase />
          </section>

          <section className="rounded-2xl border p-4" style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }} data-testid="z-index-scale">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h4 className="text-[12px] font-semibold" style={{ color: 'var(--text-primary)' }}>层级阶梯（Z-Index）</h4>
              <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>唯一事实源来自 src/index.css，组件内统一引用语义变量，禁止手写任意数字层级</span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                ['--z-base', '页面基础', '侧栏与主区基准'],
                ['--z-sticky', '粘性栏', '吸顶表头与条幅'],
                ['--z-floating', '悬浮胶囊', '批注浮条与回底'],
                ['--z-drawer', '抽屉层', '工作区文件树抽屉'],
                ['--z-popover', '弹出层', '菜单与批注详情卡'],
                ['--z-modal', '模态框', '未保存确认与预览'],
                ['--z-overlay-select', '高阶选框', 'Portal 下拉选择'],
                ['--z-toast', '全局通知', 'Toast 提示队列'],
              ].map(([name, label, usage]) => (
                <div key={name} className="rounded-xl border px-3 py-2" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-secondary)' }}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium" style={{ color: 'var(--text-primary)' }}>{label}</span>
                    <span className="font-mono text-[10px]" style={{ color: 'var(--accent-fg)' }}>{read(name) || '—'}</span>
                  </div>
                  <div className="mt-1 font-mono text-[9.5px]" style={{ color: 'var(--text-muted)' }}>{name}</div>
                  <div className="mt-0.5 text-[9.5px]" style={{ color: 'var(--text-secondary)' }}>{usage}</div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  )
}

function MotionPrimitivesShowcase() {
  const [replaySeed, setReplaySeed] = useState(0)
  const primitives = [
    { cls: 'motion-fade', label: '淡入淡出', usage: '视图切换、轻提示、滚动条' },
    { cls: 'motion-popover', label: '浮层轻弹', usage: 'PopoverSurface、伙伴轻卡、菜单' },
    { cls: 'motion-disclosure', label: '折叠展开', usage: 'Disclosure 披露内容' },
  ] as const

  return (
    <div className="rounded-2xl border p-4" style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }}>
      <div className="flex items-center justify-between gap-2">
        <div className="text-[12px] font-semibold" style={{ color: 'var(--text-primary)' }}>基础动效原语</div>
        <ActionButton
          variant="plain"
          size="sm"
          onClick={() => setReplaySeed((v) => v + 1)}
          className="!min-h-0 rounded-full border px-2.5 py-1 text-[10px]"
          style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
        >
          重播一次
        </ActionButton>
      </div>
      <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {primitives.map((item) => (
          <div
            key={`${item.cls}-${replaySeed}`}
            className={`${item.cls} rounded-[var(--radius-md)] border px-3 py-2.5`}
            style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-secondary)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-medium" style={{ color: 'var(--text-primary)' }}>{item.label}</span>
              <span className="font-mono text-[10px]" style={{ color: 'var(--accent-fg)' }}>.{item.cls}</span>
            </div>
            <div className="mt-1 text-[10.5px]" style={{ color: 'var(--text-muted)' }}>{item.usage}</div>
          </div>
        ))}
      </div>
    </div>
  )
}
