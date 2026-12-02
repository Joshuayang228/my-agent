import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  DateField,
  buildCalendarGrid,
  formatIsoDate,
  parseIsoDate,
} from '../../src/components/foundation/DateField'

describe('Foundation DateField', () => {
  it('正确解析与格式化 YYYY-MM-DD 并拒绝非法日历日期', () => {
    expect(parseIsoDate('2026-11-27')).toEqual({ year: 2026, month: 11, day: 27 })
    expect(parseIsoDate('2024-02-29')).toEqual({ year: 2024, month: 2, day: 29 })
    expect(parseIsoDate('2026-02-29')).toBeNull()
    expect(parseIsoDate('2026-13-01')).toBeNull()
    expect(parseIsoDate('not-a-date')).toBeNull()
    expect(formatIsoDate(2026, 3, 5)).toBe('2026-03-05')
  })

  it('构建周一对齐的 42 格月历网格', () => {
    const grid = buildCalendarGrid(2026, 11)
    expect(grid).toHaveLength(42)
    // 2026-11-01 是周日，周一对齐应从 2026-10-26 开始
    expect(grid[0]).toEqual({ iso: '2026-10-26', day: 26, inMonth: false })
    expect(grid[6]).toEqual({ iso: '2026-11-01', day: 1, inMonth: true })
  })

  it('渲染可访问文本输入框与日历触发按钮', () => {
    const html = renderToStaticMarkup(createElement(DateField, {
      value: '2026-11-27',
      onChange: () => {},
      'aria-label': '证据日期',
    }))
    expect(html).toContain('aria-label="证据日期"')
    expect(html).toContain('value="2026-11-27"')
    expect(html).toContain('aria-label="打开证据日期日历"')
    expect(html).not.toContain('type="date"')
  })
})
