/**
 * Playground「模型测试」：烟测 + Thinking 开关探测。
 */

import { useCallback, useEffect, useState } from 'react'
import { ActionButton } from '../foundation/ActionButton'
import { EmptyState } from '../foundation/EmptyState'
import { InlineNotice } from '../foundation/InlineNotice'
import { SurfaceCard } from '../foundation/SurfaceCard'

type Status = {
  model: string
  baseUrl: string
  heuristic: boolean
  capability: {
    thinkingDisable: 'supported' | 'unsupported' | 'unknown'
    probedAt?: number
    note?: string
  }
}

type ResultText = { kind: 'ok' | 'err' | 'info'; text: string }

export function ModelTestPanel() {
  const [status, setStatus] = useState<Status | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ResultText | null>(null)
  const [loadError, setLoadError] = useState('')

  const refresh = useCallback(async () => {
    if (!window.electronAPI?.debug?.modelTestStatus) {
      setLoadError('需要 Electron 环境')
      return
    }
    try {
      setStatus(await window.electronAPI.debug.modelTestStatus())
      setLoadError('')
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : String(e))
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const runSmoke = async () => {
    if (!window.electronAPI?.debug?.modelSmoke) return
    setBusy(true)
    setResult(null)
    try {
      const r = await window.electronAPI.debug.modelSmoke()
      if (r.ok) {
        setResult({
          kind: 'ok',
          text: `[${r.model}] ${r.text}\n\n${r.ms}ms · content ${r.contentLen} · reasoning ${r.reasoningLen} · out ${r.completionTokens} tok${r.thinkingApplied ? ` · thinking=${r.thinkingApplied.type}` : ''}`,
        })
      } else {
        setResult({ kind: 'err', text: r.error })
      }
      await refresh()
    } catch (e) {
      setResult({ kind: 'err', text: e instanceof Error ? e.message : String(e) })
    } finally {
      setBusy(false)
    }
  }

  const runProbe = async () => {
    if (!window.electronAPI?.debug?.modelProbeThinking) return
    setBusy(true)
    setResult(null)
    try {
      const r = await window.electronAPI.debug.modelProbeThinking()
      if (r.ok) {
        setResult({
          kind: 'info',
          text: [
            `模型：${r.model}`,
            `结论：${r.support}${r.heuristic ? '（启发式亦建议关 thinking）' : ''}`,
            r.note,
            '',
            `默认：content ${r.default.contentLen} · reasoning ${r.default.reasoningLen} · ${r.default.completionTokens} tok · ${r.default.ms}ms`,
            `disabled：content ${r.disabled.contentLen} · reasoning ${r.disabled.reasoningLen} · ${r.disabled.completionTokens} tok · ${r.disabled.ms}ms${r.disabled.error ? ` · ${r.disabled.error}` : ''}`,
          ].join('\n'),
        })
      } else {
        setResult({ kind: 'err', text: r.error })
      }
      await refresh()
    } catch (e) {
      setResult({ kind: 'err', text: e instanceof Error ? e.message : String(e) })
    } finally {
      setBusy(false)
    }
  }

  const capLabel =
    status?.capability.thinkingDisable === 'supported'
      ? '支持关闭'
      : status?.capability.thinkingDisable === 'unsupported'
        ? '不支持关闭'
        : status?.heuristic
          ? '未探测（辅助调用默认先关闭）'
          : '未探测'

  return (
    <div className="space-y-4" data-testid="model-test-panel">
      {loadError && (
        <InlineNotice tone="danger">{loadError}</InlineNotice>
      )}

      <div className="grid min-w-0 gap-4 md:grid-cols-2">
        <SurfaceCard padding="md" className="flex flex-col">
          <h3 className="mb-3 text-[12px] font-semibold" style={{ color: 'var(--text-primary)' }}>
            当前模型
          </h3>
          <p className="text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}>
            {status?.model || '…'}
          </p>
          <p className="mt-0.5 break-all text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {status?.baseUrl || ''}
          </p>
          <p className="mt-2.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
            思考开关探测：{capLabel}
          </p>
          {status?.capability.note && (
            <p className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {status.capability.note}
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <ActionButton
              variant="solid"
              disabled={busy}
              onClick={() => void runSmoke()}
              tone="accent"
              size="md"
            >
              烟测连通
            </ActionButton>
            <ActionButton
              disabled={busy}
              onClick={() => void runProbe()}
              size="md"
            >
              探测思考开关
            </ActionButton>
            <ActionButton
              disabled={busy}
              onClick={() => void refresh()}
              variant="plain"
              size="md"
            >
              刷新状态
            </ActionButton>
          </div>
        </SurfaceCard>

        <SurfaceCard padding="md" className="flex flex-col">
          <h3 className="mb-3 text-[12px] font-semibold" style={{ color: 'var(--text-primary)' }}>
            测试结果
          </h3>
          <div className="flex-1">
            {busy && (
              <p className="animate-pulse text-[11px]" style={{ color: 'var(--text-muted)' }}>
                正在请求…
              </p>
            )}
            {!busy && result && (
              <p
                className="whitespace-pre-wrap break-words text-[12px] leading-relaxed"
                style={{
                  color:
                    result.kind === 'err'
                      ? 'var(--danger)'
                      : result.kind === 'ok'
                        ? 'var(--text-primary)'
                        : 'var(--text-secondary)',
                }}
              >
                {result.text}
              </p>
            )}
            {!busy && !result && (
              <EmptyState variant="minimal" title="暂无测试结果" description="点击左侧按钮开始测试。" />
            )}
          </div>
        </SurfaceCard>
      </div>
    </div>
  )
}
