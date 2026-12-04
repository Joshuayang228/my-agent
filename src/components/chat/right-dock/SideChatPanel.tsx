import { ArrowUp, Eraser, LoaderCircle, MessageCircle, Square } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import type { AgentStreamEvent, ChatMessage, WorkspaceChatFocus } from '../../../shared/types'
import { MarkdownRenderer } from '../../MarkdownRenderer'
import { PermissionConfirmCard } from '../PermissionConfirmCard'
import { IconButton } from '../../foundation/IconButton'
import { ActionButton } from '../../foundation/ActionButton'
import { EmptyState } from '../../foundation/EmptyState'
import { TextField } from '../../foundation/TextField'
import { LAYOUT_CLASSES } from '../../../shared/content-layout'
import { applyContentEvent, applyToolEvent, appendToolResultMessage, findLiveToolHostId, resolveToolsForAssistant, ToolCallbackList, type ToolCallbackItem } from '../callbacks'

export interface SideChatPanelPreviewData {
  focusLabel?: string
  initialMessages: readonly ChatMessage[]
  initialSending?: boolean
  initialError?: string | null
  mockReply?: (input: string) => string
  mockRetryReply?: string
}

interface SideChatPanelProps {
  parentSessionId: string | null
  projectPath: string | null
  workspaceFocus?: WorkspaceChatFocus
  /** Playground / 测试专用只读样张；存在时完全跳过 session/chat IPC。 */
  previewData?: SideChatPanelPreviewData
}

