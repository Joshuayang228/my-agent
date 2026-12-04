import { buildImageDraftPrompt, buildWorldAssetImageDraftPrompt } from './shared/request-draft-prompts'
import { useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo } from 'react'
import { flushSync } from 'react-dom'
import type {
  ChatMessage,
  AgentStreamEvent,
  ImageAttachment,
  MemoryCitation,
  BackgroundTaskInfo,
  SkillInfo,
  LLMCallSummary,
} from './shared/types'
import type { DiagnosticHistoryRecord } from './shared/debug-history'
import type { DebugTraceSpan } from './shared/debug-traces'
import {
  buildSlashCommands,
  parseSlashPopupQuery,
  parseSubmittedSlashCommand,
  type SlashCommandItem,
} from './shared/slash-commands'
import {
  resolveChatModelMenuGroups,
  promoteChatModelInRoutes,
  type ChatModelMenuGroups,
} from './shared/model-routing'
import {
  getActiveAppShortcut,
  matchesShortcutEvent,
  parseCustomShortcuts,
  setActiveAppShortcuts,
} from './shared/shortcuts'
import { ChatModelSwitcherMenu } from './components/chat/ChatModelSwitcherMenu'
import { MarkdownRenderer } from './components/MarkdownRenderer'
import { SettingsPanel } from './components/SettingsPanel'
import type { ThemeTransitionOrigin } from './components/settings/AppearanceSettingsContent'
import { DevPanel } from './components/DevPanel'
import { PlaygroundPage } from './components/PlaygroundPage'
import { MemoryPanel } from './components/MemoryPanel'
import { CompanionSceneBackdrop } from './components/CompanionSceneBackdrop'
import { ToastProvider, useToast } from './components/Toast'
import { InAppConfirmHost } from './components/InAppConfirmHost'
import { SkillsPanel } from './components/SkillsPanel'
import { SchedulerPanel } from './components/SchedulerPanel'
import { ChatRightDock } from './components/chat/right-dock/ChatRightDock'
import MentionPopup from './components/MentionPopup'
import { SlashCommandPopup } from './components/chat/SlashCommandPopup'
import { ConversationDebugAside } from './components/chat/ConversationDebugAside'
import { PermissionConfirmCard } from './components/chat/PermissionConfirmCard'
import { ChatWelcome } from './components/chat/ChatWelcome'
import { ChatComposer } from './components/chat/ChatComposer'
import { ChatAnnotationChip } from './components/chat/ChatAnnotationChip'
import { formatAnnotationQueueForChat } from './components/chat/right-dock/preview/annotation-format'
import {
  clearWorkspaceAnnotations,
  subscribeInsertAnnotationRef,
  useWorkspaceAnnotations,
} from './components/chat/right-dock/preview/annotation-store'
import { ChatAttachmentTray } from './components/chat/ChatAttachments'
import { ChatApprovalControl, type ChatApprovalMode } from './components/chat/ChatApprovalControl'
import { ChatMessageFrame } from './components/chat/ChatMessageFrame'
import { ActionButton } from './components/foundation/ActionButton'
import { IconButton } from './components/foundation/IconButton'
import { ModalShell } from './components/foundation/ModalShell'
import { FloatingMenuItem, PopoverSurface } from './components/foundation/PopoverSurface'
import { SurfaceCard } from './components/foundation/SurfaceCard'
import { ImagePreviewImage } from './components/foundation/ImagePreviewImage'
import { TextField } from './components/foundation/TextField'
import { Tooltip } from './components/foundation/Tooltip'
import {
  ArrowUp, ListTree, Target, Volume2, Paperclip,
  Folder, FolderOpen, Ban, PanelRight,
  ChevronDown, ChevronRight, Sparkles,
  Copy, Check, X, Pencil, RefreshCw, GitBranch, Trash2,
  Search, PanelLeftOpen, File,
} from 'lucide-react'
import { buildColdStartCopy } from './shared/companion-presence'
import { formatCompanionErrorBubble } from './shared/companion-error-voice'
import {
  ReasoningCallback,
  ToolCallbackList,
  FileArtifactCards,
  ContentCallbackCue,
  contentPhase,
  applyReasoningEvent,
  applyContentEvent,
  applyToolEvent,
  appendToolResultMessage,
  resetReasoning,
  completeReasoning,
  findLiveToolHostId,
  resolveToolsForAssistant,
  extractWrittenFileArtifacts,
  resolveWorkspaceFilePath,
  groupVisibleMessages,
  buildProcessSummaryText,
  type ReasoningCallbackState,
  type ToolCallbackItem,
} from './components/chat/callbacks'
import {
  PrimarySidebar,
  NavigationRail,
  loadRailWorldShortcuts,
  saveRailWorldShortcuts,
  type RailShortcutId,
  WorldHub,
  isWorldView,
  worldTabFromView,
  formatSessionPreview,
  type ShellView,
  type WorldTab,
} from './components/shell'
import { ResizeHandle } from './components/shell/ResizeHandle'
import { ChatScrollToBottomButton, ChatTurnRail, formatTurnPreview } from './components/chat/ChatScrollNavigator'
import { LAYOUT_BOUNDS, LAYOUT_KEYS, usePersistedNumber } from './shared/panel-layout'
import { LAYOUT_CLASSES, layoutProfileStyle } from './shared/content-layout'
import { DESIGN_THEME_REGISTRY, normalizeThemeId } from './shared/design-asset-registry'

let messageIdCounter = 0
function genId() {
  return `msg-${Date.now()}-${++messageIdCounter}`
}

interface SessionSummary {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  messageCount: number
  roleId?: string
  sessionKind?: 'main' | 'summon'
}

interface UsageInfo {
  promptTokens: number
  completionTokens: number
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
}

function groupSessionsByDate(sessions: SessionSummary[]) {
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const yesterday = today - 86400000

  const groups: { label: string; items: SessionSummary[] }[] = [
    { label: '今天', items: [] },
    { label: '昨天', items: [] },
    { label: '更早', items: [] },
  ]

  for (const s of sessions) {
    if (s.updatedAt >= today) groups[0].items.push(s)
    else if (s.updatedAt >= yesterday) groups[1].items.push(s)
    else groups[2].items.push(s)
  }

  return groups.filter((g) => g.items.length > 0)
}

