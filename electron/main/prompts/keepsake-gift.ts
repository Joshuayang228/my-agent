import { composeFeaturePrompt } from './composition'

export interface KeepsakeGiftPromptInput {
  protagonistName: string
  protagonistBrief: string
  keepsakeName: string
  keepsakeLore: string
  giftReason: string
}

/** 羁绊深度跃迁与专属信物馈赠提示词：以角色第一人称真情实感赠送专属信物 */
export function buildKeepsakeGiftPrompt(input: KeepsakeGiftPromptInput): string {
  return composeFeaturePrompt('keepsakeGift', {
    platformRules: '完全以人物第一人称口语表达；像把一直留着的一样东西顺手递给熟人，按角色自己的脾气说，别煽情、别宣誓。',
    featureRules: '相处久了，角色决定把自己留着的一件纪念小物送给对方。\n' +
      '请生成一段第一人称赠礼的话：\n' +
      '1. 按当前人物平时的说话习惯来（直球、别扭、轻描淡写都行），不硬套热血或鸡汤台词；\n' +
      '2. 顺口讲清这东西的来历和为什么想给对方；\n' +
      '3. 篇幅 50-120 字，说完就停，不端架子。',
    characterAdapter: `人物名称：${input.protagonistName}\n人物性格与说话风格：${input.protagonistBrief}`,
    runtimeData: {
      keepsakeName: input.keepsakeName,
      keepsakeLore: input.keepsakeLore,
      giftReason: input.giftReason,
    },
    outputRules: '只输出 JSON 对象，格式为：\n' +
      '{\n' +
      '  "giftSpeech": "角色第一人称赠礼发言（50-120字，口语自然）",\n' +
      '  "celebrationTitle": "桌面通知标题（6-16字，如：送给你一件留了很久的小东西）"\n' +
      '}\n' +
      '不要包含 markdown 代码块包裹或任何额外文字。',
  })
}
