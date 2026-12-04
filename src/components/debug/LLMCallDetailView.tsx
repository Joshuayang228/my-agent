/**
 * 单条 LLM 调用详情视图（可在调用链工作台原地内嵌，也可由 LLMCallsPanel 复用）。
 *
 * 背景：调用链与 LLM 调用详情原本分处两页，查看一次对话必须来回跳转。
 * 设计意图：将单条调用详情收口为独立懒加载组件，统一消费 Foundation 原语与全中文标签。
 * 关键约束：按请求序号防竞态覆盖；历史记录未存正文时诚实提示，不凭空重建报文。
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronRight, Copy, Download, FlaskConical, Search, Wrench } from 'lucide-react'
import type {
  AgentAssetUsageEvidence,
  ChatSession,
  LLMCallDetail,
  LLMCallSummary,
  PromptAssetTrace,
  SkillActivationTrace,
  ToolCall,
} from '../../shared/types'
import { formatLLMCallerLabel, formatLLMCallerTooltip } from '../../shared/llm-callers'
import { ActionButton } from '../foundation/ActionButton'
import { Badge } from '../foundation/Badge'
import { Disclosure } from '../foundation/Disclosure'
import { IconButton } from '../foundation/IconButton'
import { InlineNotice } from '../foundation/InlineNotice'
import { MetricStrip, type MetricStripItem } from '../foundation/MetricStrip'
import { TabStrip } from '../foundation/TabStrip'
import { TextField } from '../foundation/TextField'
import { Tooltip } from '../foundation/Tooltip'
import { formatDebugValue, normalizeDebugMessages } from './debug-format'
import { PromoteToEvalCaseModal } from './PromoteToEvalCaseModal'
import { isUnpersistedMessageContent, messageScope } from './saved-context'

export type LLMCallDetailTab = 'conversation' | 'tools' | 'prompts' | 'extra' | 'json'

const MESSAGE_ROLE_LABELS: Record<string, string> = {
  system: '系统',
  user: '用户',
  assistant: '助手',
  tool: '工具',
}

export function llmMessageRoleLabel(role: string): string {
  return Object.hasOwn(MESSAGE_ROLE_LABELS, role) ? MESSAGE_ROLE_LABELS[role] : role
}

export function llmMessageRoleColor(role: string): string {
  if (role === 'system') return 'var(--accent)'
  if (role === 'user') return 'var(--warning)'
  if (role === 'assistant') return 'var(--success)'
  return 'var(--text-muted)'
}

export function LLMStatusDot({ status }: { status: LLMCallSummary['status'] }) {
  const color = status === 'success' ? 'var(--success)' : status === 'error' ? 'var(--danger)' : 'var(--warning)'
  return <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} aria-label={status} />
}

export function formatLLMTime(value: number): string {
  return new Date(value).toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

export function formatLLMCallListTime(value: number): string {
  const d = new Date(value)
  if (!Number.isFinite(d.getTime())) return '时间未记录'
  const now = new Date()
  const time = formatLLMTime(value)
  if (
    d.getFullYear() === now.getFullYear()
    && d.getMonth() === now.getMonth()
    && d.getDate() === now.getDate()
  ) {
    return `今天 ${time}`
  }
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return d.getFullYear() === now.getFullYear()
    ? `${mm}-${dd} ${time}`
    : `${d.getFullYear()}-${mm}-${dd} ${time}`
}

export function formatLLMFullDateTime(value: number): string {
  const d = new Date(value)
  if (!Number.isFinite(d.getTime())) return '时间未记录'
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd} ${formatLLMTime(value)}`
}

export function formatLLMDuration(ms: number | undefined): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return '耗时未记录'
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${ms}ms`
}

export function extractLLMStreamMetrics(
  detail: Pick<LLMCallDetail, 'durationMs' | 'completionTokens' | 'requestExtra'>,
): {
  firstTokenMs: number | undefined
  tokensPerSecondLabel: string | undefined
} {
  const rawFirst = detail.requestExtra?.firstTokenMs
  const firstTokenMs = typeof rawFirst === 'number' && Number.isFinite(rawFirst) && rawFirst >= 0
    ? rawFirst
    : undefined
  let tokensPerSecondLabel: string | undefined
  if (detail.completionTokens > 0 && detail.durationMs > 0) {
    // 优先扣掉首字等待估算纯生成速率；非流式或首字接近总耗时时退回总窗口速率。
    const generationMs = firstTokenMs !== undefined && detail.durationMs > firstTokenMs + 50
      ? detail.durationMs - firstTokenMs
      : detail.durationMs
    const rate = detail.completionTokens / (generationMs / 1000)
    if (Number.isFinite(rate) && rate > 0) {
      tokensPerSecondLabel = `${rate >= 10 ? Math.round(rate) : rate.toFixed(1)} tok/s`
    }
  }
  return { firstTokenMs, tokensPerSecondLabel }
}

export interface LLMCallDetailViewProps {
  callId: string
  /** 外层调用链传入的当前步骤名（如「主对话模型」「用户画像」），作为卡片主标题 */
  stepTitle?: string
  onAsset?: (key: string) => void
  onFilterSession?: (sessionId: string) => void
  compactHeader?: boolean
  /** 窄侧边抽屉模式：2 列指标条 + 图标化低频操作；与 compactHeader 分离，不误伤全页宽屏 Debug */
  narrow?: boolean
  hideTitle?: boolean
  revision?: number
}

function pickTurnMessagesFromSession(session: ChatSession | null | undefined, startedAt: number): ChatSession['messages'] {
  if (!session?.messages?.length) return []
  const chatMsgs = session.messages.filter((m) => m.role === 'user' || m.role === 'assistant')
  if (chatMsgs.length === 0) return []
  let bestAssistantIdx = -1
  let bestScore = Number.POSITIVE_INFINITY
  for (let i = 0; i < chatMsgs.length; i++) {
    const msg = chatMsgs[i]
    if (msg.role !== 'assistant' || !msg.content?.trim()) continue
    const ts = msg.timestamp ?? 0
    const score = ts >= startedAt - 2000 ? Math.abs(ts - startedAt) : Math.abs(ts - startedAt) + 60_000
    if (score < bestScore) {
      bestScore = score
      bestAssistantIdx = i
    }
  }
  if (bestAssistantIdx >= 0) {
    const turn: ChatSession['messages'] = []
    for (let j = bestAssistantIdx - 1; j >= 0; j--) {
      if (chatMsgs[j].role === 'user') {
        turn.push(chatMsgs[j])
        break
      }
    }
    turn.push(chatMsgs[bestAssistantIdx])
    return turn
  }
  return chatMsgs.slice(-2)
}

