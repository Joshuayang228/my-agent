export const MODEL_PARAMETER_LIMITS = {
  llmTemperature: { min: 0, max: 2, step: 0.1, label: 'Temperature' },
  llmTopP: { min: 0, max: 1, step: 0.05, label: 'Top-P' },
  llmMaxTokens: { min: 0, max: 1_000_000, step: 256, label: '最大输出（Token）' },
  sessionTokenBudget: { min: 0, max: Number.MAX_SAFE_INTEGER, step: 1, label: '会话预算（Token）' },
  dailyTokenBudget: { min: 0, max: Number.MAX_SAFE_INTEGER, step: 1, label: '每日预算（Token）' },
} as const

export type ModelParameterKey = keyof typeof MODEL_PARAMETER_LIMITS

/** 参数草稿与 IPC 共用边界，空串仅对最大输出合法（表示沿用模型默认）；零预算表示不限，零 Temperature 则是有效生成参数。 */
export function modelParameterError(key: string, raw: string): string | null {
  if (!Object.prototype.hasOwnProperty.call(MODEL_PARAMETER_LIMITS, key)) return null
  const trimmed = raw.trim()
  if (key === 'llmMaxTokens' && !trimmed) return null
  const limits = MODEL_PARAMETER_LIMITS[key as ModelParameterKey]
  const value = Number(trimmed)
  const isFloat = key === 'llmTemperature' || key === 'llmTopP'
  if (!trimmed || !Number.isFinite(value) || value < limits.min || value > limits.max
    || (!isFloat && !Number.isSafeInteger(value))) {
    if (key === 'llmTemperature') return 'Temperature 请输入 0 到 2 之间的数字。'
    if (key === 'llmTopP') return 'Top-P 请输入 0 到 1 之间的数字。'
    if (key === 'llmMaxTokens') return '最大输出请输入非负整数（留空或 0 表示沿用模型默认）。'
    return `${limits.label}请输入非负整数，0 表示不限制。`
  }
  return null
}

export function readModelParameter(key: ModelParameterKey, raw: string | undefined): number | undefined {
  if (raw === undefined || modelParameterError(key, raw)) return undefined
  const trimmed = raw.trim()
  if (key === 'llmMaxTokens' && (!trimmed || Number(trimmed) === 0)) return undefined
  return Number(trimmed)
}
