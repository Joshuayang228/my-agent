import { describe, expect, it } from 'vitest'
import { PLAYGROUND_GROUPS, PLAYGROUND_TABS, UI_CONTROLS_SUBTABS } from '../../src/components/playground/catalog'
import { PRODUCT_EXPERIENCE_ASSETS } from '../../src/shared/product-experience-registry'

describe('playground catalog', () => {
  it('只暴露基础、产品体验与 Agent 实验三个工作域', () => {
    expect(PLAYGROUND_GROUPS.map((group) => group.id)).toEqual(['foundation', 'experience', 'agent-experiments'])
    expect(PLAYGROUND_TABS.filter((tab) => tab.status !== 'archived').map((tab) => tab.id)).toEqual([
      'design-tokens', 'visual-assets', 'foundation-components', 'chat', 'image-generation', 'world', 'settings', 'workspace', 'chat-lab', 'model-test', 'tools',
    ])
    expect(PLAYGROUND_TABS.find((tab) => tab.id === 'design-tokens')?.label).toBe('设计语言')
    expect(PLAYGROUND_TABS.find((tab) => tab.id === 'image-generation')).toMatchObject({ label: '生图实验', group: 'agent-experiments' })
    expect(PLAYGROUND_TABS.find((tab) => tab.id === 'persona-review')?.status).toBe('archived')
    expect(PLAYGROUND_TABS.find((tab) => tab.id === 'fixtures')?.status).toBe('archived')
    for (const tab of PLAYGROUND_TABS.filter((item) => item.status !== 'archived')) expect(tab.description).toBeTruthy()
    for (const tab of PLAYGROUND_TABS.filter((item) => item.status !== 'archived')) {
      const sourcePaths = tab.sourcePaths ?? PRODUCT_EXPERIENCE_ASSETS.find((asset) => asset.playgroundTabId === tab.id)?.sourcePaths
      expect(sourcePaths?.some((path) => path.endsWith('.tsx'))).toBe(true)
    }
  })

  it('保留 UI 控件的细粒度状态故事', () => {
    expect(UI_CONTROLS_SUBTABS.map((tab) => tab.id)).toEqual([
      'action-button', 'buttons', 'inputs', 'icon-button', 'card', 'media-gallery-card', 'metric-strip', 'badge', 'tag', 'tabs', 'segmented-control', 'select', 'time-select', 'date-field', 'combobox', 'form-field', 'checkbox', 'switch', 'dialog', 'image-viewer', 'image-preview-image', 'popover', 'dropdown-menu', 'workspace-tool-menu', 'command', 'context-menu', 'tooltip', 'empty', 'confirm', 'confirm-panel', 'feedback', 'inline-notice', 'toast', 'spinner', 'skeleton', 'progress', 'tool-cards', 'markdown', 'asset-table', 'file-tree', 'diff-viewer', 'scroll-area', 'resize-handle', 'divider', 'workspace-subtoolbar', 'page-header', 'memory-chips', 'icons',
    ])
  })
})