export function LLMCallDetailView({
  callId,
  stepTitle,
  onAsset,
  onFilterSession,
  compactHeader = false,
  narrow = false,
  hideTitle = false,
  revision = 0,
}: LLMCallDetailViewProps) {
  const [detail, setDetail] = useState<LLMCallDetail | null>(null)
  const [assetEvidence, setAssetEvidence] = useState<AgentAssetUsageEvidence[]>([])
  const [detailView, setDetailView] = useState<LLMCallDetailTab>('conversation')
  const [loading, setLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [evidenceError, setEvidenceError] = useState('')
  const [exportError, setExportError] = useState('')
  const [copied, setCopied] = useState(false)
  const [promoteOpen, setPromoteOpen] = useState(false)
  const [copiedSession, setCopiedSession] = useState(false)
  const [sessionState, setSessionState] = useState<{
    sessionId: string
    loading: boolean
    error: string
    session: ChatSession | null
  } | null>(null)
  const [sessionReload, setSessionReload] = useState(0)
  const requestSeq = useRef(0)

  useEffect(() => () => { requestSeq.current += 1 }, [])

  useEffect(() => {
    const seq = ++requestSeq.current
    setDetail(null)
    setAssetEvidence([])
    setDetailError('')
    setEvidenceError('')
    setExportError('')
    setDetailView('conversation')
    if (!callId || !window.electronAPI?.debug) {
      setLoading(false)
      return
    }
    setLoading(true)
    void Promise.allSettled([
      window.electronAPI.debug.llmLogGet(callId),
      window.electronAPI.debug.assetUsageQuery({ spanId: callId, limit: 100 }),
    ]).then(([response, evidence]) => {
      if (seq !== requestSeq.current) return
      if (response.status === 'fulfilled') {
        setDetail(response.value)
        if (!response.value) {
          setDetailError('引用调用未返回持久化模型详情；未选择其他调用代替。')
        } else if (response.value.payloadSource !== 'memory' && response.value.caller !== 'main') {
          setDetailView('prompts')
        }
      } else {
        setDetailError('模型调用详情读取失败，请稍后重试。')
      }
      if (evidence.status === 'fulfilled') {
        setAssetEvidence(evidence.value.records)
      } else {
        setEvidenceError('关联资产读取失败')
      }
      setLoading(false)
    })
  }, [callId, revision])

  useEffect(() => {
    const targetSessionId = detail?.caller === 'main' ? detail.sessionId : undefined
    if (detailView !== 'conversation' || !targetSessionId) return
    let current = true
    const sessionApi = window.electronAPI?.session
    if (!sessionApi?.get) {
      setSessionState({ sessionId: targetSessionId, loading: false, error: '当前环境不可读取持久化会话。', session: null })
      return
    }
    setSessionState((prev) => ({
      sessionId: targetSessionId,
      loading: true,
      error: '',
      session: prev?.sessionId === targetSessionId ? prev.session : null,
    }))
    sessionApi.get(targetSessionId)
      .then((session) => {
        if (current) setSessionState({ sessionId: targetSessionId, loading: false, error: '', session })
      })
      .catch(() => {
        if (current) setSessionState({ sessionId: targetSessionId, loading: false, error: '会话记录读取失败，请重试。', session: null })
      })
    return () => { current = false }
  }, [detailView, detail?.sessionId, sessionReload])

  const exportSingle = async (id: string) => {
    const debug = window.electronAPI?.debug
    if (!debug?.llmLogExport) return
    setExportError('')
    try {
      const result = await debug.llmLogExport(id)
      if (!result.ok && !result.canceled) setExportError(result.error || '导出单条记录失败')
    } catch (cause) {
      setExportError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  if (loading && !detail) return <DetailEmpty text="读取调用详情中…" />
  if (!detail && detailError) return <p role="alert" className="py-4 text-[12.5px]" style={{ color: 'var(--danger)' }}>{detailError}</p>
  if (!detail) return <DetailEmpty text="暂无模型调用详情。" />

  const messages = normalizeDebugMessages(detail.requestMessages)
  const systemMessages = messages.filter((message) => message.role === 'system')
  const systemChars = systemMessages.reduce((sum, m) => sum + (typeof m.contentLength === 'number' ? m.contentLength : m.content.length), 0)
  const lastUserMessage = [...messages].reverse().find((message) => message.role === 'user')
  const promptAssets = normalizePromptAssets(detail.requestExtra.promptAssets)
  const requestToolsCount = Array.isArray(detail.requestTools) ? detail.requestTools.length : 0
  const { firstTokenMs, tokensPerSecondLabel } = extractLLMStreamMetrics(detail)
  const hasCacheActivity = detail.cacheReadTokens > 0 || detail.cacheCreationTokens > 0
  const inputContextSubValue = messages.length > 0 ? `含 ${messages.length} 条消息` : undefined
  const inputContextTooltip = messages.length > 0
    ? `本次发给模型共 ${messages.length} 条上下文消息${systemMessages.length > 0 ? `，其中系统提示词占 ${systemChars.toLocaleString()} 字符` : ''}`
    : undefined
  const cacheHitPct = detail.promptTokens > 0 && detail.cacheReadTokens > 0
    ? `${Math.min(100, Math.round((detail.cacheReadTokens / detail.promptTokens) * 100))}%`
    : undefined
  const metricItems: MetricStripItem[] = [
    {
      label: '模型',
      value: detail.model,
      subValue: detail.provider,
      title: `${detail.model} (${detail.provider})`,
    },
    {
      label: '输入 Token',
      value: detail.promptTokens.toLocaleString(),
      subValue: inputContextSubValue,
      title: inputContextTooltip,
    },
    { label: '输出 Token', value: detail.completionTokens.toLocaleString(), subValue: tokensPerSecondLabel },
    {
      label: hasCacheActivity
        ? (detail.cacheCreationTokens > 0 ? '缓存命中 / 写入' : '缓存命中')
        : '缓存命中 / 写入',
      value: hasCacheActivity ? detail.cacheReadTokens.toLocaleString() : '0',
      subValue: hasCacheActivity
        ? (detail.cacheCreationTokens > 0
            ? `/ 写 ${detail.cacheCreationTokens.toLocaleString()}`
            : cacheHitPct)
        : '未命中',
      tone: hasCacheActivity ? 'success' : 'default',
    },
    // 上方没有步骤时间轴时（独立单条调用）补充耗时；有上方步骤条时不重复展示
    ...(!compactHeader
      ? [{
          label: '耗时',
          value: formatLLMDuration(detail.durationMs),
          subValue: firstTokenMs !== undefined ? `首字 ${formatLLMDuration(firstTokenMs)}` : undefined,
        }]
      : []),
  ]
  const isMainChatCall = detail.caller === 'main'
  const currentSession = isMainChatCall && sessionState?.sessionId === detail.sessionId ? sessionState : null
  const matchedTurnMessages = pickTurnMessagesFromSession(currentSession?.session, detail.startedAt)
  const headerTitle = stepTitle || formatLLMCallerLabel(detail.caller)

  return (
    <div data-testid="debug-call-detail">
      {/* 精简头部（当前步骤标题 + 操作按钮）+ 4 列 Foundation MetricStrip */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {!hideTitle && (
                <span
                  className="text-[14.5px] font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                  title={formatLLMCallerTooltip(detail.caller)}
                >
                  {headerTitle}
                </span>
              )}
              {detail.payloadSource === 'memory' ? (
                <Badge tone="success"><span className="whitespace-nowrap">{narrow ? '内存快照' : '本次运行内存快照'}</span></Badge>
              ) : (
                <Badge tone="neutral">
                  <span className="whitespace-nowrap tabular-nums">
                    {narrow ? `历史记录 · ${formatLLMTime(detail.startedAt)}` : '持久化历史记录'}
                  </span>
                </Badge>
              )}
              {!compactHeader && (
                <span className="tabular-nums text-[12px]" style={{ color: 'var(--text-muted)' }}>
                  {formatLLMFullDateTime(detail.startedAt)}
                </span>
              )}
              {!compactHeader && detail.sessionId && (
                <ActionButton
                  type="button"
                  variant="plain"
                  size="sm"
                  title={`点击复制完整会话 ID：${detail.sessionId}`}
                  onClick={() => {
                    void navigator.clipboard?.writeText(detail.sessionId!).then(() => {
                      setCopiedSession(true)
                      window.setTimeout(() => setCopiedSession(false), 1500)
                    })
                  }}
                  className="!min-h-0 gap-1 !border-0 px-1.5 py-0.5 tabular-nums text-[11.5px]"
                  style={{ color: copiedSession ? 'var(--success)' : 'var(--text-muted)' }}
                >
                  {copiedSession ? (
                    <>
                      <Check size={12} aria-hidden="true" />
                      <span>已复制会话 ID</span>
                    </>
                  ) : (
                    <>
                      <span>会话 {detail.sessionId.slice(0, 6)}</span>
                      <Copy size={12} aria-hidden="true" />
                    </>
                  )}
                </ActionButton>
              )}
              {!compactHeader && detail.sessionId && onFilterSession && (
                <ActionButton
                  variant="plain"
                  size="sm"
                  onClick={() => onFilterSession(detail.sessionId!)}
                  title={`仅查看会话 ${detail.sessionId}`}
                  className="!min-h-0 px-1.5 py-0.5 text-[11.5px]"
                >
                  筛选此会话
                </ActionButton>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <ActionButton
              type="button"
              size="sm"
              onClick={() => setPromoteOpen(true)}
              title="将本次真实调用沉淀为质量验收回归题"
              className="gap-1.5"
            >
              <FlaskConical size={12} />
              沉淀为验收题
            </ActionButton>
            {narrow ? (
              <>
                <Tooltip label="导出单条" side="bottom" align="center">
                  <IconButton
                    label="导出单条调用"
                    title=""
                    size={28}
                    className="text-[var(--text-muted)]"
                    onClick={() => void exportSingle(detail.id)}
                  >
                    <Download size={14} />
                  </IconButton>
                </Tooltip>
                <Tooltip label={copied ? '已复制' : '复制 JSON'} side="bottom" align="end">
                  <IconButton
                    label="复制调用 JSON"
                    title=""
                    size={28}
                    className={copied ? 'text-[var(--success)]' : 'text-[var(--text-muted)]'}
                    onClick={() => {
                      void navigator.clipboard?.writeText(JSON.stringify(detail, null, 2)).then(() => {
                        setCopied(true)
                        window.setTimeout(() => setCopied(false), 1200)
                      })
                    }}
                  >
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                  </IconButton>
                </Tooltip>
              </>
            ) : (
              <>
                <ActionButton type="button" size="sm" onClick={() => void exportSingle(detail.id)} className="gap-1.5">
                  <Download size={12} />
                  导出单条
                </ActionButton>
                <ActionButton
                  type="button"
                  size="sm"
                  onClick={() => {
                    void navigator.clipboard?.writeText(JSON.stringify(detail, null, 2)).then(() => {
                      setCopied(true)
                      window.setTimeout(() => setCopied(false), 1200)
                    })
                  }}
                  className="gap-1.5"
                >
                  <Copy size={12} />
                  {copied ? '已复制' : '复制 JSON'}
                </ActionButton>
              </>
            )}
          </div>
        </div>

        <MetricStrip
          variant="flush"
          columns={narrow ? 2 : undefined}
          items={metricItems}
          aria-label="模型调用核心指标"
        />
      </div>

      {exportError && <InlineNotice tone="danger" className="mt-2">{exportError}</InlineNotice>}
      {evidenceError && <InlineNotice tone="warning" className="mt-2">{evidenceError}</InlineNotice>}

      {detail.status === 'error' && detail.error && (
        <InlineNotice tone="danger" className="mt-3">
          <strong className="font-medium">调用异常摘要：</strong>
          <span className="break-words">{detail.error}</span>
        </InlineNotice>
      )}

      <div className="my-3 min-w-0">
        <TabStrip
          label="调用详情"
          variant="pill"
          activeId={detailView}
          onSelect={id => setDetailView(id as LLMCallDetailTab)}
          items={(['conversation', 'tools', 'prompts', 'extra', 'json'] as const).map(id => ({
            id,
            label: {
              conversation: isMainChatCall && detail.sessionId ? '本轮对话' : '输入与输出',
              tools: `工具 ${requestToolsCount}`,
              prompts: `资产 ${evidenceError ? '未读' : assetEvidence.length || promptAssets.length}`,
              extra: '参数',
              json: '原始数据',
            }[id],
          }))}
        />
      </div>

      {detailView === 'conversation' && (
        detail.payloadSource === 'memory' ? (
          <div className="space-y-3.5">
            {isMainChatCall && lastUserMessage && !isUnpersistedMessageContent(lastUserMessage.content) && (
              <ResponseBlock label="本轮输入" value={lastUserMessage.content || '（空）'} />
            )}
            {detail.responseReasoning && <ResponseBlock label="深度思考" value={detail.responseReasoning} />}
            <ResponseBlock
              label="模型响应"
              primary
              value={detail.responseContent == null
                ? '（本次调用未返回文本正文）'
                : detail.responseContent === ''
                  ? '（已保存空字符串）'
                  : detail.responseContent}
            />
            {!isMainChatCall && lastUserMessage && !isUnpersistedMessageContent(lastUserMessage.content) && (
              lastUserMessage.content.length > 260 ? (
                <Disclosure
                  variant="card"
                  summary={`展开本轮输入（${lastUserMessage.content.length.toLocaleString()} 字符）`}
                >
                  <pre
                    className="whitespace-pre-wrap break-words border-t pt-2.5 text-[length:var(--type-body)] leading-[var(--line-height-body)]"
                    style={{ fontFamily: 'var(--font-ui)', borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                  >
                    {lastUserMessage.content}
                  </pre>
                </Disclosure>
              ) : (
                <ResponseBlock label="本轮输入" value={lastUserMessage.content || '（空）'} />
              )
            )}
            {(detail.toolCallCount > 0 || (Array.isArray(detail.responseToolCalls) && detail.responseToolCalls.length > 0)) && (
              <ToolCallsSummaryBlock value={detail.responseToolCalls} />
            )}

            {messages.length > 1 && (
              <Disclosure
                variant="card"
                summary={`展开完整请求上下文（共 ${messages.length} 条${systemMessages.length > 0 ? ` · 系统提示 ${systemChars.toLocaleString()} 字符` : ''}）`}
                contentClassName="mt-3"
              >
                <DetailMessages messages={messages} payloadSource={detail.payloadSource} />
              </Disclosure>
            )}
          </div>
        ) : (
          <div className="space-y-3.5">
            {(detail.toolCallCount > 0 || (Array.isArray(detail.responseToolCalls) && detail.responseToolCalls.length > 0)) && (
              <ToolCallsSummaryBlock value={detail.responseToolCalls} />
            )}

            {isMainChatCall && detail.sessionId ? (
              currentSession?.loading ? (
                <DetailEmpty text="正在读取本轮会话内容…" />
              ) : currentSession?.error ? (
                <div className="space-y-2 rounded-[var(--radius-md)] border p-3" style={{ borderColor: 'var(--danger)', color: 'var(--danger)' }}>
                  <p className="text-[12.5px]">{currentSession.error}</p>
                  <ActionButton size="sm" onClick={() => setSessionReload((v) => v + 1)}>重试读取</ActionButton>
                </div>
              ) : matchedTurnMessages.length > 0 ? (
                <div className="divide-y divide-[var(--border-subtle)]" data-testid="llm-call-session-history">
                  {matchedTurnMessages.map((msg, index) => (
                    <article key={`${msg.id}-${index}`} className="py-3 first:pt-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[12.5px] font-semibold" style={{ color: llmMessageRoleColor(msg.role) }}>
                          {msg.role === 'user' ? '本轮输入 · 用户' : '本轮回复 · 助手'}
                        </span>
                        <span className="tabular-nums text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                          {msg.timestamp ? formatLLMTime(msg.timestamp) : ''} · {msg.content.length.toLocaleString()} 字符
                        </span>
                      </div>
                      {msg.content && (
                        <pre className="mt-1.5 whitespace-pre-wrap break-words text-[13.5px] leading-relaxed" style={{ fontFamily: 'var(--font-ui)', color: 'var(--text-primary)' }}>
                          {msg.content}
                        </pre>
                      )}
                      {msg.toolCalls && msg.toolCalls.length > 0 && (
                        <SessionToolCallsList toolCalls={msg.toolCalls} />
                      )}
                      {!msg.content && (!msg.toolCalls || msg.toolCalls.length === 0) && (
                        <p className="mt-1.5 text-[13px]" style={{ color: 'var(--text-muted)' }}>（空）</p>
                      )}
                    </article>
                  ))}
                  {currentSession?.session && currentSession.session.messages.length > matchedTurnMessages.length && (
                    <Disclosure
                      summary={`展开完整会话历史（共 ${currentSession.session.messages.length} 条消息）`}
                      className="pt-3"
                      contentClassName="mt-3"
                    >
                      <SessionHistoryDetail
                        sessionId={detail.sessionId}
                        state={currentSession}
                        onRetry={() => setSessionReload((v) => v + 1)}
                      />
                    </Disclosure>
                  )}
                </div>
              ) : (
                <DetailEmpty text="历史记录未保存原文，且关联会话暂无可展示的对话内容。" />
              )
            ) : (
              <DetailEmpty
                text={`历史后台任务「${formatLLMCallerLabel(detail.caller)}」仅保存指标、资产与参数记录，未保存输入和输出原文（本次运行内可查看完整内容）。`}
              />
            )}
          </div>
        )
      )}

      {detailView === 'prompts' && (
        <AssetEvidenceDetail
          onAsset={onAsset}
          evidence={assetEvidence}
          fallback={(
            <PromptAssetsDetail
              assets={promptAssets}
              unknownKeys={normalizeStringArray(detail.requestExtra.unknownPromptAssetKeys)}
              promptlessReason={typeof detail.requestExtra.promptlessReason === 'string' ? detail.requestExtra.promptlessReason : ''}
              skillActivations={normalizeSkillActivations(detail.requestExtra.skillActivations)}
            />
          )}
        />
      )}
      {detailView === 'tools' && (requestToolsCount === 0 ? <DetailEmpty text="本次调用未传入工具定义。" /> : <RequestToolsDetail tools={detail.requestTools} />)}
      {detailView === 'extra' && <RequestExtraDetail extra={detail.requestExtra} />}
      {detailView === 'json' && <CodeBlock value={detail} />}
      {promoteOpen && <PromoteToEvalCaseModal detail={detail} onClose={() => setPromoteOpen(false)} />}
    </div>
  )
}

function usageGroup(item: AgentAssetUsageEvidence): string {
  if (item.usageKind === 'provider-route' || item.usageKind === 'provider-policy') return '模型与路由'
  if (item.usageKind === 'tool-available' || item.usageKind === 'tool-execution') return '工具定义'
  if (item.usageKind === 'memory-operation') return '记忆策略'
  if (item.usageKind === 'permission-decision') return '权限与沙箱'
  if (item.usageKind === 'skill-activation') return '技能'
  return '提示词与人物'
}

const ASSET_GROUP_ORDER = [
  '提示词与人物',
  '模型与路由',
  '记忆策略',
  '权限与沙箱',
  '技能',
  '工具定义',
]

const ASSET_RELATION_LABELS: Record<string, string> = {
  used: '已使用',
  matched: '已命中',
  applied: '已生效',
  available: '可用',
  loaded: '已加载',
  skipped: '已跳过',
  blocked: '已拦截',
  denied: '已拒绝',
}

const ASSET_USAGE_KIND_LABELS: Record<string, string> = {
  'llm-input': '提示词输入',
  'provider-route': '路由入口',
  'provider-policy': '模型策略',
  'tool-available': '可用工具',
  'tool-execution': '工具执行',
  'memory-operation': '记忆操作',
  'permission-decision': '权限决策',
  'skill-activation': '技能激活',
}

function AssetEvidenceRow({ item, onAsset }: { item: AgentAssetUsageEvidence; onAsset?: (key: string) => void }) {
  const titleText = item.assetName || item.assetKey
  return (
    <div className="py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {onAsset ? (
          <ActionButton
            variant="plain"
            padding="none"
            className="!min-h-0 !justify-start text-left text-[13px] font-medium"
            style={{ color: 'var(--text-primary)' }}
            onClick={() => onAsset(item.assetKey)}
          >
            {titleText}
          </ActionButton>
        ) : (
          <span className="min-w-0 flex-1 break-words text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}>
            {titleText}
          </span>
        )}
        <div className="flex shrink-0 items-center gap-1.5">
          <Badge tone={item.relation === 'available' ? 'neutral' : 'accent'}>
            {ASSET_RELATION_LABELS[item.relation] ?? item.relation}
          </Badge>
          {item.status !== 'success' && <Badge tone="danger">{item.status}</Badge>}
        </div>
      </div>
      <details className="group mt-1">
        <summary className="flex cursor-pointer list-none items-center gap-1 text-[length:var(--type-meta)] [&::-webkit-details-marker]:hidden" style={{ color: 'var(--text-muted)' }}>
          <ChevronRight size={12} className="shrink-0 transition-transform group-open:rotate-90" aria-hidden="true" />
          <span className="truncate font-mono">{item.assetKey}</span>
        </summary>
        <div className="mt-1.5 space-y-1 pl-4 text-[length:var(--type-meta)]" style={{ color: 'var(--text-secondary)' }}>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span>{ASSET_USAGE_KIND_LABELS[item.usageKind] ?? item.usageKind}</span>
            <span className="font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
              v{item.assetVersion} · {item.assetFingerprint}
            </span>
          </div>
          {Object.keys(item.metadata).length > 0 && (
            <div className="break-words font-mono" style={{ color: 'var(--text-muted)' }}>{formatDebugValue(item.metadata)}</div>
          )}
        </div>
      </details>
    </div>
  )
}

function AssetEvidenceDetail({ evidence, fallback, onAsset }: { evidence: AgentAssetUsageEvidence[]; fallback: ReactNode; onAsset?: (key: string) => void }) {
  if (evidence.length === 0) return <>{fallback}</>
  const groups = new Map<string, AgentAssetUsageEvidence[]>()
  for (const item of evidence) {
    const group = usageGroup(item)
    groups.set(group, [...(groups.get(group) ?? []), item])
  }
  // 将高价值资产（提示词/路由/记忆/权限）排在最前，大批量工具定义放到末尾并在超过 10 项时默认折叠。
  const orderedGroups = [...groups.entries()].sort(([a], [b]) => {
    const ia = ASSET_GROUP_ORDER.indexOf(a)
    const ib = ASSET_GROUP_ORDER.indexOf(b)
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib)
  })
  return (
    <div className="space-y-4" data-testid="asset-evidence-detail">
      {orderedGroups.map(([group, items]) => {
        const collapseByDefault = group === '工具定义' && items.length > 10
        if (collapseByDefault) {
          return (
            <Disclosure
              key={group}
              variant="card"
              summary={group}
              summaryRight={
                <span className="tabular-nums text-[length:var(--type-meta)]" style={{ color: 'var(--text-muted)' }}>
                  {items.length} 项
                </span>
              }
            >
              <div className="divide-y divide-[var(--border-subtle)] border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                {items.map((item) => (
                  <AssetEvidenceRow key={item.id} item={item} onAsset={onAsset} />
                ))}
              </div>
            </Disclosure>
          )
        }
        return (
          <section key={group}>
            <div className="pb-1.5 text-[length:var(--type-meta)] font-medium" style={{ color: 'var(--text-muted)' }}>{group} · {items.length}</div>
            <div className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border px-3.5" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)' }}>
              {items.map((item) => (
                <AssetEvidenceRow key={item.id} item={item} onAsset={onAsset} />
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}

function normalizeStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function normalizeSkillActivations(value: unknown): SkillActivationTrace[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') return []
    const candidate = item as Partial<SkillActivationTrace>
    if (typeof candidate.name !== 'string'
      || typeof candidate.toolName !== 'string'
      || (candidate.source !== 'builtin' && candidate.source !== 'user')
      || typeof candidate.version !== 'string'
      || typeof candidate.fingerprint !== 'string'
      || typeof candidate.activatedAt !== 'number') return []
    return [{
      name: candidate.name,
      toolName: candidate.toolName,
      source: candidate.source,
      version: candidate.version,
      fingerprint: candidate.fingerprint,
      ...(typeof candidate.reason === 'string' ? { reason: candidate.reason } : {}),
      activatedAt: candidate.activatedAt,
    } satisfies SkillActivationTrace]
  })
}

function normalizePromptAssets(value: unknown): PromptAssetTrace[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') return []
    const candidate = item as Partial<PromptAssetTrace>
    if (typeof candidate.key !== 'string'
      || typeof candidate.source !== 'string'
      || typeof candidate.version !== 'string'
      || typeof candidate.locale !== 'string'
      || typeof candidate.purpose !== 'string'
      || typeof candidate.role !== 'string'
      || (candidate.mode !== 'static' && candidate.mode !== 'dynamic')
      || !Array.isArray(candidate.slots)) return []
    return [{
      ...candidate,
      key: candidate.key,
      source: candidate.source,
      version: candidate.version,
      locale: candidate.locale,
      purpose: candidate.purpose,
      role: candidate.role,
      mode: candidate.mode,
      slots: candidate.slots,
      fingerprint: typeof candidate.fingerprint === 'string' ? candidate.fingerprint : 'legacy',
      fingerprintKind: candidate.fingerprintKind === 'content' || candidate.fingerprintKind === 'structure'
        ? candidate.fingerprintKind
        : 'structure',
    } satisfies PromptAssetTrace]
  })
}

function PromptAssetsDetail({ assets, unknownKeys, promptlessReason, skillActivations }: { assets: PromptAssetTrace[]; unknownKeys: string[]; promptlessReason: string; skillActivations: SkillActivationTrace[] }) {
  if (assets.length === 0 && unknownKeys.length === 0 && !promptlessReason && skillActivations.length === 0) {
    return <DetailEmpty text="本次调用没有声明 Prompt 资产；可查看消息确认实发正文。" />
  }
  return (
    <div className="space-y-2.5">
      {promptlessReason && (
        <section className="rounded-lg border p-3" style={{ borderColor: 'var(--border-color)', background: 'var(--bg-primary)' }}>
          <div className="text-[length:var(--type-caption)] font-semibold" style={{ color: 'var(--text-secondary)' }}>本次调用显式声明为无固定 Prompt 资产</div>
          <div className="mt-1 text-[length:var(--type-meta)]" style={{ color: 'var(--text-muted)' }}>{promptlessReason}</div>
        </section>
      )}
      {unknownKeys.length > 0 && (
        <section className="rounded-lg border p-3" style={{ borderColor: 'var(--warning)', background: 'var(--bg-primary)' }}>
          <div className="text-[length:var(--type-caption)] font-semibold" style={{ color: 'var(--warning)' }}>注册表缺失 key</div>
          <div className="mt-1 break-words tabular-nums text-[length:var(--type-meta)]" style={{ color: 'var(--text-secondary)' }}>{unknownKeys.join(', ')}</div>
        </section>
      )}
      {skillActivations.length > 0 && <SkillActivationsDetail items={skillActivations} />}
      {assets.map((asset) => (
        <article key={asset.key} className="rounded-lg border p-3" style={{ borderColor: 'var(--border-color)', background: 'var(--bg-primary)' }}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="tabular-nums text-[length:var(--type-caption)] font-semibold" style={{ color: 'var(--text-primary)' }}>{asset.key}</div>
              <div className="mt-1 text-[length:var(--type-caption)]" style={{ color: 'var(--text-secondary)' }}>{asset.purpose}</div>
            </div>
            <span className="rounded px-2 py-0.5 tabular-nums text-[length:var(--type-meta)]" style={{ color: 'var(--accent-fg)', background: 'var(--accent-subtle)' }}>
              {asset.version} · {asset.locale} · {asset.mode}
            </span>
          </div>
          <dl className="mt-3 grid gap-1.5 text-[length:var(--type-meta)] sm:grid-cols-[64px_minmax(0,1fr)]">
            <dt style={{ color: 'var(--text-muted)' }}>来源</dt>
            <dd className="break-all font-mono" style={{ color: 'var(--text-secondary)' }}>{asset.source}</dd>
            <dt style={{ color: 'var(--text-muted)' }}>角色</dt>
            <dd className="tabular-nums" style={{ color: 'var(--text-secondary)' }}>{asset.role}</dd>
            <dt style={{ color: 'var(--text-muted)' }}>指纹</dt>
            <dd className="font-mono" style={{ color: 'var(--text-secondary)' }}>{asset.fingerprint} · {asset.fingerprintKind}</dd>
            {asset.slots.length > 0 && (
              <>
                <dt style={{ color: 'var(--text-muted)' }}>动态插槽</dt>
                <dd className="break-words" style={{ color: 'var(--text-secondary)' }}>
                  {asset.slots.map((slot) => slot.name).join('、')}
                </dd>
              </>
            )}
          </dl>
        </article>
      ))}
    </div>
  )
}

function SkillActivationsDetail({ items }: { items: SkillActivationTrace[] }) {
  return (
    <section className="rounded-[var(--radius-md)] border p-3" style={{ borderColor: 'var(--accent)', background: 'var(--bg-primary)' }}>
      <div className="text-[length:var(--type-caption)] font-semibold" style={{ color: 'var(--accent-fg)' }}>本次请求激活的 Skill</div>
      <div className="mt-2 space-y-2">
        {items.map((item, index) => (
          <article key={`${item.name}-${item.activatedAt}-${index}`} className="rounded-[var(--radius-sm)] border p-2" style={{ borderColor: 'var(--border-subtle)' }}>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="tabular-nums text-[length:var(--type-caption)] font-semibold" style={{ color: 'var(--text-primary)' }}>{item.name}</span>
              <span className="text-[length:var(--type-meta)]" style={{ color: 'var(--text-muted)' }}>{item.source === 'builtin' ? '内置' : '用户'} · v{item.version}</span>
            </div>
            <dl className="mt-1 grid gap-1 text-[length:var(--type-meta)] sm:grid-cols-[56px_minmax(0,1fr)]">
              <dt style={{ color: 'var(--text-muted)' }}>激活工具</dt>
              <dd className="break-all font-mono" style={{ color: 'var(--text-secondary)' }}>{item.toolName}</dd>
              <dt style={{ color: 'var(--text-muted)' }}>指纹</dt>
              <dd className="font-mono" style={{ color: 'var(--text-secondary)' }}>{item.fingerprint}</dd>
              {item.reason && <><dt style={{ color: 'var(--text-muted)' }}>激活原因</dt><dd className="break-words" style={{ color: 'var(--text-secondary)' }}>{item.reason}</dd></>}
            </dl>
          </article>
        ))}
      </div>
    </section>
  )
}

function DetailMessages({
  messages,
  payloadSource,
  onOpenSession,
}: {
  messages: ReturnType<typeof normalizeDebugMessages>
  payloadSource?: 'memory' | 'persisted'
  onOpenSession?: () => void
}) {
  if (messages.length === 0) return <DetailEmpty text="本次调用没有请求消息。" />
  const hasPlaceholder = messages.some((m) => isUnpersistedMessageContent(m.content))
  return (
    <div className="space-y-2.5">
      {hasPlaceholder && payloadSource !== 'memory' && onOpenSession && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border px-3 py-2 text-[length:var(--type-meta)]" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)', color: 'var(--text-muted)' }}>
          <span>历史记录未单独存聊天正文，可直接读取现有持久化会话表查看原对话。</span>
          <ActionButton variant="plain" size="sm" onClick={onOpenSession}>查看会话记录 →</ActionButton>
        </div>
      )}
      {messages.map((message, index) => {
        const unpersisted = isUnpersistedMessageContent(message.content)
        return (
          <article key={`${message.id ?? index}-${index}`} className="rounded-[var(--radius-lg)] border" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)' }}>
            <div className="flex justify-between border-b px-3 py-1.5" style={{ borderColor: 'var(--border-subtle)' }}>
              <span className="text-[length:var(--type-meta)] font-semibold" style={{ color: llmMessageRoleColor(message.role) }}>{llmMessageRoleLabel(message.role)}</span>
              <span className="tabular-nums text-[length:var(--type-meta)]" style={{ color: 'var(--text-muted)' }}>
                {unpersisted
                  ? messageScope({ content: message.content, contentLength: message.contentLength })
                  : `${message.content.length} 字符`}
              </span>
            </div>
            <pre className="whitespace-pre-wrap break-words p-3 text-[length:var(--type-body)] leading-[var(--line-height-body)]" style={{ fontFamily: 'var(--font-ui)', color: unpersisted ? 'var(--text-muted)' : 'var(--text-secondary)' }}>
              {unpersisted ? '（历史正文未持久化）' : (message.content || '（空）')}
            </pre>
          </article>
        )
      })}
    </div>
  )
}

function SessionHistoryDetail({
  sessionId,
  state,
  onRetry,
}: {
  sessionId: string
  state: { loading: boolean; error: string; session: ChatSession | null } | null
  onRetry: () => void
}) {
  if (!state || state.loading) return <DetailEmpty text={`正在从会话表读取 ${sessionId}…`} />
  if (state.error) {
    return (
      <InlineNotice tone="danger" action={<ActionButton size="sm" onClick={onRetry}>重试读取会话</ActionButton>}>
        {state.error}
      </InlineNotice>
    )
  }
  if (!state.session) {
    return <DetailEmpty text={`会话 ${sessionId} 已删除、属于未落盘子任务或暂无持久化记录。`} />
  }
  const { session } = state
  return (
    <div className="space-y-2" data-testid="llm-call-session-history">
      <div className="rounded-[var(--radius-md)] border px-3 py-2 text-[length:var(--type-meta)]" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)', color: 'var(--text-muted)' }}>
        直接读取现有持久化会话「{session.id}」（共 {session.messages.length} 条消息，不额外写盘；不含当次动态 System Prompt 及压缩裁剪差异）。
      </div>
      {session.messages.length === 0 ? (
        <DetailEmpty text="该会话当前没有持久化消息。" />
      ) : (
        <div className="space-y-2.5">
          {session.messages.map((msg, index) => (
            <article key={`${msg.id}-${index}`} className="rounded-[var(--radius-lg)] border" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)' }}>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5" style={{ borderColor: 'var(--border-subtle)' }}>
                <span className="text-[length:var(--type-meta)] font-semibold" style={{ color: llmMessageRoleColor(msg.role) }}>{llmMessageRoleLabel(msg.role)}</span>
                <span className="tabular-nums text-[length:var(--type-meta)]" style={{ color: 'var(--text-muted)' }}>
                  {msg.timestamp ? formatLLMTime(msg.timestamp) : ''} · {msg.content.length} 字符
                </span>
              </div>
              <div className="p-3">
                {msg.content && (
                  <pre className="whitespace-pre-wrap break-words text-[length:var(--type-body)] leading-[var(--line-height-body)]" style={{ fontFamily: 'var(--font-ui)', color: 'var(--text-secondary)' }}>
                    {msg.content}
                  </pre>
                )}
                {msg.toolCalls && msg.toolCalls.length > 0 && (
                  <SessionToolCallsList toolCalls={msg.toolCalls} />
                )}
                {!msg.content && (!msg.toolCalls || msg.toolCalls.length === 0) && (
                  <span className="text-[12.5px]" style={{ color: 'var(--text-muted)' }}>（空）</span>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}

function summarizeToolArgs(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed || trimmed === '{}') return ''
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const pairs = Object.entries(parsed)
        .slice(0, 3)
        .map(([k, v]) => {
          const val = typeof v === 'string' ? v : JSON.stringify(v)
          const clipped = val && val.length > 60 ? `${val.slice(0, 60)}…` : val
          return `${k}: ${clipped}`
        })
      return pairs.join(' · ')
    }
  } catch {
    // 非标准 JSON 时回退原始截断文本
  }
  return trimmed.length > 100 ? `${trimmed.slice(0, 100)}…` : trimmed
}

function formatPrettyToolArgs(raw: string): string {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2)
  } catch {
    return raw
  }
}

function SessionToolCallsList({ toolCalls }: { toolCalls: ToolCall[] }) {
  return (
    <div className="mt-1.5 space-y-1.5">
      {toolCalls.map((call, idx) => {
        const preview = summarizeToolArgs(call.arguments)
        return (
          <details
            key={`${call.id || call.name}-${idx}`}
            className="rounded-[var(--radius-md)] border px-2.5 py-1.5"
            style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }}
          >
            <summary className="flex cursor-pointer items-center gap-2 text-[12.5px]">
              <span className="tabular-nums font-medium" style={{ color: 'var(--accent-fg)' }}>
                {call.name}
              </span>
              {preview && (
                <span className="min-w-0 flex-1 truncate tabular-nums text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                  {preview}
                </span>
              )}
            </summary>
            {call.arguments && call.arguments.trim() !== '{}' && (
              <pre className="mt-2 max-h-48 overflow-auto rounded border p-2 font-mono text-[11.5px]" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)', color: 'var(--text-secondary)' }}>
                {formatPrettyToolArgs(call.arguments)}
              </pre>
            )}
          </details>
        )
      })}
    </div>
  )
}

const ASSET_DUPLICATION_EXTRA_KEYS = new Set([
  'promptAssets',
  'unknownPromptAssetKeys',
  'promptlessReason',
  'skillActivations',
  'assetKeys',
])

const EXTRA_PARAM_LABELS: ReadonlyArray<[string, string]> = [
  ['firstTokenMs', '首字耗时'],
  ['temperature', '温度'],
  ['topP', '核采样'],
  ['maxTokens', '最大输出'],
  ['thinking', '深度思考'],
  ['enablePromptCache', '提示词缓存'],
  ['baseUrl', '接口地址'],
  ['agentAttempt', 'Agent 重试次数'],
  ['providerAttempt', 'Provider 重试次数'],
]

function formatExtraParamValue(key: string, value: unknown): string {
  if (isUnpersistedMessageContent(value)) return '（已脱敏）'
  if (key === 'firstTokenMs' && typeof value === 'number') return formatLLMDuration(value)
  if (key === 'enablePromptCache') return value ? '开启' : '关闭'
  if (key === 'thinking' && value && typeof value === 'object' && !Array.isArray(value)) {
    const t = (value as { type?: unknown }).type
    if (t === 'disabled') return '关闭'
    if (t === 'enabled') return '开启'
  }
  if (typeof value === 'boolean') return value ? '是' : '否'
  if (typeof value === 'number') return String(value)
  if (typeof value === 'string') return value || '（空）'
  return formatDebugValue(value)
}

function RequestExtraDetail({ extra }: { extra: Record<string, unknown> }) {
  const knownRows = EXTRA_PARAM_LABELS
    .filter(([key]) => extra[key] !== undefined)
    .map(([key, label]) => [label, formatExtraParamValue(key, extra[key])] as const)

  const knownKeys = new Set(EXTRA_PARAM_LABELS.map(([k]) => k))
  const otherEntries = Object.fromEntries(
    Object.entries(extra).filter(([key]) => !ASSET_DUPLICATION_EXTRA_KEYS.has(key) && !knownKeys.has(key)),
  )
  const hasOther = Object.keys(otherEntries).length > 0

  if (knownRows.length === 0 && !hasOther) {
    return <DetailEmpty text="本次调用无额外请求参数。" />
  }

  return (
    <div className="space-y-3">
      {knownRows.length > 0 && (
        <div
          className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border px-3.5 py-1"
          style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)' }}
        >
          {knownRows.map(([label, val]) => (
            <div key={label} className="flex items-center justify-between gap-4 py-2 text-[length:var(--type-caption)]">
              <span style={{ color: 'var(--text-muted)' }}>{label}</span>
              <span className="break-all tabular-nums font-medium" style={{ color: 'var(--text-primary)' }}>{val}</span>
            </div>
          ))}
        </div>
      )}
      {hasOther && (
        <Disclosure summary="其他参数" className="pt-1">
          <CodeBlock value={otherEntries} />
        </Disclosure>
      )}
    </div>
  )
}

function RequestToolsDetail({ tools }: { tools: unknown }) {
  const [query, setQuery] = useState('')
  const list = Array.isArray(tools)
    ? tools.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    : []
  if (list.length === 0) return <CodeBlock value={tools} />

  const normalizedQuery = query.trim().toLowerCase()
  const filtered = normalizedQuery
    ? list.filter((tool) => {
        const fn = tool.function && typeof tool.function === 'object' ? (tool.function as Record<string, unknown>) : tool
        const name = typeof fn.name === 'string' ? fn.name.toLowerCase() : ''
        const desc = typeof fn.description === 'string' ? fn.description.toLowerCase() : ''
        return name.includes(normalizedQuery) || desc.includes(normalizedQuery)
      })
    : list

  return (
    <div className="space-y-3">
      {list.length > 8 && (
        <div
          className="flex items-center gap-2 rounded-[var(--radius-md)] border px-2.5 py-1.5"
          style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)' }}
        >
          <Search size={12} className="shrink-0" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
          <TextField
            value={query}
            onChange={(e: { target: { value: string } }) => setQuery(e.target.value)}
            placeholder="筛选工具名称或说明…"
            aria-label="筛选工具名称或说明"
            className="w-full"
          />
          {normalizedQuery && (
            <span className="shrink-0 text-[length:var(--type-meta)] tabular-nums" style={{ color: 'var(--text-muted)' }}>
              {filtered.length}/{list.length}
            </span>
          )}
        </div>
      )}

      {filtered.length === 0 ? (
        <DetailEmpty text="没有匹配的工具定义。" />
      ) : (
        <div
          className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border px-3.5"
          style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)' }}
        >
          {filtered.map((tool, index) => {
            const fn = tool.function && typeof tool.function === 'object' ? (tool.function as Record<string, unknown>) : tool
            const name = typeof fn.name === 'string' ? fn.name : `tool_${index + 1}`
            const desc = typeof fn.description === 'string' ? fn.description.trim() : ''
            const params = fn.parameters ?? fn.input_schema
            const meta = tool.metadata && typeof tool.metadata === 'object' ? (tool.metadata as Record<string, unknown>) : null
            return (
              <details key={`${name}-${index}`} className="group py-2.5">
                <summary className="flex cursor-pointer list-none items-start gap-2 [&::-webkit-details-marker]:hidden">
                  <ChevronRight
                    size={12}
                    className="mt-1 shrink-0 transition-transform group-open:rotate-90"
                    style={{ color: 'var(--text-muted)' }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="truncate font-mono text-[length:var(--type-caption)] font-medium" style={{ color: 'var(--text-primary)' }}>
                        {name}
                      </span>
                      <div className="flex shrink-0 items-center gap-1">
                        {meta?.isReadOnly === true && <Badge tone="neutral">只读</Badge>}
                        {meta?.isDestructive === true && <Badge tone="danger">破坏性</Badge>}
                      </div>
                    </div>
                    {desc && (
                      <p className="mt-0.5 line-clamp-2 text-[length:var(--type-meta)] leading-4" style={{ color: 'var(--text-muted)' }}>
                        {desc}
                      </p>
                    )}
                  </div>
                </summary>
                <div className="mt-2 pl-5">
                  <CodeBlock value={params ?? tool} />
                </div>
              </details>
            )
          })}
        </div>
      )}

      <Disclosure summary="查看原始工具定义 JSON" className="pt-1">
        <CodeBlock value={tools} />
      </Disclosure>
    </div>
  )
}

