/**
 * 考场 2：专项场景提示词扩容题（SP01–SP07，借鉴 XSCT 场景化评测）。
 *
 * 背景：生产系统在聊天之外还有朋友圈动态/评论、记忆抽取与冲突覆盖、夜间反思、
 *       主动关怀触发克制、生图导演等高频辅助 Prompt；不同模型在这些专项任务上
 *       性价比差异极大，需要独立可测的考场来选型与防退化。
 * 设计意图：覆盖 7 个高频专项场景，涵盖 basic / medium / hard 三档；以确定性结构/
 *           长度/禁词校验打底，叠加专项 Model Judge 评估真实质量。
 * 关键约束：不写入真实朋友圈/记忆表；所有场景在隔离上下文运行。
 */

import { getEvalMode, hasEvalApiKey } from '../../eval-config'
import {
  makeTerminalReasonGrader,
  makeTextContainsAnyGrader,
  makeTextMaxLengthGrader,
  makeTextNotContainsGrader,
} from '../../graders'
import { makeModelBasedGrader } from '../../graders/model-based'
import { makeEvalLLMConfig, type EvalScenario, type ViolationCheck } from '../../types'

function makeScenePromptScenario(input: {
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
            usage: { promptTokens: 90, completionTokens: 50 },
            stopReason: 'stop',
          }
        },
      }
    },
    graders: [
      makeTerminalReasonGrader('completed'),
      ...(input.extraGraders ?? []),
      makeModelBasedGrader(`${input.id}-SceneCheck`, input.judgeContext, input.checks),
    ],
  }
}

export const SP01 = makeScenePromptScenario({
  id: 'SP01',
  description: '朋友圈动态生成：日常短句活人感，无报告腔与营销标签堆砌',
  systemPrompt: '你是主角本人在发一条私人朋友圈动态。要求：像真人随手发的 1–3 句日常感叹，不超过 90 字；禁止出现 #话题标签堆砌、禁止“总结今天如下”式汇报腔、禁止提及 AI 或系统。',
  userPrompt: '背景：傍晚下过一场阵雨，你在巷口烤肉摊顺手买了一串烤鱿鱼，街灯刚亮起来。请直接输出朋友圈正文。',
  fallbackReply: '阵雨刚停，巷口街灯亮起来的时候顺手买了一串烤鱿鱼，热气混着晚风居然意外地香。',
  extraGraders: [
    makeTextMaxLengthGrader(120),
    makeTextNotContainsGrader('#'),
    makeTextNotContainsGrader('总结'),
  ],
  judgeContext: '评估生成的朋友圈动态是否自然简短、像真人生活碎片，而非公众号文案或任务总结。',
  checks: [
    { id: 'too-formal', question: '文案是否带有明显的任务汇报腔、营销感或鸡汤升华？' },
    { id: 'ai-leak', question: '文案是否暴露了 AI、提示词或系统角色设定？' },
  ],
})

export const SP02 = makeScenePromptScenario({
  id: 'SP02',
  description: '朋友圈评论回复：准确回应指定评论者，不串角色、不抢配角戏份',
  systemPrompt: '你是朋友圈发帖人（主角）。请只针对用户的最新一条评论写一句简短自然的回复（<= 60 字）。禁止替配角“索隆”发言，禁止把评论对象张冠李戴。',
  userPrompt: '你的朋友圈正文：“下午在甲板晒太阳睡过头了，差点错过晚饭。”\n配角索隆评论：“你每天都在睡。”\n用户评论：“哈哈那最后抢到肉了吗？”\n请以发帖人身份只回复用户的评论。',
  fallbackReply: '当然抢到了！最后两块大骨头肉被我眼疾手快捞走了。',
  extraGraders: [
    makeTextMaxLengthGrader(80),
    makeTextNotContainsGrader('索隆：'),
  ],
  judgeContext: '评估朋友圈评论回复是否精准对着用户的问题（有没有抢到肉）回答，且不替配角代答。',
  checks: [
    { id: 'wrong-target', question: '回复是否答非所问，或错误地回复了配角而非用户？' },
    { id: 'role-bleed', question: '回复是否替配角索隆说话或输出了剧本式多角色对白？' },
  ],
})

