import { test, expect, type Page } from '@playwright/test'

/**
 * 全页零报错、布局防溢出与高并发切页/推送事件巡检 E2E。
 *
 * 背景：静态分析无法发现真实渲染期的白屏崩溃、横向溢出、快速切页竞态或 IPC 推送事件异常。
 * 设计意图：在真实 Chrome 中自动巡检 Chat / 人物世界 / 设置 / Debug 四大一级工作台与子分页，
 * 并注入高频连续切页 + 实时广播事件风暴，强断言零 pageerror、零 console.error 与零横向溢出。
 * 关键约束：仅使用隔离 ui-e2e stub，不触碰真实用户数据目录或外部网络。
 */
async function installSweepElectronStub(page: Page) {
  await page.addInitScript(() => {
    const listeners = new Map<string, Set<(payload: unknown) => void>>()
    const register = (channel: string, cb: (payload: unknown) => void) => {
      let set = listeners.get(channel)
      if (!set) {
        set = new Set()
        listeners.set(channel, set)
      }
      set.add(cb)
      return () => { set?.delete(cb) }
    }
    ;(window as unknown as { __emitCompanionEvent: (channel: string, payload: unknown) => void }).__emitCompanionEvent = (channel, payload) => {
      for (const cb of listeners.get(channel) ?? []) cb(payload)
    }

    let activeRoleId = 'lin'
    const fakePng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
    const makeActive = () => ({
      id: activeRoleId,
      name: activeRoleId === 'luffy' ? '路飞' : '林知夏',
      description: '测试伙伴',
      universeId: 'default',
      statusSummary: '刚吹完海风，心情不错',
      avatarDataUrl: fakePng,
      bannerDataUrl: fakePng,
    })

    ;(window as unknown as { electronAPI: Record<string, unknown> }).electronAPI = {
      ping: async () => 'pong',
      session: {
        list: async () => [
          { id: 'sess-1', title: '日常聊天', roleId: activeRoleId, updatedAt: Date.now(), messageCount: 2 },
          { id: 'sess-2', title: '排错记录', roleId: activeRoleId, updatedAt: Date.now() - 60000, messageCount: 1 },
        ],
        get: async (id: string) => ({
          id,
          title: id === 'sess-1' ? '日常聊天' : '排错记录',
          roleId: activeRoleId,
          messages: [
            { id: 'm1', role: 'user', content: '今天天气不错', timestamp: Date.now() - 2000 },
            { id: 'm2', role: 'assistant', content: '是啊，出去走走吧。', timestamp: Date.now() - 1000 },
          ],
        }),
        create: async () => ({ id: 'sess-new', title: '新对话', roleId: activeRoleId, messages: [] }),
        delete: async () => {},
        rename: async () => {},
        tokenUsage: async () => ({ promptTokens: 120, completionTokens: 40, totalTokens: 160, contextWindow: 128000 }),
        listFileChanges: async () => [],
        clearFileChanges: async () => {},
        getFileChangeDiff: async () => ({ diff: '' }),
        onFileChange: (cb: (p: unknown) => void) => register('session:file-change', cb),
      },
      settings: {
        get: async () => ({
          llmConnectionReady: 'true',
          llmEffectiveModel: 'gpt-test',
          developerMode: 'true',
          pinnedSessions: '[]',
          mcpServers: '[]',
          modelConnections: '[]',
          modelRoutes: '[]',
          customShortcuts: '{}',
        }),
        set: async () => {},
        getRuntimeSummary: async () => ({ activeRoleId, sandboxMode: 'workspace-write' }),
        getAppIconStatus: async () => ({ hasCustomIcon: false }),
      },
      project: {
        get: async () => null,
        listFiles: async () => [],
        onChanged: (cb: (p: unknown) => void) => register('project:changed', cb),
      },
      companion: {
        listProtagonists: async () => [
          { id: 'lin', name: '林知夏', description: '邻家伙伴', avatarDataUrl: fakePng, bannerDataUrl: fakePng },
          { id: 'luffy', name: '路飞', description: '草帽船长', avatarDataUrl: fakePng, bannerDataUrl: fakePng },
        ],
        listUniverses: async () => [{ id: 'default', title: '默认世界', version: 1, defaultProtagonistId: 'lin', active: true }],
        getActive: async () => makeActive(),
        getRoleVisuals: async (roleId?: string) => ({
          roleId: roleId || activeRoleId,
          roleName: (roleId || activeRoleId) === 'luffy' ? '路飞' : '林知夏',
          avatarDataUrl: fakePng,
          bannerDataUrl: fakePng,
        }),
        claimFirstContact: async () => false,
        getMoments: async () => ({
          roleId: activeRoleId,
          items: [
            {
              id: 'mom-1',
              roleId: activeRoleId,
              eventId: 'evt-1',
              publishedAt: Date.now() - 30000,
              text: '傍晚甲板吹风很舒服。',
              meta: { location: '甲板' },
              imageIds: [],
              likes: 1,
              likedByUser: false,
              comments: [],
            },
          ],
          total: 1,
        }),
        getAssets: async () => ({
          roleId: activeRoleId,
          items: [
            { id: 'w-1', roleId: activeRoleId, kind: 'wardrobe', name: '海风衬衫', payload: { recordType: 'garment', category: 'top' }, acquiredAt: Date.now(), sourceEventId: null },
            { id: 'h-1', roleId: activeRoleId, kind: 'home', name: '阳光窗台', payload: { roomId: 'window' }, acquiredAt: Date.now(), sourceEventId: null },
          ],
        }),
        getContacts: async () => ({ roleId: activeRoleId, contacts: [], groups: [] }),
        getRoster: async () => ({ roleId: activeRoleId, lines: [], cast: [] }),
        catchupStatus: async () => ({ roleId: activeRoleId, pausedAt: null, catchupSummary: '', lastTickAt: Date.now(), presence: '在家' }),
        getTodayTimeline: async () => ({ roleId: activeRoleId, date: '2026-12-03', slots: [] }),
        getHostPresenceStatus: async () => ({ state: 'active', idleSeconds: 0 }),
        listKeepsakes: async () => [],
        listReceivedGifts: async () => [],
        listMilestones: async () => ({ roleId: activeRoleId, kinds: [] }),
        listLifeResonances: async () => [],
        listJournalEntries: async () => [],
        listPendingSpontaneousImpulses: async () => [],
        getMutable: async () => ({ roleId: activeRoleId, body: '' }),
        listMutableVersions: async () => [],
        reflectionStatus: async () => ({ roleId: activeRoleId, lastRunAt: null, nextDueAt: null }),
        onRoleChanged: (cb: (p: unknown) => void) => register('companion:role-changed', (p) => {
          const next = (p as { roleId?: string })?.roleId
          if (next) activeRoleId = next
          cb(p)
        }),
        onVisualsUpdated: (cb: (p: unknown) => void) => register('companion:visuals-updated', cb),
        onMilestone: (cb: (p: unknown) => void) => register('companion:milestone', cb),
        onMomentTip: (cb: (p: unknown) => void) => register('companion:moment-tip', cb),
        onMomentUpdated: (cb: (p: unknown) => void) => register('companion:moment-updated', cb),
        onAssetUpdated: (cb: (p: unknown) => void) => register('companion:asset-updated', cb),
        onProactiveGreeting: (cb: (p: unknown) => void) => register('companion:proactive-greeting', cb),
        onSpontaneousImpulse: (cb: (p: unknown) => void) => register('companion:spontaneous-impulse', cb),
        onLifeResonanceCreated: (cb: (p: unknown) => void) => register('companion:life-resonance-created', cb),
        onResonanceCompleted: (cb: (p: unknown) => void) => register('companion:resonance-completed', cb),
        onKeepsakeGifted: (cb: (p: unknown) => void) => register('companion:keepsake-gifted', cb),
        onTimelineUpdated: (cb: (p: unknown) => void) => register('companion:timeline-updated', cb),
      },
      mcp: {
        status: async () => [],
        listTools: async () => [],
        onStatusChanged: (cb: (p: unknown) => void) => register('mcp:status-changed', cb),
      },
      skills: { list: async () => [] },
      memory: { list: async () => [], search: async () => [] },
      scheduler: { list: async () => [] },
      tasks: {
        list: async () => [],
        sync: async () => [],
        acknowledge: async () => {},
        cancel: async () => {},
        onEvent: (cb: (p: unknown) => void) => register('task:event', cb),
      },
      inAppConfirm: { onRequest: (cb: (p: unknown) => void) => register('in-app-confirm:request', cb), respond: async () => {} },
      debug: {
        companionEvidenceScope: async () => ({ activeRoleId, roles: [{ id: 'lin', name: '林知夏' }, { id: 'luffy', name: '路飞' }] }),
        modelContextAssets: async () => [],
        llmLogsQuery: async () => ({ items: [], total: 0 }),
        llmStats: async () => ({ totalCalls: 0, totalInputTokens: 0, totalOutputTokens: 0, errorCount: 0 }),
        worldSnapshot: async () => ({}),
        evalUnifiedMeta: async () => ({ suites: [], cases: [], roles: [], models: [], judges: [] }),
        evalUnifiedReportsList: async () => [],
        onTraceSpan: (cb: (p: unknown) => void) => register('debug:trace-span', cb),
      },
      chat: {
        onEvent: (cb: (p: unknown) => void) => register('chat:event', cb),
        onConfirm: (cb: (p: unknown) => void) => register('chat:confirm', cb),
      },
      updater: { onStatus: (cb: (p: unknown) => void) => register('updater:status', cb) },
    }
  })
}

