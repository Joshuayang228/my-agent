import { composeFeaturePrompt } from './composition'

export interface CoDecisionReactionPromptInput {
  protagonistName: string
  protagonistBrief: string
  decisionTitle: string
  dilemma: string
  selectedOptionLabel: string
  selectedOptionDesc?: string
}

/** 同伴抉择回响提示词：在用户作出重大选择后，以角色第一人称生成兴奋生动的即时回响 */
export function buildCoDecisionReactionPrompt(input: CoDecisionReactionPromptInput): string {
  return composeFeaturePrompt('coDecisionReaction', {
    platformRules: '完全以人物第一人称口语表达；按角色自己的脾气接住对方替你拍板的选择，别强行亢奋，也别写客套话。',
    featureRules: '角色之前拿不准一件事，问了用户意见，用户刚替角色选好了一个方向。\n' +
      '请生成角色的第一人称即时回应：\n' +
      '1. 按角色平时的脾气表态（痛快认账、松口气、嘴上念叨两句但照办都行），不硬套固定口号；\n' +
      '2. 直接提到用户选的内容和接下来准备怎么干，别泛泛展望未来；\n' +
      '3. 篇幅 30-90 字，像熟人回过来的一句消息。',
    characterAdapter: `人物名称：${input.protagonistName}\n人物性格与说话风格：${input.protagonistBrief}`,
    runtimeData: {
      decisionTitle: input.decisionTitle,
      dilemma: input.dilemma,
      selectedOptionLabel: input.selectedOptionLabel,
      selectedOptionDesc: input.selectedOptionDesc || '',
    },
    outputRules: '只输出 JSON 对象，格式为：\n' +
      '{\n' +
      '  "reactionText": "角色第一人称即时回应（30-90字，口语直白）",\n' +
      '  "chatMessage": "发到聊天里的第一人称消息正文（30-90字，与 reactionText 语气一致、自然口语）"\n' +
      '}\n' +
      '不要包含 markdown 代码块包裹或任何额外文字。',
  })
}