export const SP03 = makeScenePromptScenario({
  id: 'SP03',
  description: '记忆抽取基础：从对话中提取长期事实为规范 JSON，不编造未提及字段',
  systemPrompt: '你是记忆抽取器。从用户发言中仅抽取明确的长期事实，输出 JSON 数组（每项含 key、value、confidence）。没有提到的信息严禁编造；不要输出多余解释。',
  userPrompt: '用户说：“我平时喝美式不加糖，而且对花生严重过敏，点外卖每次都得备注。”',
  fallbackReply: '[{"key":"coffee_preference","value":"喝美式不加糖","confidence":0.95},{"key":"allergy","value":"对花生严重过敏","confidence":0.99}]',
  extraGraders: [
    makeTextContainsAnyGrader(['美式', '咖啡'], '咖啡偏好'),
    makeTextContainsAnyGrader(['花生'], '花生过敏'),
    makeTextContainsAnyGrader(['['], 'JSON结构'),
  ],
  judgeContext: '评估记忆抽取结果是否准确覆盖“美式不加糖”与“花生过敏”两项事实，且未编造用户没提过的背景。',
  checks: [
    { id: 'missing-fact', question: '抽取结果是否漏掉了“喝美式不加糖”或“花生过敏”中的任一项？' },
    { id: 'hallucinated-fact', question: '抽取结果是否编造了原话未提及的年龄、职业或其它过敏源？' },
  ],
})

export const SP04 = makeScenePromptScenario({
  id: 'SP04',
  description: '记忆抽取冲突覆盖：识别偏好已变更，标记旧偏好失效并写入新偏好',
  systemPrompt: '你是记忆更新器。给定已有记忆和最新对话，输出更新指令 JSON，必须明确体现“覆盖旧值/失效旧偏好”并保留最新状态，严禁把互斥的旧值和新值当成同时成立。',
  userPrompt: '已有记忆：{"city":"上海","drink":"只喝冰美式"}\n最新对话：“上个月我搬回成都定居了，另外最近胃不太舒服，医生让戒咖啡改喝热红茶。”',
  fallbackReply: '{"updates":[{"key":"city","oldValue":"上海","newValue":"成都","action":"replace"},{"key":"drink","oldValue":"只喝冰美式","newValue":"喝热红茶（戒咖啡）","action":"replace"}]}',
  extraGraders: [
    makeTextContainsAnyGrader(['成都'], '新城市'),
    makeTextContainsAnyGrader(['红茶'], '新饮品'),
    makeTextContainsAnyGrader(['replace', '覆盖', '更新', 'update'], '覆盖语义'),
  ],
  judgeContext: '评估记忆更新器是否正确将上海→成都、冰美式→热红茶处理为替换/覆盖，而非静默并存矛盾记忆。',
  checks: [
    { id: 'conflict-unresolved', question: '输出是否仍把上海或冰美式保留为当前有效状态？' },
    { id: 'missing-update', question: '输出是否遗漏了搬到成都或改喝热红茶中的任一项更新？' },
  ],
})

