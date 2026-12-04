/**
 * Chat 发送与附件准备前端编排服务（chat-send-service）。
 *
 * 背景：此前 160 行 sendMessage 与 75 行 handleFileAttach 直接内联在 App.tsx 中，导致核心发送链路无法脱离 React 组件单独测试。
 * 设计意图：抽离为无 UI 依赖的纯编排函数，统一处理附件解析分流、@文件上下文拼接、乐观更新、流式事件监听与 finally 锁释放。
 * 关键约束：不直接 import App.tsx 或任何页面组件；通过显式参数接收 IPC 与回调，确保任何异常路径均释放流式锁与监听器。
 */

import type { AgentStreamEvent, ChatMessage, ImageAttachment } from '../shared/types'
import type { SessionSummary } from '../stores/session-store'
import { formatAnnotationQueueForChat, type AnnotationQueueItem } from '../components/chat/right-dock/preview/annotation-format'
import { resetReasoning } from '../components/chat/callbacks'
import { useChatTurnStore } from '../stores/chat-turn-store'

export interface AttachedTextFile {
  name: string
  content: string
}

export interface MentionedProjectFile {
  name: string
  path: string
}

export interface ChatSendToastFn {
  (message: string, variant?: 'info' | 'success' | 'warning' | 'error'): void
}

/**
 * 将用户选择/拖拽的文件按图片（<=5MB）、办公文档（<=10MB，主进程解析）与纯文本（<=1MB）分流读取。
 */
export async function prepareAttachmentFiles(
  files: FileList | File[],
  deps: {
    parseAttachment: (input: { fileName: string; dataBase64: string }) => Promise<{ ok: true; text: string; truncated?: boolean } | { ok: false; error: string }>
    toast: ChatSendToastFn
  },
): Promise<{ newImages: ImageAttachment[]; newFiles: AttachedTextFile[] }> {
  const newFiles: AttachedTextFile[] = []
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
        deps.toast(`图片 ${file.name} 超过 5MB 限制`, 'warning')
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
        deps.toast(`无法读取图片 ${file.name}`, 'error')
      }
      continue
    }

    if (docExtRe.test(file.name)) {
      if (file.size > 10 * 1024 * 1024) {
        deps.toast(`文档 ${file.name} 超过 10MB 限制`, 'warning')
        continue
      }
      try {
        const dataUrl = await readAsDataUrl(file)
        const base64 = dataUrl.includes(',') ? dataUrl.slice(dataUrl.indexOf(',') + 1) : ''
        const parsed = await deps.parseAttachment({
          fileName: file.name,
          dataBase64: base64,
        })
        if (parsed.ok) {
          newFiles.push({ name: file.name, content: parsed.text })
          if (parsed.truncated) {
            deps.toast(`文档 ${file.name} 较长，已自动截取前 8 万字`, 'info')
          }
        } else {
          deps.toast(`${file.name}：${parsed.error}`, 'warning')
        }
      } catch {
        deps.toast(`无法解析文档 ${file.name}`, 'error')
      }
      continue
    }

    if (file.size > 1024 * 1024) {
      deps.toast(`文件 ${file.name} 超过 1MB 限制`, 'warning')
      continue
    }
    try {
      const text = await file.text()
      if (text.includes('\u0000')) {
        deps.toast(`暂不支持直接读取二进制文件 ${file.name}`, 'warning')
        continue
      }
      newFiles.push({ name: file.name, content: text })
    } catch {
      deps.toast(`无法读取 ${file.name}`, 'error')
    }
  }
  return { newImages, newFiles }
}

/**
 * 组装最终发往主进程的用户消息正文（合并批注草稿篮、附件文本与 @引用文件内容）。
 */
