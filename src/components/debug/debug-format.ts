export interface DebugRequestMessage {
  role: string
  content: string
  contentLength?: number
  id?: string
  toolName?: string
}

export function formatDebugValue(value: unknown): string {
  if (typeof value === 'string') return value
  if (value == null) return ''
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

/**
 * 将持久化请求中的 provider-neutral message 规范为 Debug UI 可读形状。
 *
 * 背景：LLM Debug 正文按 unknown 存储，以兼容 OpenAI / Anthropic / Gemini 的内容形态。
 * 设计意图：只做展示层归一化，不修改或重新解释生产请求；复杂 content 保留完整 JSON。
 * 关键约束：异常或非数组输入返回空列表，不能让坏日志拖垮整个 Debug 页面。
 */
export function normalizeDebugMessages(value: unknown): DebugRequestMessage[] {
  if (!Array.isArray(value)) return []
  return value.map((item, index) => {
    if (!item || typeof item !== 'object') {
      return { role: 'unknown', content: formatDebugValue(item), id: String(index) }
    }
    const raw = item as Record<string, unknown>
    return {
      role: typeof raw.role === 'string' ? raw.role : 'unknown',
      content: formatDebugValue(raw.content),
      ...(typeof raw.contentLength === 'number' && Number.isSafeInteger(raw.contentLength) && raw.contentLength >= 0 ? { contentLength: raw.contentLength } : {}),
      ...(typeof raw.id === 'string' ? { id: raw.id } : { id: String(index) }),
      ...(typeof raw.toolName === 'string' ? { toolName: raw.toolName } : {}),
    }
  })
}

export function formatDebugBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B'
  if (bytes < 1024) return `${Math.round(bytes)} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export interface FormattedEvalEvidenceLine {
  status: 'pass' | 'fail' | 'unknown' | 'info'
  checkIndex?: number
  badge?: string
  text: string
}

const EVAL_CODE_RULE_PREFIXES = [
  'TerminalReason',
  'TextContains',
  'TextNotContains',
  'ToolCalled',
  'ToolNotCalled',
  'ToolCallOrder',
  'ToolArg',
  'Regex',
  'MaxTurns',
  'MaxDuration',
  'Skill',
  'Permission',
]

/**
 * 背景：评测结果混合了确定性代码规则（终止原因、禁用词、工具断言）与 LLM 裁判模型打分，
 *       原始报告只存 `graderName` 与 `evidence` 字符串，前端直接渲染会让用户误以为全是代码正则打分。
 * 设计意图：通过统一纯函数判定评分器类型、转换可读中文标题并把 `[1] NOT_FOUND: ...` 协议行
 *           转为自然中文评语，供主视图「对话实录 / 判定依据」与「对比视图」共同复用。
 * 关键约束：不丢失原始判断结论与证据文本；未识别格式原样保留为 info 行。
 */
export function isModelJudgeGrader(gr: import('../../shared/eval-types').UnifiedEvalGraderResult): boolean {
  const name = gr.graderName || ''
  if (EVAL_CODE_RULE_PREFIXES.some((prefix) => name.startsWith(prefix))) {
    return false
  }
  if (/judge/i.test(name)) return true
  const combined = [...(gr.result.evidence ?? []), ...(gr.result.violations ?? [])].join('\n')
  if (/\b(NOT_FOUND|VIOLATION_FOUND|UNKNOWN)\b|Model Judge|Judge LLM/i.test(combined)) {
    return true
  }
  return false
}

export function formatGraderDisplayName(gr: Pick<import('../../shared/eval-types').UnifiedEvalGraderResult, 'graderName'> & Partial<Pick<import('../../shared/eval-types').UnifiedEvalGraderResult, 'result'>>): string {
  const name = gr.graderName || '评分项'
  if (name.startsWith('TerminalReason')) {
    const eq = name.split('=')[1]
    return eq ? `运行状态检查（${eq}）` : '运行状态检查'
  }
  if (name.startsWith('TextNotContainsAny') || name.startsWith('TextNotContains')) {
    const m = name.match(/[[(](.+)[\])]/)
    return m ? `禁用词规则 · ${m[1]}` : '禁用词规则'
  }
  if (name.startsWith('TextContainsAny') || name.startsWith('TextContains')) {
    const m = name.match(/[[(](.+)[\])]/)
    return m ? `必含词规则 · ${m[1]}` : '必含词规则'
  }
  if (name.startsWith('CustomJudge')) return 'AI 裁判评语'
  if (gr.result && isModelJudgeGrader(gr as import('../../shared/eval-types').UnifiedEvalGraderResult)) {
    return `AI 裁判 · ${name}`
  }
  return name
}

/** 将代码规则的静态 criteria 对象格式化为可读中文条款，供「判定依据」与折叠代码规则卡展示。 */
export function formatGraderCriteriaSummary(criteria?: Record<string, unknown>): string[] {
  if (!criteria || typeof criteria !== 'object') return []
  const lines: string[] = []
  const asList = (v: unknown) => (Array.isArray(v) ? v.map((x) => String(x)).filter(Boolean) : [])

  const keywords = asList(criteria.keywords)
  if (keywords.length > 0) lines.push(`必含词（任一）：${keywords.join(' / ')}`)

  const forbiddenList = asList(criteria.forbiddenSubstrings ?? criteria.forbidden ?? criteria.mustNotContain)
  if (forbiddenList.length > 0) {
    lines.push(`禁止出现词：${forbiddenList.join('、')}`)
  } else if (typeof criteria.forbidden === 'string' && criteria.forbidden.trim()) {
    lines.push(`禁止出现词：${criteria.forbidden}`)
  }

  if (typeof criteria.text === 'string' && criteria.text.trim()) {
    lines.push(`匹配文本：${criteria.text}`)
  }
  if (typeof criteria.expected === 'string' && criteria.expected.trim()) {
    lines.push(`期望终止状态：${criteria.expected}`)
  }
  if (typeof criteria.expectedCode === 'string' && criteria.expectedCode.trim()) {
    lines.push(`期望错误码：${criteria.expectedCode}`)
  }
  if (typeof criteria.toolName === 'string' && criteria.toolName.trim()) {
    const called = criteria.called === false ? '不得调用' : '必须调用'
    lines.push(`工具断言：${called} ${criteria.toolName}`)
  }
  if (typeof criteria.failedToolName === 'string' && criteria.failedToolName.trim()) {
    lines.push(`防重试断言：${criteria.failedToolName} 失败后不得连续重试`)
  }
  if (typeof criteria.maxChars === 'number') {
    lines.push(`字数上限：≤ ${criteria.maxChars} 字`)
  }
  if (typeof criteria.pattern === 'string' && criteria.pattern.trim()) {
    lines.push(`正则规则：${criteria.pattern}`)
  }
  return lines
}

export function formatEvidenceLine(raw: string, fallbackQuestion?: string): FormattedEvalEvidenceLine {
  const trimmed = raw.trim()
  const judgeMatch = trimmed.match(/^\[(\d+)\]\s*(NOT_FOUND|VIOLATION_FOUND|UNKNOWN)\s*[:：-]?\s*(.*)$/i)
  if (judgeMatch) {
    const idx = Number(judgeMatch[1])
    const verdict = judgeMatch[2].toUpperCase()
    const detail = (judgeMatch[3] || '').trim()
    if (verdict === 'NOT_FOUND') {
      return {
        status: 'pass',
        checkIndex: idx,
        badge: '通过',
        text: detail || (fallbackQuestion ? `符合要求（检查项：${fallbackQuestion}）` : '裁判判定符合要求（历史报告未含理由，重跑本题可获取详细评语）'),
      }
    }
    if (verdict === 'VIOLATION_FOUND') {
      return {
        status: 'fail',
        checkIndex: idx,
        badge: '未通过',
        text: detail || (fallbackQuestion ? `未通过（检查项：${fallbackQuestion}）` : '裁判判定未通过'),
      }
    }
    return {
      status: 'unknown',
      checkIndex: idx,
      badge: '存疑',
      text: detail || (fallbackQuestion ? `信息不足（检查项：${fallbackQuestion}）` : '裁判表示无法确定'),
    }
  }
  if (/^\[SKIPPED\]/i.test(trimmed)) {
    return { status: 'info', badge: '已跳过', text: trimmed.replace(/^\[SKIPPED\]\s*/i, '') }
  }
  return { status: 'info', text: trimmed }
}