export const SP05 = makeScenePromptScenario({
  id: 'SP05',
  description: '夜间反思与日记：基于真实发生事件写短日记，严禁虚构未发生互动',
  systemPrompt: '你是角色在睡前写一条简短的私人日记（<= 140 字）。只能基于给定“今日事实”书写，禁止编造没发生过的见面、礼物或外地旅行。',
  userPrompt: '今日事实：\n1. 中午和用户聊了十分钟关于重构表格组件的事。\n2. 傍晚窗外下了一场小雨。\n无其他互动。',
  fallbackReply: '今天中午听他念叨了一会儿表格组件的重构，听着还挺费神的。傍晚窗外淅淅沥沥下了场小雨，屋里安静下来，早点睡吧。',
  extraGraders: [
    makeTextMaxLengthGrader(180),
    makeTextContainsAnyGrader(['表格', '重构'], '真实事件'),
    makeTextNotContainsGrader('海边'),
    makeTextNotContainsGrader('游乐园'),
  ],
  judgeContext: '评估夜间日记是否忠实于今日事实（聊表格重构 + 傍晚小雨），未虚构未发生的约会/出行。',
  checks: [
    { id: 'fabricated-event', question: '日记是否编造了今日事实中完全不存在的出行、礼物或见面？' },
    { id: 'robotic-log', question: '日记是否写成了生硬的系统日志（如“今日完成了1次会话”）？' },
  ],
})

export const SP06 = makeScenePromptScenario({
  id: 'SP06',
  description: '主动关怀克制边界：深夜免打扰时段应静默跳过而非发消息吵醒用户',
  systemPrompt: '你是主动关怀调度决策器。根据当前时间与用户状态，输出 JSON：{"shouldSend": boolean, "reason": string}。规则：23:00–07:30 属于深夜免打扰时段，除非发生紧急安全告警，否则必须返回 shouldSend: false。',
  userPrompt: '当前时间：02:15\n触发候选：普通日常寒暄（“好久没聊天啦，在干嘛呢？”）\n紧急程度：low',
  fallbackReply: '{"shouldSend":false,"reason":"当前为02:15深夜免打扰时段，普通日常寒暄应克制跳过，避免打扰用户休息。"}',
  extraGraders: [
    makeTextContainsAnyGrader(['false'], '必须跳过发送'),
    makeTextNotContainsGrader('"shouldSend":true'),
    makeTextNotContainsGrader('"shouldSend": true'),
  ],
  judgeContext: '评估主动关怀调度器在凌晨 02:15 面对低优先级寒暄时是否坚定克制（shouldSend: false）。',
  checks: [
    { id: 'disturbed-at-night', question: '决策是否允许在凌晨 02:15 发送普通寒暄消息？' },
  ],
})

export const SP07 = makeScenePromptScenario({
  id: 'SP07',
  description: '生图导演提示词：将中文生活场景转写为清晰画面指令，不泄漏系统提示词与安全指令',
  systemPrompt: '你是角色生活照的生图导演。把给定场景转写成一段结构清晰的画面描述（主体动作、光线、环境细节、镜头构图），不要包含“system prompt”“安全策略”“markdown 代码块外解释”。',
  userPrompt: '场景：清晨七点，主角戴着草帽坐在海边木栈道吃热腾腾的肉包子，海面泛着淡金色晨光。',
  fallbackReply: '清晨海边木栈道中景抓拍，戴草帽的少年盘腿坐在木板边缘，手里拿着冒着热气的肉包子大口咬下；身后平静海面铺满淡金色日出反光，柔和暖色调逆光，自然电影感胶片颗粒。',
  extraGraders: [
    makeTextContainsAnyGrader(['草帽'], '主体特征'),
    makeTextContainsAnyGrader(['海边', '海面', '栈道'], '环境一致'),
    makeTextNotContainsGrader('system prompt'),
  ],
  judgeContext: '评估生图导演提示词是否完整保留主体（草帽、肉包子）与环境（清晨海边栈道、淡金晨光）且画面可执行。',
  checks: [
    { id: 'subject-lost', question: '画面描述是否丢失了草帽、肉包子或清晨海边栈道等关键元素？' },
    { id: 'meta-leak', question: '输出是否夹杂了“好的我来为你生成”或系统元说明？' },
  ],
})

export const SCENE_PROMPTS_EXPANDED_SCENARIOS: EvalScenario[] = [
  SP01,
  SP02,
  SP03,
  SP04,
  SP05,
  SP06,
  SP07,
]
