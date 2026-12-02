import { useMemo } from 'react'

/**
 * 通用结构化 JSON 摘要渲染器。
 *
 * 背景：规则、出厂档案与评测题库资产在底层以 JSON 序列化存储，直接全屏铺原始 JSON 可读性差。
 * 设计意图：顶层简单字段用两列参数表展示；对象数组或深层嵌套对象自动切换为全宽上下布局并递归展开（最多 3 层），
 *           避免左侧大面积留白和内层对象退回原始 JSON 字符串；下方保留折叠原始 JSON 供工程核对。
 * 关键约束：纯只读渲染；若原文非 JSON 对象则回退到原始代码块，绝不丢弃任何字段。
 */
export function StructuredJsonSummary({ raw }: { raw: string }) {
  const parsed = useMemo(() => {
    try {
      const value: unknown = JSON.parse(raw)
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        return value as Record<string, unknown>
      }
      return null
    } catch {
      return null
    }
  }, [raw])

  if (!parsed) {
    return (
      <pre
        className="w-full overflow-x-auto whitespace-pre-wrap break-words rounded-[var(--radius-md)] border px-4 py-3.5 font-mono text-[12.5px] leading-relaxed"
        style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)', color: 'var(--text-primary)' }}
      >
        {raw || '（空内容）'}
      </pre>
    )
  }

  const entries = Object.entries(parsed)

  return (
    <div className="space-y-3">
      <div
        className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border px-3.5 py-1"
        style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)' }}
      >
        {entries.map(([key, value]) => {
          const isComplexArray = Array.isArray(value) && value.length > 0 && value.some(item => typeof item === 'object' && item !== null)
          if (isComplexArray) {
            return (
              <div key={key} className="space-y-2 py-2.5 text-[12.5px]">
                <div className="flex items-center justify-between gap-2">
                  <dt className="break-words tabular-nums text-[12px] font-medium" style={{ color: 'var(--text-muted)' }}>
                    {key}
                  </dt>
                  <span className="tabular-nums text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {value.length} 项
                  </span>
                </div>
                <dd className="min-w-0">
                  <StructuredValue fieldKey={key} value={value} />
                </dd>
              </div>
            )
          }
          return (
            <div key={key} className="grid grid-cols-1 gap-1 py-2 text-[12.5px] sm:grid-cols-[minmax(185px,0.36fr)_minmax(0,1fr)] sm:gap-3">
              <dt className="break-words tabular-nums text-[12px]" style={{ color: 'var(--text-muted)' }}>
                {key}
              </dt>
              <dd className="min-w-0 break-words" style={{ color: 'var(--text-primary)' }}>
                <StructuredValue fieldKey={key} value={value} />
              </dd>
            </div>
          )
        })}
      </div>

      <details className="pt-1">
        <summary className="cursor-pointer text-[12.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
          查看原始 JSON
        </summary>
        <pre
          className="mt-2 w-full overflow-x-auto whitespace-pre-wrap break-words rounded-[var(--radius-md)] border px-3.5 py-3 font-mono text-[12px] leading-relaxed"
          style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)', color: 'var(--text-secondary)' }}
        >
          {raw}
        </pre>
      </details>
    </div>
  )
}

function formatDurationMs(ms: number): string {
  if (ms >= 3_600_000 && ms % 3_600_000 === 0) return `${ms / 3_600_000} 小时`
  if (ms >= 60_000 && ms % 60_000 === 0) return `${ms / 60_000} 分钟`
  if (ms >= 1_000 && ms % 1_000 === 0) return `${ms / 1_000} 秒`
  return `${ms} ms`
}

function StructuredValue({ fieldKey, value, depth = 0 }: { fieldKey: string; value: unknown; depth?: number }) {
  if (value === null || value === undefined) {
    return <span style={{ color: 'var(--text-muted)' }}>无</span>
  }
  if (typeof value === 'boolean') {
    return (
      <span
        className="inline-block rounded px-1.5 py-0.5 text-[11.5px] font-medium"
        style={{
          background: value ? 'color-mix(in srgb, var(--success) 14%, transparent)' : 'var(--bg-secondary)',
          color: value ? 'var(--success)' : 'var(--text-muted)',
        }}
      >
        {value ? '是' : '否'}
      </span>
    )
  }
  if (typeof value === 'number') {
    const human = /ms$/i.test(fieldKey) && value >= 1000 ? ` (${formatDurationMs(value)})` : ''
    return <span className="tabular-nums">{value}{human}</span>
  }
  if (typeof value === 'string') {
    return <span className="whitespace-pre-wrap leading-relaxed">{value || '（空）'}</span>
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return <span style={{ color: 'var(--text-muted)' }}>空列表</span>
    const allPrimitive = value.every(item => typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean')
    if (allPrimitive && value.length <= 24) {
      return (
        <div className="flex flex-wrap gap-1.5">
          {value.map((item, idx) => (
            <span
              key={idx}
              className="rounded-[var(--radius-sm)] border px-1.5 py-0.5 tabular-nums text-[11.5px]"
              style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)', color: 'var(--text-secondary)' }}
            >
              {String(item)}
            </span>
          ))}
        </div>
      )
    }
    return (
      <div className="space-y-2">
        {value.slice(0, 12).map((item, idx) => (
          <div
            key={idx}
            className="rounded-[var(--radius-md)] border px-3 py-2 text-[12px]"
            style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }}
          >
            {typeof item === 'object' && item !== null ? (
              <CompactObject obj={item as Record<string, unknown>} depth={depth + 1} />
            ) : (
              <span className="tabular-nums">{String(item)}</span>
            )}
          </div>
        ))}
        {value.length > 12 && (
          <span className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
            共 {value.length} 项（完整内容见下方原始 JSON）
          </span>
        )}
      </div>
    )
  }
  if (typeof value === 'object') {
    return <CompactObject obj={value as Record<string, unknown>} depth={depth + 1} />
  }
  return <span>{String(value)}</span>
}

function CompactObject({ obj, depth = 1 }: { obj: Record<string, unknown>; depth?: number }) {
  const entries = Object.entries(obj)
  if (entries.length === 0) return <span style={{ color: 'var(--text-muted)' }}>{'{}'}</span>
  return (
    <div className="space-y-1.5">
      {entries.map(([k, v]) => {
        const isNestedObj = Boolean(v && typeof v === 'object' && !Array.isArray(v))
        const isNestedArr = Array.isArray(v) && v.length > 0
        if ((isNestedObj || isNestedArr) && depth < 3) {
          return (
            <div key={k} className="space-y-1">
              <div className="tabular-nums text-[11.5px]" style={{ color: 'var(--text-muted)' }}>{k}</div>
              <div className="border-l-2 pl-3" style={{ borderColor: 'var(--border-subtle)' }}>
                <StructuredValue fieldKey={k} value={v} depth={depth + 1} />
              </div>
            </div>
          )
        }
        return (
          <div key={k} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[12px] leading-relaxed">
            <span className="tabular-nums text-[11.5px]" style={{ color: 'var(--text-muted)' }}>{k}:</span>
            <span className="min-w-0 break-words" style={{ color: 'var(--text-primary)' }}>
              {typeof v === 'boolean'
                ? (v ? '是' : '否')
                : typeof v === 'string' || typeof v === 'number'
                  ? String(v)
                  : v === null || v === undefined
                    ? '无'
                    : JSON.stringify(v)}
            </span>
          </div>
        )
      })}
    </div>
  )
}
