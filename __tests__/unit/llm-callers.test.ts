import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  LLM_CALLER_CATALOG,
  findMatchingCallerIds,
  formatLLMCallerLabel,
  formatLLMCallerTooltip,
  getLLMCallerInfo,
} from '../../src/shared/llm-callers'

function collectTsFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  const out: string[] = []
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...collectTsFiles(full))
    else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) out.push(full)
  }
  return out
}

describe('LLM caller 中文语义目录', () => {
  it('返回已知 caller 的中文标签与说明，对未知 caller 安全降级', () => {
    expect(formatLLMCallerLabel('moment-polish')).toBe('朋友圈润色')
    expect(formatLLMCallerLabel('main')).toBe('主对话')
    expect(formatLLMCallerTooltip('inner-thought')).toContain('inner-thought')
    expect(getLLMCallerInfo('moment-polish')?.category).toBe('companion')
    expect(formatLLMCallerLabel('future-custom-caller')).toBe('future-custom-caller')
    expect(getLLMCallerInfo('')).toBeNull()
    expect(findMatchingCallerIds('朋友圈')).toContain('moment-polish')
    expect(findMatchingCallerIds('内心独白')).toEqual(['inner-thought'])
  })

  it('主进程中所有硬编码 LLM caller 字面量均已登记中文说明', () => {
    const mainDir = path.resolve(process.cwd(), 'electron', 'main')
    const files = collectTsFiles(mainDir)
    const found = new Set<string>()
    for (const file of files) {
      const text = fs.readFileSync(file, 'utf8')
      for (const match of text.matchAll(/\bcaller\s*:\s*'([a-z0-9-]+)'/g)) {
        found.add(match[1])
      }
    }
    expect(found.size).toBeGreaterThan(10)
    const missing = [...found].filter((id) => !(id in LLM_CALLER_CATALOG))
    expect(missing, `以下 caller 缺少中文映射: ${missing.join(', ')}`).toEqual([])
  })
})
