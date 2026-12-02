/**
 * LLM 内部调用者（`caller`）中文语义目录。
 *
 * 背景：主进程各后台服务调用模型时使用英文 `caller` 标识（如 `moment-polish`、`inner-thought`），
 *       开发者在运行诊断页查看时不易直观理解其业务用途，且它们并非注册给 AI 使用的工具。
 * 设计意图：在共享层提供唯一事实源映射表，将代码级英文标识映射为简洁中文标签与用途说明；
 *           UI 展示中文并保留英文标识供源码排查与 CLI 过滤。
 * 关键约束：仅作用于展示与诊断解释，不得改变持久化存储或 API 请求中的原始 `caller` 字符串。
 */

export type LLMCallerCategory = 'foreground' | 'companion' | 'memory' | 'system'

export interface LLMCallerInfo {
  id: string
  label: string
  description: string
  category: LLMCallerCategory
}

export const LLM_CALLER_CATALOG: Readonly<Record<string, LLMCallerInfo>> = {
  main: {
    id: 'main',
    label: '主对话',
    description: '聊天界面中伙伴直接回复用户消息的主循环调用',
    category: 'foreground',
  },
  subagent: {
    id: 'subagent',
    label: '子任务',
    description: '委派给独立子 Agent 执行的任务调用',
    category: 'foreground',
  },
  tool: {
    id: 'tool',
    label: '工具辅助',
    description: '工具执行内部触发的模型调用',
    category: 'foreground',
  },
  playground: {
    id: 'playground',
    label: '实验试跑',
    description: 'Playground Prompt 试跑调用',
    category: 'foreground',
  },
  'moment-polish': {
    id: 'moment-polish',
    label: '朋友圈润色',
    description: '按角色人设将生活事件事实底稿润色为朋友圈动态文案',
    category: 'companion',
  },
  'day-script': {
    id: 'day-script',
    label: '每日日程',
    description: '生成伙伴当天的生活日程剧本与时段事件',
    category: 'companion',
  },
  'inner-thought': {
    id: 'inner-thought',
    label: '内心独白',
    description: '伙伴随生活事件或情境产生的一段内心想法记录',
    category: 'companion',
  },
  'chat-resonance': {
    id: 'chat-resonance',
    label: '对话共鸣',
    description: '从对话中提取可延续到伙伴生活与动态中的共鸣线索',
    category: 'companion',
  },
  'spontaneous-impulse': {
    id: 'spontaneous-impulse',
    label: '自发念头',
    description: '评估伙伴当前是否产生想主动联系或分享的自发冲动',
    category: 'companion',
  },
  'host-care': {
    id: 'host-care',
    label: '宿主关怀',
    description: '根据用户作息或近期状态生成轻度关心与问候判断',
    category: 'companion',
  },
  'persona-reflection': {
    id: 'persona-reflection',
    label: '人格反思',
    description: '伙伴阶段性沉淀成长变化与自我反思',
    category: 'companion',
  },
  'nightly-reflection': {
    id: 'nightly-reflection',
    label: '夜间复盘',
    description: '每日夜间汇总当天生活事件与体验复盘',
    category: 'companion',
  },
  'moment-comment': {
    id: 'moment-comment',
    label: '朋友圈评论',
    description: '通讯录配角角色为朋友圈动态生成评论',
    category: 'companion',
  },
  'moment-reply': {
    id: 'moment-reply',
    label: '朋友圈回复',
    description: '伙伴回复用户在朋友圈动态下的互动评论',
    category: 'companion',
  },
  'proactive-greeting': {
    id: 'proactive-greeting',
    label: '主动问候',
    description: '结合最近生活上下文生成开启对话的主动问候文案',
    category: 'companion',
  },
  'replan-slots': {
    id: 'replan-slots',
    label: '日程重排',
    description: '当状态变化时重排当天后续时段的生活事件',
    category: 'companion',
  },
  'catchup-summary': {
    id: 'catchup-summary',
    label: '离线补叙',
    description: '用户离线一段时间后回到应用时补全伙伴期间经历摘要',
    category: 'companion',
  },
  'gift-reaction': {
    id: 'gift-reaction',
    label: '礼物回应',
    description: '伙伴收到用户礼物后的即时反应与感想生成',
    category: 'companion',
  },
  'keepsake-gift': {
    id: 'keepsake-gift',
    label: '纪念品赠礼',
    description: '伙伴结合关系历程挑选或回赠纪念物时的文案生成',
    category: 'companion',
  },
  'co-decision': {
    id: 'co-decision',
    label: '共同决策',
    description: '伙伴与用户协同商议行动或方案时的辅助判断',
    category: 'companion',
  },
  vulnerability: {
    id: 'vulnerability',
    label: '脆弱倾诉',
    description: '高信任阶段触发的深度心事或坦诚倾诉生成',
    category: 'companion',
  },
  'image-director': {
    id: 'image-director',
    label: '生图导演',
    description: '为动态配图或生活写真构思提示词与镜头构图',
    category: 'companion',
  },
  'culture-review': {
    id: 'culture-review',
    label: '文化短评',
    description: '生成伙伴对书籍、电影、音乐等作品的体验短评',
    category: 'companion',
  },
  'material-observation': {
    id: 'material-observation',
    label: '素材观察',
    description: '伙伴对身边物件或环境素材产生观察笔记',
    category: 'companion',
  },
  summary: {
    id: 'summary',
    label: '上下文压缩',
    description: '对话历史过长时自动摘要旧消息以控制上下文长度',
    category: 'memory',
  },
  compact: {
    id: 'compact',
    label: '上下文压缩',
    description: '上下文窗口压缩整理',
    category: 'memory',
  },
  memory: {
    id: 'memory',
    label: '记忆处理',
    description: '长期记忆整理、提炼或检索辅助调用',
    category: 'memory',
  },
  profile: {
    id: 'profile',
    label: '用户画像',
    description: '从对话中提炼并更新用户画像信息',
    category: 'memory',
  },
  title: {
    id: 'title',
    label: '会话标题',
    description: '首轮对话后自动为当前会话总结简短标题',
    category: 'memory',
  },
  'connection-test': {
    id: 'connection-test',
    label: '连通测试',
    description: '设置或工作区测试模型配置是否可用',
    category: 'system',
  },
  system: {
    id: 'system',
    label: '系统内部',
    description: '未归类的系统默认调用',
    category: 'system',
  },
}

export function getLLMCallerInfo(caller?: string): LLMCallerInfo | null {
  const key = caller?.trim()
  if (!key) return null
  return LLM_CALLER_CATALOG[key] ?? null
}

export function formatLLMCallerLabel(caller?: string): string {
  const key = caller?.trim() || 'system'
  return LLM_CALLER_CATALOG[key]?.label ?? key
}

export function formatLLMCallerTooltip(caller?: string): string {
  const key = caller?.trim() || 'system'
  const info = LLM_CALLER_CATALOG[key]
  return info ? `${info.id} · ${info.description}` : key
}

export function findMatchingCallerIds(keyword: string): string[] {
  const needle = keyword.trim().toLocaleLowerCase()
  if (!needle) return []
  return Object.values(LLM_CALLER_CATALOG)
    .filter((info) => (
      info.id.toLocaleLowerCase().includes(needle)
      || info.label.toLocaleLowerCase().includes(needle)
      || info.description.toLocaleLowerCase().includes(needle)
    ))
    .map((info) => info.id)
}
