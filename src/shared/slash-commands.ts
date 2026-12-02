import type { SkillInfo } from './types'

export type BuiltinSlashCommandId =
  | 'goal'
  | 'plan'
  | 'compact'
  | 'new'
  | 'image'
  | 'schedule'
  | 'model'

export interface SlashCommandItem {
  id: string
  /** 不含前导 `/` 的命令名，例如 `goal`、`compact` 或技能名 */
  command: string
  label: string
  description: string
  group: 'builtin' | 'skill'
  /** 是否通常在命令后继续输入参数（例如 `/goal 完成某个任务`） */
  acceptsArgs?: boolean
  keywords?: string[]
  skillName?: string
}

export const BUILTIN_SLASH_COMMANDS: readonly SlashCommandItem[] = [
  {
    id: 'builtin:goal',
    command: 'goal',
    label: '目标模式',
    description: '设定目标与验收标准，持续多轮推进直到达标',
    group: 'builtin',
    acceptsArgs: true,
    keywords: ['目标', '自主', '长任务', 'goal', 'auto'],
  },
  {
    id: 'builtin:plan',
    command: 'plan',
    label: '先计划',
    description: '切换到先计划后执行，动手前先对齐方案',
    group: 'builtin',
    acceptsArgs: true,
    keywords: ['计划', '规划', 'plan', '方案'],
  },
  {
    id: 'builtin:compact',
    command: 'compact',
    label: '压缩上下文',
    description: '手动压缩当前对话历史，释放上下文窗口',
    group: 'builtin',
    keywords: ['压缩', '清理', '上下文', 'compact', 'token'],
  },
  {
    id: 'builtin:new',
    command: 'new',
    label: '新对话',
    description: '开启一段空白新对话',
    group: 'builtin',
    keywords: ['新对话', '清空', 'new', 'clear'],
  },
  {
    id: 'builtin:image',
    command: 'image',
    label: '生成图片',
    description: '快速填入生图指令草稿',
    group: 'builtin',
    keywords: ['画图', '生图', '图片', 'image', 'draw'],
  },
  {
    id: 'builtin:schedule',
    command: 'schedule',
    label: '定时任务',
    description: '打开定时提醒与自动化任务面板',
    group: 'builtin',
    keywords: ['定时', '提醒', '日程', 'schedule', 'cron'],
  },
  {
    id: 'builtin:model',
    command: 'model',
    label: '切换模型',
    description: '打开模型选择菜单切换主对话模型',
    group: 'builtin',
    keywords: ['模型', 'model', '切换'],
  },
]

/** 将已启用 Skills 转为斜杠命令条目，方便在 Chat 中按 `/` 直接发现和调用。 */
export function buildSlashCommands(skills: readonly SkillInfo[] = []): SlashCommandItem[] {
  const skillItems: SlashCommandItem[] = skills
    .filter((skill) => skill.enabled !== false && skill.name.trim().length > 0)
    .map((skill) => ({
      id: `skill:${skill.name}`,
      command: skill.name,
      label: skill.name,
      description: skill.description?.trim() || '调用已启用技能',
      group: 'skill',
      acceptsArgs: true,
      keywords: [skill.name, skill.description || '', 'skill', '技能'],
      skillName: skill.name,
    }))
  return [...BUILTIN_SLASH_COMMANDS, ...skillItems]
}

/**
 * 解析输入框开头是否正在输入斜杠命令（仅首行以 `/` 开头且尚未敲空格时弹出补全菜单）。
 */
export function parseSlashPopupQuery(input: string): string | null {
  if (!input.startsWith('/')) return null
  if (/[\s\r\n]/.test(input)) return null
  return input.slice(1)
}

/**
 * 解析完整提交的斜杠命令（支持 `/compact` 或 `/goal 帮我修复 xxx`）。
 */
export function parseSubmittedSlashCommand(
  input: string,
  commands: readonly SlashCommandItem[],
): { item: SlashCommandItem; args: string } | null {
  const trimmed = input.trim()
  if (!trimmed.startsWith('/')) return null
  const spaceIdx = trimmed.search(/\s/)
  const rawCmd = (spaceIdx === -1 ? trimmed.slice(1) : trimmed.slice(1, spaceIdx)).toLowerCase()
  if (!rawCmd) return null
  const args = spaceIdx === -1 ? '' : trimmed.slice(spaceIdx + 1).trim()
  const matched = commands.find((item) => item.command.toLowerCase() === rawCmd)
  if (!matched) return null
  return { item: matched, args }
}

/** 按命令名、中文名、描述和关键词做大小写不敏感筛选，前缀命中优先。 */
export function filterSlashCommands(
  commands: readonly SlashCommandItem[],
  query: string,
): SlashCommandItem[] {
  const q = query.trim().toLowerCase()
  if (!q) return [...commands]
  const prefixMatches: SlashCommandItem[] = []
  const otherMatches: SlashCommandItem[] = []
  for (const item of commands) {
    const cmdLower = item.command.toLowerCase()
    if (cmdLower.startsWith(q)) {
      prefixMatches.push(item)
      continue
    }
    const haystack = [
      cmdLower,
      item.label.toLowerCase(),
      item.description.toLowerCase(),
      ...(item.keywords ?? []).map((k) => k.toLowerCase()),
    ].join(' ')
    if (haystack.includes(q)) {
      otherMatches.push(item)
    }
  }
  return [...prefixMatches, ...otherMatches]
}
