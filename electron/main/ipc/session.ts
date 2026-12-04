import { registerSecureIpcHandler } from './ipc-security'
import { generateSmartTitle } from '../agent/session-title-service'
import { shell } from 'electron'
import { hasLLMAuthentication } from '../../../src/shared/llm-connection-test'
import * as store from '../storage/session-store'
import { createLogger } from '../utils/logger'
import { deleteChatSession, isChatSessionBusy } from './chat'
import { loadGeneratedImageFile, readGeneratedImage } from '../storage/generated-images'

const log = createLogger('SessionIPC')
const MAX_ID_LENGTH = 200
const MAX_TITLE_LENGTH = 20_000

function validId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_ID_LENGTH
}

export function registerSessionIPC(): void {
  const handle = registerSecureIpcHandler
  registerSecureIpcHandler('session:revealGeneratedImage', async (event, sessionId: unknown, imageId: unknown) => {
    try {
      const frame = event.senderFrame
      if (event.sender.isDestroyed() || !frame || frame !== event.sender.mainFrame) return { ok: false, error: '当前页面不能定位会话图片。' }
      const url = frame.url
      const result = await loadGeneratedImageFile(sessionId, imageId)
      if (result.ok === false) return { ok: false, error: result.error }
      // 校验会等待存储；窗口关闭或导航后不得由迟到请求唤起系统文件管理器。
      if (event.sender.isDestroyed() || frame.detached || frame !== event.sender.mainFrame || frame.url !== url) return { ok: false, error: '页面已变化，未定位图片。' }
      shell.showItemInFolder(result.filePath)
      return { ok: true }
    } catch { return { ok: false, error: '无法定位图片，请稍后重试。' } }
  })
  registerSecureIpcHandler('session:readGeneratedImage', async (event, sessionId: unknown, imageId: unknown) => {
    if (event.sender.isDestroyed() || !event.senderFrame || event.senderFrame !== event.sender.mainFrame) return { ok: false, error: '当前页面不能读取会话图片。' }
    return readGeneratedImage(sessionId, imageId)
  })
  handle('session:list', async () => store.listSessions())

  handle('session:create', async () => store.createSession())
    handle('session:createWorkspace', async () => store.createSession(undefined, { title: '工作区对话', sessionKind: 'workspace' }))
  handle('session:getOrCreateWorkspace', async (_event, parentSessionId: unknown) =>
    store.getOrCreateWorkspaceSession(validId(parentSessionId) ? parentSessionId : undefined))
  handle('session:clearWorkspace', async (event, parentSessionId: unknown) => {
    if (!validId(parentSessionId)) throw new Error('主会话 ID 无效')
    // 先通过 deleteChatSession 串行中止并等待活跃侧聊流结束，防止边删库边落盘
    const existingIds = await store.listWorkspaceSessionIds(parentSessionId)
    for (const wsId of existingIds) {
      await deleteChatSession(wsId, event.sender.id, () => store.deleteSession(wsId))
    }
    return store.createSession(undefined, {
      title: '工作区对话',
      sessionKind: 'workspace',
      parentSessionId,
    })
  })

  handle('session:get', async (_event, sessionId: unknown) =>
    validId(sessionId) ? store.getSession(sessionId) : null)

  handle('session:delete', async (event, sessionId: unknown) => {
    if (!validId(sessionId)) throw new Error('会话 ID 无效')
    return deleteChatSession(sessionId, event.sender.id, async () => {
      try {
        await store.deleteSession(sessionId)
      } catch (error) {
        log.warn('Session deletion failed', { errorType: error instanceof Error ? error.name : 'unknown' })
        throw new Error('会话删除失败，请稍后重试')
      }
    })
  })

  handle('session:rename', async (_event, sessionId: unknown, title: unknown) => {
    if (!validId(sessionId) || typeof title !== 'string' || title.length === 0 || title.length > MAX_TITLE_LENGTH) throw new Error('会话标题参数无效')
    return store.updateSessionTitle(sessionId, title)
  })

  handle('session:fork', async (_event, sessionId: unknown, upToMessageId: unknown) => {
    if (!validId(sessionId) || !validId(upToMessageId)) throw new Error('会话分支参数无效')
    return store.forkSession(sessionId, upToMessageId)
  })

  handle('message:delete', async (_event, messageId: unknown) => {
    if (!validId(messageId)) throw new Error('消息 ID 无效')
    const ownerSessionId = await store.getMessageSessionId(messageId)
    if (ownerSessionId && isChatSessionBusy(ownerSessionId)) {
      throw new Error('该会话正在处理中，请等待完成后再删除消息')
    }
    return store.deleteMessage(messageId)
  })

  handle('session:tokenUsage', async (_event, sessionId: unknown) =>
    validId(sessionId) ? store.getTokenUsage(sessionId) : { promptTokens: 0, completionTokens: 0 })

  handle('session:regenerateTitle', async (_event, sessionId: unknown) => {
    if (!validId(sessionId)) return { success: false, error: '会话 ID 无效' }
    try {
      const session = await store.getSession(sessionId)
      if (!session) return { success: false, error: 'Session not found' }
      const userMsg = session.messages.find(m => m.role === 'user')
      const assistantMsg = session.messages.find(m => m.role === 'assistant')
      if (!userMsg) return { success: false, error: 'No user message found' }

      const { loadAuxLLMConfig } = await import('../llm/aux-config')
      const llmConfig = await loadAuxLLMConfig()
      if (!hasLLMAuthentication(llmConfig)) return { success: false, error: 'API Key not configured' }

      // force：显式重生成，绕过「仅默认标题才调用」门闸
      await generateSmartTitle(
        sessionId,
        userMsg.content,
        assistantMsg?.content || '',
        llmConfig,
        { force: true },
      )
      log.info('Title regenerated', { sessionId })
      return { success: true }
    } catch (err) {
      log.warn('Title regeneration failed', { errorType: err instanceof Error ? err.name : 'unknown' })
      return { success: false, error: '标题生成失败，请稍后重试' }
    }
  })
}