function CodeBlock({ value }: { value: unknown }) {
  return (
    <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded-[var(--radius-md)] border p-3 font-mono text-[length:var(--type-caption)] leading-relaxed" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)', color: 'var(--text-secondary)' }}>
      {formatDebugValue(value) || '（空）'}
    </pre>
  )
}

function ToolCallsSummaryBlock({ value }: { value: unknown }) {
  const calls = Array.isArray(value)
    ? value.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    : []
  if (!calls.length) return <ResponseBlock label="工具调用" technical value={formatDebugValue(value) || '[]'} />
  return (
    <section className="border-b pb-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
      <div className="mb-1 text-[12px] font-medium" style={{ color: 'var(--text-muted)' }}>
        本步调用工具 · {calls.length}
      </div>
      <div className="divide-y divide-[var(--border-subtle)]">
        {calls.map((call, index) => {
          const name = typeof call.name === 'string' ? call.name : 'unknown'
          const keys = Array.isArray(call.argumentKeys) ? call.argumentKeys.filter((k): k is string => typeof k === 'string') : []
          const length = typeof call.argumentsLength === 'number' ? call.argumentsLength : undefined
          const hasLiveArgs = call.arguments !== undefined
          return (
            <div key={`${typeof call.id === 'string' ? call.id : index}`} className="py-2 text-[12.5px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 tabular-nums font-medium" style={{ color: 'var(--accent-fg)' }}>
                  <Wrench size={12} aria-hidden="true" />
                  <span>{name}</span>
                </span>
                <span className="tabular-nums text-[12px]" style={{ color: 'var(--text-muted)' }}>
                  {keys.length > 0 ? `参数：${keys.join(', ')}` : call.argumentsPresent ? '已传参数' : '无参数'}
                  {length !== undefined ? ` · ${length} 字符` : ''}
                </span>
              </div>
              {hasLiveArgs && (
                <details className="mt-1.5">
                  <summary className="cursor-pointer text-[12px]" style={{ color: 'var(--text-secondary)' }}>查看完整入参</summary>
                  <pre className="mt-1.5 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-[var(--radius-md)] border p-2.5 font-mono text-[12px]" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)', color: 'var(--text-secondary)' }}>
                    {formatDebugValue(call.arguments)}
                  </pre>
                </details>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}

function ResponseBlock({
  label,
  value,
  danger,
  primary = false,
  technical = false,
}: {
  label: string
  value: string
  danger?: boolean
  primary?: boolean
  technical?: boolean
}) {
  return (
    <section>
      <div className="mb-1 text-[length:var(--type-meta)] font-semibold" style={{ color: danger ? 'var(--danger)' : 'var(--text-muted)' }}>{label}</div>
      <pre
        className={`whitespace-pre-wrap break-words rounded-[var(--radius-md)] border p-3 ${technical ? 'font-mono text-[length:var(--type-caption)] leading-[var(--line-height-caption)]' : 'text-[length:var(--type-body)] leading-[var(--line-height-body)]'}`}
        style={{
          fontFamily: technical ? 'var(--font-mono)' : 'var(--font-ui)',
          borderColor: 'var(--border-subtle)',
          background: 'var(--bg-primary)',
          color: danger ? 'var(--danger)' : primary ? 'var(--text-primary)' : 'var(--text-secondary)',
        }}
      >
        {value}
      </pre>
    </section>
  )
}

function DetailEmpty({ text }: { text: string }) {
  return <p className="px-4 py-8 text-center text-[length:var(--type-body)]" style={{ color: 'var(--text-muted)' }}>{text}</p>
}
