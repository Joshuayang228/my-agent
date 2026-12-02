import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { computeViewportSafePosition } from '../../src/components/foundation/PopoverSurface'

describe('Foundation overlay primitives', () => {
  it('computeViewportSafePosition 在空间足够时按首选方向展开，溢出时自动翻转对侧并 clamp 到安全视口内', () => {
    const rightOpen = computeViewportSafePosition(
      { top: 200, right: 300, bottom: 230, left: 100 },
      { width: 240, estimatedHeight: 180, preferredSide: 'right', viewport: { width: 1280, height: 800 } },
    )
    expect(rightOpen).toEqual({ side: 'right', left: 306, top: 196 })

    // 右侧剩余不足 240+6+12 时自动翻向左侧
    const flippedLeft = computeViewportSafePosition(
      { top: 200, right: 1180, bottom: 230, left: 1000 },
      { width: 240, estimatedHeight: 180, preferredSide: 'right', viewport: { width: 1280, height: 800 } },
    )
    expect(flippedLeft).toEqual({ side: 'left', left: 754, top: 196 })

    // 底部空间不足时自动向上翻转并 clamp 纵向范围
    const flippedTop = computeViewportSafePosition(
      { top: 720, right: 400, bottom: 750, left: 200 },
      { width: 240, estimatedHeight: 200, preferredSide: 'bottom', viewport: { width: 1280, height: 800 } },
    )
    expect(flippedTop).toEqual({ side: 'top', top: 514, left: 200 })

    // 极窄视口下强制 clamp 到安全边距内
    const clampedNarrow = computeViewportSafePosition(
      { top: 2, right: 120, bottom: 30, left: 20 },
      { width: 240, estimatedHeight: 200, preferredSide: 'right', viewport: { width: 280, height: 240 } },
    )
    expect(clampedNarrow.left).toBeGreaterThanOrEqual(12)
    expect(clampedNarrow.left + 240).toBeLessThanOrEqual(268)
    expect(clampedNarrow.top).toBeGreaterThanOrEqual(12)
    expect(clampedNarrow.top + 200).toBeLessThanOrEqual(228)
  })

  it('跨界面下拉弹层统一复用 Foundation PopoverSurface', () => {
    for (const file of [
      'src/components/chat/ChatModelSwitcherMenu.tsx',
      'src/components/chat/ChatAnnotationChip.tsx',
      'src/components/foundation/WorkspaceToolMenu.tsx',
    ]) {
      const source = readFileSync(resolve(file), 'utf8')
      expect(source, `${file} 必须导入并渲染 PopoverSurface`).toContain('PopoverSurface')
    }
  })

  it('跨界面模态框统一复用 Foundation ModalShell（含工作区未保存、礼物弹窗与高风险权限确认）', () => {
    for (const file of [
      'src/components/chat/right-dock/preview/UnsavedChangesModal.tsx',
      'src/components/world/GiftGivingModal.tsx',
    ]) {
      const source = readFileSync(resolve(file), 'utf8')
      expect(source, `${file} 必须复用 ModalShell`).toContain('ModalShell')
      expect(source, `${file} 不应再手写 fixed inset-0`).not.toContain('fixed inset-0')
    }

    const appSource = readFileSync(resolve('src/App.tsx'), 'utf8')
    expect(appSource).toContain('ModalShell')
    expect(appSource).toContain('closeOnBackdrop={false}')
    expect(appSource).toContain('closeOnEscape={false}')
  })

  it('全仓 Lucide 默认粗线宽统一在 index.css 收细至 1.7，Switch 与 Playground 故事复用 Foundation 原语', () => {
    const css = readFileSync(resolve('src/index.css'), 'utf8')
    expect(css).toContain('.lucide:not([stroke-width])')
    expect(css).toContain('.lucide[stroke-width="2"]')
    expect(css).toContain('stroke-width: 1.7')

    const settingsFields = readFileSync(resolve('src/components/settings/SettingsFields.tsx'), 'utf8')
    expect(settingsFields).toContain('SwitchTrack')

    const stories = readFileSync(resolve('src/components/playground/FoundationAdvancedStories.tsx'), 'utf8')
    expect(stories).toContain('ModalShell')
    expect(stories).toContain('PopoverSurface')
    expect(stories).toContain('FloatingMenuItem')
    expect(stories).toContain('Switch')
    expect(stories).toContain('Tooltip')
    expect(stories).toContain('variant="solid"')
  })

  it('行内状态提示复用 InlineNotice，快捷键提示复用 Tooltip/Kbd，剩余弹层复用 PopoverSurface', () => {
    for (const file of [
      'src/components/chat/right-dock/preview/UnsavedChangesModal.tsx',
      'src/components/settings/ModelConnectionCard.tsx',
      'src/components/settings/ModelAdvancedSettings.tsx',
    ]) {
      expect(readFileSync(resolve(file), 'utf8'), `${file} 必须复用 InlineNotice`).toContain('InlineNotice')
    }

    expect(readFileSync(resolve('src/components/foundation/WorkspaceSubtoolbar.tsx'), 'utf8')).toContain('Tooltip')

    for (const file of [
      'src/components/chat/ChatComposer.tsx',
      'src/components/chat/ChatApprovalControl.tsx',
      'src/components/chat/right-dock/WorkspaceDockHeader.tsx',
      'src/App.tsx',
    ]) {
      expect(readFileSync(resolve(file), 'utf8'), `${file} 必须复用 PopoverSurface`).toContain('PopoverSurface')
    }
  })
})
