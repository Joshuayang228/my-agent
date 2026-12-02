import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AppearanceSettingsContent } from '../../src/components/settings/AppearanceSettingsContent'
import { DataSettingsContent } from '../../src/components/settings/DataSettingsContent'
import { CompanionSettingsContent, type CompanionSettingsContentProps } from '../../src/components/settings/CompanionSettingsContent'
import { SettingsPageHeader } from '../../src/components/settings/SettingsFields'
import { MemoryPanel } from '../../src/components/MemoryPanel'
import { SkillsPanel } from '../../src/components/SkillsPanel'

const noop = () => undefined
const companionProps: CompanionSettingsContentProps = {
  expertise: 'auto', onExpertiseChange: noop, momentTipsMuted: false, onMomentTipsMutedChange: noop,
  proactiveGreeting: false, onProactiveGreetingChange: noop, quietStart: '22', quietEnd: '8', maxPerDay: '3',
  onQuietStartChange: noop, onQuietEndChange: noop, onMaxPerDayChange: noop,
  roleAction: '管理角色架',
}

describe('settings header embedding remains explicit', () => {
  it('lets settings own memory heading and scrolling without changing standalone defaults', () => {
    const standalone = renderToStaticMarkup(createElement(MemoryPanel, { onClose: noop }))
    expect(standalone).toContain('memory-page-heading')
    const embedded = renderToStaticMarkup(createElement(MemoryPanel, { onClose: noop, embedded: true }))
    expect(embedded).not.toContain('memory-page-heading')
    expect(embedded).toContain('memory-surface-toolbar')
    expect(embedded).toContain('memory-add-row')
    expect(embedded).not.toContain('overflow-y-auto')
  })
  it('preserves Skills refresh while delegating the heading', () => {
    expect(renderToStaticMarkup(createElement(SkillsPanel, { visible: true }))).toContain('<h2')
    const embedded = renderToStaticMarkup(createElement(SkillsPanel, { visible: true, showHeader: false }))
    expect(embedded).not.toContain('<h2')
    expect(embedded).toContain('刷新 Skills')
  })
  it('keeps the production header spacing unless explicitly opted in', () => {
    expect(renderToStaticMarkup(createElement(SettingsPageHeader, { title: '设置' }))).toContain('mb-5')
    expect(renderToStaticMarkup(createElement(SettingsPageHeader, { title: '设置', spacing: 'layout' }))).toContain('mb-[var(--layout-section,1rem)]')
  })
  it('preserves appearance fields when the host owns the header', () => {
    const props = { fontScale: 'md', onFontScaleChange: noop }
    expect(renderToStaticMarkup(createElement(AppearanceSettingsContent, props))).toContain('<h2')
    const embedded = renderToStaticMarkup(createElement(AppearanceSettingsContent, { ...props, showHeader: false }))
    expect(embedded).not.toContain('<h2')
    expect(embedded).toContain('界面语言')
    expect(embedded).toContain('字体大小')
  })
  it('preserves backup actions when the host owns the header', () => {
    const props = { onAction: async () => null }
    expect(renderToStaticMarkup(createElement(DataSettingsContent, props))).toContain('<h2')
    const embedded = renderToStaticMarkup(createElement(DataSettingsContent, { ...props, showHeader: false }))
    expect(embedded).not.toContain('<h2')
    expect(embedded).toContain('导出数据')
    expect(embedded).toContain('导入数据')
  })
  it('preserves companion preferences and the default eyebrow', () => {
    expect(renderToStaticMarkup(createElement(CompanionSettingsContent, companionProps))).toContain('伙伴设置')
    const embedded = renderToStaticMarkup(createElement(CompanionSettingsContent, { ...companionProps, showHeader: false }))
    expect(embedded).not.toContain('<h2')
    expect(embedded).toContain('回答方式')
    expect(embedded).toContain('主动互动方式')
    expect(embedded).toContain('高级提醒设置')
    expect(embedded).not.toContain('相处补充说明')
  })
  it('renders the real posting policy controls when the host enables them', () => {
    const html = renderToStaticMarkup(createElement(CompanionSettingsContent, {
      ...companionProps,
      showHeader: false,
      showPostingPolicy: true,
      postingMaxPerDay: '3',
      cooldownMinutes: '240',
      postingQuietStart: '23',
      postingQuietEnd: '7',
      imageMaxPerDay: '1',
      imagePolicy: 'never',
      interactionPolicy: 'occasional',
      onPostingMaxPerDayChange: noop,
      onCooldownMinutesChange: noop,
      onPostingQuietStartChange: noop,
      onPostingQuietEndChange: noop,
      onImageMaxPerDayChange: noop,
      onImagePolicyChange: noop,
      onInteractionPolicyChange: noop,
    }))
    expect(html).toContain('自动发帖上限')
    expect(html).toContain('自动配图偏好')
    expect(html).toContain('自动互动频率')
  })
})
