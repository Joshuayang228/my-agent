export interface RuntimeEventSummary { time: number; type: string; detail: string }
export interface RuntimeEventReading {
  id: string; time?: number; title: string; type: string; status: string; body: string; sessionId?: string; spanId?: string; raw?: unknown
}
const TITLES = [
  ['text', '文本输出'],
  ['thinking', '思考片段'],
  ['tool_start', '工具开始'],
  ['tool_end', '工具结束'],
  ['error', '运行错误'],
  ['usage', '用量统计'],
  ['done', '本轮结束'],
  ['tool_confirm', '等待确认'],
  ['compact', '上下文压缩'],
  ['execution_mode_changed', '执行方式变更'],
  ['memory_citations', '记忆引用'],
] as const

export function formatRuntimeEventTypeLabel(type: string | undefined): string {
  const raw = (type ?? '').trim()
  if (!raw) return '类型未记录'
  return TITLES.find(([key]) => key === raw)?.[1] ?? raw
}

export function formatUsageDetail(detail: string): string {
  const trimmed = detail.trim()
  const match = /^in:(\d+)\s+out:(\d+)$/i.exec(trimmed)
  if (!match) return trimmed
  const input = Number(match[1]).toLocaleString('zh-CN')
  const output = Number(match[2]).toLocaleString('zh-CN')
  return `输入 ${input} / 输出 ${output}`
}

export function runtimeEventTime(value: unknown, timezone: string): string {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && Number.isFinite(new Date(value).getTime())
    ? new Intl.DateTimeFormat('zh-CN', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(value) : '时间未记录'
}

/** 背景：App 缓存没有持久事件 ID，按数组下标选中会在窗口裁剪后错指其他事件。
 * 意图：同一次浏览按实际对象身份分配局部标识，已保留对象在追加 / 裁剪后保持身份。
 * 约束：标识不当持久事件 ID；只消费现存摘要，不从时间、活动会话或摘要文本推导关联与执行结果。
 */
export function createRuntimeEventProjector() {
  const ids = new WeakMap<RuntimeEventSummary, string>()
  let sequence = 0
  return (events: readonly RuntimeEventSummary[]): RuntimeEventReading[] => events.map(event => {
    let id = ids.get(event)
    if (!id) { id = `window-event-${++sequence}`; ids.set(event, id) }
    const title = formatRuntimeEventTypeLabel(event.type)
    const body = event.type === 'usage' ? formatUsageDetail(event.detail) : event.detail
    return { id, time: event.time, type: event.type, title, status: event.type === 'error' ? '失败' : '已收到', body, raw: { ...event } }
  })
}

const STREAM_COALESCE_TYPES = new Set(['thinking', 'text'])

/**
 * 合并实时事件流中连续的逐字输出片段（如 thinking / text），防止刷屏掩盖工具调用或错误事件。
 */
export function coalesceStreamEvents(events: readonly RuntimeEventReading[]): RuntimeEventReading[] {
  const out: RuntimeEventReading[] = []
  let i = 0
  while (i < events.length) {
    const first = events[i]
    if (!STREAM_COALESCE_TYPES.has(first.type)) {
      out.push(first)
      i += 1
      continue
    }
    const group: RuntimeEventReading[] = [first]
    let j = i + 1
    while (j < events.length && events[j].type === first.type) {
      group.push(events[j])
      j += 1
    }
    if (group.length === 1) {
      out.push(first)
    } else {
      const name = formatRuntimeEventTypeLabel(first.type)
      const body = group.map(item => item.body).join('')
      out.push({
        ...first,
        time: group[group.length - 1].time ?? first.time,
        title: `${name} · 合并 ${group.length} 段`,
        body,
        raw: { mergedCount: group.length, events: group.map(item => item.raw ?? item) },
      })
    }
    i = j
  }
  return out
}
