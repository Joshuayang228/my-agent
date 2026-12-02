import { describe, expect, it } from 'vitest'
import {
  BUILTIN_SLASH_COMMANDS,
  buildSlashCommands,
  filterSlashCommands,
  parseSlashPopupQuery,
  parseSubmittedSlashCommand,
} from '../../src/shared/slash-commands'
import { compileMainChatPrompt } from '../../electron/main/prompts/compiler'
import type { SkillInfo } from '../../src/shared/types'

const SAMPLE_SKILLS: SkillInfo[] = [
  {
    name: 'code-review',
    description: '审查代码改动与风险',
    enabled: true,
    filePath: '/skills/code-review/SKILL.md',
  },
  {
    name: 'disabled-skill',
    description: '已停用技能',
    enabled: false,
    filePath: '/skills/disabled-skill/SKILL.md',
  },
]

describe('slash-commands', () => {
  it('合并内建命令与已启用技能，过滤停用技能', () => {
    const commands = buildSlashCommands(SAMPLE_SKILLS)
    expect(commands.length).toBe(BUILTIN_SLASH_COMMANDS.length + 1)
    expect(commands.some((c) => c.command === 'goal' && c.group === 'builtin')).toBe(true)
    expect(commands.some((c) => c.command === 'compact' && c.group === 'builtin')).toBe(true)
    expect(commands.some((c) => c.command === 'code-review' && c.group === 'skill')).toBe(true)
    expect(commands.some((c) => c.command === 'disabled-skill')).toBe(false)
  })

  it('仅在开头输入单个斜杠词元时触发补全面板查询', () => {
    expect(parseSlashPopupQuery('/')).toBe('')
    expect(parseSlashPopupQuery('/go')).toBe('go')
    expect(parseSlashPopupQuery('/goal 完成任务')).toBeNull()
    expect(parseSlashPopupQuery('hello /goal')).toBeNull()
    expect(parseSlashPopupQuery('')).toBeNull()
  })

  it('支持英文前缀优先与中文关键词模糊筛选', () => {
    const commands = buildSlashCommands(SAMPLE_SKILLS)
    const byPrefix = filterSlashCommands(commands, 'go')
    expect(byPrefix[0]?.command).toBe('goal')

    const byZh = filterSlashCommands(commands, '压缩')
    expect(byZh.some((c) => c.command === 'compact')).toBe(true)

    const bySkill = filterSlashCommands(commands, '审查')
    expect(bySkill.some((c) => c.command === 'code-review')).toBe(true)
  })

  it('正确解析无参和带参的斜杠命令提交', () => {
    const commands = buildSlashCommands(SAMPLE_SKILLS)

    const compact = parseSubmittedSlashCommand('/compact', commands)
    expect(compact?.item.command).toBe('compact')
    expect(compact?.args).toBe('')

    const goal = parseSubmittedSlashCommand('/goal 修复全部测试并验证', commands)
    expect(goal?.item.command).toBe('goal')
    expect(goal?.args).toBe('修复全部测试并验证')

    const skill = parseSubmittedSlashCommand('/code-review 检查 src/App.tsx', commands)
    expect(skill?.item.group).toBe('skill')
    expect(skill?.args).toBe('检查 src/App.tsx')

    expect(parseSubmittedSlashCommand('/unknown', commands)).toBeNull()
    expect(parseSubmittedSlashCommand('普通消息', commands)).toBeNull()
  })

  it('Goal Mode 开启时在平台规则模块注入目标模式契约，关闭时不注入', () => {
    const baseCharacter = {
      id: 'luffy',
      name: '路飞',
      description: '草帽船长',
      protected: '保持自由与重情义',
      growth: '',
    }

    const baseBehavior = {
      key: 'main-chat',
      purpose: '与用户自然对话并完成任务',
      policy: '清晰简洁回复',
    }

    const withGoal = compileMainChatPrompt({
      platform: { toolNames: ['file_read', 'file_write', 'task_plan'], executionMode: 'auto', goalMode: true },
      character: baseCharacter,
      behavior: baseBehavior,
      currentDate: '2026-12-01',
    })
    expect(withGoal.text).toContain('## 目标模式')
    expect(withGoal.text).toContain('task_plan')

    const withoutGoal = compileMainChatPrompt({
      platform: { toolNames: ['file_read', 'file_write', 'task_plan'], executionMode: 'auto', goalMode: false },
      character: baseCharacter,
      behavior: baseBehavior,
      currentDate: '2026-12-01',
    })
    expect(withoutGoal.text).not.toContain('## 目标模式')
  })
})
