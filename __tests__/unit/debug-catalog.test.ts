import { describe, expect, it } from 'vitest'
import { DEBUG_TABS, DEBUG_WORKBENCH_SECTIONS } from '../../src/components/DevPanel'
import {
  DEBUG_GROUPS,
  DEBUG_PERSPECTIVES,
  DEBUG_WORKBENCH_GROUPS,
  resolveWorkbenchLocation,
} from '../../src/shared/debug-navigation'

describe('debug catalog', () => {
  it('正式工作台收敛为四组十三项并完整覆盖全部底层只读视角', () => {
    expect(DEBUG_TABS).toBe(DEBUG_PERSPECTIVES)
    expect(DEBUG_GROUPS).toHaveLength(7)
    expect(new Set(DEBUG_TABS.map(tab => tab.id)).size).toBe(26)

    expect(DEBUG_WORKBENCH_GROUPS).toEqual(['运行诊断', '生产资产', '伙伴世界', '系统与质量'])
    expect(DEBUG_WORKBENCH_SECTIONS).toHaveLength(12)
    expect(DEBUG_WORKBENCH_SECTIONS[0].id).toBe('overview')
    expect(DEBUG_WORKBENCH_SECTIONS[0].label).toBe('运行概览')
    expect(resolveWorkbenchLocation('rules').section.id).toBe('rules')
    expect(resolveWorkbenchLocation('eval-cases').section.id).toBe('quality')
    expect(resolveWorkbenchLocation('eval-suites').section.id).toBe('quality')

    for (const perspective of DEBUG_PERSPECTIVES) {
      if (perspective.id === 'events') continue
      const resolved = resolveWorkbenchLocation(perspective.id)
      expect(resolved.section).toBeDefined()
      if (perspective.id === 'runs' || perspective.id === 'traces') {
        expect(resolved.section.id).toBe('runtime')
        expect(resolved.section.label).toBe('调用链')
      } else if (perspective.id === 'now' || perspective.id === 'location' || perspective.id === 'activity' || perspective.id === 'schedule' || perspective.id === 'recent' || perspective.id === 'links') {
        expect(resolved.section.id).toBe('world-events')
      } else if (perspective.id === 'moments' || perspective.id === 'relations' || perspective.id === 'proactive') {
        expect(resolved.section.id).toBe('world-social')
      } else if (perspective.id === 'residence' || perspective.id === 'footprints' || perspective.id === 'wardrobe' || perspective.id === 'items') {
        expect(resolved.section.id).toBe('world-space')
      } else if (perspective.id === 'character' || perspective.id === 'growth' || perspective.id === 'memories' || perspective.id === 'profile') {
        expect(resolved.section.id).toBe('world-memory')
      } else if (perspective.id === 'quality' || perspective.id === 'persona') {
        expect(resolved.section.id).toBe('quality')
      } else if (resolved.section.tabs) {
        expect(resolved.tab?.page).toBe(perspective.id)
      } else {
        expect(resolved.section.defaultPage).toBe(perspective.id)
      }
    }
    expect(resolveWorkbenchLocation('traces', true).section.id).toBe('runtime')
    expect(resolveWorkbenchLocation('runs').section.id).toBe('runtime')
  })
})
