import { describe, it, expect, beforeEach } from 'vitest'
import {
  clearWorldPanelCache,
  invalidateWorldPanelCache,
  readWorldPanelCache,
  writeWorldPanelCache,
} from '../../src/shared/world-panel-cache'

describe('人物世界生活面 SWR 内存缓存（world-panel-cache）', () => {
  beforeEach(() => {
    clearWorldPanelCache()
  })

  it('按 panel + roleId 隔离读写，切换角色绝不串数据', () => {
    writeWorldPanelCache('contacts', 'luffy', { count: 3 })
    writeWorldPanelCache('contacts', 'lin', { count: 1 })

    expect(readWorldPanelCache<{ count: number }>('contacts', 'luffy')).toEqual({ count: 3 })
    expect(readWorldPanelCache<{ count: number }>('contacts', 'lin')).toEqual({ count: 1 })
    expect(readWorldPanelCache<{ count: number }>('contacts', 'other')).toBeNull()
  })

  it('按 panel 或 roleId 精准失效，不影响其他分区或角色缓存', () => {
    writeWorldPanelCache('moments', 'luffy', ['m1'])
    writeWorldPanelCache('journal', 'luffy', ['j1'])
    writeWorldPanelCache('moments', 'lin', ['m2'])

    invalidateWorldPanelCache('moments', 'luffy')
    expect(readWorldPanelCache('moments', 'luffy')).toBeNull()
    expect(readWorldPanelCache('journal', 'luffy')).toEqual(['j1'])
    expect(readWorldPanelCache('moments', 'lin')).toEqual(['m2'])

    invalidateWorldPanelCache('moments')
    expect(readWorldPanelCache('moments', 'lin')).toBeNull()
    expect(readWorldPanelCache('journal', 'luffy')).toEqual(['j1'])
  })

  it('忽略空 roleId 写入，清空缓存后不保留旧活跃角色兜底', () => {
    writeWorldPanelCache('details', '   ', { ok: true })
    expect(readWorldPanelCache('details')).toBeNull()

    writeWorldPanelCache('details', 'luffy', { ok: true })
    expect(readWorldPanelCache('details')).toEqual({ ok: true })

    clearWorldPanelCache()
    expect(readWorldPanelCache('details')).toBeNull()
  })
})