export function SideChatPanel({ parentSessionId, projectPath, workspaceFocus, previewData }: SideChatPanelProps) {
  const [sessionId, setSessionId] = useState<string | null>(() => previewData ? 'preview-sidechat' : null)
  const [messages, setMessages] = useState<ChatMessage[]>(() => previewData ? [...previewData.initialMessages] : [])
  const [activeTools, setActiveTools] = useState<ToolCallbackItem[]>([])
  const [toolCollapse, setToolCollapse] = useState<Record<string, boolean>>({})
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(() => !previewData)
  const [initializationAttempt, setInitializationAttempt] = useState(0)
  const [sending, setSending] = useState(() => Boolean(previewData?.initialSending))
  const [error, setError] = useState<string | null>(() => previewData?.initialError ?? null)
  const [retryMessage, setRetryMessage] = useState<ChatMessage | null>(null)
  const [confirmRequest, setConfirmRequest] = useState<{ requestId: string; name: string; args: Record<string, unknown> } | null>(null)
  const sessionRef = useRef<string | null>(previewData ? 'preview-sidechat' : null)
  const draftRef = useRef(input)
  const lastSentRef = useRef<ChatMessage | null>(null)

  useEffect(() => { draftRef.current = input }, [input])

  useEffect(() => {
    if (previewData) {
      sessionRef.current = 'preview-sidechat'
      setSessionId('preview-sidechat')
      setMessages([...previewData.initialMessages])
      setSending(Boolean(previewData.initialSending))
      setError(previewData.initialError ?? null)
      setLoading(false)
      return
    }
    let disposed = false
    let cleanup: (() => void) | undefined
    const start = async () => {
      try {
        const session = window.electronAPI?.session?.getOrCreateWorkspace
          ? await window.electronAPI.session.getOrCreateWorkspace(parentSessionId || undefined)
          : await window.electronAPI.session.createWorkspace()

        if (disposed) return
        sessionRef.current = session.id
        setSessionId(session.id)
        if (Array.isArray(session.messages) && session.messages.length > 0) {
          setMessages(session.messages)
        } else {
          setMessages([])
        }
        setLoading(false)

        cleanup = window.electronAPI.chat.onEvent((event) => {
          const streamEvent = event as AgentStreamEvent & { sessionId?: string }
          if (disposed || streamEvent.sessionId !== sessionRef.current) return
          setMessages(current => streamEvent.type === 'tool_end'
            ? appendToolResultMessage(current, streamEvent)
            : applyContentEvent(current, streamEvent, { genId: () => crypto.randomUUID(), citations: [] }) ?? current)
          setActiveTools(current => applyToolEvent(current, streamEvent) ?? current)
          if (streamEvent.type === 'error') {
            setError(streamEvent.message)
            setRetryMessage(lastSentRef.current)
            setSending(false)
          }
          if (streamEvent.type === 'done') setSending(false)
        })

        const cleanupConfirm = window.electronAPI.chat.onConfirmRequest((data) => {
          if (!disposed && data.sessionId === sessionRef.current) setConfirmRequest({ requestId: data.requestId, name: data.name, args: data.args })
        })
        const eventCleanup = cleanup
        cleanup = () => { eventCleanup?.(); cleanupConfirm() }
      } catch {
        if (!disposed) {
          setLoading(false)
          setError('侧边聊天暂时无法打开，请重试')
        }
      }
    }
    void start()
    return () => {
      disposed = true
      const activeSessionId = sessionRef.current
      // 背景：侧边聊天依附于工作区，面板关闭时用户已经结束这次临时交互；若只解绑监听，
      // 主进程仍会继续持有流并在后台写入已不可见的响应。
      // 设计意图：复用主进程已有的删除门禁，由它串行完成中止、等待收尾和删除；放弃让渲染层
      // 分别调用 abort 与 delete，因为两次 IPC 会在流收尾时产生竞态。
      // 关键约束：仅针对当前侧聊会话调用删除，不能影响主会话或其他工作区；删除失败必须留给
      // 主进程日志和后续重试处理，不能阻塞 React 卸载。
      if (activeSessionId) void window.electronAPI?.session.delete(activeSessionId).catch(() => undefined)
      cleanup?.()
      sessionRef.current = null
    }
  }, [parentSessionId, initializationAttempt, previewData])

  const send = async (messageToRetry?: ChatMessage) => {
    const id = sessionRef.current
    const content = messageToRetry?.content || draftRef.current.trim()
    if (!id || !content || sending) return
    if (previewData) {
      const userMessage: ChatMessage = { id: `preview-u-${Date.now()}`, role: 'user', content, timestamp: Date.now() }
      const assistantMessage: ChatMessage = {
        id: `preview-a-${Date.now() + 1}`,
        role: 'assistant',
        content: previewData.mockReply?.(content) ?? '样张回复：可以结合右侧内容继续讨论这一处调整。',
        timestamp: Date.now() + 1,
      }
      setMessages((current) => [...current, userMessage, assistantMessage])
      setInput('')
      draftRef.current = ''
      setError(null)
      setSending(false)
      return
    }
    const message = messageToRetry ?? { id: crypto.randomUUID(), role: 'user' as const, content, timestamp: Date.now() }
    lastSentRef.current = message
    setActiveTools([])
    if (!messageToRetry) setMessages((current) => [...current, message])
    setRetryMessage(null)
    setInput(''); draftRef.current = ''; setError(null); setSending(true)
    try { await window.electronAPI.chat.send(id, message, { parentSessionId: parentSessionId || undefined, projectPath: projectPath || undefined, focus: workspaceFocus }) }
    catch {
      if (sessionRef.current !== id) return
      setError('消息发送失败，请重试'); setRetryMessage(message); setSending(false)
    }
  }

  const stop = () => {
    if (previewData) { setSending(false); return }
    const id = sessionRef.current
    if (id) void window.electronAPI.chat.abort(id)
  }

  const retry = () => {
    if (loading) return
    setError(null)
    if (previewData) {
      setMessages((current) => [
        ...current,
        {
          id: `preview-retry-${Date.now()}`,
          role: 'assistant',
          content: previewData.mockRetryReply ?? '样张回复：这处变化影响布局留白。',
          timestamp: Date.now(),
        },
      ])
      return
    }
    if (!sessionRef.current) {
      setLoading(true)
      setInitializationAttempt((attempt) => attempt + 1)
    } else void send(retryMessage ?? undefined)
  }

  const handleClear = async () => {
    if (!parentSessionId || loading || sending) return
    try {
      setLoading(true)
      const newSession = window.electronAPI?.session?.clearWorkspace
        ? await window.electronAPI.session.clearWorkspace(parentSessionId)
        : await window.electronAPI.session.createWorkspace()
      sessionRef.current = newSession.id
      setSessionId(newSession.id)
      setMessages([])
      setActiveTools([])
      setError(null)
    } catch {
      setError('清空侧聊失败')
    } finally {
      setLoading(false)
    }
  }

  const liveHostId = findLiveToolHostId(messages, activeTools, sending)
  const renderTools = (tools: ToolCallbackItem[]) => {
    const displayed = tools.map(tool => Object.prototype.hasOwnProperty.call(toolCollapse, tool.callId) ? { ...tool, collapsed: toolCollapse[tool.callId] } : tool)
    return <ToolCallbackList tools={displayed} sessionId={sessionId} onToggleCollapse={id => {
      const current = displayed.find(tool => tool.callId === id)
      setToolCollapse(previous => ({ ...previous, [id]: current?.collapsed === false }))
    }} />
  }

  const focusBadgeLabel = workspaceFocus?.path
    ? (workspaceFocus.path.split(/[/\\]/).pop() || workspaceFocus.path)
    : previewData?.focusLabel

  return <div className="relative flex h-full min-h-0 flex-col" data-testid="workspace-sidechat-panel">
    <div className={`workspace-surface-paper flex min-h-0 flex-1 flex-col gap-3.5 overflow-auto ${LAYOUT_CLASSES.gutter} py-3.5`} data-testid="workspace-sidechat-messages">
      {loading && <div className="flex items-center gap-2 text-[11px]" role="status"><LoaderCircle size={13} className="animate-spin" />正在打开侧边聊天</div>}
      {!loading && messages.length === 0 && !error && !sending && (
        <EmptyState
          variant="minimal"
          icon={<MessageCircle size={18} />}
          title="从当前工作区开始聊聊"
          description="结合右侧正在查看的文件或输出继续追问"
        />
      )}
      {messages.filter(message => message.role !== 'tool').map(message => <div key={message.id} className={message.role === 'user' ? 'ml-auto w-fit max-w-[88%] rounded-2xl px-3.5 py-2 text-[12.5px] leading-relaxed' : 'min-w-0 text-[13px] leading-relaxed'} style={{ background: message.role === 'user' ? 'var(--msg-user-bg)' : undefined, color: message.role === 'user' ? 'var(--text-primary)' : undefined }}>
        {message.content && <MarkdownRenderer content={message.content} />}
        {message.role === 'assistant' && renderTools(resolveToolsForAssistant(message, messages, { liveHostId, liveTools: activeTools }))}
      </div>)}
      {!liveHostId && activeTools.length > 0 && renderTools(activeTools)}
      {sending && <div className="flex items-center gap-2 text-[11px]" role="status"><LoaderCircle size={13} className="animate-spin" />正在生成</div>}
      {error && <div className="flex items-center gap-2 text-[11px]" role="alert" style={{ color: 'var(--danger)' }}><span>{error}</span><ActionButton tone="accent" onClick={retry}>重试</ActionButton></div>}
    </div>
    <div className="workspace-surface-paper shrink-0">
      <form className="chat-composer-card mx-3 mb-3 mt-1 flex flex-col gap-1 rounded-[var(--radius-lg)] border px-2.5 py-2" onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); void send() }}>
        {(focusBadgeLabel || (parentSessionId && !previewData && messages.length > 0)) && (
          <div className="flex items-center justify-between gap-2 px-0.5">
            {focusBadgeLabel ? (
              <span className="min-w-0 truncate rounded-full px-2 py-0.5 text-[10.5px]" style={{ background: 'var(--accent-subtle)', color: 'var(--accent-fg)' }} title={workspaceFocus?.path ?? focusBadgeLabel}>
                {focusBadgeLabel}
              </span>
            ) : <span />}
            {parentSessionId && !previewData && messages.length > 0 && (
              <IconButton label="新起侧聊" title="新起侧聊" size={24} style={{ color: 'var(--text-muted)' }} onClick={() => { void handleClear() }} disabled={loading || sending}>
                <Eraser size={12} />
              </IconButton>
            )}
          </div>
        )}
        <div className="flex items-end gap-2">
          <TextField appearance="embedded" multiline aria-label="侧边聊天消息" rows={2} placeholder="继续聊聊…" className="flex-1 resize-none !text-[12.5px]" value={input} disabled={loading || !sessionId} onChange={(event: ChangeEvent<HTMLTextAreaElement>) => setInput(event.target.value)} />
          <IconButton type="button" label={sending ? '停止生成' : '发送消息'} size={28} className="!rounded-full transition" style={{ background: sending ? 'var(--danger)' : (loading || !sessionId || !input.trim()) ? 'var(--bg-tertiary)' : 'var(--accent-emphasis)', color: sending || !(loading || !sessionId || !input.trim()) ? 'var(--bg-primary)' : 'var(--text-muted)' }} disabled={loading || !sessionId || (!sending && !input.trim())} onClick={() => { if (sending) stop(); else void send() }}>{sending ? <Square size={11} fill="currentColor" /> : <ArrowUp size={14} />}</IconButton>
        </div>
      </form>
    </div>
    {confirmRequest && <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/45 p-3">
      <PermissionConfirmCard
        toolName={confirmRequest.name}
        args={confirmRequest.args}
        queueLength={1}
        onDeny={() => { window.electronAPI.chat.confirmResponse(confirmRequest.requestId, false); setConfirmRequest(null) }}
        onAllow={() => { window.electronAPI.chat.confirmResponse(confirmRequest.requestId, true); setConfirmRequest(null) }}
      />
    </div>}
  </div>
}
