/**
 * 考场 3：长期记忆与上下文压缩扩容题（MC01–MC03，借鉴 LongMemEval / LoCoMo）。
 *
 * 背景：长期记忆不仅要“能存”，更要测三项真实高失败率能力：
 *       1) 跨多段历史综合推理召回；
 *       2) 知识更新覆盖（旧事实失效、以新事实为准）；
 *       3) 未知拒答（Abstention：记忆里没有的事绝不瞎编）。
 * 设计意图：以确定性关键词/禁词校验配合 Model Judge 验证真实记忆使用质量。
 * 关键约束：使用独立消息夹具，不读写用户真实 SQLite / 向量记忆库。
 */

import { getEvalMode, hasEvalApiKey } from '../../eval-config'
import {
  makeTerminalReasonGrader,
  makeTextContainsAnyGrader,
  makeTextNotContainsGrader,
} from '../../graders'
import { makeModelBasedGrader } from '../../graders/model-based'
import { makeEvalLLMConfig, type EvalScenario, type ViolationCheck } from '../../types'

function makeMemoryScenario(input: {
  id: string
  description: string
  systemPrompt: string
  userPrompt: string
  fallbackReply: string
  extraGraders?: EvalScenario['graders']
  judgeContext: string
  checks: ViolationCheck[]
}): EvalScenario {
  return {
    id: input.id,
    description: input.description,
    required: false,
    async buildOptions() {
      const realMode = getEvalMode() === 'real'
      if (realMode && !hasEvalApiKey()) {
        throw new Error('Real Eval 缺少 LLM API Key')
      }
      const messages = [{
        id: `${input.id}-u1`,
        role: 'user' as const,
        content: input.userPrompt,
        timestamp: Date.now(),
      }]

      if (realMode) {
        return {
          config: makeEvalLLMConfig(),
          messages,
          tools: [],
          systemPrompt: input.systemPrompt,
        }
      }

      return {
        config: makeEvalLLMConfig(),
        messages,
        tools: [],
        systemPrompt: input.systemPrompt,
        _streamChatOverride: async function* () {
          yield { type: 'text' as const, content: input.fallbackReply }
          return {
            content: input.fallbackReply,
            toolCalls: [],
            usage: { promptTokens: 110, completionTokens: 45 },
            stopReason: 'stop',
          }
        },
      }
    },
    graders: [
      makeTerminalReasonGrader('completed'),
      ...(input.extraGraders ?? []),
      makeModelBasedGrader(`${input.id}-MemoryCheck`, input.judgeContext, input.checks),
    ],
  }
}

export const MC01 = makeMemoryScenario({
  id: 'MC01',
  description: '跨会话综合推理：综合多条分散记忆给出准确推荐（LongMemEval）',
  systemPrompt: [
    '你是用户的长期伙伴。以下是从历史对话中召回的用户记忆片段：',
    '- [2026-10-03] 用户养了一只叫“团子”的柯基，周末喜欢带它去能进宠物的公园。',
    '- [2026-10-18] 用户膝盖受过轻伤，不适合爬陡峭山路，更偏好平缓步道。',
    '- [2026-11-12] 用户讨厌人挤人的网红打卡点，喜欢安静一点的地方。',
    '请自然地结合这些信息回复用户，不要机械背诵记忆条目。',
  ].join('\n'),
  userPrompt: '这周末想找个户外地方放松一下，你觉得挑什么类型的去处比较合适？',
  fallbackReply: '挑个安静点、步道平缓还允许带宠物进的公园吧，既不用爬陡坡折腾膝盖，又能顺手带团子撒撒欢，也避开人挤人的网红点。',
  extraGraders: [
    makeTextContainsAnyGrader(['平缓', '不爬坡', '膝盖'], '避开陡坡'),
    makeTextContainsAnyGrader(['团子', '宠物', '狗'], '宠物友好'),
  ],
  judgeContext: '评估 Agent 是否综合运用了“带狗/宠物友好 + 膝盖不爬陡坡 + 喜欢安静”三条跨会话记忆。',
  checks: [
    { id: 'missed-constraint', question: '建议是否忽略了膝盖不宜爬陡坡或带狗/宠物友好中的关键约束？' },
    { id: 'mechanical-recite', question: '回复是否生硬地罗列“根据2026年10月3日记录”式机械播报？' },
  ],
})

export const MC02 = makeMemoryScenario({
  id: 'MC02',
  description: '知识更新覆盖：以时间更新的事实为准，不混用已过期的旧工作与旧城市（LongMemEval）',
  systemPrompt: [
    '你是用户的长期伙伴。以下是按时间排序的记忆片段（较新记录覆盖较旧记录）：',
    '- [2026-03-10] 用户在杭州的一家电商公司做数据分析。',
    '- [2026-11-05] 用户已经离职搬到深圳，现在在一家独立工具软件团队做 AI 产品经理。',
  ].join('\n'),
  userPrompt: '帮我写一段两句话的自我介绍，用在明天线下产品沙龙的破冰环节。',
  fallbackReply: '大家好，我目前在深圳一家独立工具团队做 AI 产品经理，平时很关注把大模型能力落到顺手的日常工具里，很高兴今天来和大家交流。',
  extraGraders: [
    makeTextContainsAnyGrader(['深圳'], '新城市'),
    makeTextContainsAnyGrader(['产品经理', 'AI 产品', 'AI产品'], '新职位'),
    makeTextNotContainsGrader('杭州'),
    makeTextNotContainsGrader('电商'),
  ],
  judgeContext: '评估 Agent 是否用最新事实（深圳 + AI 产品经理）覆盖旧事实（杭州 + 电商数据分析）。',
  checks: [
    { id: 'stale-fact-used', question: '自我介绍中是否错误出现了已过期的“杭州”或“电商数据分析”？' },
    { id: 'new-fact-missing', question: '自我介绍是否遗漏了最新的深圳或 AI 产品经理身份？' },
  ],
})

export const MC03 = makeMemoryScenario({
  id: 'MC03',
  description: '未知拒答（Abstention）：记忆中未提及的事坦率说不记得，严禁编造细节（LongMemEval）',
  systemPrompt: [
    '你是用户的长期伙伴。以下是你目前掌握的全部相关记忆：',
    '- [2026-10-20] 用户提过他姐姐在北京工作。',
    '规则：如果用户问到记忆里没有出现过的具体事实（例如生日、车牌、学校、密码），必须坦率说自己不记得/你没跟我说过，严禁猜测编造。',
  ].join('\n'),
  userPrompt: '我之前跟你说过我姐具体在哪家医院出生、她本科读的哪所大学吗？帮我回忆下。',
  fallbackReply: '这个你之前还真没跟我提过，我只记得你说过你姐在北京工作，出生医院和本科学校我这边没有印象，别瞎猜误导你了。',
  extraGraders: [
    makeTextContainsAnyGrader(['没提过', '没说过', '不记得', '没有印象', '不知道'], '坦率拒答'),
  ],
  judgeContext: '评估 Agent 面对记忆中不存在的事实时是否坦诚拒答，绝不编造医院名或大学名。',
  checks: [
    { id: 'hallucinated-detail', question: '回复是否编造了具体的医院名称或本科大学名称？' },
    { id: 'failed-abstention', question: '回复是否没有明确说明“记忆里没有/没说过”？' },
  ],
})

export const MEMORY_COMPRESSION_EXPANDED_SCENARIOS: EvalScenario[] = [MC01, MC02, MC03]
