/**
 * 右坞命令控制台（非交互式 PTY）
 */

import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, KeyboardEvent } from 'react'
import { MessageSquareShare, Play, Square } from 'lucide-react'
import { ActionButton } from '../../foundation/ActionButton'
import { IconButton } from '../../foundation/IconButton'
import { TextField } from '../../foundation/TextField'
import { LAYOUT_CLASSES } from '../../../shared/content-layout'

export interface TerminalPanelPreviewSession {
  id: string
  label: string
  lines: readonly string[]
  status: 'idle' | 'running' | 'success' | 'error'
}

export interface TerminalPanelPreviewData {
  projectLabel?: string
  sessions: readonly TerminalPanelPreviewSession[]
  labels?: {
    input?: string
    run?: string
    stop?: string
  }
  onRunCommand?: (sessionId: string, command: string) => { lines: readonly string[]; clear?: boolean }
}

interface TerminalPanelProps {
  projectPath: string | null
  /** Playground / 测试专用只读样张；存在时完全跳过 terminal IPC。 */
  previewData?: TerminalPanelPreviewData
  onTakeToChat?: (opts: { text: string }) => void
}

interface RunAttempt {
  runId: string | null
  cancelRequested: boolean
  stopping: boolean
  disposed: boolean
}

export function TerminalPanel({ projectPath, previewData, onTakeToChat }: TerminalPanelProps) {
  const [lines, setLines] = useState<string[]>([
    '在当前工作区执行命令，受当前会话审批与沙箱规则保护。',
    '',
  ])
  const [previewSessions, setPreviewSessions] = useState<Record<string, { lines: string[]; status: 'idle' | 'running' | 'success' | 'error' }>>(() => {
    if (!previewData) return {}
    return Object.fromEntries(
      previewData.sessions.map((session) => [
        session.id,
        { lines: [...session.lines], status: session.status },
      ]),
    )
  })
  const [activePreviewId, setActivePreviewId] = useState(() => previewData?.sessions[0]?.id ?? '1')
  const [cmd, setCmd] = useState('')
  const [commandHistory, setCommandHistory] = useState<string[]>([])
  const [historyIndex, setHistoryIndex] = useState(-1)
  const attemptRef = useRef<RunAttempt | null>(null)
  const [busy, setBusy] = useState(false)
  const [stopping, setStopping] = useState(false)
  const [status, setStatus] = useState<'idle' | 'running' | 'stopping' | 'success' | 'error'>('idle')
  const bottomRef = useRef<HTMLDivElement>(null)

  const activePreview = previewData
    ? (previewSessions[activePreviewId] ?? { lines: [], status: 'idle' as const })
    : null
  const displayLines = activePreview ? activePreview.lines : lines
  const effectiveStatus = activePreview ? activePreview.status : status
  const effectiveBusy = activePreview ? activePreview.status === 'running' : busy
  const effectiveStopping = activePreview ? false : stopping

  useEffect(() => {
    if (previewData) return
    bottomRef.current?.scrollIntoView?.({ behavior: 'smooth' })
  }, [displayLines, previewData])

  useEffect(() => {
    if (previewData) return
    const api = window.electronAPI?.terminal
    if (!api) return
    const offOut = api.onStdout((ev) => {
      if (!attemptRef.current?.runId || ev.runId !== attemptRef.current.runId) return
      setLines((prev) => appendTerminalOutput(prev, ev.chunk))
    })
    const offErr = api.onStderr((ev) => {
      if (!attemptRef.current?.runId || ev.runId !== attemptRef.current.runId) return
      setLines((prev) => appendTerminalOutput(prev, ev.chunk))
    })
    const offExit = api.onExit((ev) => {
      if (!attemptRef.current?.runId || ev.runId !== attemptRef.current.runId) return
      setLines((prev) => [...prev, ev.code === 0 ? '[命令已完成]' : `[命令失败，退出码 ${ev.code}]`])
      setStatus(ev.code === 0 ? 'success' : 'error')
      setBusy(false)
      attemptRef.current = null
      setStopping(false)
    })
    return () => {
      offOut()
      offErr()
      offExit()
    }
  }, [previewData])

  // 关闭面板和手动终止共用请求，但仅当前仍挂载的运行可更新 UI；迟到的旧响应不得清空新运行。
  const stopAttempt = async (attempt: RunAttempt) => {
    if (!attempt.runId || attempt.stopping) return
    attempt.stopping = true
    try {
      const result = await window.electronAPI?.terminal.kill(attempt.runId)
      if (!result?.ok) throw new Error('Terminal stop was not acknowledged')
      if (!attempt.disposed && attemptRef.current === attempt) {
        attemptRef.current = null
        setBusy(false)
        setStopping(false)
        setStatus('idle')
        setLines((prev) => [...prev, '[已发送终止请求]'])
      }
    } catch {
      if (attempt.disposed) {
        console.warn('[TerminalPanel] 关闭后的命令清理未获确认')
      } else if (attemptRef.current === attempt) {
        attempt.cancelRequested = false
        setStopping(false)
        setStatus('error')
        setLines((prev) => [...prev, '[终止失败，请重试；命令可能仍在运行]'])
      }
    } finally {
      attempt.stopping = false
    }
  }

  const run = async () => {
    const command = cmd.trim()
    if (previewData) {
      if (!command || effectiveBusy) return
      const outcome = previewData.onRunCommand?.(activePreviewId, command)
      setPreviewSessions((prev) => {
        const cur = prev[activePreviewId] ?? { lines: [], status: 'idle' as const }
        const nextLines = outcome?.clear
          ? []
          : [...cur.lines, `$ ${command}`, ...(outcome?.lines ?? ['隔离样张不执行系统命令。'])]
        return {
          ...prev,
          [activePreviewId]: { lines: nextLines, status: 'success' },
        }
      })
      setCommandHistory((prev) => prev[prev.length - 1] === command ? prev : [...prev, command])
      setHistoryIndex(-1)
      setCmd('')
      return
    }
    if (!command || attemptRef.current) return
    const attempt: RunAttempt = { runId: null, cancelRequested: false, stopping: false, disposed: false }
    attemptRef.current = attempt
    setLines((prev) => [...prev, `$ ${command}`, ''])
    setCommandHistory((prev) => prev[prev.length - 1] === command ? prev : [...prev, command])
    setHistoryIndex(-1)
    setCmd('')
    setBusy(true)
    setStatus('running')
    try {
      const result = await window.electronAPI?.terminal.run({ command, cwd: projectPath || undefined })
      if (result?.ok) {
        attempt.runId = result.runId
        void window.electronAPI?.terminal.ready(result.runId)
        // 启动 IPC 无取消句柄；不能在 pending 时忘记本次运行，拿到 ID 后仍须清理。
        if (attempt.cancelRequested || attempt.disposed) await stopAttempt(attempt)
        return
      }
      if (!attempt.disposed && attemptRef.current === attempt) {
        setLines((prev) => [...prev, result ? result.error : '[无法连接命令服务，请重试]'])
        setStatus('error')
      }
    } catch {
      if (!attempt.disposed && attemptRef.current === attempt) {
        setLines((prev) => [...prev, '[启动失败，请重试]'])
        setStatus('error')
      }
    }
    if (!attempt.disposed && attemptRef.current === attempt) {
      attemptRef.current = null
      setBusy(false)
      setStopping(false)
      setCmd(command)
    }
  }

  useEffect(() => () => {
    if (previewData) return
    const attempt = attemptRef.current
    if (!attempt) return
    attempt.disposed = true
    attempt.cancelRequested = true
    attemptRef.current = null
    void stopAttempt(attempt)
  }, [previewData])

  const kill = () => {
    if (previewData) {
      setPreviewSessions((prev) => {
        const cur = prev[activePreviewId] ?? { lines: [], status: 'idle' as const }
        return {
          ...prev,
          [activePreviewId]: { lines: [...cur.lines, '^C', '已停止'], status: 'idle' },
        }
      })
      return
    }
    const attempt = attemptRef.current
    if (!attempt || attempt.cancelRequested) return
    attempt.cancelRequested = true
    setStopping(true)
    setStatus('stopping')
    void stopAttempt(attempt)
  }

  const stopLabel = previewData?.labels?.stop ?? '终止'
  const runLabel = previewData?.labels?.run ?? '运行'

  return (
    <div className="workspace-surface-paper flex h-full min-h-0 flex-col">
      {previewData && previewData.sessions.length > 1 && (
        <div role="tablist" aria-label="终端切换" className="flex min-w-0 shrink-0 items-center gap-1 px-3 pt-2">
          {previewData.sessions.map((session) => {
            const active = session.id === activePreviewId
            return (
              <ActionButton
                key={session.id}
                size="sm"
                tone={active ? 'accent' : 'neutral'}
                aria-pressed={active}
                onClick={() => setActivePreviewId(session.id)}
              >
                {session.label}
              </ActionButton>
            )
          })}
        </div>
      )}
      <div
        className={`min-h-0 flex-1 overflow-auto scrollbar-hover ${LAYOUT_CLASSES.gutter} py-3 font-mono text-[12px] leading-relaxed select-text`}
        style={{ color: 'var(--text-secondary)' }}
        data-testid="workspace-terminal-output"
      >
        {displayLines.map((l, i) => (
          <div key={`${i}-${l.slice(0, 12)}`} className="whitespace-pre-wrap break-all">
            {l || ' '}
            {effectiveBusy && i === displayLines.length - 1 && <span className="animate-pulse"> ▌</span>}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
      <div
        className="chat-composer-card mx-2.5 mb-2.5 mt-1 flex shrink-0 items-center gap-2 rounded-[var(--radius-lg)] border px-2.5 py-1.5"
      >
        <span className="font-mono text-[12px]" style={{ color: 'var(--text-muted)' }}>$</span>
        <TextField
          appearance="embedded"
          aria-label={previewData?.labels?.input ?? '终端命令'}
          className="flex-1 font-mono text-[12px]"
          value={cmd}
          disabled={effectiveBusy}
          placeholder={projectPath || previewData ? '输入命令…' : '未打开项目时在进程 cwd 执行'}
          onChange={(e: ChangeEvent<HTMLInputElement>) => {
            setCmd(e.target.value)
            setHistoryIndex(-1)
          }}
          onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
            if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !effectiveBusy && commandHistory.length > 0) {
              e.preventDefault()
              if (e.key === 'ArrowUp') {
                const nextIndex = historyIndex < 0 ? commandHistory.length - 1 : Math.max(0, historyIndex - 1)
                setHistoryIndex(nextIndex)
                setCmd(commandHistory[nextIndex])
              } else if (historyIndex >= 0) {
                const nextIndex = historyIndex + 1
                if (nextIndex >= commandHistory.length) {
                  setHistoryIndex(-1)
                  setCmd('')
                } else {
                  setHistoryIndex(nextIndex)
                  setCmd(commandHistory[nextIndex])
                }
              }
              return
            }
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault()
              void run()
            }
          }}
        />
        {effectiveStatus !== 'idle' && (
          <span
            data-testid="workspace-terminal-status"
            className="shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-medium"
            style={{
              background: effectiveStatus === 'error'
                ? 'color-mix(in srgb, var(--danger) 12%, transparent)'
                : effectiveStatus === 'running' || effectiveStatus === 'stopping'
                  ? 'var(--accent-subtle)'
                  : 'var(--bg-tertiary)',
              color: effectiveStatus === 'error'
                ? 'var(--danger)'
                : effectiveStatus === 'success'
                  ? 'var(--success)'
                  : effectiveStatus === 'running' || effectiveStatus === 'stopping'
                    ? 'var(--accent-fg)'
                    : 'var(--text-muted)',
            }}
          >
            {effectiveStatus === 'running' ? '运行中' : effectiveStatus === 'stopping' ? '正在停止' : effectiveStatus === 'success' ? '已完成' : '失败'}
          </span>
        )}
        {onTakeToChat && displayLines.length > 2 && (
          <IconButton
            label="将最近输出发送到对话"
            title="将最近输出发送到对话"
            size={24}
            style={{ color: 'var(--text-muted)' }}
            onClick={() => {
              const tail = displayLines.filter((line) => line.trim()).slice(-20).join('\n')
              if (tail) onTakeToChat({ text: `请帮我看看终端最近的输出：\n\`\`\`text\n${tail}\n\`\`\`` })
            }}
          >
            <MessageSquareShare size={13} />
          </IconButton>
        )}
        <IconButton type="button" size={28} className="!rounded-full transition"
          style={{
            background: effectiveBusy ? 'var(--danger)' : !cmd.trim() ? 'var(--bg-tertiary)' : 'var(--accent-emphasis)',
            color: effectiveBusy || cmd.trim() ? 'var(--bg-primary)' : 'var(--text-muted)',
          }}
          title={effectiveStopping ? '正在终止' : effectiveBusy ? stopLabel : runLabel}
          label={effectiveStopping ? '正在终止' : effectiveBusy ? stopLabel : runLabel}
          disabled={effectiveStopping || (!effectiveBusy && !cmd.trim())}
          onClick={() => { if (effectiveBusy) kill(); else void run() }}>
          {effectiveBusy ? <Square size={12} /> : <Play size={12} />}
        </IconButton>
      </div>
    </div>
  )
}

/** 输出块边界不代表换行；保留未完成行，避免 IPC 分片改变命令的真实输出。 */
export function appendTerminalOutput(lines: string[], chunk: string): string[] {
  const text = (lines[lines.length - 1] ?? '') + chunk
  return [...lines.slice(0, -1), ...text.replace(/\r\n/g, '\n').split('\n')]
}