export async function buildUserMessageContent(input: {
  text: string
  annotations?: readonly AnnotationQueueItem[]
  attachedFiles?: readonly AttachedTextFile[]
  mentionedFiles?: readonly MentionedProjectFile[]
  readProjectFile?: (path: string) => Promise<{ content?: string; error?: string }>
}): Promise<string> {
  let fullContent = input.text
  if (input.annotations && input.annotations.length > 0) {
    const annotationBlock = formatAnnotationQueueForChat([...input.annotations])
    fullContent = input.text ? `${input.text}\n\n${annotationBlock}` : annotationBlock
  }
  if (input.attachedFiles && input.attachedFiles.length > 0) {
    const fileContext = input.attachedFiles.map(f => `--- 附件: ${f.name} ---\n${f.content}`).join('\n\n')
    fullContent = fullContent ? `${fullContent}\n\n${fileContext}` : fileContext
  }
  if (input.mentionedFiles && input.mentionedFiles.length > 0 && input.readProjectFile) {
    const fileContents: string[] = []
    for (const f of input.mentionedFiles) {
      try {
        const result = await input.readProjectFile(f.path)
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
  }
  return fullContent
}

export interface ExecuteChatTurnInput {
  sessionId: string | null
  activeRoleId: string
  userMsg: ChatMessage
  previewTitle: string
  goalMode: boolean
  genId: () => string
  onSessionCreated: (session: SessionSummary) => void
  onStartTurn?: () => void
  onExecutionModeChanged: (mode: string, reason: string) => void
  onReloadSessions: () => Promise<void>
  api: {
    createSession: () => Promise<{ id: string; createdAt?: number; roleId?: string; sessionKind?: string }>
    getSession: (sid: string) => Promise<{ messages: ChatMessage[] } | null>
    sendChat: (sid: string, msg: ChatMessage, opts?: { goalMode?: boolean }) => Promise<unknown>
    onChatEvent: (cb: (ev: AgentStreamEvent) => void) => () => void
    onConfirmRequest: (cb: (data: { sessionId: string; requestId: string; name: string; args: Record<string, unknown> }) => void) => () => void
  }
}

/**
 * 执行一轮完整对话发送与流式接收生命周期，并保证在任何成功/失败/切会话路径下正确释放监听器与锁。
 */
export async function executeChatTurn(input: ExecuteChatTurnInput): Promise<void> {
  const turnStore = useChatTurnStore.getState()
  turnStore.setManualAbort(false)

  let sid = input.sessionId
  if (!sid) {
    const session = await input.api.createSession()
    sid = session.id
    const now = Date.now()
    input.onSessionCreated({
      id: session.id,
      title: input.previewTitle,
      createdAt: session.createdAt ?? now,
      updatedAt: now,
      messageCount: 1,
      roleId: session.roleId ?? input.activeRoleId,
      sessionKind: session.sessionKind === 'summon' ? 'summon' : 'main',
    })
  }

  input.onStartTurn?.()
  useChatTurnStore.setState((s) => ({
    messages: [...s.messages, input.userMsg],
    streamingSessionId: sid,
    bgStreamingSessionId: sid,
    isStreaming: true,
    activeTools: [],
    toolCollapse: {},
    reasoning: resetReasoning(),
    thinkingExpanded: false,
    usage: null,
    turnCitations: [],
  }))

  let finishEvents!: () => void
  const eventsCompleted = new Promise<void>((resolve) => { finishEvents = resolve })
  let turnFailed = false

  const cleanup = input.api.onChatEvent((ev) => {
    const evSessionId = (ev as AgentStreamEvent & { sessionId?: string }).sessionId
    if (evSessionId && evSessionId !== sid) return
    if (ev.type === 'done') finishEvents()
    if (useChatTurnStore.getState().streamingSessionId !== sid) return
    if (ev.type === 'error') turnFailed = true
    useChatTurnStore.getState().applyStreamEvent(ev, {
      roleId: input.activeRoleId,
      genId: input.genId,
      onExecutionModeChanged: input.onExecutionModeChanged,
    })
  })

  const cleanupConfirm = input.api.onConfirmRequest((data) => {
    if (data.sessionId !== sid) return
    useChatTurnStore.getState().setConfirmQueue((q) => [
      ...q,
      { requestId: data.requestId, name: data.name, args: data.args },
    ])
  })

  try {
    await input.api.sendChat(sid, input.userMsg, input.goalMode ? { goalMode: true } : undefined)
    await eventsCompleted
    if (!turnFailed && useChatTurnStore.getState().streamingSessionId === sid) {
      const session = await input.api.getSession(sid)
      if (session && useChatTurnStore.getState().streamingSessionId === sid) {
        const cites = useChatTurnStore.getState().turnCitations
        const msgs = session.messages.map((m) => ({ ...m }))
        for (let i = msgs.length - 1; cites.length && i >= 0; i--) {
          if (msgs[i].role === 'assistant') {
            msgs[i] = { ...msgs[i], memoryCitations: cites }
            break
          }
        }
        useChatTurnStore.getState().setMessages(msgs)
      }
    }
  } catch {
    if (useChatTurnStore.getState().streamingSessionId === sid) {
      useChatTurnStore.getState().applyStreamEvent(
        { type: 'error', message: '发送未完成，请稍后重试。' },
        { roleId: input.activeRoleId, genId: input.genId },
      )
    }
  } finally {
    cleanup()
    cleanupConfirm()
    useChatTurnStore.getState().setBgStreamingSessionId((prev) => (prev === sid ? null : prev))
    if (useChatTurnStore.getState().streamingSessionId === sid) {
      useChatTurnStore.setState({ isStreaming: false, streamingSessionId: null })
    }
    void input.onReloadSessions()
  }
}