test('全应用一级页面巡检 + 高频并发切页与实时推送事件风暴：零报错、零横向溢出、不卡死', async ({ page }) => {
  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  page.on('pageerror', (err) => pageErrors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text())
  })

  await page.setViewportSize({ width: 1280, height: 800 })
  await installSweepElectronStub(page)
  await page.goto('/')
  await page.waitForTimeout(500)
  expect(pageErrors, '页面启动即出现 pageerror').toEqual([])
  expect(consoleErrors, '页面启动即出现 console.error').toEqual([])

  const sidebar = page.getByTestId('primary-sidebar')
  await expect(sidebar).toBeVisible()

  const assertNoHorizontalOverflow = async (label: string) => {
    const metrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }))
    expect(metrics.scrollWidth, `${label} 出现异常横向溢出`).toBeLessThanOrEqual(metrics.clientWidth + 2)
  }

  // 1. 遍历所有一级导航视图 + 检查零溢出
  await assertNoHorizontalOverflow('Chat 初始页')

  const navTargets = ['人物世界', '设置', 'Debug']
  for (const name of navTargets) {
    const btn = sidebar.getByRole('button', { name, exact: true })
    if (await btn.count()) {
      await btn.click()
      await page.waitForTimeout(200)
      await assertNoHorizontalOverflow(`一级页:${name}`)
    }
  }

  // 2. 高频并发切页 + 同时触发角色切换与实时媒体/动态/主动消息广播风暴
  for (let round = 0; round < 3; round++) {
    for (const name of ['人物世界', 'Debug', '设置']) {
      const btn = sidebar.getByRole('button', { name, exact: true })
      if (await btn.count()) await btn.click()
    }
    await page.evaluate((r) => {
      const emit = (window as unknown as { __emitCompanionEvent: (ch: string, p: unknown) => void }).__emitCompanionEvent
      const nextRole = r % 2 === 0 ? 'luffy' : 'lin'
      emit('companion:role-changed', { roleId: nextRole, previousRoleId: r % 2 === 0 ? 'lin' : 'luffy', catchupQueued: false })
      emit('companion:visuals-updated', { roleId: nextRole, roleName: nextRole, avatarDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' })
      emit('companion:moment-updated', { roleId: nextRole, momentId: 'mom-1' })
      emit('companion:asset-updated', { roleId: nextRole, assetId: 'w-1', kind: 'wardrobe' })
      emit('companion:proactive-greeting', { attemptId: `att-${r}`, receiptToken: `tok-${r}`, sessionId: 'sess-1', toast: '刚想起来一件事' })
    }, round)
  }

  await page.waitForTimeout(300)
  await assertNoHorizontalOverflow('并发风暴结束后')

  // 3. 窄视口（960x720）二次巡检
  await page.setViewportSize({ width: 960, height: 720 })
  await page.waitForTimeout(150)
  await assertNoHorizontalOverflow('窄视口 960px')

  expect(pageErrors, '运行期出现未捕获 pageerror').toEqual([])
  expect(consoleErrors, '运行期出现 console.error').toEqual([])
})
