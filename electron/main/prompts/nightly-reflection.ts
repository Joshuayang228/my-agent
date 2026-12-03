import { composeFeaturePrompt } from './composition'

export interface NightlyReflectionPromptInput {
  protagonistName: string
  protagonistBrief: string
  currentActivity?: string
  currentLocation?: string
  weather?: string
  todayEventsSummary?: string
  recentUserChatSummary?: string
}

export const NIGHTLY_REFLECTION_SYSTEM_PROMPT =
  '以角色第一人称记下睡前回想今天的具体小事与一句记在心里的念头；直白、落地，禁止抒情散文腔和鸡汤格言。'

/**
 * 深夜反思与沉淀提示词组装器。
 *
 * 背景：角色在深夜独处时回看今天的经历与互动，写下一篇安静的随笔，并提炼一句真正值得记住的相处感悟写入长期记忆。
 * 设计意图：去掉空泛抒情词，要求锚定今天真实发生的线索，输出自然克制的第一人称正文与一句可沉淀的 epiphany。
 * 关键约束：纯中文输出，严格符合 JSON 结构，不得编造今天未发生的对话或事件。
 */
export function buildNightlyReflectionUserPrompt(input: NightlyReflectionPromptInput): string {
  return composeFeaturePrompt('nightlyReflection', {
    platformRules: NIGHTLY_REFLECTION_SYSTEM_PROMPT,
    featureRules:
      '夜里睡前，角色自己回想今天发生的事和聊过的话：\n' +
      '1. 只基于已提供的今日事件与聊天线索展开，不凭空编造未发生的长谈；\n' +
      '2. 挑今天印象最深的一两件具体事记下来，高兴、烦躁或犯嘀咕都直说，别端文艺腔，别硬拔高；\n' +
      '3. 在 epiphany 字段记一句今天想留心的具体事或发现（20-60字），不写放之四海而皆准的大道理；\n' +
      '4. 正文 100-220 字，写完最后一个具体画面或念头就停，禁止用“今天没什么大事，就是觉得挺好”类套话收尾。',
    characterAdapter: `人物名称：${input.protagonistName}\n人物性格与说话风格：${input.protagonistBrief}`,
    runtimeData: {
      currentLocation: input.currentLocation || '当前居所',
      currentActivity: input.currentActivity || '睡前发会儿呆',
      weather: input.weather || '夜里',
      todayEventsSummary: input.todayEventsSummary || '平常的一天',
      recentUserChatSummary: input.recentUserChatSummary || '暂无特别对话记录',
    },
    outputRules:
      '只输出一个合法的 JSON 对象，格式为：\n' +
      '{\n' +
      '  "title": "简短标题（4-16字）",\n' +
      '  "content": "日记正文（100-220字，第一人称直白叙述）",\n' +
      '  "epiphany": "一句今天想留心的具体事或发现（20-60字）",\n' +
      '  "mood": "心情标签（2-6字）",\n' +
      '  "weather": "天气标签（2-8字）",\n' +
      '  "location": "地点标签（2-12字）"\n' +
      '}\n' +
      '不要包含 markdown 代码块包裹或任何额外文字。',
  })
}
