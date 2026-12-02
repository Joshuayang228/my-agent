/**
 * 对话试验 — 会话级 System 覆盖 + 可多轮隔离试跑（不写 settings）。
 */

import { useState, type ChangeEvent, type KeyboardEvent } from 'react'
import { ActionButton } from '../foundation/ActionButton'
import { InlineNotice } from '../foundation/InlineNotice'
import { SurfaceCard } from '../foundation/SurfaceCard'
import { TextField } from '../foundation/TextField'

interface PromptInfo {
  full: string
  modules: Array<{ id: string; stability: 'stable' | 'session' | 'runtime'; content: string }>
  persona: { id: string; name: string }
  charCount: number
  estimatedTokens: number
}

type Turn = { role: 'user' | 'assistant'; content: string }

export function PromptLabPanel({
  onLoadedProduction,
}: {
  onLoadedProduction?: (info: PromptInfo) => void
}) {
  const [systemPrompt, setSystemPrompt] = useState('')
  const [userPrompt, setUserPrompt] = useState('用一句话解释什么是 KV Cache。')
  const [turns, setTurns] = useState<Turn[]>([])
  const [running, setRunning] = useState(false)
  const [loadingProd, setLoadingProd] = useState(false)
  const [lastMeta, setLastMeta] = useState('')
  const [error, setError] = useState('')

  const loadProduction = async () => {
    if (!window.electronAPI?.debug) {
      setError('需要 Electron 环境')
      return
    }
    setLoadingProd(true)
    setError('')
    try {
      const info = await window.electronAPI.debug.systemPrompt()
      onLoadedProduction?.(info)
      setSystemPrompt(info.full || '')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoadingProd(false)
    }
  }

  const run = async () => {
    if (!window.electronAPI?.debug?.playgroundRun) {
      setError('需要 Electron 环境')
      return
    }
    const user = userPrompt.trim()
    if (!user) return
    setRunning(true)
    setError('')
    try {
      const r = await window.electronAPI.debug.playgroundRun({
        systemPrompt: systemPrompt.trim() || undefined,
        userPrompt: user,
        history: turns,
      })
      if (r.ok) {
        setTurns((prev) => [...prev, { role: 'user', content: user }, { role: 'assistant', content: r.text }])
        setUserPrompt('')
        setLastMeta(`${r.model} · ${r.ms}ms · 已 ${turns.length / 2 + 1} 轮`)
      } else {
        setError(r.error)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setRunning(false)
    }
  }

  const resetTurns = () => {
    setTurns([])
    setLastMeta('')
    setError('')
  }

  return (
    <div className="min-w-0 space-y-4" data-testid="prompt-lab">
      <SurfaceCard padding="md" className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <ActionButton
            disabled={loadingProd}
            onClick={() => void loadProduction()}
            size="md"
          >
            {loadingProd ? '载入中…' : '载入当前实装'}
          </ActionButton>
          <ActionButton
            onClick={() => setSystemPrompt('')}
            size="md"
          >
            清空 System
          </ActionButton>
          <ActionButton
            onClick={resetTurns}
            size="md"
            disabled={turns.length === 0}
          >
            清空对话轮次
          </ActionButton>
        </div>
        <label className="block text-[11px]" style={{ color: 'var(--text-secondary)' }}>
          System（会话覆盖）
          <TextField
            appearance="outlined"
            multiline
            value={systemPrompt}
            onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setSystemPrompt(e.target.value)}
            rows={6}
            className="mt-1.5 w-full resize-none px-2.5 py-2 font-mono text-xs"
            placeholder="留空则使用默认试验指令，不写入全局设置"
          />
        </label>

        {turns.length > 0 && (
          <div
            className="max-h-56 space-y-2 overflow-y-auto rounded-[var(--radius-md)] border p-3"
            style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-secondary)' }}
            data-testid="prompt-lab-transcript"
          >
            {turns.map((t, i) => (
              <div key={`${t.role}-${i}`} className="text-[12px]">
                <span className="font-mono text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  {t.role === 'user' ? 'User' : 'Assistant'}
                </span>
                <pre className="mt-0.5 whitespace-pre-wrap break-words font-sans" style={{ color: 'var(--text-primary)' }}>
                  {t.content}
                </pre>
              </div>
            ))}
          </div>
        )}

        <label className="block text-[11px]" style={{ color: 'var(--text-secondary)' }}>
          User（下一轮）
          <TextField
            appearance="outlined"
            multiline
            value={userPrompt}
            onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setUserPrompt(e.target.value)}
            rows={3}
            className="mt-1.5 w-full resize-none px-2.5 py-2 font-mono text-xs"
            onKeyDown={(e: KeyboardEvent<HTMLTextAreaElement>) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                void run()
              }
            }}
          />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <ActionButton
            variant="solid"
            disabled={running || !userPrompt.trim()}
            onClick={() => void run()}
            tone="accent"
            size="md"
          >
            {running ? '运行中…' : turns.length > 0 ? '继续试跑（带历史）' : '试跑（无工具）'}
          </ActionButton>
          {lastMeta && (
            <span className="text-[10px] font-mono" style={{ color: 'var(--text-muted)' }}>{lastMeta}</span>
          )}
        </div>
        {error && (
          <InlineNotice tone="danger">{error}</InlineNotice>
        )}
      </SurfaceCard>
    </div>
  )
}
