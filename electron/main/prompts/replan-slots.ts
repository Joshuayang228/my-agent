/**
 * 日内计划槽位自适应重排提示词（Replan Slots Prompt）
 *
 * 背景：日剧本如果静态生成后不随生理突变调整，容易出现“上午大病虚脱、下午剧烈探险”的离散割裂感；
 * 角色在遭遇生理透支（精力枯竭）、脆弱小情绪或突发抉择时，需自适应调整当日剩余未发生的槽位。
 *
 * 设计意图：
 * 1. 结合角色人设、诱因与剩余时间槽，自适应将原有剧烈活动转换为符合当前状态的休养、调理、安心放空或同伴照料；
 * 2. 保持时间槽的时钟（hour, minute）不变，只替换 activity、mood 与 location，确保时间线平滑推进；
 * 3. 产出的调整槽位将落盘至 companion_events 并附带 causedBy 因果标签，在后续朋友圈与对话中实现叙事因果承接。
 *
 * 关键约束：
 * - 纯提示词组装纯函数，无网络或主进程依赖；
 * - 严格遵循 composeFeaturePrompt 平台四层契约规范；
 * - 严格规范 JSON 数组输出格式，便于运行时安全解析与逐槽位替换。
 */

import { composeFeaturePrompt } from './composition'

export interface ReplanSlotsPromptInput {
  protagonistName: string
  protagonistBrief: string
  trigger: string
  reason: string
  slotsToReplan: Array<{
    hour: number
    minute: number
    originalActivity: string
  }>
}

/** 日内计划槽位自适应重排提示词：在角色遭遇重大生理或心理突变后，自适应重新编排当日剩余槽位 */
export function buildReplanSlotsPrompt(input: ReplanSlotsPromptInput): string {
  const triggerHint =
    input.trigger === 'vitals_exhaustion'
      ? '角色现在累透了，剩下的安排全部改成休整（歇着、喝点热的、睡一觉或由熟人照应），别再安排费体力的事。'
      : input.trigger === 'vulnerability'
        ? '角色现在情绪偏低，剩下的安排改成清静、松弛的事（一个人待会儿、散散步、吹吹风或听熟人聊几句），别安排太吵闹的活动。'
        : '因为刚定了新的打算，剩下的安排顺着这个决定自然调整。'

  return composeFeaturePrompt('replanSlots', {
    platformRules: '严格贴合人物设定和所在世界观；调整后的活动要跟原因对得上，别生硬转折。',
    featureRules: '角色今天原本的安排因为突发状况需要调整。\n' +
      `原因：${input.reason}\n` +
      `调整方向：${triggerHint}\n` +
      '请为下面每个待调整时间槽重写活动（activity）、心情（mood）与地点（location）。\n' +
      '要求用大白话写日常动作，贴合角色自己的生活世界，别套用其他世界观的地名或人物。',
    characterAdapter: `人物名称：${input.protagonistName}\n人物性格与说话风格：${input.protagonistBrief}`,
    runtimeData: {
      trigger: input.trigger,
      reason: input.reason,
      slots: input.slotsToReplan,
    },
    outputRules: '只输出 JSON 数组，每个元素对应一个调整后的时间槽，格式为：\n' +
      '[\n' +
      '  {\n' +
      '    "hour": 对应原时间槽的小时(数字),\n' +
      '    "minute": 对应原时间槽的分钟(数字),\n' +
      '    "activity": "调整后的日常活动短句（如：窝在安静角落歇会儿、喝点热的）",\n' +
      '    "mood": "调整后的心情词（如：犯困、缓过点劲、不太想动）",\n' +
      '    "location": "贴合角色生活世界的地点短名"\n' +
      '  }\n' +
      ']\n' +
      '不要包含 markdown 代码块包裹或任何额外文字。',
  })
}