function App() {
  const [sessions, setSessions] = useState<SessionSummary[]>([])
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [sidebarReopenReady, setSidebarReopenReady] = useState(false)
  const sidebarShellRef = useRef<HTMLDivElement>(null)
  const sidebarReopenRef = useRef<HTMLButtonElement>(null)

  /*
   * 背景：正式 Chat 侧栏收起和展开共用同一条工具栏，两个入口同时可见会发生重叠。
   * 设计意图：先完成退场计时，再显示浮动入口；反向展开立即清理等待状态，放弃同时保留两套入口的直觉做法。
   * 关键约束：计时必须与 --motion-normal 的 220ms 对齐，并在 effect 清理时取消旧计时器，否则快速反向操作会让旧按钮重新出现。
   */
  useLayoutEffect(() => {
    setSidebarReopenReady(false)
    if (sidebarOpen) return
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const timer = window.setTimeout(() => {
      setSidebarReopenReady(true)
      requestAnimationFrame(() => sidebarReopenRef.current?.focus())
    }, reducedMotion ? 0 : 220)
    return () => window.clearTimeout(timer)
  }, [sidebarOpen])

  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [queuedMessages, setQueuedMessages] = useState<Array<{ id: string; text: string }>>([])
  const [goalMode, setGoalMode] = useState(false)
  const [slashDismissed, setSlashDismissed] = useState(false)
  const [installedSkills, setInstalledSkills] = useState<SkillInfo[]>([])
  const manualAbortRef = useRef(false)
  const [pendingImages, setPendingImages] = useState<ImageAttachment[]>([])
  const pendingAnnotations = useWorkspaceAnnotations()

  useEffect(() => subscribeInsertAnnotationRef((refToken) => {
    setActiveView('chat')
    setInput((prev) => {
      const sep = prev.length > 0 && !/\s$/.test(prev) ? ' ' : ''
      return `${prev}${sep}${refToken} `
    })
    requestAnimationFrame(() => {
      const el = inputRef.current
      if (!el) return
      el.focus()
      const end = el.value.length
      el.setSelectionRange(end, end)
    })
  }), [])
  const [isStreaming, setIsStreaming] = useState(false)
  const [activeTools, setActiveTools] = useState<ToolCallbackItem[]>([])
  const [activeView, setActiveView] = useState<ShellView>('chat')
  const settingsSaveBeforeLeave = useRef<(() => Promise<boolean>) | null>(null)
  const settingsNavigationPending = useRef(false)
  const seenTaskNotifications = useRef(new Set<string>())
  const [settingsEntry, setSettingsEntry] = useState<'default' | 'role-shelf' | 'model'>('default')
  const [debugInitialPage, setDebugInitialPage] = useState<'overview' | 'runs'>('overview')
  const [debugInitialCallId, setDebugInitialCallId] = useState<string | undefined>(undefined)
  const [chatDebugOpen, setChatDebugOpen] = useState(false)
  const [chatDebugCalls, setChatDebugCalls] = useState<LLMCallSummary[]>([])
  const [chatDebugHistory, setChatDebugHistory] = useState<DiagnosticHistoryRecord[]>([])
  const [chatDebugLiveSpans, setChatDebugLiveSpans] = useState<DebugTraceSpan[]>([])
  const [chatDebugLoading, setChatDebugLoading] = useState(false)
  const settingsReturnView = useRef<ShellView>('chat')
  const [worldTab, setWorldTab] = useState<WorldTab>('moments')
  const [unreadMomentsCount, setUnreadMomentsCount] = useState(0)
  const activeViewRef = useRef(activeView)
  activeViewRef.current = activeView
  const worldTabRef = useRef(worldTab)
  const themeTransitionSeqRef = useRef(0)
  worldTabRef.current = worldTab
  const [theme, setTheme] = useState<string>(() => {
    return normalizeThemeId(localStorage.getItem('theme'))
  })
  const [currentModel, setCurrentModel] = useState('')
  // 浏览器预览没有 preload 桥接，只能查看隔离的 Playground / Debug 壳；真实伙伴、设置和写入能力仍必须走 Electron。
  // 入口在浏览器中默认可见，避免把“没有桌面连接”和“没有开发入口”混成同一个故障；Electron 仍以持久化开发者设置为准。
  const [developerMode, setDeveloperMode] = useState(() => import.meta.env.MODE === 'ui-e2e' || !window.electronAPI)
  const [approvalMode, setApprovalMode] = useState<ChatApprovalMode>('confirm-all')

  const [modeChangeNotice, setModeChangeNotice] = useState<string | null>(null)
  const [currentProject, setCurrentProject] = useState<{ path: string; name: string } | null>(null)
  const [recentProjects, setRecentProjects] = useState<{ path: string; name: string }[]>([])
  const [projectMenuOpen, setProjectMenuOpen] = useState(false)
  const [workspaceDirtyCount, setWorkspaceDirtyCount] = useState(0)
  const [workspaceOpenRequest, setWorkspaceOpenRequest] = useState<{ path: string; seq: number } | null>(null)
  const workspaceOpenSeqRef = useRef(0)
  const autoOpenedArtifactsRef = useRef<Set<string>>(new Set())
  const openFileInWorkspace = useCallback((rawPath: string) => {
    const resolved = resolveWorkspaceFilePath(rawPath, currentProject?.path ?? null) ?? rawPath
    if (!resolved) return
    setActiveView('chat')
    setChatDebugOpen(false)
    setShowFileBrowser(true)
    setRightDockCollapsed(false)
    const seq = ++workspaceOpenSeqRef.current
    setWorkspaceOpenRequest({ path: resolved, seq })
  }, [currentProject?.path])

  useEffect(() => {
    if (!isStreaming) return
    let lastUserIdx = -1
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'user') {
        lastUserIdx = i
        break
      }
    }
    const liveHostId = findLiveToolHostId(messages, activeTools, isStreaming)
    const turnMessages = lastUserIdx >= 0 ? messages.slice(lastUserIdx + 1) : messages
    const resolvedFromTurn = turnMessages
      .filter((m) => m.role === 'assistant')
      .flatMap((m) => resolveToolsForAssistant(m, messages, { liveHostId, liveTools: activeTools }))
    const completedTools = [...resolvedFromTurn, ...activeTools].filter((t) => t.status === 'done')
    const written = extractWrittenFileArtifacts(completedTools, currentProject?.path ?? null)
      .filter((artifact) => artifact.kind !== 'image')
    const previewFirstKinds = new Set(['html', 'markdown', 'spreadsheet', 'document', 'pdf', 'presentation'])
    const ordered = [
      ...written.filter((artifact) => previewFirstKinds.has(artifact.kind)),
      ...written.filter((artifact) => !previewFirstKinds.has(artifact.kind)),
    ]
    for (const artifact of ordered) {
      // 单轮最多自动展开 2 个文件，避免批量改码时刷爆右侧工作区；其余仍保留在消息内可点击卡片中。
      if (autoOpenedArtifactsRef.current.size >= 2) break
      if (autoOpenedArtifactsRef.current.has(artifact.resolvedPath)) continue
      autoOpenedArtifactsRef.current.add(artifact.resolvedPath)
      openFileInWorkspace(artifact.resolvedPath)
    }
  }, [isStreaming, activeTools, messages, currentProject?.path, openFileInWorkspace])

  const slashCommands = useMemo(() => buildSlashCommands(installedSkills), [installedSkills])

  useEffect(() => {
    if (!developerMode) setChatDebugOpen(false)
  }, [developerMode])

  useEffect(() => {
    if (!chatDebugOpen || activeView !== 'chat' || !activeSessionId) {
      if (!activeSessionId) {
        setChatDebugCalls([])
        setChatDebugHistory([])
        setChatDebugLiveSpans([])
      }
      return
    }
    let cancelled = false
    const fetchDebugSession = (showLoader: boolean) => {
      if (showLoader) setChatDebugLoading(true)
      const debugApi = window.electronAPI?.debug
      void Promise.allSettled([
        debugApi?.llmLogsQuery({
          sessionId: activeSessionId,
          includeSubagents: true,
          limit: 100,
        }),
        debugApi?.historyQuery({
          kind: 'span',
          sessionId: activeSessionId,
          limit: 200,
        }),
        debugApi?.traces(),
      ]).then(([callsRes, historyRes, tracesRes]) => {
        if (cancelled) return
        const calls = callsRes.status === 'fulfilled' ? (callsRes.value?.records ?? []) : []
        const history = historyRes.status === 'fulfilled' ? (historyRes.value?.records ?? []) : []
        const allLiveSpans = tracesRes.status === 'fulfilled' ? (tracesRes.value?.spans ?? []) : []
        const sessionSpanIds = new Set<string>(calls.map((c) => c.id))
        for (const span of allLiveSpans) {
          if (span.attributes?.sessionId === activeSessionId) sessionSpanIds.add(span.id)
        }
        const liveForSession = allLiveSpans.filter((span) => (
          span.attributes?.sessionId === activeSessionId
          || (span.parentId && sessionSpanIds.has(span.parentId))
          || (span.links?.some((link) => sessionSpanIds.has(link)))
        ))
        setChatDebugCalls(calls)
        setChatDebugHistory(history)
        setChatDebugLiveSpans(liveForSession)
      }).finally(() => {
        if (!cancelled && showLoader) setChatDebugLoading(false)
      })
    }
    fetchDebugSession(true)
    // 主回复结束后异步后台任务（对话共鸣/画像）通常晚 1~3 秒收尾，存在 pending 调用时轻轮询刷新直至全部结束。
    const timer = window.setInterval(() => {
      if (cancelled) return
      fetchDebugSession(false)
    }, 1800)
    const stopTimer = window.setTimeout(() => {
      window.clearInterval(timer)
    }, 15_000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      window.clearTimeout(stopTimer)
    }
  }, [chatDebugOpen, activeView, activeSessionId, isStreaming, messages.length])

  useEffect(() => {
    if (activeView !== 'chat') return
    let cancelled = false
    void window.electronAPI?.skills?.list().then((list) => {
      if (!cancelled && Array.isArray(list)) setInstalledSkills(list)
    }).catch(() => { /* ignore in browser preview */ })
    return () => { cancelled = true }
  }, [activeView])
  const workspaceUnsavedGuardRef = useRef<((actionLabel: string, onProceed: () => void) => void) | null>(null)
  const runWithWorkspaceGuard = useCallback((actionLabel: string, onProceed: () => void) => {
    const guard = workspaceUnsavedGuardRef.current
    if (!guard || workspaceDirtyCount === 0) {
      onProceed()
      return
    }
    // 若右侧工作区正处于收起隐藏态，先展开确保未保存三态弹窗完整可见
    setShowFileBrowser(true)
    setRightDockCollapsed(false)
    guard(actionLabel, onProceed)
  }, [workspaceDirtyCount])
  const [modelMenuOpen, setModelMenuOpen] = useState(false)
  const [chatModelGroups, setChatModelGroups] = useState<ChatModelMenuGroups>({
    primaryModels: [],
    otherModels: [],
    activePrimary: null,
  })
  /** 确认请求串行队列（M12-C4）：并发 tool_confirm 不得互相覆盖 */
  const [confirmQueue, setConfirmQueue] = useState<Array<{
    requestId: string
    name: string
    args: Record<string, unknown>
  }>>([])
  const confirmDialog = confirmQueue[0] ?? null
  const [currentPersonaName, setCurrentPersonaName] = useState('路飞')
  const [companionBlurb, setCompanionBlurb] = useState('自由、直率、重视伙伴的冒险伙伴')
  const [companionStatusSummary, setCompanionStatusSummary] = useState<string | undefined>()
  const [companionStatusMetrics, setCompanionStatusMetrics] = useState<{ mood: number; energy: number; socialNeed: number; relationshipSignal: number | null; relationshipPhase: string | null } | undefined>()
  const [companionFirstContact, setCompanionFirstContact] = useState<{ openingLine: string; quote?: string } | undefined>()
  const [latestWelcomeMoment, setLatestWelcomeMoment] = useState<{
    id: string
    text: string
    publishedAt: number
    thumbSrc?: string | null
    imageCount?: number
  } | null>(null)
  const [railWorldShortcuts, setRailWorldShortcuts] = useState<RailShortcutId[]>(() => loadRailWorldShortcuts())
  const [showFirstContact, setShowFirstContact] = useState(false)
  const [activeRoleId, setActiveRoleId] = useState('luffy')

  useEffect(() => {
    setLatestWelcomeMoment(null)
    if (activeView !== 'chat' || messages.length > 0) return
    const api = window.electronAPI?.companion
    if (!api?.getMoments) return
    let cancelled = false
    void api.getMoments().then(async (res) => {
      if (cancelled || !res || res.roleId !== activeRoleId) return
      const first = res.items.find((item) => item.roleId === activeRoleId && item.text.trim().length > 0)
      if (!first) {
        setLatestWelcomeMoment(null)
        return
      }
      const imageIds = first.imageIds ?? []
      let thumbSrc: string | null = null
      if (imageIds.length > 0 && api.readMomentImage) {
        try {
          const imgRes = await api.readMomentImage(first.id, imageIds[0])
          if (!cancelled && imgRes?.ok && imgRes.dataUrl) {
            thumbSrc = imgRes.dataUrl
          }
        } catch {
          // 缩略图读取失败时平滑降级为纯文本动态卡
        }
      }
      if (cancelled) return
      setLatestWelcomeMoment({
        id: first.id,
        text: first.text.trim(),
        publishedAt: first.publishedAt,
        thumbSrc,
        imageCount: imageIds.length,
      })
    }).catch(() => {
      // 首屏最新动态是轻增强，读取失败静默降级为不展示
    })
    return () => { cancelled = true }
  }, [activeRoleId, activeView, messages.length])
  const activeRoleIdRef = useRef(activeRoleId)
  activeRoleIdRef.current = activeRoleId
  const [companionAvatar, setCompanionAvatar] = useState<string | null>(null)
  const [companionBanner, setCompanionBanner] = useState<string | null>(null)
  const [roleAvatars, setRoleAvatars] = useState<Record<string, string>>({})
  const [roleBanners, setRoleBanners] = useState<Record<string, string>>({})
  const [protagonistList, setProtagonistList] = useState<Array<{ id: string; name: string }>>([])
  const [chatBackdropEnabled, setChatBackdropEnabled] = useState(true)
  const [chatBackdropOpacity, setChatBackdropOpacity] = useState(12)

  const refreshAvailableChatModels = useCallback(async () => {
    const api = window.electronAPI?.settings
    if (!api?.get) return
    try {
      const s = await api.get()
      const groups = resolveChatModelMenuGroups(s.modelConnections || '[]', s.modelRoutes || '[]')
      setChatModelGroups(groups)
      setCurrentModel(s.llmEffectiveModel || groups.activePrimary?.model || '')
    } catch {
      // 模型清单读取异常时保持当前模型展示
    }
  }, [])

  useEffect(() => {
    if ((activeView === 'world' && worldTab === 'moments') || activeView === 'moments') {
      setUnreadMomentsCount(0)
    }
    if (activeView === 'chat') {
      void refreshAvailableChatModels()
      void window.electronAPI?.settings?.get?.().then((s) => {
        if (s && typeof s.companionChatBackdropEnabled === 'string') {
          setChatBackdropEnabled(s.companionChatBackdropEnabled !== 'false')
        }
        if (s && typeof s.companionChatBackdropOpacity === 'string') {
          const parsed = Number(s.companionChatBackdropOpacity)
          if (Number.isFinite(parsed)) setChatBackdropOpacity(Math.min(35, Math.max(0, parsed)))
        }
      }).catch(() => {})
    }
  }, [activeView, worldTab, refreshAvailableChatModels])
  const [protagonistNames, setProtagonistNames] = useState<Record<string, string>>({ luffy: '路飞' })
  const [reasoning, setReasoning] = useState<ReasoningCallbackState>(() => resetReasoning())
  const [thinkingExpanded, setThinkingExpanded] = useState(false)
  const [usage, setUsage] = useState<UsageInfo | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  // showMemoryPanel / showSkillsPanel / DevPanel 已合并为 activeView
  const [eventLog, setEventLog] = useState<Array<{ time: number; type: string; detail: string }>>([])
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; sessionId: string } | null>(null)
  const [pinnedIds, setPinnedIds] = useState<string[]>([])
  /** 会话列表摘要（打开过的会话缓存最后一条可见消息） */
  const [sessionPreviews, setSessionPreviews] = useState<Record<string, string>>({})
  /** 工具卡折叠态（callId → collapsed）；未记录则 running/pending 展开、完成折叠 */
  const [toolCollapse, setToolCollapse] = useState<Record<string, boolean>>({})
  /** 多轮任务过程展开态（finalMsg.id → expanded）；跑完默认收起只留最后一轮输出 */
  const [expandedProcessRuns, setExpandedProcessRuns] = useState<Record<string, boolean>>({})
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [sessionFilter, setSessionFilter] = useState('')
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null)
  const [editingContent, setEditingContent] = useState('')
  const [attachedFiles, setAttachedFiles] = useState<Array<{ name: string; content: string }>>([])
  const [dragOver, setDragOver] = useState(false)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const sessionFilterRef = useRef<HTMLInputElement>(null)
  const [sidebarSearchOpen, setSidebarSearchOpen] = useState(false)
  const [showFileBrowser, setShowFileBrowser] = useState(false)
  const [rightDockCollapsed, setRightDockCollapsed] = useState(false)
  const [rightDockFullscreen, setRightDockFullscreen] = useState(false)
  const [viewportWidth, setViewportWidth] = useState(() => (typeof window !== 'undefined' ? window.innerWidth : 1280))
  const sidebarAutoCollapsedRef = useRef(false)
  const manualSidebarWithDockRef = useRef(false)
  const [sidebarWidth, setSidebarWidth] = usePersistedNumber(
    LAYOUT_KEYS.sidebarWidth,
    LAYOUT_BOUNDS.sidebarWidth.fallback,
    LAYOUT_BOUNDS.sidebarWidth,
  )
  const [rightDockWidth, setRightDockWidth] = usePersistedNumber(
    LAYOUT_KEYS.rightDockWidth,
    LAYOUT_BOUNDS.rightDockWidth.fallback,
    LAYOUT_BOUNDS.rightDockWidth,
  )
  const [chatDebugWidth, setChatDebugWidth] = usePersistedNumber(
    LAYOUT_KEYS.chatDebugWidth,
    LAYOUT_BOUNDS.chatDebugWidth.fallback,
    LAYOUT_BOUNDS.chatDebugWidth,
  )

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const dockActive = activeView === 'chat' && showFileBrowser && !rightDockCollapsed
  const isRightDockFullscreen = dockActive && rightDockFullscreen
  useEffect(() => {
    if (!dockActive) {
      manualSidebarWithDockRef.current = false
      if (sidebarAutoCollapsedRef.current) {
        sidebarAutoCollapsedRef.current = false
        setSidebarOpen(true)
      }
      return
    }
    const targetDockWidth = rightDockWidth
    if (sidebarOpen && !manualSidebarWithDockRef.current) {
      const centerRemaining = viewportWidth - 54 - sidebarWidth - targetDockWidth
      if (centerRemaining < 440) {
        sidebarAutoCollapsedRef.current = true
        setSidebarOpen(false)
      }
    } else if (!sidebarOpen && sidebarAutoCollapsedRef.current && !manualSidebarWithDockRef.current) {
      const centerRemaining = viewportWidth - 54 - sidebarWidth - targetDockWidth
      if (centerRemaining >= 440) {
        sidebarAutoCollapsedRef.current = false
        setSidebarOpen(true)
      }
    }
  }, [dockActive, viewportWidth, sidebarWidth, rightDockWidth, sidebarOpen])
  const [mentionOpen, setMentionOpen] = useState(false)
  const [mentionQuery, setMentionQuery] = useState('')
  const [mentionAnchor, setMentionAnchor] = useState({ top: 0, left: 0 })
  const [mentionStartPos, setMentionStartPos] = useState(-1)
  const [mentionedFiles, setMentionedFiles] = useState<Array<{ name: string; path: string }>>([])
  const [bgStreamingSessionId, setBgStreamingSessionId] = useState<string | null>(null)
  const [activeBgTaskCount, setActiveBgTaskCount] = useState(0)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const chatContainerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const streamingSessionRef = useRef<string | null>(null)
  /** 本轮记忆引用芯片（done 后 session.reload 会丢本地字段，用 ref 补回） */
  const turnCitationsRef = useRef<MemoryCitation[]>([])
  const sessionsRef = useRef<SessionSummary[]>([])
  const activeSessionIdRef = useRef<string | null>(null)
  const { toast } = useToast()

  useEffect(() => { sessionsRef.current = sessions }, [sessions])
  useEffect(() => { activeSessionIdRef.current = activeSessionId }, [activeSessionId])

  useEffect(() => {
    if (messages.length > 0 || !companionFirstContact || !window.electronAPI?.companion.claimFirstContact) {
      setShowFirstContact(false)
      return
    }
    void window.electronAPI.companion.claimFirstContact().then(setShowFirstContact).catch(() => setShowFirstContact(false))
  }, [messages.length, companionFirstContact])

  // ── M13：MCP Elicitation 已收敛至全局 <InAppConfirmHost />（使用 ConfirmDialog 替代 window.prompt）──

  // ── M11：后台任务生命周期事件订阅 + M09 断线重连 sync ──
  useEffect(() => {
    if (!window.electronAPI?.tasks) return

    const activeIds = new Set<string>()
    const observedIds = new Set<string>()
    let disposed = false
    const applyTaskToast = (task: BackgroundTaskInfo, kind: 'completed' | 'failed') => {
      if (!seenTaskNotifications.current.has(task.id)) {
        if (kind === 'completed' && task.name === 'profile-extract') {
          toast('已更新对你的了解 🧠', 'info')
        } else if (kind === 'failed') {
          toast(`后台任务失败（${task.name}），学习记录可能不完整`, 'warning')
        }
        seenTaskNotifications.current.add(task.id)
      }
      void window.electronAPI.tasks.acknowledge(task.id).catch(() => {
        console.warn('后台任务通知确认失败，将在下次同步时重试。')
      })
    }

    // 先订阅再读取快照，事件覆盖快照中的旧状态，重复终态只确认一次展示。
    const cleanup = window.electronAPI.tasks.onEvent((ev) => {
      observedIds.add(ev.task.id)
      if (ev.type === 'task:started') activeIds.add(ev.task.id)
      else {
        activeIds.delete(ev.task.id)
        if (ev.type === 'task:completed' || ev.type === 'task:failed') {
          applyTaskToast(ev.task, ev.type === 'task:failed' ? 'failed' : 'completed')
        }
      }
      setActiveBgTaskCount(activeIds.size)
    })
    void window.electronAPI.tasks.sync().then((snap) => {
      if (disposed) return
      for (const task of snap.active) if (!observedIds.has(task.id)) activeIds.add(task.id)
      setActiveBgTaskCount(activeIds.size)
      for (const task of snap.pendingNotify) applyTaskToast(task, task.status === 'failed' ? 'failed' : 'completed')
    }).catch(() => {})

    return () => {
      disposed = true
      cleanup()
    }
  }, [toast])

  useEffect(() => {
    if (!window.electronAPI) return
    void loadSessions().catch(() => {})
    void window.electronAPI.settings.get().then((s) => {
      setCurrentModel(s.llmEffectiveModel || '')
      setActiveAppShortcuts(parseCustomShortcuts(s.customShortcuts))
      if (s.executionMode) setApprovalMode(s.executionMode as ChatApprovalMode)
      setDeveloperMode(import.meta.env.MODE === 'ui-e2e' || s.developerMode === 'true')
      if (s.llmConnectionReady !== 'true') {
        setActiveView('settings')
        setTimeout(() => toast('欢迎！请先配置模型连接以开始使用', 'warning'), 500)
      }
      try {
        const pinned = JSON.parse(s.pinnedSessions || '[]')
        if (Array.isArray(pinned)) setPinnedIds(pinned)
      } catch (error) {
        console.warn('[App] Failed to restore pinned sessions', {
          errorType: error instanceof Error ? error.name : 'unknown',
        })
      }
    }).catch(() => {})
    void window.electronAPI.companion.getActive().then((p) => {
      if (p?.name) setCurrentPersonaName(p.name)
      if (p?.description) setCompanionBlurb(p.description)
      setCompanionStatusSummary(p?.statusSummary)
      setCompanionStatusMetrics(p?.statusMetrics)
      if (p?.id) setActiveRoleId(p.id)
      if (p?.avatarDataUrl) {
        setCompanionAvatar(p.avatarDataUrl)
        if (p.id) setRoleAvatars(prev => ({ ...prev, [p.id]: p.avatarDataUrl! }))
      }
      if (p?.bannerDataUrl) {
        setCompanionBanner(p.bannerDataUrl)
        if (p.id) setRoleBanners(prev => ({ ...prev, [p.id]: p.bannerDataUrl! }))
      }
      setCompanionFirstContact(p?.firstContact ? { openingLine: p.firstContact.openingLine, quote: p.firstContact.quote } : undefined)
    }).catch(() => {})
    void window.electronAPI.companion.listProtagonists().then((list) => {
      const map: Record<string, string> = {}
      const avatars: Record<string, string> = {}
      const banners: Record<string, string> = {}
      for (const p of list) {
        map[p.id] = p.name
        if (p.avatarDataUrl) avatars[p.id] = p.avatarDataUrl
        if (p.bannerDataUrl) banners[p.id] = p.bannerDataUrl
      }
      setProtagonistNames((prev) => ({ ...prev, ...map }))
      setProtagonistList(list.map((p) => ({ id: p.id, name: p.name })))
      setRoleAvatars((prev) => ({ ...prev, ...avatars }))
      setRoleBanners((prev) => ({ ...prev, ...banners }))
    })
    window.electronAPI.companion.getRoster?.().then((data) => {
      const map: Record<string, string> = {}
      for (const c of data.cast) {
        map[c.id] = c.name
        // 异步预热名册角色的头像与横幅
        void window.electronAPI.companion.getRoleVisuals?.(c.id).then(visuals => {
          if (visuals?.avatarDataUrl) setRoleAvatars(prev => ({ ...prev, [c.id]: visuals.avatarDataUrl! }))
          if (visuals?.bannerDataUrl) setRoleBanners(prev => ({ ...prev, [c.id]: visuals.bannerDataUrl! }))
        }).catch(() => {})
      }
      setProtagonistNames((prev) => ({ ...prev, ...map }))
    }).catch(() => { /* 旧 preload 无 getRoster */ })
    void window.electronAPI.project.get().then((p) => {
      if (p) setCurrentProject(p)
    }).catch(() => {})
    const unsub = window.electronAPI.companion.onRoleChanged?.((payload) => {
      void window.electronAPI.companion.getActive().then((p) => {
        if (p?.name) setCurrentPersonaName(p.name)
        if (p?.description) setCompanionBlurb(p.description)
        setCompanionStatusSummary(p?.statusSummary)
        setCompanionStatusMetrics(p?.statusMetrics)
        if (p?.id) setActiveRoleId(p.id)
        if (p?.avatarDataUrl) {
          setCompanionAvatar(p.avatarDataUrl)
          if (p.id) setRoleAvatars(prev => ({ ...prev, [p.id]: p.avatarDataUrl! }))
        }
        if (p?.bannerDataUrl) {
          setCompanionBanner(p.bannerDataUrl)
          if (p.id) setRoleBanners(prev => ({ ...prev, [p.id]: p.bannerDataUrl! }))
        }
        setCompanionFirstContact(p?.firstContact ? { openingLine: p.firstContact.openingLine, quote: p.firstContact.quote } : undefined)
      })
      const sid = activeSessionIdRef.current
      const sess = sid ? sessionsRef.current.find((s) => s.id === sid) : undefined
      if (sess?.roleId && sess.roleId !== payload.roleId && sess.sessionKind !== 'summon') {
        toast('主角已切换。当前会话仍绑定旧主角，请新建对话开始新关系。', 'info')
      }
    })
    const unsubVisuals = window.electronAPI.companion.onVisualsUpdated?.((visuals) => {
      if (visuals.avatarDataUrl) {
        setRoleAvatars((prev) => ({ ...prev, [visuals.roleId]: visuals.avatarDataUrl! }))
        if (visuals.roleId === activeRoleIdRef.current) setCompanionAvatar(visuals.avatarDataUrl)
      }
      if (visuals.bannerDataUrl) {
        setRoleBanners((prev) => ({ ...prev, [visuals.roleId]: visuals.bannerDataUrl! }))
        if (visuals.roleId === activeRoleIdRef.current) setCompanionBanner(visuals.bannerDataUrl)
      }
    })
    const unsubMilestone = window.electronAPI.companion.onMilestone?.((payload) => {
      if (payload.toast) toast(payload.toast, 'info')
    })
    const unsubMomentTip = window.electronAPI.companion.onMomentTip?.((payload) => {
      if (payload.toast) {
        if (!((activeViewRef.current === 'world' && worldTabRef.current === 'moments') || activeViewRef.current === 'moments')) {
          setUnreadMomentsCount((c) => c + (payload.published || 1))
        }
        toast(payload.toast, 'info', {
          onClick: () => {
            setActiveView('world')
            setWorldTab('moments')
          },
        })
      }
    })
    const unsubMomentUpdated = window.electronAPI.companion.onMomentUpdated?.((payload) => {
      if (payload.reply) {
        if (!((activeViewRef.current === 'world' && worldTabRef.current === 'moments') || activeViewRef.current === 'moments')) {
          setUnreadMomentsCount((c) => c + 1)
        }
        toast(`${payload.reply.actorName} 回复了评论：“${payload.reply.text}”`, 'info', {
          onClick: () => {
            setActiveView('world')
            setWorldTab('moments')
          },
        })
      }
    })
    const unsubLifeResonance = window.electronAPI.companion.onLifeResonanceCreated?.((payload) => {
      if (payload.message) {
        toast(payload.message, 'info', {
          onClick: () => {
            setActiveView('world')
            if (payload.resonance.kind === 'culture_wish') {
              setWorldTab('culture')
            }
          },
        })
      }
    })
    const unsubResonanceCompleted = window.electronAPI.companion.onResonanceCompleted?.((payload) => {
      if (payload.message) {
        toast(payload.message, 'info', {
          onClick: () => {
            setActiveView('world')
            setWorldTab('culture')
          },
        })
      }
    })
    const unsubGreeting = window.electronAPI.companion.onProactiveGreeting?.((payload) => {
      if (payload.toast) {
        toast(payload.toast, 'info', {
          onPresented: () => {
            void window.electronAPI.companion.acknowledgeProactiveGreeting?.({ attemptId: payload.attemptId, receiptToken: payload.receiptToken })
              .catch(() => console.warn('[Companion] 问候呈现记录未保存'))
          },
          onClick: () => {
            if (payload.sessionId) {
              setActiveView('chat')
              void switchSession(payload.sessionId)
            }
          },
        })
        if (payload.sessionId && activeSessionIdRef.current === payload.sessionId) {
          void window.electronAPI.session.get(payload.sessionId).then((s) => {
            if (s && activeSessionIdRef.current === payload.sessionId) setMessages(s.messages)
          })
        }
      }
    })
    const unsubSpontaneousImpulse = window.electronAPI.companion.onSpontaneousImpulse?.((payload) => {
      if (payload.toastMessage) {
        toast(payload.toastMessage, 'info', {
          onClick: () => {
            if (payload.sessionId) {
              setActiveView('chat')
              void switchSession(payload.sessionId)
            }
          },
        })
      }
      if (payload.sessionId && activeSessionIdRef.current === payload.sessionId) {
        void window.electronAPI.session.get(payload.sessionId).then((s) => {
          if (s && activeSessionIdRef.current === payload.sessionId) setMessages(s.messages)
        })
      }
    })
    const unsubKeepsakeGifted = window.electronAPI.companion.onKeepsakeGifted?.((payload) => {
      if (payload.toastTitle) {
        toast(`🎁 ${payload.toastTitle}：${payload.keepsake.name}`, 'info', {
          onClick: () => {
            setActiveView('world')
            setWorldTab('keepsakes')
          },
        })
      }
    })
    return () => {
      unsub?.()
      unsubVisuals?.()
      unsubMilestone?.()
      unsubMomentTip?.()
      unsubMomentUpdated?.()
      unsubLifeResonance?.()
      unsubResonanceCompleted?.()
      unsubGreeting?.()
      unsubSpontaneousImpulse?.()
      unsubKeepsakeGifted?.()
    }
  }, [toast])

  const loadSessions = async () => {
    if (!window.electronAPI) return
    const list = await window.electronAPI.session.list()
    setSessions(list)
  }

  const createNewSession = () => {
    // 背景：点击「+ 新对话」或按 Ctrl+N 仅切回空白草稿态，不在用户发送首条消息前落盘空会话，避免历史列表堆积大量空「新对话」。
    // 设计意图：复用 sendMessage() 在 activeSessionId === null 时的懒创建路径，把会话持久化推迟到首条提示词发出时。
    // 关键约束：切回草稿态必须清空当前流式指针、消息与工具态并聚焦输入框；禁止在此调用 session.create()。
    autoOpenedArtifactsRef.current.clear()
    manualAbortRef.current = false
    setQueuedMessages([])
    setGoalMode(false)
    streamingSessionRef.current = null
    setActiveSessionId(null)
    setMessages([])
    setActiveTools([])
    setEventLog([])
    setInput('')
    setIsStreaming(false)
    setReasoning(resetReasoning())
    setUsage(null)
    setToolCollapse({})
    requestAnimationFrame(() => inputRef.current?.focus())
  }

  const switchSession = async (sessionId: string) => {
    if (sessionId === activeSessionId) return
    autoOpenedArtifactsRef.current.clear()
    manualAbortRef.current = false
    setQueuedMessages([])
    setGoalMode(false)
    streamingSessionRef.current = null
    setActiveSessionId(sessionId)
    setMessages([])
    setActiveTools([])
    setEventLog([])
    setInput('')
    setIsStreaming(false)
    setReasoning(resetReasoning())
    setUsage(null)
    setToolCollapse({})

    const session = await window.electronAPI.session.get(sessionId)
    if (session && activeSessionIdRef.current === sessionId) {
      setMessages(session.messages)
    }
  }

  const openSummonSession = async (sessionId: string) => {
    await loadSessions()
    setActiveView('chat')
    await switchSession(sessionId)
  }

  const deleteSession = async (sessionId: string) => {
    await window.electronAPI.session.delete(sessionId)
    if (activeSessionId === sessionId) {
      autoOpenedArtifactsRef.current.clear()
      manualAbortRef.current = false
      setQueuedMessages([])
      setGoalMode(false)
      streamingSessionRef.current = null
      setActiveSessionId(null)
      setMessages([])
      setActiveTools([])
      setIsStreaming(false)
      setReasoning(resetReasoning())
      setUsage(null)
      setToolCollapse({})
    }
    await loadSessions()
  }

  const commitRename = async () => {
    if (!renamingId || !renameValue.trim()) {
      setRenamingId(null)
      return
    }
    await window.electronAPI.session.rename(renamingId, renameValue.trim())
    setRenamingId(null)
    await loadSessions()
  }

  // 角色架快捷入口属于设置；记录来源只用于返回，不能复活人物世界的隐藏角色架页。
  const openRoleShelf = () => {
    settingsReturnView.current = activeView
    setSettingsEntry('role-shelf')
    setActiveView('settings')
  }

  const openModelSettings = () => {
    settingsReturnView.current = activeView
    setSettingsEntry('model')
    setActiveView('settings')
  }

  const closeSettings = useCallback((nextView?: ShellView) => {
    setActiveView(nextView ?? settingsReturnView.current)
    settingsReturnView.current = 'chat'
    setSettingsEntry('default')
    if (window.electronAPI) {
      void window.electronAPI.companion.getActive().then((p) => {
        if (p?.name) setCurrentPersonaName(p.name)
        if (p?.description) setCompanionBlurb(p.description)
        setCompanionStatusSummary(p?.statusSummary)
        setCompanionStatusMetrics(p?.statusMetrics)
        if (p?.id) setActiveRoleId(p.id)
        setCompanionFirstContact(p?.firstContact ? { openingLine: p.firstContact.openingLine, quote: p.firstContact.quote } : undefined)
      }).catch(() => {})
      void window.electronAPI.companion.listProtagonists().then((list) => {
        const map: Record<string, string> = {}
        for (const p of list) map[p.id] = p.name
        setProtagonistNames(map)
      }).catch(() => {})
      void window.electronAPI.settings.get().then((s) => {
        setCurrentModel(s.llmEffectiveModel || '')
        if (s.executionMode) setApprovalMode(s.executionMode as ChatApprovalMode)
        setDeveloperMode(import.meta.env.MODE === 'ui-e2e' || s.developerMode === 'true')
      }).catch(() => {})
    }
  }, [])

  // 保存等待期间普通渲染不能撤销离页；只读取已提交回调，视图切换/卸载仍取消旧导航。
  // 用 layout effect 在页面可交互前更新，避免冻结会话状态或保留上一视图的快捷键。
  const shortcutContext = useRef({ createNewSession, searchOpen, toast })
  useLayoutEffect(() => {
    shortcutContext.current = { createNewSession, searchOpen, toast }
  })

  useLayoutEffect(() => {
    let navigationActive = true
    const canNavigate = async (target: ShellView) => {
      if (target !== 'debug' && target !== 'playground') return true
      if (import.meta.env.MODE === 'ui-e2e' || !window.electronAPI) return true
      try {
        const enabled = (await window.electronAPI.settings.get()).developerMode === 'true'
        if (!navigationActive) return false
        setDeveloperMode(enabled)
        return enabled
      } catch {
        if (navigationActive) shortcutContext.current.toast('无法读取开发者模式，请稍后重试', 'error')
        return false
      }
    }
    const navigate = async (target: ShellView, after?: () => void) => {
      if (activeView === 'settings') {
        if (settingsNavigationPending.current) return
        settingsNavigationPending.current = true
        try {
          if (!settingsSaveBeforeLeave.current || !(await settingsSaveBeforeLeave.current())) return
          if (!(await canNavigate(target)) || !navigationActive) return
          closeSettings(target)
          after?.()
        } finally {
          settingsNavigationPending.current = false
        }
      } else {
        if (!(await canNavigate(target)) || !navigationActive) return
        setActiveView(target)
        after?.()
      }
    }
    const handleGlobalKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key === 'D') {
        e.preventDefault()
        void navigate(activeView === 'debug' ? 'chat' : 'debug')
      }
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault()
        void navigate(activeView === 'playground' ? 'chat' : 'playground')
      }
      if (matchesShortcutEvent(e, getActiveAppShortcut('newChat'))) {
        e.preventDefault()
        void navigate('chat', () => { void shortcutContext.current.createNewSession() })
      }
      if (matchesShortcutEvent(e, getActiveAppShortcut('openSettings'))) {
        e.preventDefault()
        void navigate(activeView === 'settings' ? 'chat' : 'settings')
      }
      if (e.ctrlKey && e.shiftKey && e.key === 'M') {
        e.preventDefault()
        void navigate(activeView === 'memory' ? 'chat' : 'memory')
      }
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        void navigate(activeView === 'moments' ? 'chat' : 'moments')
      }
      if (e.ctrlKey && e.shiftKey && e.key === 'K') {
        e.preventDefault()
        void navigate(activeView === 'skills' ? 'chat' : 'skills')
      }
      if (matchesShortcutEvent(e, getActiveAppShortcut('searchChat'))) {
        e.preventDefault()
        setSearchOpen(v => {
          if (!v) setTimeout(() => searchInputRef.current?.focus(), 50)
          else setSearchQuery('')
          return !v
        })
      }
      if (matchesShortcutEvent(e, getActiveAppShortcut('toggleSidebar'))) {
        e.preventDefault()
        setSidebarOpen(v => !v)
      }
      if (e.key === 'Escape') {
        if (shortcutContext.current.searchOpen) { setSearchOpen(false); setSearchQuery('') }
        else if (activeView !== 'chat') { void navigate('chat') }
      }
    }
    window.addEventListener('keydown', handleGlobalKey)
    return () => {
      navigationActive = false
      window.removeEventListener('keydown', handleGlobalKey)
    }
  }, [activeView, closeSettings])

  useEffect(() => {
    if (!projectMenuOpen) return
    const handler = () => { setProjectMenuOpen(false) }
    document.addEventListener('click', handler)
    return () => document.removeEventListener('click', handler)
  }, [projectMenuOpen])

  useEffect(() => {
    if (!modelMenuOpen) return
    const handler = () => { setModelMenuOpen(false) }
    document.addEventListener('click', handler)
    return () => document.removeEventListener('click', handler)
  }, [modelMenuOpen])

  const [showScrollToBottom, setShowScrollToBottom] = useState(false)
  const [activeTurnId, setActiveTurnId] = useState<string | null>(null)
  const isNearBottomRef = useRef(true)

  const scrollToBottom = useCallback(() => {
    isNearBottomRef.current = true
    setShowScrollToBottom(false)
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [])

  useEffect(() => {
    if (isNearBottomRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [messages, activeTools])

  const handleChatScroll = useCallback(() => {
    const el = chatContainerRef.current
    if (!el) return
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
    isNearBottomRef.current = distanceFromBottom <= 100
    setShowScrollToBottom(distanceFromBottom > 120)

    const nodes = el.querySelectorAll<HTMLElement>('[data-chat-turn-id]')
    if (nodes.length === 0) return
    const containerTop = el.getBoundingClientRect().top
    const anchorOffset = el.clientHeight * 0.35
    let currentId: string | null = nodes[0].dataset.chatTurnId ?? null
    for (const node of nodes) {
      if (node.getBoundingClientRect().top - containerTop <= anchorOffset) {
        currentId = node.dataset.chatTurnId ?? currentId
      } else {
        break
      }
    }
    setActiveTurnId((prev) => (prev === currentId ? prev : currentId))
  }, [])

  const jumpToTurn = useCallback((turnId: string) => {
    const el = chatContainerRef.current
    if (!el) return
    const target = el.querySelector<HTMLElement>(`[data-chat-turn-id="${CSS.escape(turnId)}"]`)
    if (!target) return
    isNearBottomRef.current = false
    setActiveTurnId(turnId)
    target.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [])

  useEffect(() => {
    isNearBottomRef.current = true
    setShowScrollToBottom(false)
    setActiveTurnId(null)
  }, [activeSessionId])

  const handleThemeChange = useCallback((nextTheme: string, origin?: ThemeTransitionOrigin) => {
    const normalized = normalizeThemeId(nextTheme)
    if (normalized === normalizeThemeId(theme)) return
    const apply = () => {
      document.documentElement.setAttribute('data-theme', normalized)
      localStorage.setItem('theme', normalized)
      flushSync(() => setTheme(normalized))
    }
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const startTransition = (document as Document & {
      startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> }
    }).startViewTransition?.bind(document)
    if (reducedMotion || !startTransition) {
      apply()
      return
    }
    const seq = ++themeTransitionSeqRef.current
    const x = origin?.x ?? window.innerWidth / 2
    const y = origin?.y ?? window.innerHeight / 2
    const feather = 200
    const maxDist = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    )
    const endRadius = Math.ceil(maxDist + feather)
    const rootStyle = document.documentElement.style
    rootStyle.setProperty('--theme-reveal-x', `${x}px`)
    rootStyle.setProperty('--theme-reveal-y', `${y}px`)
    rootStyle.setProperty('--theme-reveal-end', `${endRadius}px`)
    rootStyle.setProperty('--theme-reveal-feather', `${feather}px`)
    rootStyle.setProperty('--theme-reveal-accent', DESIGN_THEME_REGISTRY[normalized].colors.accent)
    document.documentElement.setAttribute('data-theme-transitioning', 'true')
    const transition = startTransition(apply)
    transition.finished
      .finally(() => {
        if (seq !== themeTransitionSeqRef.current) return
        document.documentElement.removeAttribute('data-theme-transitioning')
        rootStyle.removeProperty('--theme-reveal-x')
        rootStyle.removeProperty('--theme-reveal-y')
        rootStyle.removeProperty('--theme-reveal-end')
        rootStyle.removeProperty('--theme-reveal-feather')
        rootStyle.removeProperty('--theme-reveal-accent')
      })
      .catch(() => {})
  }, [theme])

  useEffect(() => {
    const normalizedTheme = normalizeThemeId(theme)
    if (normalizedTheme !== theme) setTheme(normalizedTheme)
    document.documentElement.setAttribute('data-theme', normalizedTheme)
    localStorage.setItem('theme', normalizedTheme)
    const scale = localStorage.getItem('uiFontScale') || 'md'
    document.documentElement.dataset.fontScale = scale
  }, [theme])

  useEffect(() => {
    if (!isStreaming) inputRef.current?.focus()
  }, [isStreaming])

  useEffect(() => {
    if (!activeSessionId) return
    const last = [...messages].reverse().find(
      (m) => m.role !== 'tool' && typeof m.content === 'string' && m.content.trim(),
    )
    if (!last) return
    const preview = formatSessionPreview(last.content)
    setSessionPreviews((prev) =>
      prev[activeSessionId] === preview ? prev : { ...prev, [activeSessionId]: preview },
    )
  }, [messages, activeSessionId])

  const handleEvent = useCallback((ev: AgentStreamEvent) => {
    const detail = ev.type === 'text' ? ev.content.slice(0, 80)
      : ev.type === 'tool_start' ? `${ev.name}(${JSON.stringify(ev.args).slice(0, 60)})`
      : ev.type === 'tool_end' ? `${ev.name} → ${ev.isError ? 'ERR' : 'OK'}`
      : ev.type === 'error' ? ev.message
      : ev.type === 'process' ? ev.message
      : ev.type === 'execution_mode_changed' ? `${ev.mode}: ${ev.reason}`
      : ev.type === 'compact' ? `${ev.level} ${ev.preTokens}→${ev.postTokens}t [${ev.trigger}${ev.usedLLM ? ' LLM' : ''}]`
      : ev.type === 'usage' ? `in:${ev.promptTokens} out:${ev.completionTokens}`
      : ev.type === 'thinking' ? ev.content.slice(0, 80)
      : ev.type === 'memory_citations' ? `${ev.items.length} refs`
      : ''
    setEventLog(prev => [...prev.slice(-500), { time: Date.now(), type: ev.type, detail }])

    // reasoning / content / tool 三通道（对照灵犀 Callback 组件化）
    if (ev.type === 'thinking') {
      setReasoning((prev) => applyReasoningEvent(prev, ev) ?? prev)
      return
    }

    if (ev.type === 'memory_citations' || ev.type === 'text' || ev.type === 'tool_calls') {
      if (ev.type === 'memory_citations') turnCitationsRef.current = ev.items
      setMessages((prev) =>
        applyContentEvent(prev, ev, { genId, citations: turnCitationsRef.current }) ?? prev,
      )
      return
    }

    if (ev.type === 'tool_call_delta' || ev.type === 'tool_start' || ev.type === 'tool_end') {
      setActiveTools(
        (prev) =>
          applyToolEvent(prev, ev, { keepExpanded: false }) ?? prev,
      )
      if (ev.type === 'tool_end') {
        setMessages((prev) => appendToolResultMessage(prev, ev))
      }
      return
    }

    switch (ev.type) {
      case 'usage':
        setUsage({ promptTokens: ev.promptTokens, completionTokens: ev.completionTokens })
        break

      case 'error': {
        const presentation = formatCompanionErrorBubble({
          code: ev.code,
          message: ev.message,
          roleId: activeRoleIdRef.current,
        })
        setMessages((prev) => {
          const last = prev[prev.length - 1]
          if (last?.role === 'assistant' && !last.content) {
            return [...prev.slice(0, -1), { ...last, content: presentation.displayMarkdown }]
          }
          return [...prev, { id: genId(), role: 'assistant', content: presentation.displayMarkdown, timestamp: Date.now() }]
        })
        if (presentation.noticeText) {
          setModeChangeNotice(presentation.noticeText)
        }
        setReasoning((prev) => completeReasoning(prev))
        break
      }

      case 'execution_mode_changed':
        setApprovalMode(ev.mode)
        setModeChangeNotice(ev.reason)
        toast(ev.reason, 'warning')
        break

      case 'process':
        setModeChangeNotice(ev.message)
        break

      case 'done':
        // 工具卡属于当前流式回合；详细调用记录统一在全页 Debug 中查看。
        setActiveTools([])
        setReasoning((prev) => completeReasoning(prev))
        break

      case 'compact':
        break
    }
  }, [toast])

  const speakText = useCallback((text: string) => {
    if (!window.speechSynthesis) return
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = 'zh-CN'
    utterance.rate = 1.1
    window.speechSynthesis.speak(utterance)
  }, [])

  const executeSlashCommand = async (item: SlashCommandItem, args = '') => {
    setSlashDismissed(false)
    if (item.group === 'skill') {
      const prefix = `请使用「${item.skillName ?? item.command}」技能：`
      if (args) {
        setInput('')
        await sendMessage(`${prefix}${args}`)
      } else {
        setInput(prefix)
        requestAnimationFrame(() => inputRef.current?.focus())
      }
      return
    }
    switch (item.command) {
      case 'new':
        setInput('')
        createNewSession()
        toast('已开启新对话', 'info')
        return
      case 'image':
        setInput(args || buildImageDraftPrompt())
        requestAnimationFrame(() => inputRef.current?.focus())
        return
      case 'schedule':
        setInput('')
        setActiveView('scheduler')
        return
      case 'model':
        setInput('')
        setModelMenuOpen(true)
        return
      case 'compact': {
        setInput('')
        if (!activeSessionId) {
          toast('当前还没有可压缩的对话', 'info')
          return
        }
        if (isStreaming) {
          toast('请等待当前回复完成后再压缩', 'warning')
          return
        }
        try {
          const res = await window.electronAPI?.chat.compact(activeSessionId)
          if (res?.ok && res.messages) {
            setMessages(res.messages)
            toast(`上下文已压缩：${res.preTokens ?? 0} → ${res.postTokens ?? 0} tokens`, 'success')
          } else {
            toast(res?.error || '当前对话暂无需压缩', 'info')
          }
        } catch {
          toast('上下文压缩失败，请稍后重试', 'error')
        }
        return
      }
      case 'plan':
        setApprovalMode('plan-first')
        void window.electronAPI?.settings.set('executionMode', 'plan-first')
        setInput('')
        if (args) {
          await sendMessage(args)
        } else {
          toast('已切换到先计划模式', 'info')
          requestAnimationFrame(() => inputRef.current?.focus())
        }
        return
      case 'goal':
        setGoalMode(true)
        setInput('')
        if (args) {
          await sendMessage(args, { goalMode: true })
        } else {
          toast('已开启目标模式，请输入目标与验收标准', 'info')
          requestAnimationFrame(() => inputRef.current?.focus())
        }
        return
    }
  }

  const sendMessage = async (overrideText?: string, sendOpts?: { goalMode?: boolean }) => {
    const text = (overrideText ?? input).trim()
    const shouldAttachAnnotations = overrideText === undefined && pendingAnnotations.length > 0
    const hasAttachments = pendingImages.length > 0 || attachedFiles.length > 0 || mentionedFiles.length > 0 || shouldAttachAnnotations
    if (overrideText === undefined && !hasAttachments && text.startsWith('/')) {
      const parsed = parseSubmittedSlashCommand(text, slashCommands)
      if (parsed) {
        await executeSlashCommand(parsed.item, parsed.args)
        return
      }
    }
    if (overrideText === undefined && isStreaming) {
      if (text) {
        setQueuedMessages((prev) => [...prev, { id: crypto.randomUUID(), text }])
        setInput('')
      }
      return
    }
    if ((!text && !hasAttachments) || isStreaming) return
    manualAbortRef.current = false
    const effectiveGoalMode = sendOpts?.goalMode ?? goalMode

    let sid = activeSessionId
    if (!sid) {
      const session = await window.electronAPI.session.create()
      sid = session.id
      setActiveSessionId(sid)
      // 乐观置顶新会话：listSessions() 过滤 0 消息记录，此时 chat.send 尚未写库，
      // 先插占位摘要保证侧栏立即反馈，回合结束后由 finally 中的 loadSessions() 同步权威标题与计数。
      const now = Date.now()
      const previewTitle = (text || '新对话').slice(0, 30)
      setSessions((prev) => [
        {
          id: session.id,
          title: previewTitle,
          createdAt: session.createdAt ?? now,
          updatedAt: now,
          messageCount: 1,
          roleId: session.roleId ?? activeRoleId,
          sessionKind: session.sessionKind === 'summon' ? 'summon' : 'main',
        },
        ...prev.filter((item) => item.id !== session.id),
      ])
    }

    let fullContent = text
    if (shouldAttachAnnotations) {
      const annotationBlock = formatAnnotationQueueForChat(pendingAnnotations)
      fullContent = text ? `${text}\n\n${annotationBlock}` : annotationBlock
      clearWorkspaceAnnotations()
    }
    if (attachedFiles.length > 0) {
      const fileContext = attachedFiles.map(f => `--- 附件: ${f.name} ---\n${f.content}`).join('\n\n')
      fullContent = fullContent ? `${fullContent}\n\n${fileContext}` : fileContext
      setAttachedFiles([])
    }

    if (mentionedFiles.length > 0) {
      const fileContents: string[] = []
      for (const f of mentionedFiles) {
        try {
          const result = await window.electronAPI.project.readFile(f.path)
          if (result.content) {
            const truncated = result.content.length > 50000
              ? result.content.slice(0, 50000) + '\n\n[... 文件内容已截断，共 ' + result.content.length + ' 字符 ...]'
              : result.content
            fileContents.push(`<file path="${f.name}">\n${truncated}\n</file>`)
          } else if (result.error) {
            fileContents.push(`<file path="${f.name}">\n[读取失败: ${result.error}]\n</file>`)
          }
        } catch {
          fileContents.push(`<file path="${f.name}">\n[读取失败]\n</file>`)
        }
      }
      if (fileContents.length > 0) {
        fullContent = `<context>\n${fileContents.join('\n')}\n</context>\n\n${fullContent}`
      }
      setMentionedFiles([])
    }

    const userMsg: ChatMessage = {
      id: genId(),
      role: 'user',
      content: fullContent,
      timestamp: Date.now(),
      images: pendingImages.length > 0 ? [...pendingImages] : undefined,
    }

    // 乐观更新 UI；真相源在主进程 session-store（会话 Runtime 中心化）
    setMessages(prev => [...prev, userMsg])
    setInput('')
    setPendingImages([])
    autoOpenedArtifactsRef.current.clear()
    streamingSessionRef.current = sid
    turnCitationsRef.current = []
    setBgStreamingSessionId(sid)
    setIsStreaming(true)
    setActiveTools([])
    setToolCollapse({})
    setReasoning(resetReasoning())
    setUsage(null)
    setThinkingExpanded(false)

    let finishEvents!: () => void
    const eventsCompleted = new Promise<void>((resolve) => { finishEvents = resolve })
    let turnFailed = false
    const cleanup = window.electronAPI.chat.onEvent((ev) => {
      const evSessionId = (ev as AgentStreamEvent & { sessionId?: string }).sessionId
      if (evSessionId && evSessionId !== sid) return
      if (ev.type === 'done') finishEvents()
      if (streamingSessionRef.current !== sid) return
      if (ev.type === 'error') turnFailed = true
      handleEvent(ev)
    })

    const cleanupConfirm = window.electronAPI.chat.onConfirmRequest((data) => {
      if (data.sessionId !== sid) return
      setConfirmQueue(q => [...q, { requestId: data.requestId, name: data.name, args: data.args }])
    })

    try {
      await window.electronAPI.chat.send(sid, userMsg, effectiveGoalMode ? { goalMode: true } : undefined)
      // 快速拒绝时 invoke 回执先于流事件；两者都完成后才解除监听和发送锁。
      // error 不一定写入会话库，不能用空历史覆盖；invoke 拒绝则不等待不会产生的 done。
      await eventsCompleted
      if (!turnFailed && streamingSessionRef.current === sid) {
        const session = await window.electronAPI.session.get(sid)
        if (session && streamingSessionRef.current === sid) {
          const cites = turnCitationsRef.current
          const msgs = session.messages.map(m => ({ ...m }))
          for (let i = msgs.length - 1; cites.length && i >= 0; i--) {
            if (msgs[i].role === 'assistant') {
              msgs[i] = { ...msgs[i], memoryCitations: cites }
              break
            }
          }
          setMessages(msgs)
        }
      }
    } catch {
      if (streamingSessionRef.current === sid) {
        handleEvent({ type: 'error', message: '发送未完成，请稍后重试。' })
      }
    } finally {
      cleanup()
      cleanupConfirm()
      setBgStreamingSessionId((prev) => (prev === sid ? null : prev))
      if (streamingSessionRef.current === sid) {
        setIsStreaming(false)
        streamingSessionRef.current = null
      }
      void loadSessions()
    }
  }

  const sendMessageRef = useRef(sendMessage)
  sendMessageRef.current = sendMessage

  useEffect(() => {
    if (isStreaming || manualAbortRef.current || queuedMessages.length === 0) return
    const [next, ...rest] = queuedMessages
    setQueuedMessages(rest)
    void sendMessageRef.current(next.text)
  }, [isStreaming, queuedMessages])

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
    const shortcut = localStorage.getItem('chatSendShortcut') === 'ctrl-enter' ? 'ctrl-enter' : 'enter'
    const shouldSend = shortcut === 'ctrl-enter'
      ? (e.ctrlKey || e.metaKey)
      : !e.shiftKey
    if (shouldSend) {
      e.preventDefault()
      void sendMessage()
    }
  }

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items
    if (!items) return
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        e.preventDefault()
        const file = item.getAsFile()
        if (!file) continue
        if (file.size > 5 * 1024 * 1024) {
          toast('图片超过 5MB 限制', 'warning')
          continue
        }
        const reader = new FileReader()
        reader.onload = () => {
          const dataUrl = reader.result as string
          setPendingImages(prev => [...prev, {
            dataUrl,
            mimeType: file.type,
            fileName: file.name || 'pasted-image.png',
          }])
        }
        reader.readAsDataURL(file)
      }
    }
  }

  const handleFileAttach = async (files: FileList | File[]) => {
    const newFiles: Array<{ name: string; content: string }> = []
    const newImages: ImageAttachment[] = []
    const imageExtRe = /\.(png|jpe?g|gif|webp|bmp)$/i
    const docExtRe = /\.(pdf|docx|xlsx|xls)$/i

    const readAsDataUrl = (file: File): Promise<string> => new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result || ''))
      reader.onerror = () => reject(new Error('read failed'))
      reader.readAsDataURL(file)
    })

    for (const file of Array.from(files)) {
      const isImage = file.type.startsWith('image/') || imageExtRe.test(file.name)
      if (isImage) {
        if (file.size > 5 * 1024 * 1024) {
          toast(`图片 ${file.name} 超过 5MB 限制`, 'warning')
          continue
        }
        try {
          const dataUrl = await readAsDataUrl(file)
          newImages.push({
            dataUrl,
            mimeType: file.type || 'image/png',
            fileName: file.name || 'image.png',
          })
        } catch {
          toast(`无法读取图片 ${file.name}`, 'error')
        }
        continue
      }

      if (docExtRe.test(file.name)) {
        if (file.size > 10 * 1024 * 1024) {
          toast(`文档 ${file.name} 超过 10MB 限制`, 'warning')
          continue
        }
        try {
          const dataUrl = await readAsDataUrl(file)
          const base64 = dataUrl.includes(',') ? dataUrl.slice(dataUrl.indexOf(',') + 1) : ''
          const parsed = await window.electronAPI.chat.parseAttachment({
            fileName: file.name,
            dataBase64: base64,
          })
          if (parsed.ok) {
            newFiles.push({ name: file.name, content: parsed.text })
            if (parsed.truncated) {
              toast(`文档 ${file.name} 较长，已自动截取前 8 万字`, 'info')
            }
          } else {
            toast(`${file.name}：${parsed.error}`, 'warning')
          }
        } catch {
          toast(`无法解析文档 ${file.name}`, 'error')
        }
        continue
      }

      if (file.size > 1024 * 1024) {
        toast(`文件 ${file.name} 超过 1MB 限制`, 'warning')
        continue
      }
      try {
        const text = await file.text()
        if (text.includes('\u0000')) {
          toast(`暂不支持直接读取二进制文件 ${file.name}`, 'warning')
          continue
        }
        newFiles.push({ name: file.name, content: text })
      } catch {
        toast(`无法读取 ${file.name}`, 'error')
      }
    }
    if (newImages.length > 0) setPendingImages(prev => [...prev, ...newImages])
    if (newFiles.length > 0) setAttachedFiles(prev => [...prev, ...newFiles])
  }

  const submitEditedMessage = async (msgId: string) => {
    if (isStreaming || !editingContent.trim()) { setEditingMsgId(null); return }
    const idx = messages.findIndex(m => m.id === msgId)
    if (idx < 0) { setEditingMsgId(null); return }
    const trimmed = messages.slice(0, idx)
    setEditingMsgId(null)
    setMessages(trimmed)
    await sendMessage(editingContent.trim())
  }

  const regenerateLastResponse = async () => {
    if (isStreaming || !activeSessionId) return
    const lastAssistantIdx = messages.length - 1
    if (lastAssistantIdx < 0 || messages[lastAssistantIdx].role !== 'assistant') return
    const previousMessages = messages.slice(0, lastAssistantIdx)
    const lastUserMsg = [...previousMessages].reverse().find(m => m.role === 'user')
    if (!lastUserMsg) return
    setMessages(previousMessages)
    await sendMessage(lastUserMsg.content)
  }

  const copyToClipboard = async (text: string, msgId: string) => {
    await navigator.clipboard.writeText(text)
    setCopiedId(msgId)
    setTimeout(() => setCopiedId(null), 1500)
  }

  const filteredSessions = sessionFilter
    ? sessions.filter(s => s.title.toLowerCase().includes(sessionFilter.toLowerCase()))
    : sessions
  const pinnedSessions = filteredSessions.filter(s => pinnedIds.includes(s.id))
  const unpinnedSessions = filteredSessions.filter(s => !pinnedIds.includes(s.id))
  const sessionGroups = [
    ...(pinnedSessions.length > 0 ? [{ label: '置顶', items: pinnedSessions }] : []),
    ...groupSessionsByDate(unpinnedSessions),
  ]

  const togglePin = async (sessionId: string) => {
    const next = pinnedIds.includes(sessionId)
      ? pinnedIds.filter(id => id !== sessionId)
      : [...pinnedIds, sessionId]
    setPinnedIds(next)
    await window.electronAPI?.settings.set('pinnedSessions', JSON.stringify(next))
  }

  const regenerateTitle = async (sessionId: string) => {
    const result = await window.electronAPI?.session.regenerateTitle(sessionId)
    if (result?.success) {
      await loadSessions()
      toast('标题已重新生成', 'success')
    } else {
      toast(result?.error || '生成失败', 'error')
    }
  }

  const visibleMessages = messages.filter(m => {
    // tool 结果并入 assistant 行内卡片，顶层不再单独占行（Debug 也不拆行，避免双份）
    if (m.role === 'tool') return false
    if (
      m.role === 'assistant'
      && !m.content
      && !m.toolCalls?.length
      && !(m.memoryCitations && m.memoryCitations.length)
    ) {
      return false
    }
    return true
  })

  const liveToolHostId = findLiveToolHostId(messages, activeTools, isStreaming)
  const userTurns = useMemo(() => {
    const result: Array<{ id: string; preview: string; replyPreview?: string; timestamp?: number }> = []
    for (let i = 0; i < visibleMessages.length; i += 1) {
      const m = visibleMessages[i]
      if (m.role !== 'user') continue
      let replyPreview: string | undefined
      for (let j = i + 1; j < visibleMessages.length; j += 1) {
        if (visibleMessages[j].role === 'user') break
        if (visibleMessages[j].role === 'assistant' && visibleMessages[j].content.trim()) {
          replyPreview = formatTurnPreview(visibleMessages[j].content, 84)
        }
      }
      result.push({
        id: m.id,
        preview: formatTurnPreview(m.content, 68),
        replyPreview,
        timestamp: m.timestamp,
      })
    }
    return result
  }, [visibleMessages])

  const toggleToolCollapse = useCallback((callId: string) => {
    setToolCollapse((prev) => {
      if (Object.prototype.hasOwnProperty.call(prev, callId)) {
        return { ...prev, [callId]: !prev[callId] }
      }
      const live = activeTools.find((t) => t.callId === callId)
      const defaultCollapsed = live
        ? !(live.status === 'running' || live.status === 'pending')
        : true
      return { ...prev, [callId]: !defaultCollapsed }
    })
  }, [activeTools])

  const applyToolCollapse = useCallback(
    (tools: ToolCallbackItem[]): ToolCallbackItem[] =>
      tools.map((t) => {
        if (Object.prototype.hasOwnProperty.call(toolCollapse, t.callId)) {
          return { ...t, collapsed: toolCollapse[t.callId] }
        }
        if (t.status === 'running' || t.status === 'pending') {
          return { ...t, collapsed: false }
        }
        return { ...t, collapsed: true }
      }),
    [toolCollapse],
  )

  const messageRoleId = sessions.find(session => session.id === activeSessionId)?.roleId
  const messagePersonaName = messageRoleId && messageRoleId !== activeRoleId
    ? protagonistNames[messageRoleId] || '伙伴'
    : currentPersonaName || '伙伴'

  const rawQuote = companionFirstContact?.quote
  const coldStart = buildColdStartCopy({
    name: currentPersonaName,
    description: companionBlurb,
    quote: rawQuote === '我要成为海贼王的男人！' ? '我是要成为海贼王的男人！' : rawQuote,
    firstContact: showFirstContact ? companionFirstContact : undefined,
  })

  // 全屏导航不能销毁项目工作区：保留固定位置的产品子树，仅隐藏；项目 key 才定义资源归属。
  const standaloneView = activeView === 'settings' || activeView === 'playground' || activeView === 'debug'

  // 空态首屏时将输入框居中嵌入 ChatWelcome，对话开始后落回底部；两处共享同一份输入区子树避免重复维护。
  const chatComposerInner = (
    <>
      {/* @mention 弹窗 */}
      {mentionOpen && (
        <MentionPopup
          query={mentionQuery}
          anchor={mentionAnchor}
          onSelect={(entry) => {
            const before = input.slice(0, mentionStartPos - 1)
            const after = input.slice(inputRef.current?.selectionStart ?? input.length)
            const tag = `@${entry.name} `
            setInput(before + tag + after)
            setMentionedFiles(prev => {
              if (prev.some(f => f.path === entry.path)) return prev
              return [...prev, { name: entry.name, path: entry.path }]
            })
            setMentionOpen(false)
            setTimeout(() => inputRef.current?.focus(), 0)
          }}
          onClose={() => setMentionOpen(false)}
        />
      )}

      {/* 输入卡片 */}
      {modeChangeNotice && (
        <div className="mb-2 flex items-center justify-between rounded-md border px-3 py-2 text-xs" style={{ borderColor: 'var(--warning)', color: 'var(--text-secondary)', background: 'var(--bg-secondary)' }}>
          <span>{modeChangeNotice}</span>
          <button onClick={() => setModeChangeNotice(null)} title="关闭提示" style={{ color: 'var(--text-muted)' }}><X size={13} /></button>
        </div>
      )}
      <ChatComposer
        inputRef={inputRef}
        inputProps={{
          value: input,
          onChange: (e) => {
            const val = e.target.value
            setInput(val)
            setSlashDismissed(false)
            const pos = e.target.selectionStart ?? val.length
            const charBefore = val[pos - 1]
            const charBeforeThat = pos >= 2 ? val[pos - 2] : ' '
            if (charBefore === '@' && (charBeforeThat === ' ' || charBeforeThat === '\n' || pos === 1)) {
              const rect = e.target.getBoundingClientRect()
              const popupHeight = 260
              setMentionAnchor({ top: Math.max(8, rect.top - popupHeight - 8), left: rect.left })
              setMentionStartPos(pos)
              setMentionQuery('')
              setMentionOpen(true)
            } else if (mentionOpen && mentionStartPos > 0) {
              const query = val.slice(mentionStartPos, pos)
              if (query.includes(' ') || query.includes('\n') || pos < mentionStartPos) {
                setMentionOpen(false)
              } else {
                setMentionQuery(query)
              }
            }
          },
          onKeyDown: handleKeyDown,
          onPaste: (e) => {
            handlePaste(e)
            const files = e.clipboardData?.files
            if (files && files.length > 0) {
              const hasNonImage = Array.from(files).some(f => !f.type.startsWith('image/'))
              if (hasNonImage) {
                e.preventDefault()
                void handleFileAttach(Array.from(files).filter(f => !f.type.startsWith('image/')))
              }
            }
          },
          placeholder: isStreaming
            ? '回复中，输入内容按回车加入待发送队列…'
            : attachedFiles.length > 0
              ? '描述附件内容或输入问题...'
              : currentProject
                ? `和${currentPersonaName || '伙伴'}说说，或输入 @ 引用项目文件…`
                : `和${currentPersonaName || '伙伴'}说说…`,
        }}
        streaming={isStreaming}
        sendDisabled={!input.trim() && pendingImages.length === 0 && attachedFiles.length === 0 && mentionedFiles.length === 0 && pendingAnnotations.length === 0}
        canQueue={Boolean(input.trim())}
        onQueue={() => { void sendMessage() }}
        floatingOverlay={(() => {
          if (mentionOpen || slashDismissed) return null
          const slashQuery = parseSlashPopupQuery(input)
          if (slashQuery === null) return null
          return (
            <SlashCommandPopup
              query={slashQuery}
              commands={slashCommands}
              onSelect={(item) => { void executeSlashCommand(item) }}
              onClose={() => setSlashDismissed(true)}
            />
          )
        })()}
        modelLabel={currentModel || '未配置模型'}
        onSend={() => { void sendMessage() }}
        onStop={() => {
          manualAbortRef.current = true
          void window.electronAPI.chat.abort(activeSessionId || undefined)
        }}
        onAttach={() => {
          const inp = document.createElement('input')
          inp.type = 'file'
          inp.multiple = true
          inp.onchange = () => { if (inp.files) void handleFileAttach(inp.files) }
          inp.click()
        }}
        onImageGenerate={() => {
          setInput((current) => current.trim() || buildImageDraftPrompt())
          setTimeout(() => inputRef.current?.focus(), 0)
        }}
        prefix={(
          <>
            {goalMode && (
              <div
                data-testid="chat-goal-mode-banner"
                className="mb-2 flex items-center gap-2 rounded-[var(--radius-sm)] border px-2.5 py-1 text-[12px]"
                style={{
                  borderColor: 'color-mix(in srgb, var(--accent) 30%, var(--border-subtle))',
                  background: 'color-mix(in srgb, var(--accent-subtle) 55%, transparent)',
                }}
              >
                <Target size={13} className="shrink-0" style={{ color: 'var(--accent-fg)' }} aria-hidden="true" />
                <span className="font-medium" style={{ color: 'var(--accent-fg)' }}>目标模式</span>
                <span className="min-w-0 flex-1 truncate text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  持续分步推进并自检，直到验收达标
                </span>
                <Tooltip label="退出目标模式" side="top" align="center">
                  <IconButton
                    label="退出目标模式"
                    title=""
                    size={24}
                    onClick={() => setGoalMode(false)}
                    className="text-[var(--text-muted)]"
                  >
                    <X size={13} aria-hidden="true" />
                  </IconButton>
                </Tooltip>
              </div>
            )}
            {queuedMessages.length > 0 && (
              <div
                data-testid="chat-queued-messages"
                className="mb-2 flex flex-col gap-1 border-b pb-2"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                {queuedMessages.map((item) => (
                  <div
                    key={item.id}
                    className="flex min-w-0 items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1 text-[12px]"
                    style={{ background: 'color-mix(in srgb, var(--bg-secondary) 60%, transparent)' }}
                  >
                    <span className="shrink-0 text-[11px]" style={{ color: 'var(--accent-fg)' }}>
                      待发送
                    </span>
                    <span className="min-w-0 flex-1 truncate" style={{ color: 'var(--text-primary)' }}>
                      {item.text}
                    </span>
                    {!isStreaming && (
                      <Tooltip label="立即发送" side="top" align="center">
                        <IconButton
                          label="立即发送"
                          title=""
                          size={24}
                          onClick={() => {
                            manualAbortRef.current = false
                            setQueuedMessages((prev) => prev.filter((q) => q.id !== item.id))
                            void sendMessage(item.text)
                          }}
                          className="text-[var(--text-muted)]"
                        >
                          <ArrowUp size={13} aria-hidden="true" />
                        </IconButton>
                      </Tooltip>
                    )}
                    <Tooltip label="取消排队" side="top" align="center">
                      <IconButton
                        label="取消排队"
                        title=""
                        size={24}
                        onClick={() => setQueuedMessages((prev) => prev.filter((q) => q.id !== item.id))}
                        className="text-[var(--text-muted)] hover:!text-[var(--danger)]"
                      >
                        <X size={13} aria-hidden="true" />
                      </IconButton>
                    </Tooltip>
                  </div>
                ))}
              </div>
            )}
            <ChatAnnotationChip items={pendingAnnotations} />
            <ChatAttachmentTray
            images={pendingImages.map((img, idx) => ({ id: `${img.fileName ?? 'image'}-${idx}`, src: img.dataUrl, fileName: img.fileName || 'image.png' }))}
            files={[
              ...attachedFiles.map((f, idx) => ({ id: `att-${f.name}-${idx}`, name: f.name, sizeBytes: f.content?.length })),
              ...mentionedFiles.map((f) => ({ id: `mention-${f.path}`, name: f.name })),
            ]}
            onRemoveImage={(idx) => setPendingImages(prev => prev.filter((_, i) => i !== idx))}
            onRemoveFile={(idx) => {
              if (idx < attachedFiles.length) {
                setAttachedFiles(prev => prev.filter((_, i) => i !== idx))
              } else {
                const target = mentionedFiles[idx - attachedFiles.length]
                if (target) setMentionedFiles(prev => prev.filter(x => x.path !== target.path))
              }
            }}
          />
          </>
        )}
        approvalControl={<ChatApprovalControl value={approvalMode} onChange={async mode => {
          if (!window.electronAPI) throw new Error('Settings unavailable')
          await window.electronAPI.settings.set('executionMode', mode)
          setApprovalMode(mode)
        }} />}
        projectControl={(
          <div className="relative">
            <button
              type="button"
              onClick={async (e) => {
                e.stopPropagation()
                if (!projectMenuOpen) {
                  const list = await window.electronAPI?.project.list()
                  if (list) setRecentProjects(list)
                }
                setProjectMenuOpen(!projectMenuOpen)
              }}
              className={`flex h-6 cursor-pointer select-none items-center gap-1.5 rounded-md px-2 text-[12px] transition hover:bg-[var(--hover-overlay)] hover:text-[var(--text-primary)] ${currentProject ? 'text-[var(--text-secondary)]' : 'text-[var(--text-muted)] opacity-75 hover:opacity-100'}`}
            >
              <Folder size={13} style={{ color: 'var(--text-muted)' }} />
              <span>{currentProject?.name || '选择工作区'}</span>
              <ChevronDown size={10} style={{ color: 'var(--text-muted)' }} />
            </button>

            <PopoverSurface
              open={projectMenuOpen}
              onClose={() => setProjectMenuOpen(false)}
              placement="top-left"
              role="menu"
              ariaLabel="项目目录"
              closeOnOutsideClick={false}
              className="mb-1 w-56"
            >
                <div className="px-2.5 pb-1.5 pt-1 text-[10px]" style={{ color: 'var(--text-muted)' }}>项目目录</div>

                {recentProjects.map((proj) => {
                  const active = currentProject?.path === proj.path
                  return (
                    <FloatingMenuItem
                      key={proj.path}
                      active={active}
                      title={proj.path}
                      icon={<Folder size={12} />}
                      trailing={active ? <Check size={12} style={{ color: 'var(--accent-fg)' }} /> : undefined}
                      onClick={(e) => {
                        e.stopPropagation()
                        setProjectMenuOpen(false)
                        if (active) return
                        runWithWorkspaceGuard('切换项目', () => {
                          void window.electronAPI.project.set(proj.path).then(() => {
                            setCurrentProject(proj)
                          })
                        })
                      }}
                    >
                      {proj.name}
                    </FloatingMenuItem>
                  )
                })}

                <div className="mx-1.5 my-1 h-px" style={{ background: 'var(--border-subtle)' }} />

                <FloatingMenuItem
                  icon={<FolderOpen size={12} />}
                  onClick={(e) => {
                    e.stopPropagation()
                    setProjectMenuOpen(false)
                    runWithWorkspaceGuard('切换项目', () => {
                      void window.electronAPI.project.browse().then(async (result) => {
                        if (result) {
                          setCurrentProject(result)
                          const list = await window.electronAPI.project.list()
                          if (list) setRecentProjects(list)
                        }
                      })
                    })
                  }}
                >
                  添加新项目
                </FloatingMenuItem>

                <FloatingMenuItem
                  icon={<Ban size={12} />}
                  onClick={(e) => {
                    e.stopPropagation()
                    setProjectMenuOpen(false)
                    runWithWorkspaceGuard('关闭当前项目', () => {
                      void window.electronAPI.project.set(null).then(() => {
                        setCurrentProject(null)
                        setRightDockCollapsed(false)
                        setShowFileBrowser(false)
                      })
                    })
                  }}
                >
                  不使用项目
                </FloatingMenuItem>
            </PopoverSurface>
          </div>
        )}
        modelControl={(
          <div className="relative">
            <button
              type="button"
              data-testid="chat-current-model"
              title={currentModel || '未配置模型'}
              onClick={async (e) => {
                e.stopPropagation()
                if (!modelMenuOpen) {
                  await refreshAvailableChatModels()
                }
                setModelMenuOpen(!modelMenuOpen)
              }}
              className="flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-[12px] text-[var(--text-secondary)] transition hover:bg-[var(--hover-overlay)] hover:text-[var(--text-primary)]"
            >
              <span className="max-w-40 truncate">{currentModel || '未配置模型'}</span>
              <ChevronDown size={11} style={{ color: 'var(--text-muted)' }} />
            </button>

            <ChatModelSwitcherMenu
              open={modelMenuOpen}
              currentModel={currentModel}
              primaryModels={chatModelGroups.primaryModels}
              otherModels={chatModelGroups.otherModels}
              activePrimary={chatModelGroups.activePrimary}
              onSelectModel={async (item) => {
                try {
                  const s = await window.electronAPI.settings.get()
                  const nextRoutes = promoteChatModelInRoutes(s.modelRoutes || '[]', item)
                  await window.electronAPI.settings.saveModelConfiguration({
                    connections: s.modelConnections || '[]',
                    routes: JSON.stringify(nextRoutes),
                  })
                  setCurrentModel(item.model)
                  await refreshAvailableChatModels()
                } catch {
                  toast('切换模型失败，请前往模型设置检查连接', 'error')
                }
                setModelMenuOpen(false)
              }}
              onOpenSettings={openModelSettings}
              onClose={() => setModelMenuOpen(false)}
            />
          </div>
        )}
      />
    </>
  )

  return (
    <>
    <div aria-hidden="true" className="theme-reveal-aura" />
    <div className="app-shell relative flex h-screen" style={{ display: standaloneView ? 'none' : undefined, background: 'var(--bg-primary)', color: 'var(--text-primary)' }}>
      {/* 全宽固定氛围底图：Chat 与人物世界共享左侧栏强磨砂透色；人物世界右侧保持不透明底色防与头图重影 */}
      {chatBackdropEnabled && (activeView === 'chat' || isWorldView(activeView)) ? (
        <CompanionSceneBackdrop roleId={activeRoleId} bannerSrc={roleBanners[activeRoleId] ?? companionBanner} opacity={chatBackdropOpacity} />
      ) : null}
      {/* ── Primary 侧栏（Alice 壳） ── */}
      {/*
       * 侧栏保留在 DOM 中，只动画外层轨道的宽度和位移。
       * 这样展开 / 收起不会靠卸载造成硬切，同时 ResizeHandle 会和侧栏一起进退。
       */}
      {/* 最左 48px 极窄图标导轨：顶部伙伴头像 + 对话 + 用户可自定义生活快捷入口 + 底部系统/开发入口 */}
      <NavigationRail
        personaName={currentPersonaName}
        avatarSrc={roleAvatars[activeRoleId] ?? companionAvatar}
        activeRoleId={activeRoleId}
        statusSummary={companionStatusSummary}
        statusMetrics={companionStatusMetrics}
        protagonists={protagonistList.map((role) => ({
          id: role.id,
          name: role.name,
          avatarSrc: roleAvatars[role.id] ?? null,
        }))}
        onSwitchRole={(roleId) => {
          void window.electronAPI?.companion.requestSwitch(roleId).then((res) => {
            if (!res) return
            if (res.ok) {
              if (res.reacquaint?.toast) toast(res.reacquaint.toast, 'info')
            } else if (res.code === 'SESSION_ACTIVE') {
              toast('当前正在回复中，请稍后再切换伙伴', 'info')
            } else if (res.code !== 'ALREADY_ACTIVE') {
              toast('切换伙伴失败，请稍后重试', 'error')
            }
          }).catch(() => {
            toast('切换伙伴失败，请稍后重试', 'error')
          })
        }}
        activeView={activeView}
        activeWorldTab={worldTab}
        worldShortcuts={railWorldShortcuts}
        onChangeWorldShortcuts={(next) => {
          setRailWorldShortcuts(next)
          saveRailWorldShortcuts(next)
        }}
        onOpenShelf={openRoleShelf}
        onNavigate={(view) => {
          if (isWorldView(view) || view === 'world') {
            setWorldTab(worldTabFromView(view === 'world' ? 'world' : view))
            setActiveView('world')
            return
          }
          setActiveView(view)
        }}
        onOpenWorldTab={(tab) => {
          setWorldTab(tab)
          setActiveView('world')
        }}
        developerMode={developerMode}
        unreadMomentsCount={unreadMomentsCount}
        activeBgTaskCount={activeBgTaskCount}
        frosted={chatBackdropEnabled && (activeView === 'chat' || isWorldView(activeView))}
        showRightBorder={!(sidebarOpen && activeView === 'chat')}
      />

      {/* 旁侧会话抽屉：切进人物世界时自动收起留出宽屏画布，回对话自动恢复 */}
      {(() => {
        const showSessionSidebar = sidebarOpen && activeView === 'chat'
        return (
      <div
        ref={sidebarShellRef}
        className="sidebar-transition relative z-[1] flex min-h-0 shrink-0 overflow-hidden"
        style={{
          width: showSessionSidebar ? sidebarWidth + 1 : 0,
          opacity: showSessionSidebar ? 1 : 0,
          transform: showSessionSidebar ? undefined : 'translateX(-12px)',
          pointerEvents: showSessionSidebar ? 'auto' : 'none',
        }}
        aria-hidden={!showSessionSidebar}
        inert={!showSessionSidebar}
        data-open={showSessionSidebar}
        data-testid="sidebar-transition-shell"
      >
        <PrimarySidebar
          collapseControlPlacement="header"
          showFooter={false}
          showBrandAvatar={false}
          frosted={chatBackdropEnabled && (activeView === 'chat' || isWorldView(activeView))}
          developerMode={developerMode}
          personaName={currentPersonaName}
          personaBlurb={companionBlurb || '越探索，越着迷。'}
          avatarSrc={companionAvatar}
          activeView={activeView}
          activeSessionId={activeSessionId}
          sessionGroups={sessionGroups}
          sessionPreviews={sessionPreviews}
          pinnedIds={pinnedIds}
          bgStreamingSessionId={bgStreamingSessionId}
          activeBgTaskCount={activeBgTaskCount}
          unreadMomentsCount={unreadMomentsCount}
          sidebarSearchOpen={sidebarSearchOpen}
          sessionFilter={sessionFilter}
          sessionFilterRef={sessionFilterRef}
          renamingId={renamingId}
          renameValue={renameValue}
          width={sidebarWidth}
          onOpenShelf={openRoleShelf}
          onCreateSession={() => { setActiveView('chat'); void createNewSession() }}
          onToggleSearch={() => {
            setSidebarSearchOpen((v) => !v)
            setTimeout(() => sessionFilterRef.current?.focus(), 50)
          }}
          onSessionFilterChange={setSessionFilter}
          onCloseSearch={() => { setSidebarSearchOpen(false); setSessionFilter('') }}
          onSelectSession={(id) => { setActiveView('chat'); void switchSession(id) }}
          onStartRename={(id, title) => { setRenamingId(id); setRenameValue(title) }}
          onRenameChange={setRenameValue}
          onCommitRename={() => { void commitRename() }}
          onCancelRename={() => setRenamingId(null)}
          onDeleteSession={(id) => { void deleteSession(id) }}
          onContextMenu={(e, sessionId) => {
            e.preventDefault()
            setContextMenu({ x: e.clientX, y: e.clientY, sessionId })
          }}
          onNavigate={(view) => {
            if (isWorldView(view) || view === 'world') {
              setWorldTab(worldTabFromView(view === 'world' ? 'world' : view))
              setActiveView('world')
              return
            }
            setActiveView(view)
          }}
          onCollapse={() => {
            sidebarAutoCollapsedRef.current = false
            manualSidebarWithDockRef.current = false
            setSidebarOpen(false)
          }}
        />
        <ResizeHandle
          orientation="vertical"
          title="拖动调整侧栏宽度"
          onDelta={(dx) => setSidebarWidth((w) => w + dx)}
        />
      </div>
        )
      })()}

      {/* 会话右键菜单 */}
      {contextMenu && (
        <div
          className="fixed inset-0 z-[var(--z-popover)]"
          onClick={() => setContextMenu(null)}
          onContextMenu={(e) => { e.preventDefault(); setContextMenu(null) }}
        >
          <PopoverSurface
            open={Boolean(contextMenu)}
            onClose={() => setContextMenu(null)}
            placement="fixed"
            role="menu"
            ariaLabel="会话操作菜单"
            closeOnOutsideClick={false}
            style={{ left: contextMenu.x, top: contextMenu.y, minWidth: 160 }}
          >
            {[
              { label: '重命名', action: () => { const s = sessions.find(s => s.id === contextMenu.sessionId); if (s) { setRenamingId(s.id); setRenameValue(s.title) }; setContextMenu(null) } },
              { label: pinnedIds.includes(contextMenu.sessionId) ? '取消置顶' : '置顶', action: () => { void togglePin(contextMenu.sessionId); setContextMenu(null) } },
              { label: '重新生成标题', action: () => { void regenerateTitle(contextMenu.sessionId); setContextMenu(null) } },
              { label: '删除', action: () => { void deleteSession(contextMenu.sessionId); setContextMenu(null) }, danger: true },
            ].map((item) => (
              <FloatingMenuItem
                key={item.label}
                danger={'danger' in item && Boolean(item.danger)}
                className="text-[13px]"
                onClick={item.action}
              >
                {item.label}
              </FloatingMenuItem>
            ))}
          </PopoverSurface>
        </div>
      )}

      {/* ── 主区域 ── */}
      <div className={`${activeView === 'chat' ? 'chat-shape-scope ' : ''}${isRightDockFullscreen ? 'hidden ' : 'flex '}relative z-[1] min-w-0 flex-1 flex-col overflow-hidden`} style={activeView === 'chat' ? layoutProfileStyle('chat') : undefined}>
        {/* 收起侧栏后的展开按钮：常驻于主区域左上角，覆盖 Chat / 人物世界 / 记忆 / 技能全部视图 */}
        {activeView === 'chat' && !sidebarOpen && sidebarReopenReady && (
          <IconButton
            ref={sidebarReopenRef}
            size={32}
            label="展开侧栏"
            onClick={() => {
              sidebarAutoCollapsedRef.current = false
              if (dockActive) manualSidebarWithDockRef.current = true
              setSidebarReopenReady(false)
              setSidebarOpen(true)
              requestAnimationFrame(() => sidebarShellRef.current?.querySelector<HTMLButtonElement>('button[aria-label="收起侧栏"]')?.focus())
            }}
            className="pointer-events-auto absolute left-3 top-3 z-[var(--z-floating)] hover:bg-[var(--hover-overlay)]"
            style={{ color: 'var(--text-muted)' }}
            title="展开侧边栏 (Ctrl+B)"
          >
            <PanelLeftOpen size={16} />
          </IconButton>
        )}
        {/* Chat 工具槽常驻，避免工作区入口随项目或聊天阶段消失；其它全页视图仍自带导航。 */}
        {activeView === 'chat' && (
          <div data-testid="chat-toolbar" className="pointer-events-none absolute inset-x-0 top-0 z-10 flex h-12 items-center justify-end gap-1 px-3">
            <div className="min-w-0 flex-1" aria-hidden="true" />
            {developerMode && (
              <Tooltip label={chatDebugOpen ? '收起调用链' : '对话调用链'} side="bottom" align="end">
                <IconButton
                  onClick={() => {
                    const next = !chatDebugOpen
                    setChatDebugOpen(next)
                    if (next && showFileBrowser && !rightDockCollapsed) {
                      setRightDockCollapsed(true)
                    }
                  }}
                  size={32}
                  data-testid="chat-debug-toggle"
                  className="pointer-events-auto relative transition hover:bg-[var(--hover-overlay)]"
                  style={{
                    color: chatDebugOpen ? 'var(--accent-fg)' : 'var(--text-muted)',
                    background: chatDebugOpen ? 'var(--accent-subtle)' : undefined,
                  }}
                  aria-expanded={chatDebugOpen}
                  label={chatDebugOpen ? '收起对话调用链' : '对话调用链'}
                  title=""
                >
                  <ListTree size={16} />
                </IconButton>
              </Tooltip>
            )}
            <Tooltip
              label={workspaceDirtyCount > 0 ? `工作区 · ${workspaceDirtyCount} 未保存` : (showFileBrowser && !rightDockCollapsed ? '收起工作区' : '打开工作区')}
              side="bottom"
              align="end"
            >
              <IconButton
                onClick={() => {
                  if (!showFileBrowser) {
                    setChatDebugOpen(false)
                    setShowFileBrowser(true)
                    setRightDockCollapsed(false)
                  } else {
                    const nextCollapsed = !rightDockCollapsed
                    if (!nextCollapsed) setChatDebugOpen(false)
                    setRightDockCollapsed(nextCollapsed)
                  }
                }}
                size={32}
                className="pointer-events-auto relative mr-2 transition hover:bg-[var(--hover-overlay)]"
                style={{
                  color: showFileBrowser && !rightDockCollapsed ? 'var(--accent-fg)' : 'var(--text-muted)',
                  background: showFileBrowser && !rightDockCollapsed ? 'var(--accent-subtle)' : undefined,
                }}
                aria-expanded={showFileBrowser && !rightDockCollapsed}
                aria-controls="chat-right-dock"
                label={showFileBrowser && !rightDockCollapsed ? '收起工作区' : '打开工作区'}
                title=""
              >
                <PanelRight size={16} />
                {workspaceDirtyCount > 0 && (!showFileBrowser || rightDockCollapsed) && (
                  <span
                    className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full"
                    style={{ background: 'var(--warning)' }}
                    aria-hidden="true"
                  />
                )}
              </IconButton>
            </Tooltip>
            {(() => {
              const session = sessions.find((item) => item.id === activeSessionId)
              const sessionRole = session?.roleId
              const isSummon = session?.sessionKind === 'summon'
              const mismatched = Boolean(sessionRole && sessionRole !== activeRoleId && !isSummon)
              if (!isSummon && !mismatched) return null
              const title = isSummon
                ? '召唤子会话：已装载对方人设，不推进其生活世界'
                : '此会话绑定旧主角；生活世界已是新活跃主角'
              return (
                <span className="pointer-events-auto rounded-full px-2 py-1 text-[10px]" style={{ color: 'var(--warning)', background: 'color-mix(in srgb, var(--warning) 10%, transparent)' }} title={title}>
                  {isSummon ? '召唤会话' : '会话角色已变化'}
                </span>
              )
            })()}
          </div>
        )}

        {activeView !== 'chat' && (
          <div className="view-transition flex flex-1 flex-col overflow-hidden" style={{ background: 'var(--bg-primary)' }}>
            {isWorldView(activeView) ? (
              <WorldHub
                profile={{
                  name: currentPersonaName,
                  description: companionBlurb,
                  statusSummary: companionStatusSummary,
                  statusMetrics: companionStatusMetrics,
                  avatarSrc: roleAvatars[activeRoleId] ?? companionAvatar,
                  bannerSrc: roleBanners[activeRoleId] ?? companionBanner,
                }}
                roleId={activeRoleId}
                onTakeToChat={({ text }: { text: string }) => {
                  setActiveView('chat')
                  setInput(text)
                  requestAnimationFrame(() => {
                    const el = inputRef.current
                    if (!el) return
                    el.focus()
                    const end = el.value.length
                    el.setSelectionRange(end, end)
                  })
                }}
                allowAssetEditing={false}
                onGenerateAssetImage={(asset) => {
                  setActiveView('chat')
                  setInput(buildWorldAssetImageDraftPrompt(asset))
                  requestAnimationFrame(() => {
                    const el = inputRef.current
                    if (!el) return
                    el.focus()
                    const end = el.value.length
                    el.setSelectionRange(end, end)
                  })
                }}
                tab={activeView === 'world' ? worldTab : worldTabFromView(activeView)}
                onTabChange={(t) => {
                  setWorldTab(t)
                  setActiveView('world')
                }}
                onClose={() => setActiveView('chat')}
                onOpenSession={(sid) => { void openSummonSession(sid) }}
                onOpenShelf={openRoleShelf}
                unreadMomentsCount={unreadMomentsCount}
                enableImagePreview
                recentByRole={Object.fromEntries(
                  sessions
                    .filter((s) => s.sessionKind === 'summon' && s.roleId)
                    .sort((a, b) => b.updatedAt - a.updatedAt)
                    .reduce<Array<[string, { sessionId: string; title: string; updatedAt: number }]>>((acc, s) => {
                      const rid = s.roleId!
                      if (acc.some(([id]) => id === rid)) return acc
                      acc.push([rid, { sessionId: s.id, title: s.title, updatedAt: s.updatedAt }])
                      return acc
                    }, []),
                )}
              />
            ) : activeView === 'scheduler' ? (
              <SchedulerPanel />
            ) : (
              <div className="scrollbar-hover flex-1 overflow-y-auto">
                {activeView === 'skills' && (
                  <SkillsPanel visible={true} />
                )}
                {activeView === 'memory' && (
                  <MemoryPanel onClose={() => setActiveView('chat')} />
                )}
              </div>
            )}
          </div>
        )}

        {/* 搜索栏 */}
        {activeView === 'chat' && searchOpen && (
          <div className="flex h-9 items-center gap-2 border-b px-3" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-secondary)' }}>
            <Search size={14} style={{ color: 'var(--text-muted)' }} />
            <TextField
              ref={searchInputRef}
              appearance="embedded"
              aria-label="搜索消息"
              value={searchQuery}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSearchQuery(e.target.value)}
              placeholder="搜索消息..."
              className="min-w-0 flex-1 text-[13px]"
            />
            {searchQuery && (
              <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {visibleMessages.filter(m => m.content.toLowerCase().includes(searchQuery.toLowerCase())).length} 条
              </span>
            )}
            <button onClick={() => { setSearchOpen(false); setSearchQuery('') }} className="rounded p-0.5 text-xs transition" style={{ color: 'var(--text-muted)' }} onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--text-secondary)')} onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--text-muted)')}><X size={14} /></button>
          </div>
        )}

        {/* 消息列表 + 左侧轮次跳转导航轨 */}
        {activeView === 'chat' && <div className="relative z-0 flex min-h-0 flex-1 flex-col">
        <ChatTurnRail
          turns={userTurns}
          activeTurnId={activeTurnId ?? userTurns[userTurns.length - 1]?.id ?? null}
          onJumpToTurn={jumpToTurn}
        />
        <div
          ref={chatContainerRef}
          data-testid="chat-messages"
          onScroll={handleChatScroll}
          className={`scrollbar-hover scrollbar-stable relative flex-1 select-text overflow-y-auto ${dragOver ? 'ring-2 ring-inset ring-[var(--accent)]' : ''}`}
          style={dragOver ? { ['--tw-ring-color' as string]: 'var(--accent)' } as React.CSSProperties : {}}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); if (e.dataTransfer.files.length) void handleFileAttach(e.dataTransfer.files) }}
        >
          <div className={`relative z-[1] flex min-h-full flex-col ${LAYOUT_CLASSES.gutter} ${LAYOUT_CLASSES.block}`}>
          <div className="mx-auto flex min-h-full w-full flex-1 flex-col" style={{ maxWidth: 'var(--layout-width)' }} data-testid="chat-content">
            {/* 欢迎屏 — 无头像时段问候 + 角色台词 + 居中输入框（上盖托盘）+ 等宽毛玻璃朋友圈悬浮切片卡 */}
            {messages.length === 0 && (
              <div className="flex flex-1 flex-col items-center justify-center pt-[clamp(36px,7vh,72px)] pb-6">
                <ChatWelcome
                  title={coldStart.title}
                  subtitle={coldStart.subtitle}
                  roleName={currentPersonaName}
                  composer={(
                    <div
                      className="relative z-[var(--z-floating)] w-full"
                      style={{ ...layoutProfileStyle('chat'), background: 'transparent' }}
                      data-testid="chat-composer-area"
                    >
                      {chatComposerInner}
                    </div>
                  )}
                  latestMoment={latestWelcomeMoment ? {
                    ...latestWelcomeMoment,
                    onOpen: () => { setWorldTab('moments'); setActiveView('world') },
                    onTalkAbout: () => {
                      const snippet = latestWelcomeMoment.text.length > 60
                        ? `${latestWelcomeMoment.text.slice(0, 60)}…`
                        : latestWelcomeMoment.text
                      const draft = `聊聊你刚发的这条动态：「${snippet}」`
                      setInput(draft)
                      requestAnimationFrame(() => {
                        const el = inputRef.current
                        if (el) {
                          el.focus()
                          el.setSelectionRange(draft.length, draft.length)
                        }
                      })
                    },
                  } : null}
                  onGreet={() => { void sendMessage('你好，介绍一下你自己') }}
                  onPlanDay={() => { void sendMessage('今天打算怎么过？陪我想想。') }}
                  onAskRecent={() => { void sendMessage('最近在忙啥呢？跟我聊聊。') }}
                  onOpenWorld={() => { setWorldTab('moments'); setActiveView('world') }}
                />
              </div>
            )}

            {/* 消息流 — Alice 壳 Phase B（多轮工具任务完成后默认折叠过程，只留最后一轮最终回复与外露生图） */}
            <div className={LAYOUT_CLASSES.section}>
              {groupVisibleMessages(visibleMessages).map((entry) => {
                const isUser = entry.kind === 'user'
                const msg = isUser ? entry.msg : entry.finalMsg
                const intermediateSteps = isUser ? [] : entry.intermediate
                const hasMultiTurnProcess = intermediateSteps.length > 0
                const isSearchMatch = searchQuery && (
                  msg.content.toLowerCase().includes(searchQuery.toLowerCase())
                  || intermediateSteps.some((step) => step.content.toLowerCase().includes(searchQuery.toLowerCase()))
                )
                const dimmed = searchQuery && !isSearchMatch
                const isLastMsg = (isUser ? entry.visibleIndex : entry.lastVisibleIndex) === visibleMessages.length - 1
                const showThinkingBeforeMsg = !isUser && isLastMsg && reasoning.chunks.length > 0
                const isRunStreaming = !isUser && isStreaming && isLastMsg
                const processExpanded = hasMultiTurnProcess && (isRunStreaming || Boolean(expandedProcessRuns[msg.id]))
                const intermediateResolved = hasMultiTurnProcess
                  ? intermediateSteps.map((step) => ({
                      step,
                      tools: applyToolCollapse(
                        resolveToolsForAssistant(step, messages, {
                          liveHostId: liveToolHostId,
                          liveTools: activeTools,
                          expandHistoric: false,
                        }),
                      ),
                    }))
                  : []
                const allIntermediateTools = intermediateResolved.flatMap((item) => item.tools)
                const intermediateImageTools = allIntermediateTools.filter((item) => Boolean(item.generatedImages?.length))
                const turnTools = isUser
                  ? []
                  : applyToolCollapse(
                      resolveToolsForAssistant(msg, messages, {
                        liveHostId: liveToolHostId,
                        liveTools: activeTools,
                        expandHistoric: false,
                      }),
                    )
                const fileArtifacts = isUser
                  ? []
                  : extractWrittenFileArtifacts([...allIntermediateTools, ...turnTools], currentProject?.path ?? null)
                const navigateToWorldTab = (targetTab: 'moments' | 'culture' | 'wardrobe' | 'home' | 'footprints') => {
                  setActiveView('world')
                  setWorldTab(targetTab)
                }

                const isLastAssistantMsg = !isUser && messages[messages.length - 1]?.id === msg.id && !isStreaming

                return (
                  <div
                    key={msg.id}
                    data-chat-turn-id={isUser ? msg.id : undefined}
                    className={`animate-fade-in-up group ${dimmed ? 'opacity-20' : ''} ${isSearchMatch ? 'rounded-md ring-1 ring-[var(--accent)]' : ''}`}
                    style={isSearchMatch ? { ['--tw-ring-color' as string]: 'var(--accent)', ['--tw-ring-opacity' as string]: '0.3' } as React.CSSProperties : {}}
                  >
                    <ChatMessageFrame
                      role={isUser ? 'user' : 'assistant'}
                      name={messagePersonaName}
                      avatarSrc={isUser ? undefined : ((messageRoleId ? roleAvatars[messageRoleId] : undefined) ?? roleAvatars[activeRoleId] ?? companionAvatar)}
                      showUserAvatar={false}
                      timestamp={msg.timestamp}
                      editing={isUser && editingMsgId === msg.id}
                      actions={isUser ? (
                        editingMsgId === msg.id ? null : (
                          <div className="absolute -bottom-7 right-1 flex items-center gap-1.5 opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100">
                            {msg.content && (
                              <MsgBtn onClick={() => copyToClipboard(msg.content, msg.id)} title="复制">
                                {copiedId === msg.id ? <Check size={14} /> : <Copy size={14} />}
                              </MsgBtn>
                            )}
                            {!isStreaming && (
                              <>
                                <MsgBtn onClick={() => { setEditingMsgId(msg.id); setEditingContent(msg.content) }} title="编辑"><Pencil size={14} /></MsgBtn>
                                <MsgBtn onClick={async () => {
                                  if (!activeSessionId) return
                                  const forked = await window.electronAPI?.session.fork(activeSessionId, msg.id)
                                  if (forked) {
                                    const list = await window.electronAPI?.session.list() || []
                                    setSessions(list)
                                    setActiveSessionId(forked.id)
                                    setMessages(forked.messages)
                                  }
                                }} title="分支"><GitBranch size={14} /></MsgBtn>
                                <MsgBtn onClick={async () => {
                                  setMessages(prev => prev.filter(m => m.id !== msg.id))
                                  await window.electronAPI?.session.deleteMessage(msg.id)
                                }} title="删除" danger><Trash2 size={14} /></MsgBtn>
                              </>
                            )}
                          </div>
                        )
                      ) : (
                        <div className={`absolute -bottom-7 left-0 flex items-center gap-1.5 transition group-hover:opacity-100 group-focus-within:opacity-100 ${isLastAssistantMsg ? 'opacity-65' : 'opacity-0'}`}>
                          {msg.content && (
                            <>
                              <MsgBtn onClick={() => copyToClipboard(msg.content, msg.id)} title="复制">
                                {copiedId === msg.id ? <Check size={14} /> : <Copy size={14} />}
                              </MsgBtn>
                              <MsgBtn onClick={() => speakText(msg.content)} title="朗读"><Volume2 size={14} /></MsgBtn>
                              {isLastAssistantMsg && (
                                <MsgBtn onClick={() => regenerateLastResponse()} title="重新生成"><RefreshCw size={14} /></MsgBtn>
                              )}
                            </>
                          )}
                          {!isStreaming && (
                            <>
                              <MsgBtn onClick={async () => {
                                if (!activeSessionId) return
                                const forked = await window.electronAPI?.session.fork(activeSessionId, msg.id)
                                if (forked) {
                                  const list = await window.electronAPI?.session.list() || []
                                  setSessions(list)
                                  setActiveSessionId(forked.id)
                                  setMessages(forked.messages)
                                }
                              }} title="分支"><GitBranch size={14} /></MsgBtn>
                              <MsgBtn onClick={async () => {
                                setMessages(prev => prev.filter(m => m.id !== msg.id))
                                await window.electronAPI?.session.deleteMessage(msg.id)
                              }} title="删除" danger><Trash2 size={14} /></MsgBtn>
                            </>
                          )}
                        </div>
                      )}>
                      {isUser ? <>
                        {editingMsgId === msg.id ? (
                          <SurfaceCard
                            padding="none"
                            className="flex flex-col gap-2 !rounded-[var(--radius-card)] px-3.5 py-2.5 backdrop-blur-md"
                            style={{
                              background: 'color-mix(in srgb, var(--card-bg) 74%, transparent)',
                              borderColor: 'var(--border-color)',
                            }}
                          >
                            <TextField
                              multiline
                              appearance="embedded"
                              aria-label="编辑消息"
                              value={editingContent}
                              ref={(el) => {
                                if (!(el instanceof HTMLTextAreaElement)) return
                                el.style.height = 'auto'
                                el.style.height = `${Math.min(el.scrollHeight, 192)}px`
                              }}
                              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setEditingContent(e.target.value)}
                              onKeyDown={(e: React.KeyboardEvent<HTMLTextAreaElement>) => {
                                if (e.nativeEvent.isComposing) return
                                if (e.key === 'Escape') {
                                  e.preventDefault()
                                  setEditingMsgId(null)
                                  return
                                }
                                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && editingContent.trim()) {
                                  e.preventDefault()
                                  void submitEditedMessage(msg.id)
                                }
                              }}
                              className="max-h-48 w-full resize-none overflow-y-auto px-0.5 py-0.5 text-[13px] leading-6"
                              rows={1}
                              autoFocus
                            />
                            <div className="flex items-center justify-end gap-1.5">
                              <ActionButton variant="plain" size="sm" onClick={() => setEditingMsgId(null)}>
                                取消
                              </ActionButton>
                              <ActionButton
                                variant="solid"
                                tone="accent"
                                size="sm"
                                onClick={() => submitEditedMessage(msg.id)}
                                disabled={!editingContent.trim()}
                              >
                                提交
                              </ActionButton>
                            </div>
                          </SurfaceCard>
                        ) : (
                          <>
                            {msg.images && msg.images.length > 0 && (
                              <div className="mb-2 flex flex-wrap gap-2">
                                {msg.images.map((img, i) => (
                                  <ImagePreviewImage key={i} src={img.dataUrl} alt={img.fileName || 'image'} className="max-h-48 max-w-full rounded border" buttonClassName="max-w-full" style={{ borderColor: 'var(--border-color)' }} />
                                ))}
                              </div>
                            )}
                            <div className="whitespace-pre-wrap">{msg.content}</div>
                          </>
                        )}

                      </> : <>
                        {hasMultiTurnProcess ? (
                          <div className="mb-2" data-testid="assistant-process-group">
                            <ActionButton
                              variant="plain"
                              onClick={() => setExpandedProcessRuns((prev) => ({ ...prev, [msg.id]: !processExpanded }))}
                              aria-expanded={processExpanded}
                              className="-mx-1.5 !min-h-0 !justify-start gap-1 rounded-[var(--radius-sm)] border-0 !px-1.5 !py-1 text-left text-[12px] hover:bg-[var(--hover-overlay)]"
                            >
                              <span style={{ color: 'var(--text-secondary)' }}>
                                {isRunStreaming
                                  ? `正在处理中（已完成 ${allIntermediateTools.length || intermediateSteps.length} 步）…`
                                  : buildProcessSummaryText(
                                      allIntermediateTools.map((t) => t.name),
                                      intermediateSteps.length,
                                      showThinkingBeforeMsg,
                                      allIntermediateTools.filter((t) => t.status === 'error').length,
                                    )}
                              </span>
                              <ChevronRight
                                size={12}
                                className={`shrink-0 transition-transform ${processExpanded ? 'rotate-90' : ''}`}
                                style={{ color: 'var(--text-muted)' }}
                              />
                            </ActionButton>
                            {processExpanded && (
                              <div className="mt-1 mb-3.5 space-y-0.5">
                                {showThinkingBeforeMsg && (
                                  <ReasoningCallback
                                    chunks={reasoning.chunks}
                                    expanded={thinkingExpanded}
                                    onToggle={() => setThinkingExpanded(!thinkingExpanded)}
                                    streaming={isStreaming}
                                    presentation="stable"
                                    embedded
                                  />
                                )}
                                {intermediateResolved.map(({ step, tools: stepTools }) => (
                                  stepTools.length > 0 ? (
                                    <ToolCallbackList
                                      key={step.id}
                                      tools={stepTools.map((t) => ({ ...t, generatedImages: undefined }))}
                                      sessionId={activeSessionId}
                                      onToggleCollapse={toggleToolCollapse}
                                      onNavigateToWorld={navigateToWorldTab}
                                      embedded
                                    />
                                  ) : null
                                ))}
                              </div>
                            )}
                          </div>
                        ) : showThinkingBeforeMsg ? (
                          <ReasoningCallback
                            chunks={reasoning.chunks}
                            expanded={thinkingExpanded}
                            onToggle={() => setThinkingExpanded(!thinkingExpanded)}
                            streaming={isStreaming}
                            presentation="stable"
                            className="mb-2"
                          />
                        ) : null}
                        {msg.content && (
                        <div className="mb-3" style={{ color: 'var(--text-primary)' }}>
                          <MarkdownRenderer
                            content={msg.content}
                            onOpenFile={openFileInWorkspace}
                            projectPath={currentProject?.path ?? null}
                            knownArtifacts={fileArtifacts}
                          />
                        </div>
                        )}
                        {intermediateImageTools.length > 0 && (
                          <ToolCallbackList
                            tools={intermediateImageTools}
                            sessionId={activeSessionId}
                            onToggleCollapse={toggleToolCollapse}
                            imagesOnly
                            className="mt-2"
                          />
                        )}
                        {fileArtifacts.length > 0 && (
                          <FileArtifactCards
                            artifacts={fileArtifacts}
                            onOpenFile={openFileInWorkspace}
                            className="mt-2"
                          />
                        )}
                        {turnTools.length > 0 ? (
                          <ToolCallbackList
                            tools={turnTools}
                            sessionId={activeSessionId}
                            onToggleCollapse={toggleToolCollapse}
                            onNavigateToWorld={navigateToWorldTab}
                            className="mt-1"
                          />
                        ) : null}

                      </>}
                    </ChatMessageFrame>
                  </div>
                )
              })}
            </div>

            {/* 助手消息尚未出现时，思考过程与回复生成中提示共用助手列，与正式回复严格左对齐 */}
            {(() => {
              const lastVisibleIsAssistant = visibleMessages[visibleMessages.length - 1]?.role === 'assistant'
              const showPendingReasoning = (messages.length > 0 || isStreaming) && reasoning.chunks.length > 0 && !lastVisibleIsAssistant
              const pendingContentPhase = contentPhase(lastVisibleIsAssistant, isStreaming)
              if (!showPendingReasoning && pendingContentPhase !== 'active') return null
              return (
                <div className="mt-4">
                  <ChatMessageFrame
                    role="assistant"
                    name={currentPersonaName}
                    avatarSrc={roleAvatars[activeRoleId] ?? companionAvatar}
                  >
                    {showPendingReasoning && (
                      <ReasoningCallback
                        chunks={reasoning.chunks}
                        expanded={thinkingExpanded}
                        onToggle={() => setThinkingExpanded(!thinkingExpanded)}
                        streaming={isStreaming}
                        presentation="stable"
                        className="mb-2"
                      />
                    )}
                    {!showPendingReasoning && <ContentCallbackCue phase={pendingContentPhase} />}
                  </ChatMessageFrame>
                </div>
              )
            })()}

            <div ref={messagesEndRef} />
          </div>
          </div>

        </div>
        </div>}

        {/* 输入区 — 对话开始后固定落回底部，空态时由 ChatWelcome 居中承载 */}
        {activeView === 'chat' && messages.length > 0 && (
          <div className={`relative z-[var(--z-floating)] shrink-0 ${LAYOUT_CLASSES.gutter} pb-5 pt-2`} style={{ ...layoutProfileStyle('chat'), background: 'transparent' }} data-testid="chat-composer-area">
            <ChatScrollToBottomButton visible={showScrollToBottom} onClick={scrollToBottom} />
            <div className="relative z-20 mx-auto w-full" style={{ maxWidth: 'var(--layout-width)' }}>
              {chatComposerInner}
            </div>
          </div>
        )}
      </div>

      {/* 右坞：文件 / 审阅 / 终端；Debug 统一进入全页工作区 */}
      {showFileBrowser && (
        <>
          {activeView === 'chat' && !rightDockCollapsed && !isRightDockFullscreen && <ResizeHandle
            orientation="vertical"
            title="拖动调整右坞宽度"
            onDelta={(dx) => {
              setRightDockWidth(rightDockWidth - dx)
            }}
          />}
          {(() => {
            const occupiedLeft = 54 + (sidebarOpen && activeView === 'chat' ? sidebarWidth : 0)
            const maxDockForCenter = Math.max(LAYOUT_BOUNDS.rightDockWidth.min, viewportWidth - occupiedLeft - 360)
            const effectiveRightDockWidth = Math.max(LAYOUT_BOUNDS.rightDockWidth.min, Math.min(rightDockWidth, maxDockForCenter))
            return (
              <ChatRightDock
                key={currentProject?.path || 'no-project'}
                projectPath={currentProject?.path || null}
                sessionId={activeSessionId}
                showFiles={showFileBrowser}
                collapsed={rightDockCollapsed || activeView !== 'chat'}
                width={effectiveRightDockWidth}
                fullscreen={isRightDockFullscreen}
                onToggleFullscreen={() => setRightDockFullscreen((prev) => !prev)}
                onCloseFiles={() => { setRightDockFullscreen(false); setRightDockCollapsed(false); setShowFileBrowser(false) }}
                onRegisterUnsavedGuard={(guard) => { workspaceUnsavedGuardRef.current = guard }}
                onDirtyCountChange={setWorkspaceDirtyCount}
                openFileRequest={workspaceOpenRequest}
                onTakeToChat={({ text, directSend }) => {
                  setRightDockFullscreen(false)
                  setActiveView('chat')
                  if (directSend) {
                    void sendMessage(text)
                    return
                  }
                  setInput(text)
                  requestAnimationFrame(() => {
                    const el = inputRef.current
                    if (!el) return
                    el.focus()
                    const end = el.value.length
                    el.setSelectionRange(end, end)
                  })
                }}
              />
            )
          })()}
        </>
      )}

      {/* 开发者模式对话侧边 Debug 抽屉：不离开聊天现场即可实时检查当前会话调用链 */}
      {activeView === 'chat' && developerMode && chatDebugOpen && !isRightDockFullscreen && (
        <>
          <ResizeHandle
            orientation="vertical"
            title="拖动调整调试抽屉宽度"
            onDelta={(dx) => setChatDebugWidth((w) => w - dx)}
          />
          <div
            className="relative z-[var(--z-base)] flex h-full max-w-[58vw] shrink-0 flex-col overflow-hidden border-l"
            style={{ width: chatDebugWidth, borderColor: 'var(--border-subtle)', background: 'var(--bg-secondary)' }}
          >
            <ConversationDebugAside
              sessionId={activeSessionId}
              persistedCalls={chatDebugCalls}
              historyRecords={chatDebugHistory}
              liveSpans={chatDebugLiveSpans}
              persistedLoading={chatDebugLoading}
              onOpenFullDebug={(callId) => {
                setDebugInitialPage('runs')
                setDebugInitialCallId(callId)
                setActiveView('debug')
              }}
              onClose={() => setChatDebugOpen(false)}
            />
          </div>
        </>
      )}

      {/* Memory / Skills / Debug / Playground 均为主区域全页视图 */}
    </div>

      {standaloneView && <div className="app-shell view-transition flex h-screen min-w-0" style={{ background: 'var(--bg-primary)', color: 'var(--text-primary)' }}>
        {activeView === 'debug' ? <DevPanel eventLog={eventLog} initialPage={debugInitialPage} initialCallId={debugInitialCallId} onClose={() => { setDebugInitialPage('overview'); setDebugInitialCallId(undefined); setActiveView('chat') }} /> : activeView === 'settings' ? <div className="flex h-full w-full min-h-0 min-w-0 flex-1 flex-col">
          <SettingsPanel
            initialEntry={settingsEntry}
            onClose={closeSettings}
            saveBeforeLeaveRef={settingsSaveBeforeLeave}
            currentTheme={theme}
            onThemeChange={handleThemeChange}
          />
        </div> : <PlaygroundPage onClose={() => setActiveView('chat')} />}
      </div>}

      {/* 确认对话框（串行队列：一次只展示队首，应答后出队） */}
      <ModalShell
        open={Boolean(confirmDialog)}
        onClose={() => {}}
        closeOnBackdrop={false}
        closeOnEscape={false}
        backdropTone="dim"
        barePanel
        ariaLabel="权限确认"
      >
        {confirmDialog && (
          <PermissionConfirmCard
            toolName={confirmDialog.name}
            args={confirmDialog.args}
            queueLength={confirmQueue.length}
            onDeny={() => {
              window.electronAPI.chat.confirmResponse(confirmDialog.requestId, false)
              setConfirmQueue(q => q.slice(1))
            }}
            onAllow={() => {
              window.electronAPI.chat.confirmResponse(confirmDialog.requestId, true)
              setConfirmQueue(q => q.slice(1))
            }}
          />
        )}
      </ModalShell>
    </>
  )
}

function MsgBtn({ onClick, title, children, danger }: { onClick: () => void; title: string; children: React.ReactNode; danger?: boolean }) {
  return (
    <Tooltip label={title} side="bottom" align="center">
      <IconButton
        label={title}
        title=""
        size={24}
        onClick={onClick}
        className={`rounded-[var(--radius-sm)] ${danger ? 'hover:!text-[var(--danger)]' : 'hover:!text-[var(--text-primary)]'}`}
        style={{ color: 'var(--text-muted)' }}
      >
        {children}
      </IconButton>
    </Tooltip>
  )
}

function AppWithToast() {
  return (
    <ToastProvider>
      <App />
      <InAppConfirmHost />
    </ToastProvider>
  )
}

export default AppWithToast
