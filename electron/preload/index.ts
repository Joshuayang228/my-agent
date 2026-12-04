import { ipcRenderer, contextBridge } from 'electron'
import type {
  DebugTracesSnapshot,
  DiagnosticHistoryQuery,
  DiagnosticHistoryResult,
  ProactiveGreetingPayload,
  ProactiveGreetingReceipt,
  ProactiveEvidenceQuery,
  ProactiveEvidenceResult,
  DebugEvidenceQuery,
  DebugEvidenceResult,
  DebugEvidenceScope,
  CompanionAssetCreateInput,
  CompanionLifeSlice,
  AgentAssetUsageQuery,
  AgentAssetUsageQueryResult,
  ChatMessage,
  ChatSession,
  ProjectConvertOfficePdfResult,
  ProjectFileChangedEvent,
  ProjectReadFileResult,
  ProjectSaveSpreadsheetResult,
  ProjectWriteFileResult,
  SpreadsheetCellEditInput,
  GeneratedImageReadResult,
  GeneratedImageRevealResult,
  AgentStreamEvent,
  TaskLifecycleEvent,
  LLMCallDetail,
  LLMCallEvent,
  LLMCallQuery,
  LLMCallQueryResult,
  LLMSubagentSession,
  DebugPersonaEvalIndex,
  DebugPersonaEvalReport,
  DebugSkillEvalIndex,
  DebugSkillEvalReport,
  PersonaEvalHumanReview,
  PersonaEvalHumanReviewDeleteInput,
  PersonaEvalHumanReviewInput,
  PersonaEvalHumanReviewSaveResult,
  DebugEvalRunEvent,
  DebugEvalRunPlan,
  DebugEvalRunStatus,
  DebugEvalSuite,
  EvalCostEstimate,
  EvalRunRequest,
  EvalSuiteId,
  SaveCustomEvalCaseInput,
  SaveCustomEvalCaseResponse,
  UnifiedEvalCasePreview,
  UnifiedEvalCompareReport,
  UnifiedEvalHumanReviewEntry,
  UnifiedEvalProgressEvent,
  UnifiedEvalReportDetail,
  UnifiedEvalReportSummary,
  UnifiedEvalReviewVerdict,
  UnifiedEvalRunResponse,
  UnifiedEvalWorkbenchMeta,
  DebugPromptSnapshot,
  PromptAsset,
  ModelContextAsset,
  SkillValidationResult,
  SkillVersionInfo,
  RendererSettings,
  LLMConnectionTestInput,
  LLMConnectionTestResult,
  LLMModelFetchInput,
  LLMModelFetchResult,
  MomentListResult,
  MomentSocialMutationResult,
} from '../../src/shared/types'

interface SessionSummary {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  messageCount: number
  roleId?: string
}

interface FileEntry {
  name: string
  path: string
  isDir: boolean
  children?: FileEntry[]
}

contextBridge.exposeInMainWorld('electronAPI', {
  ping: () => ipcRenderer.invoke('ping'),

  browser: {
    load: (url: string, requestId: string): Promise<{ ok: true; url: string; contentType: string; body: string } | { ok: false; error: string }> =>
      ipcRenderer.invoke('browser:load', url, requestId),
    cancel: (requestId: string): Promise<{ ok: boolean }> => ipcRenderer.invoke('browser:cancel', requestId),
    stageHtmlPreview: (html: string): Promise<{ ok: true; url: string } | { ok: false; error: string }> =>
      ipcRenderer.invoke('browser:stage-html-preview', html),
    openExternal: (url: string): Promise<{ ok: boolean; error?: string }> =>
      ipcRenderer.invoke('browser:open-external', url),
  },

  session: {
    revealGeneratedImage: (sessionId: string, imageId: string): Promise<GeneratedImageRevealResult> => ipcRenderer.invoke('session:revealGeneratedImage', sessionId, imageId),
    readGeneratedImage: (sessionId: string, imageId: string): Promise<GeneratedImageReadResult> => ipcRenderer.invoke('session:readGeneratedImage', sessionId, imageId),
    list: (): Promise<SessionSummary[]> => ipcRenderer.invoke('session:list'),
    create: (): Promise<ChatSession> => ipcRenderer.invoke('session:create'),
    createWorkspace: (): Promise<ChatSession> => ipcRenderer.invoke('session:createWorkspace'),
    getOrCreateWorkspace: (parentSessionId?: string): Promise<ChatSession> =>
      ipcRenderer.invoke('session:getOrCreateWorkspace', parentSessionId),
    clearWorkspace: (parentSessionId: string): Promise<ChatSession> =>
      ipcRenderer.invoke('session:clearWorkspace', parentSessionId),
    get: (id: string): Promise<ChatSession | null> => ipcRenderer.invoke('session:get', id),
    delete: (id: string): Promise<void> => ipcRenderer.invoke('session:delete', id),
    rename: (id: string, title: string): Promise<void> => ipcRenderer.invoke('session:rename', id, title),
    deleteMessage: (messageId: string): Promise<void> => ipcRenderer.invoke('message:delete', messageId),
    fork: (sessionId: string, upToMessageId: string): Promise<ChatSession> =>
      ipcRenderer.invoke('session:fork', sessionId, upToMessageId),
    tokenUsage: (sessionId: string): Promise<{ promptTokens: number; completionTokens: number }> =>
      ipcRenderer.invoke('session:tokenUsage', sessionId),
    regenerateTitle: (sessionId: string): Promise<{ success: boolean; error?: string }> =>
      ipcRenderer.invoke('session:regenerateTitle', sessionId),
    listFileChanges: (sessionId: string) => ipcRenderer.invoke('session:listFileChanges', sessionId),
    clearFileChanges: (sessionId: string) => ipcRenderer.invoke('session:clearFileChanges', sessionId),
    getFileChangeDiff: (sessionId: string, filePath: string) =>
      ipcRenderer.invoke('session:getFileChangeDiff', sessionId, filePath),
    onFileChange: (callback: (payload: {
      sessionId: string
      change: { path: string; toolName: string; updatedAt: number; hasBefore: boolean; beforeTruncated?: boolean }
    }) => void): (() => void) => {
      const listener = (_e: Electron.IpcRendererEvent, payload: {
        sessionId: string
        change: { path: string; toolName: string; updatedAt: number; hasBefore: boolean; beforeTruncated?: boolean }
      }) => callback(payload)
      ipcRenderer.on('session:file-change', listener)
      return () => ipcRenderer.removeListener('session:file-change', listener)
    },
  },

  settings: {
    // 共享安全视图包含主连接就绪状态与生效模型 / 地址；不传凭据。
    get: (): Promise<RendererSettings> => ipcRenderer.invoke('settings:get'),
    set: (key: string, value: string): Promise<void> => ipcRenderer.invoke('settings:set', key, value),
    saveModelConfiguration: (input: import('../../src/shared/types').ModelConfigurationInput): Promise<void> =>
      ipcRenderer.invoke('settings:save-model-configuration', input),
    // provider 与连接身份一起透传；主进程校验协议及已存密钥归属，不在桥接层推断。
    testConnection: (input: LLMConnectionTestInput): Promise<LLMConnectionTestResult> =>
      ipcRenderer.invoke('settings:test-connection', input),
    fetchModels: (input: LLMModelFetchInput): Promise<LLMModelFetchResult> =>
      ipcRenderer.invoke('settings:fetch-models', input),
    getAppIconStatus: (): Promise<import('../../src/shared/types').AppIconStatus> =>
      ipcRenderer.invoke('settings:get-app-icon-status'),
    pickAppIcon: (): Promise<import('../../src/shared/types').AppIconActionResult> =>
      ipcRenderer.invoke('settings:pick-app-icon'),
    resetAppIcon: (): Promise<import('../../src/shared/types').AppIconActionResult> =>
      ipcRenderer.invoke('settings:reset-app-icon'),
    openDataDir: (): Promise<import('../../src/shared/types').OpenDataDirResult> =>
      ipcRenderer.invoke('settings:open-data-dir'),
    getRuntimeSummary: (): Promise<import('../../src/shared/types').SettingsRuntimeSummary> =>
      ipcRenderer.invoke('settings:get-runtime-summary'),
  },

  memory: {
    list: (category?: string) => ipcRenderer.invoke('memory:list', category),
    add: (category: string, content: string, roleId?: string) =>
      ipcRenderer.invoke('memory:add', category, content, roleId),
    delete: (id: string) => ipcRenderer.invoke('memory:delete', id),
    update: (id: string, content: string) => ipcRenderer.invoke('memory:update', id, content),
    correctCitation: (
      id: string,
      replacement?: string,
    ): Promise<
      | { ok: true; action: 'deleted' | 'updated' | 'replaced'; id: string; newId?: string }
      | { ok: false; error: string }
    > => ipcRenderer.invoke('memory:correct-citation', id, replacement),
  },

  companion: {
    listProtagonists: (): Promise<Array<import('../../src/shared/types').RoleSummary>> =>
      ipcRenderer.invoke('companion:list-protagonists'),
    getRoleVisuals: (roleId?: string): Promise<import('../../src/shared/types').CompanionRoleVisuals> =>
      ipcRenderer.invoke('companion:get-role-visuals', roleId),
    pickRoleVisual: (slot: 'avatar' | 'banner', roleId?: string): Promise<{ ok: true; visuals: import('../../src/shared/types').CompanionRoleVisuals } | { ok: false; canceled?: boolean; error?: string }> =>
      ipcRenderer.invoke('companion:pick-role-visual', slot, roleId),
    resetRoleVisual: (slot: 'avatar' | 'banner', roleId?: string): Promise<{ ok: true; visuals: import('../../src/shared/types').CompanionRoleVisuals } | { ok: false; error?: string }> =>
      ipcRenderer.invoke('companion:reset-role-visual', slot, roleId),
    onVisualsUpdated: (cb: (visuals: import('../../src/shared/types').CompanionRoleVisuals) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, visuals: import('../../src/shared/types').CompanionRoleVisuals) => cb(visuals)
      ipcRenderer.on('companion:visuals-updated', listener)
      return () => { ipcRenderer.removeListener('companion:visuals-updated', listener) }
    },
    listUniverses: (): Promise<Array<{ id: string; title: string; version: number; defaultProtagonistId: string; active: boolean }>> =>
      ipcRenderer.invoke('companion:list-universes'),
    switchUniverse: (universeId: string) => ipcRenderer.invoke('companion:switch-universe', universeId),
    getActive: (): Promise<{ id: string; name: string; description: string; universeId: string; statusSummary?: string; statusMetrics?: { mood: number; energy: number; socialNeed: number; relationshipSignal: number | null; relationshipPhase: string | null }; firstContact?: { openingLine: string; quote?: string; followUpStyle?: string; repeatPolicy: string }; avatarDataUrl?: string | null; bannerDataUrl?: string | null; themeColor?: string | null }> =>
      ipcRenderer.invoke('companion:get-active'),
    claimFirstContact: (): Promise<boolean> => ipcRenderer.invoke('companion:claim-first-contact'),
    requestSwitch: (
      roleId: string,
    ): Promise<
      | {
          ok: true
          catchupQueued: boolean
          reacquaint: { title: string; body: string; toast: string }
        }
      | { ok: false; code: 'SESSION_ACTIVE' | 'UNKNOWN_ROLE' | 'ALREADY_ACTIVE' | 'SWITCH_FAILED' }
    > => ipcRenderer.invoke('companion:request-switch', roleId),
    getMutable: (roleId?: string): Promise<{ roleId: string; body: string }> =>
      ipcRenderer.invoke('companion:get-mutable', roleId),
    setMutable: (
      roleId: string,
      body: string,
      summary?: string,
    ): Promise<{ ok: true; version: number } | { ok: false; error: string; code?: string }> =>
      ipcRenderer.invoke('companion:set-mutable', roleId, body, summary),
    listMutableVersions: (roleId: string) =>
      ipcRenderer.invoke('companion:list-mutable-versions', roleId),
    rollbackMutable: (
      roleId: string,
      toVersion: number,
    ): Promise<{ ok: true; version: number } | { ok: false; error: string }> =>
      ipcRenderer.invoke('companion:rollback-mutable', roleId, toVersion),
    getMoments: (opts?: { limit?: number; offset?: number }): Promise<MomentListResult> =>
      ipcRenderer.invoke('companion:get-moments', opts),
    getLifeSlice: (eventId: string): Promise<CompanionLifeSlice | null> =>
      ipcRenderer.invoke('companion:get-life-slice', eventId),
    toggleMomentLike: (momentId: string): Promise<MomentSocialMutationResult> =>
      ipcRenderer.invoke('companion:toggle-moment-like', momentId),
    addMomentComment: (
      momentId: string,
      text: string,
      opts?: import('../../src/shared/types').AddMomentCommentOptions,
    ): Promise<MomentSocialMutationResult> =>
      ipcRenderer.invoke('companion:add-moment-comment', momentId, text, opts),
    catchupStatus: (): Promise<{
      roleId: string
      pausedAt: number | null
      catchupSummary: string
      lastTickAt: number
      presence: string
    }> => ipcRenderer.invoke('companion:catchup-status'),
    getTodayTimeline: (roleId?: string): Promise<import('../../src/shared/types').CompanionTodayTimeline> =>
      ipcRenderer.invoke('companion:get-today-timeline', roleId),
    getHostPresenceStatus: (): Promise<import('../../src/shared/types').HostPresenceStatus> => ipcRenderer.invoke('companion:get-host-presence-status'),
    triggerHostCareCheck: (roleId?: string, kind?: import('../../src/shared/types').HostCareKind): Promise<{ ok: boolean; care?: import('../../src/shared/types').HostCareEvent | null; error?: string }> => ipcRenderer.invoke('companion:trigger-host-care-check', roleId, kind),
    replanTodaySlots: (roleId: string | undefined, reason: string): Promise<import('../../src/shared/types').ReplanResult | { ok: false; error: string }> => ipcRenderer.invoke('companion:replan-today-slots', roleId, reason),
    getAssets: (opts?: { kind?: string }): Promise<{
      roleId: string
      items: Array<{
        id: string
        roleId: string
        kind: string
        name: string
        payload: Record<string, unknown>
        acquiredAt: number
        sourceEventId: string | null
      }>
    }> => ipcRenderer.invoke('companion:get-assets', opts),
    createAsset: (
      input: CompanionAssetCreateInput,
    ): Promise<
      | {
          ok: true
          asset: {
            id: string
            roleId: string
            kind: string
            name: string
            payload: Record<string, unknown>
            acquiredAt: number
            sourceEventId: string | null
          }
        }
      | { ok: false; error: string; code?: string }
    > => ipcRenderer.invoke('companion:create-asset', input),
    changeWardrobe: (input: import('../../src/shared/types').CompanionWardrobeChangeInput): Promise<import('../../src/shared/types').CompanionWardrobeChangeResult> => ipcRenderer.invoke('companion:change-wardrobe', input),
    updateAsset: (
      assetId: string,
      patch: { name?: string; payload?: Record<string, unknown> },
    ): Promise<
      | {
          ok: true
          asset: {
            id: string
            roleId: string
            kind: string
            name: string
            payload: Record<string, unknown>
            acquiredAt: number
            sourceEventId: string | null
          }
        }
      | { ok: false; error: string; code?: string }
    > => ipcRenderer.invoke('companion:update-asset', assetId, patch),
    deleteAsset: (
      assetId: string,
    ): Promise<{ ok: true } | { ok: false; error: string; code?: string }> =>
      ipcRenderer.invoke('companion:delete-asset', assetId),
    readMomentImage: (momentId: string, imageId: string): Promise<GeneratedImageReadResult> =>
      ipcRenderer.invoke('companion:read-moment-image', momentId, imageId),
    readAssetImage: (assetId: string, imageId: string): Promise<GeneratedImageReadResult> =>
      ipcRenderer.invoke('companion:read-asset-image', assetId, imageId),
    revealAssetImage: (assetId: string, imageId: string): Promise<GeneratedImageRevealResult> =>
      ipcRenderer.invoke('companion:reveal-asset-image', assetId, imageId),
    getContacts: (): Promise<import('../../src/shared/types').CompanionContactsData> => ipcRenderer.invoke('companion:get-contacts'),
    getRoster: (): Promise<{
      roleId: string
      lines: Array<{
        otherId: string
        otherName: string
        relationType: string
        text: string
      }>
      cast: Array<{
        id: string
        name: string
        description: string
        summary: string
        canBeProtagonist: boolean
        summonHint: string
      }>
    }> => ipcRenderer.invoke('companion:get-roster'),
    summonBrief: (roleId: string): Promise<
      | {
          ok: true
          brief: {
            id: string
            name: string
            description: string
            summary: string
            canBeProtagonist: boolean
            summonHint: string
          }
        }
      | { ok: false; error: string }
    > => ipcRenderer.invoke('companion:summon-brief', roleId),
    checkCastAvailability: (roleId: string): Promise<
      | {
          available: boolean
          roleId: string
          name: string
          reason?: string
          alternative?: string
          presence?: string
        }
      | { ok: false; error: string }
    > => ipcRenderer.invoke('companion:check-cast-availability', roleId),
    startSummon: (
      roleId: string,
      force?: boolean,
    ): Promise<
      | {
          ok: true
          sessionId: string
          roleId: string
          name: string
          sessionKind: 'main' | 'summon'
          activeRoleId: string
          presence?: string
        }
      | {
          ok: false
          error: string
          reason?: string
          alternative?: string
          presence?: string
        }
    > => ipcRenderer.invoke('companion:start-summon', roleId, force),
    reflectionStatus: (roleId?: string) =>
      ipcRenderer.invoke('companion:reflection-status', roleId),
    runReflection: (roleId?: string, force?: boolean) =>
      ipcRenderer.invoke('companion:run-reflection', roleId, force),
    listMilestones: (roleId?: string): Promise<{
      roleId: string
      kinds: Array<'first_role_switch' | 'first_reflection' | 'first_rapport'>
    }> => ipcRenderer.invoke('companion:list-milestones', roleId),
    onMilestone: (
      callback: (payload: {
        roleId: string
        kind: 'first_role_switch' | 'first_reflection' | 'first_rapport'
        toast: string
      }) => void,
    ) => {
      const handler = (
        _e: Electron.IpcRendererEvent,
        payload: {
          roleId: string
          kind: 'first_role_switch' | 'first_reflection' | 'first_rapport'
          toast: string
        },
      ) => callback(payload)
      ipcRenderer.on('companion:milestone', handler)
      return () => ipcRenderer.removeListener('companion:milestone', handler)
    },
    onMomentTip: (
      callback: (payload: { roleId: string; toast: string; published: number }) => void,
    ) => {
      const handler = (
        _e: Electron.IpcRendererEvent,
        payload: { roleId: string; toast: string; published: number },
      ) => callback(payload)
      ipcRenderer.on('companion:moment-tip', handler)
      return () => ipcRenderer.removeListener('companion:moment-tip', handler)
    },
    onProactiveGreeting: (
      callback: (payload: ProactiveGreetingPayload) => void,
    ) => {
      const handler = (
        _e: Electron.IpcRendererEvent,
        payload: ProactiveGreetingPayload,
      ) => callback(payload)
      ipcRenderer.on('companion:proactive-greeting', handler)
      return () => ipcRenderer.removeListener('companion:proactive-greeting', handler)
    },
    acknowledgeProactiveGreeting: (input: ProactiveGreetingReceipt): Promise<{ accepted: boolean }> => ipcRenderer.invoke('companion:proactive-greeting-receipt', input),
    proactiveEvidenceQuery: (input: ProactiveEvidenceQuery): Promise<ProactiveEvidenceResult> => ipcRenderer.invoke('companion:proactive-evidence-query', input),
    onRoleChanged: (
      callback: (payload: {
        roleId: string
        catchupQueued: boolean
        previousRoleId: string
        reacquaint?: { title: string; body: string; toast: string }
      }) => void,
    ) => {
      const handler = (
        _e: Electron.IpcRendererEvent,
        payload: {
          roleId: string
          catchupQueued: boolean
          previousRoleId: string
          reacquaint?: { title: string; body: string; toast: string }
        },
      ) => callback(payload)
      ipcRenderer.on('companion:role-changed', handler)
      return () => ipcRenderer.removeListener('companion:role-changed', handler)
    },
    onMomentUpdated: (
      callback: (payload: {
        momentId: string
        roleId: string
        reply?: { actorName: string; text: string }
      }) => void,
    ) => {
      const handler = (
        _e: Electron.IpcRendererEvent,
        payload: {
          momentId: string
          roleId: string
          reply?: { actorName: string; text: string }
        },
      ) => callback(payload)
      ipcRenderer.on('companion:moment-updated', handler)
      return () => ipcRenderer.removeListener('companion:moment-updated', handler)
    },
    onAssetUpdated: (
      callback: (payload: import('../../src/shared/types').CompanionAssetUpdatedEvent) => void,
    ) => {
      const handler = (
        _e: Electron.IpcRendererEvent,
        payload: import('../../src/shared/types').CompanionAssetUpdatedEvent,
      ) => callback(payload)
      ipcRenderer.on('companion:asset-updated', handler)
      return () => ipcRenderer.removeListener('companion:asset-updated', handler)
    },
    listLifeResonances: (
      roleId?: string,
    ): Promise<import('../../src/shared/types').CompanionLifeResonance[]> =>
      ipcRenderer.invoke('companion:list-life-resonances', roleId),
    onLifeResonanceCreated: (
      callback: (payload: {
        roleId: string
        resonance: import('../../src/shared/types').CompanionLifeResonance
        message: string
      }) => void,
    ) => {
      const handler = (
        _e: Electron.IpcRendererEvent,
        payload: {
          roleId: string
          resonance: import('../../src/shared/types').CompanionLifeResonance
          message: string
        },
      ) => callback(payload)
      ipcRenderer.on('companion:life-resonance-created', handler)
      return () => ipcRenderer.removeListener('companion:life-resonance-created', handler)
    },
    onTimelineUpdated: (
      callback: (payload: { roleId: string; now: number }) => void,
    ) => {
      const handler = (
        _e: Electron.IpcRendererEvent,
        payload: { roleId: string; now: number },
      ) => callback(payload)
      ipcRenderer.on('companion:timeline-updated', handler)
      return () => ipcRenderer.removeListener('companion:timeline-updated', handler)
    },
    onResonanceCompleted: (
      callback: (payload: import('../../src/shared/types').CompanionResonanceCompletedEvent) => void,
    ) => {
      const handler = (
        _e: Electron.IpcRendererEvent,
        payload: import('../../src/shared/types').CompanionResonanceCompletedEvent,
      ) => callback(payload)
      ipcRenderer.on('companion:resonance-completed', handler)
      return () => ipcRenderer.removeListener('companion:resonance-completed', handler)
    },
    onSpontaneousImpulse: (
      callback: (payload: import('../../src/shared/types').SpontaneousImpulseEvent) => void,
    ) => {
      const handler = (
        _e: Electron.IpcRendererEvent,
        payload: import('../../src/shared/types').SpontaneousImpulseEvent,
      ) => callback(payload)
      ipcRenderer.on('companion:spontaneous-impulse', handler)
      return () => ipcRenderer.removeListener('companion:spontaneous-impulse', handler)
    },
    listInnerThoughts: (
      roleId?: string,
    ): Promise<import('../../src/shared/types').CompanionInnerThoughtRecord[]> =>
      ipcRenderer.invoke('companion:list-inner-thoughts', roleId),
    deleteInnerThought: (
      id: string,
    ): Promise<boolean> =>
      ipcRenderer.invoke('companion:delete-inner-thought', id),
    onInnerThoughtCreated: (
      callback: (payload: import('../../src/shared/types').CompanionInnerThoughtRecord) => void,
    ) => {
      const handler = (
        _e: Electron.IpcRendererEvent,
        payload: import('../../src/shared/types').CompanionInnerThoughtRecord,
      ) => callback(payload)
      ipcRenderer.on('companion:inner-thought-created', handler)
      return () => ipcRenderer.removeListener('companion:inner-thought-created', handler)
    },
    triggerNightlyReflection: (
      roleId?: string,
      force?: boolean,
    ): Promise<import('../../src/shared/types').CompanionInnerThoughtRecord | null> =>
      ipcRenderer.invoke('companion:trigger-nightly-reflection', roleId, force),
    getNostalgicReminiscence: (
      roleId?: string,
    ): Promise<import('../../src/shared/types').CompanionNostalgiaItem | null> =>
      ipcRenderer.invoke('companion:get-nostalgic-reminiscence', roleId),
    onNightlyReflectionCreated: (
      callback: (payload: import('../../src/shared/types').CompanionInnerThoughtRecord) => void,
    ) => {
      const handler = (
        _e: Electron.IpcRendererEvent,
        payload: import('../../src/shared/types').CompanionInnerThoughtRecord,
      ) => callback(payload)
      ipcRenderer.on('companion:nightly-reflection-created', handler)
      return () => ipcRenderer.removeListener('companion:nightly-reflection-created', handler)
    },
    listKeepsakes: (
      roleId?: string,
    ): Promise<import('../../src/shared/types').CompanionKeepsakeRecord[]> =>
      ipcRenderer.invoke('companion:list-keepsakes', roleId),
    giftKeepsake: (
      roleId?: string,
      keepsakeKey?: string,
      customReason?: string,
    ): Promise<import('../../src/shared/types').CompanionKeepsakeRecord | null> =>
      ipcRenderer.invoke('companion:gift-keepsake', roleId, keepsakeKey, customReason),
    onKeepsakeGifted: (
      callback: (payload: import('../../src/shared/types').CompanionKeepsakeGiftEvent) => void,
    ) => {
      const handler = (
        _e: Electron.IpcRendererEvent,
        payload: import('../../src/shared/types').CompanionKeepsakeGiftEvent,
      ) => callback(payload)
      ipcRenderer.on('companion:keepsake-gifted', handler)
      return () => ipcRenderer.removeListener('companion:keepsake-gifted', handler)
    },
    listAutonomousDressings: (
      roleId?: string,
      limit?: number,
    ): Promise<import('../../src/shared/types').CompanionAutonomousDressingRecord[]> =>
      ipcRenderer.invoke('companion:list-autonomous-dressings', roleId, limit),
    listTravelProgressions: (
      roleId?: string,
      limit?: number,
    ): Promise<import('../../src/shared/types').CompanionTravelProgressionRecord[]> =>
      ipcRenderer.invoke('companion:list-travel-progressions', roleId, limit),
    triggerTravelProgression: (
      roleId?: string,
      customStop?: { name: string; story: string },
    ): Promise<import('../../src/shared/types').CompanionTravelProgressionRecord | null> =>
      ipcRenderer.invoke('companion:trigger-travel-progression', roleId, customStop),
    onTravelProgressed: (
      callback: (payload: import('../../src/shared/types').CompanionTravelProgressedEvent) => void,
    ) => {
      const handler = (
        _e: Electron.IpcRendererEvent,
        payload: import('../../src/shared/types').CompanionTravelProgressedEvent,
      ) => callback(payload)
      ipcRenderer.on('companion:travel-progressed', handler)
      return () => ipcRenderer.removeListener('companion:travel-progressed', handler)
    },
    getActiveVulnerability: (
      roleId?: string,
    ): Promise<import('../../src/shared/types').CompanionVulnerabilityRecord | null> =>
      ipcRenderer.invoke('companion:get-active-vulnerability', roleId),
    listVulnerabilities: (
      roleId?: string,
      limit?: number,
    ): Promise<import('../../src/shared/types').CompanionVulnerabilityRecord[]> =>
      ipcRenderer.invoke('companion:list-vulnerabilities', roleId, limit),
    comfortVulnerability: (
      vulnerabilityId: string,
      comfortText?: string,
    ): Promise<{ ok: boolean; vulnerability?: import('../../src/shared/types').CompanionVulnerabilityRecord; reaction?: string }> =>
      ipcRenderer.invoke('companion:comfort-vulnerability', vulnerabilityId, comfortText),
    triggerVulnerability: (
      roleId?: string,
      forceContext?: string,
    ): Promise<import('../../src/shared/types').CompanionVulnerabilityRecord | null> =>
      ipcRenderer.invoke('companion:trigger-vulnerability', roleId, forceContext),
    onVulnerabilityCreated: (
      callback: (payload: import('../../src/shared/types').CompanionVulnerabilityEvent) => void,
    ) => {
      const handler = (
        _e: Electron.IpcRendererEvent,
        payload: import('../../src/shared/types').CompanionVulnerabilityEvent,
      ) => callback(payload)
      ipcRenderer.on('companion:vulnerability-created', handler)
      return () => ipcRenderer.removeListener('companion:vulnerability-created', handler)
    },
    onVulnerabilityComforted: (
      callback: (payload: import('../../src/shared/types').CompanionVulnerabilityEvent) => void,
    ) => {
      const handler = (
        _e: Electron.IpcRendererEvent,
        payload: import('../../src/shared/types').CompanionVulnerabilityEvent,
      ) => callback(payload)
      ipcRenderer.on('companion:vulnerability-comforted', handler)
      return () => ipcRenderer.removeListener('companion:vulnerability-comforted', handler)
    },
    listAvailableGifts: (
      roleId?: string,
    ): Promise<import('../../src/shared/types').CompanionGiftItem[]> =>
      ipcRenderer.invoke('companion:list-available-gifts', roleId),
    listReceivedGifts: (
      roleId?: string,
      limit?: number,
    ): Promise<import('../../src/shared/types').CompanionGiftRecord[]> =>
      ipcRenderer.invoke('companion:list-received-gifts', roleId, limit),
    sendGift: (
      roleId: string,
      giftKey: string,
      userNote?: string,
    ): Promise<import('../../src/shared/types').CompanionGiftRecord> =>
      ipcRenderer.invoke('companion:send-gift', roleId, giftKey, userNote),
    onGiftReceived: (
      callback: (payload: import('../../src/shared/types').CompanionGiftEvent) => void,
    ) => {
      const handler = (
        _e: Electron.IpcRendererEvent,
        payload: import('../../src/shared/types').CompanionGiftEvent,
      ) => callback(payload)
      ipcRenderer.on('companion:gift-received', handler)
      return () => ipcRenderer.removeListener('companion:gift-received', handler)
    },
  },

  mcp: {
    connect: (config: import('../../src/shared/types').McpServerConfig) => ipcRenderer.invoke('mcp:connect', config),
    testConnection: (requestId: string, config: import('../../src/shared/types').McpConnectionInput) => ipcRenderer.invoke('mcp:test-connection', requestId, config),
    cancelTest: (requestId: string) => ipcRenderer.invoke('mcp:cancel-test', requestId),
    cancelLogin: (serverId: string): Promise<import('../../src/shared/types').McpLoginCancelResult> => ipcRenderer.invoke('mcp:cancel-login', serverId),
    saveTested: (requestId: string, allowedTools: string[]) => ipcRenderer.invoke('mcp:save-tested', requestId, allowedTools),
    disconnect: (serverId: string) => ipcRenderer.invoke('mcp:disconnect', serverId),
    status: (): Promise<import('../../src/shared/types').McpServerStatus[]> =>
      ipcRenderer.invoke('mcp:status'),
    onStatusChanged: (callback: (snapshot: import('../../src/shared/types').McpServerStatus[]) => void) => {
      const handler = (_e: Electron.IpcRendererEvent, snapshot: import('../../src/shared/types').McpServerStatus[]) => callback(snapshot)
      ipcRenderer.on('mcp:status-changed', handler)
      return () => ipcRenderer.removeListener('mcp:status-changed', handler)
    },
    listTools: (serverId?: string) => ipcRenderer.invoke('mcp:list-tools', serverId),
    setToolAllowed: (serverId: string, toolName: string, allowed: boolean) => ipcRenderer.invoke('mcp:set-tool-allowed', serverId, toolName, allowed),
    listResources: (serverId?: string) => ipcRenderer.invoke('mcp:list-resources', serverId),
    readResource: (serverId: string, uri: string) =>
      ipcRenderer.invoke('mcp:read-resource', serverId, uri),
    onElicitRequest: (
      callback: (data: {
        requestId: string
        serverId: string
        message: string
        schema: Record<string, unknown>
      }) => void,
    ) => {
      const handler = (
        _e: Electron.IpcRendererEvent,
        data: { requestId: string; serverId: string; message: string; schema: Record<string, unknown> },
      ) => callback(data)
      ipcRenderer.on('mcp:elicit-request', handler)
      return () => ipcRenderer.off('mcp:elicit-request', handler)
    },
    elicitResponse: (requestId: string, values: Record<string, unknown> | null) =>
      ipcRenderer.send(`mcp:elicit-response:${requestId}`, values),
  },

  skills: {
    list: () => ipcRenderer.invoke('skills:list'),
    setEnabled: (name: string, enabled: boolean): Promise<import('../../src/shared/types').SkillEnabledResult> => ipcRenderer.invoke('skills:set-enabled', name, enabled),
    get: (name: string) => ipcRenderer.invoke('skills:get', name),
    validate: (content: string): Promise<SkillValidationResult> => ipcRenderer.invoke('skills:validate', content),
    save: (name: string, content: string) => ipcRenderer.invoke('skills:save', name, content),
    delete: (name: string) => ipcRenderer.invoke('skills:delete', name),
    reload: () => ipcRenderer.invoke('skills:reload'),
    versions: (name: string): Promise<SkillVersionInfo[]> => ipcRenderer.invoke('skills:versions', name),
    versionContent: (name: string, version: number): Promise<string | null> => ipcRenderer.invoke('skills:version-content', name, version),
    rollback: (name: string, version: number) => ipcRenderer.invoke('skills:rollback', name, version),
    playgroundRun: (input: { content: string; userPrompt: string }) => ipcRenderer.invoke('skills:playground-run', input),
  },

  data: {
    export: () => ipcRenderer.invoke('data:export'),
    import: () => ipcRenderer.invoke('data:import'),
    getStorageOverview: (): Promise<import('../../src/shared/types').StorageOverview> =>
      ipcRenderer.invoke('data:storage-overview'),
    clearStorageCache: (
      categories: import('../../src/shared/types').StorageCleanupCategory[],
    ): Promise<import('../../src/shared/types').StorageCleanupResult> =>
      ipcRenderer.invoke('data:clear-cache', categories),
  },

  terminal: {
    run: (input: { command: string; cwd?: string }): Promise<
      { ok: true; runId: string } | { ok: false; error: string }
    > => ipcRenderer.invoke('terminal:run', input),
    kill: (runId: string): Promise<{ ok: boolean }> => ipcRenderer.invoke('terminal:kill', runId),
    ready: (runId: string): Promise<{ ok: boolean }> => ipcRenderer.invoke('terminal:ready', runId),
    onStdout: (callback: (ev: { runId: string; chunk: string }) => void): (() => void) => {
      const listener = (_e: Electron.IpcRendererEvent, payload: { runId: string; chunk: string }) => callback(payload)
      ipcRenderer.on('terminal:stdout', listener)
      return () => ipcRenderer.removeListener('terminal:stdout', listener)
    },
    onStderr: (callback: (ev: { runId: string; chunk: string }) => void): (() => void) => {
      const listener = (_e: Electron.IpcRendererEvent, payload: { runId: string; chunk: string }) => callback(payload)
      ipcRenderer.on('terminal:stderr', listener)
      return () => ipcRenderer.removeListener('terminal:stderr', listener)
    },
    onExit: (callback: (ev: { runId: string; code: number }) => void): (() => void) => {
      const listener = (_e: Electron.IpcRendererEvent, payload: { runId: string; code: number }) => callback(payload)
      ipcRenderer.on('terminal:exit', listener)
      return () => ipcRenderer.removeListener('terminal:exit', listener)
    },
  },

  project: {
    browse: (): Promise<{ path: string; name: string } | null> =>
      ipcRenderer.invoke('project:browse'),
    list: (): Promise<{ path: string; name: string }[]> =>
      ipcRenderer.invoke('project:list'),
    set: (dirPath: string | null): Promise<{ success: boolean; error?: string }> =>
      ipcRenderer.invoke('project:set', dirPath),
    get: (): Promise<{ path: string; name: string } | null> =>
      ipcRenderer.invoke('project:get'),
    listFiles: (dirPath: string, depth?: number): Promise<FileEntry[]> =>
      ipcRenderer.invoke('project:listFiles', dirPath, depth),
    readFile: (filePath: string): Promise<ProjectReadFileResult> =>
      ipcRenderer.invoke('project:readFile', filePath),
    writeFile: (input: {
      filePath: string
      content: string
      expectedMtimeMs?: number
      force?: boolean
    }): Promise<ProjectWriteFileResult> =>
      ipcRenderer.invoke('project:writeFile', input),
    saveSpreadsheetCells: (input: {
      filePath: string
      expectedMtimeMs?: number
      force?: boolean
      edits: SpreadsheetCellEditInput[]
    }): Promise<ProjectSaveSpreadsheetResult> =>
      ipcRenderer.invoke('project:saveSpreadsheetCells', input),
    convertOfficeToPdf: (filePath: string): Promise<ProjectConvertOfficePdfResult> =>
      ipcRenderer.invoke('project:convertOfficeToPdf', filePath),
    watchFile: (filePath: string): Promise<{ ok: boolean }> =>
      ipcRenderer.invoke('project:watchFile', filePath),
    unwatchFile: (filePath: string): Promise<{ ok: boolean }> =>
      ipcRenderer.invoke('project:unwatchFile', filePath),
    onFileChanged: (callback: (event: ProjectFileChangedEvent) => void): (() => void) => {
      const listener = (_e: Electron.IpcRendererEvent, payload: ProjectFileChangedEvent) => callback(payload)
      ipcRenderer.on('project:file-changed', listener)
      return () => ipcRenderer.removeListener('project:file-changed', listener)
    },
    openExternal: (filePath: string): Promise<{ ok: boolean; error?: string }> =>
      ipcRenderer.invoke('project:openExternal', filePath),
  },

  debug: {
    systemPrompt: () => ipcRenderer.invoke('debug:system-prompt'),
    promptAssets: (): Promise<PromptAsset[]> => ipcRenderer.invoke('debug:prompt-assets'),
    modelContextAssets: (): Promise<ModelContextAsset[]> => ipcRenderer.invoke('debug:model-context-assets'),
    companionEvidenceScope: (): Promise<DebugEvidenceScope> => ipcRenderer.invoke('debug:companion-evidence-scope'),
    companionEvidenceQuery: (query: DebugEvidenceQuery): Promise<DebugEvidenceResult> => ipcRenderer.invoke('debug:companion-evidence-query', query),
    tools: () => ipcRenderer.invoke('debug:tools'),
    systemInfo: () => ipcRenderer.invoke('debug:system-info'),
    traces: (): Promise<DebugTracesSnapshot> => ipcRenderer.invoke('debug:traces'),
    historyQuery: (input?: DiagnosticHistoryQuery): Promise<DiagnosticHistoryResult> => ipcRenderer.invoke('debug:history-query', input),
    personaEvalReports: (): Promise<DebugPersonaEvalIndex> =>
      ipcRenderer.invoke('debug:persona-eval-reports'),
    personaEvalReportGet: (fileName: string): Promise<DebugPersonaEvalReport | null> =>
      ipcRenderer.invoke('debug:persona-eval-report-get', fileName),
    skillEvalReports: (): Promise<DebugSkillEvalIndex> =>
      ipcRenderer.invoke('debug:skill-eval-reports'),
    skillEvalReportGet: (fileName: string): Promise<DebugSkillEvalReport | null> =>
      ipcRenderer.invoke('debug:skill-eval-report-get', fileName),
    personaEvalHumanReviewsList: (fileName: string): Promise<PersonaEvalHumanReview[]> =>
      ipcRenderer.invoke('debug:persona-eval-human-reviews-list', fileName),
    personaEvalHumanReviewSave: (input: PersonaEvalHumanReviewInput): Promise<PersonaEvalHumanReviewSaveResult> =>
      ipcRenderer.invoke('debug:persona-eval-human-review-save', input),
    personaEvalHumanReviewDelete: (input: PersonaEvalHumanReviewDeleteInput): Promise<{ ok: boolean; error?: string }> =>
      ipcRenderer.invoke('debug:persona-eval-human-review-delete', input),
    evalRunPlans: (): Promise<DebugEvalRunPlan[]> => ipcRenderer.invoke('debug:eval-run-plans'),
    evalRunStatus: (): Promise<DebugEvalRunStatus> => ipcRenderer.invoke('debug:eval-run-status'),
    evalRunStart: (suite: DebugEvalSuite): Promise<
      | { ok: true; status: DebugEvalRunStatus }
      | { ok: false; error: string }
    > => ipcRenderer.invoke('debug:eval-run-start', suite),
    evalRunCancel: (runId: string): Promise<{ ok: boolean; error?: string }> =>
      ipcRenderer.invoke('debug:eval-run-cancel', runId),
    onEvalRunEvent: (callback: (event: DebugEvalRunEvent) => void): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: DebugEvalRunEvent) => callback(payload)
      ipcRenderer.on('debug:eval-run-event', listener)
      return () => ipcRenderer.removeListener('debug:eval-run-event', listener)
    },
    evalUnifiedMeta: (): Promise<UnifiedEvalWorkbenchMeta> =>
      ipcRenderer.invoke('debug:eval-unified-meta'),
    evalUnifiedCasePreview: (input: { caseId: string; roleId?: string }): Promise<UnifiedEvalCasePreview | null> =>
      ipcRenderer.invoke('debug:eval-unified-case-preview', input),
    evalUnifiedEstimate: (input: {
      suiteId?: EvalSuiteId
      caseIds?: string[]
      mode?: 'mock' | 'real'
      k?: number
      maxModelCalls?: number
    }): Promise<EvalCostEstimate> =>
      ipcRenderer.invoke('debug:eval-unified-estimate', input),
    evalUnifiedRun: (request: EvalRunRequest): Promise<UnifiedEvalRunResponse> =>
      ipcRenderer.invoke('debug:eval-unified-run', request),
    evalUnifiedCancel: (): Promise<{ ok: boolean; error?: string }> =>
      ipcRenderer.invoke('debug:eval-unified-cancel'),
    evalUnifiedJudgeSet: (judgeConnectionId: string): Promise<{ ok: true; judgeConnectionId: string }> =>
      ipcRenderer.invoke('debug:eval-unified-judge-set', judgeConnectionId),
    evalUnifiedCaseSave: (input: SaveCustomEvalCaseInput): Promise<SaveCustomEvalCaseResponse> =>
      ipcRenderer.invoke('debug:eval-unified-case-save', input),
    evalUnifiedCaseGet: (caseId: string): Promise<import('../../src/shared/types').GetCustomEvalCaseResponse> =>
      ipcRenderer.invoke('debug:eval-unified-case-get', caseId),
    evalUnifiedCaseDelete: (caseId: string): Promise<import('../../src/shared/types').DeleteCustomEvalCaseResponse> =>
      ipcRenderer.invoke('debug:eval-unified-case-delete', caseId),
    onEvalUnifiedProgress: (callback: (event: UnifiedEvalProgressEvent) => void): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: UnifiedEvalProgressEvent) => callback(payload)
      ipcRenderer.on('debug:eval-unified-progress', listener)
      return () => ipcRenderer.removeListener('debug:eval-unified-progress', listener)
    },
    evalUnifiedReportsList: (filter?: { suiteId?: EvalSuiteId; limit?: number }): Promise<UnifiedEvalReportSummary[]> =>
      ipcRenderer.invoke('debug:eval-unified-reports-list', filter),
    evalUnifiedReportGet: (fileName: string): Promise<UnifiedEvalReportDetail | null> =>
      ipcRenderer.invoke('debug:eval-unified-report-get', fileName),
    evalUnifiedReportsCompare: (input: { baselineFile: string; candidateFile: string }): Promise<UnifiedEvalCompareReport> =>
      ipcRenderer.invoke('debug:eval-unified-reports-compare', input),
    evalUnifiedReviewSave: (input: {
      reportFile: string
      caseId: string
      trialIndex: number
      verdict: UnifiedEvalReviewVerdict
      notes?: string
    }): Promise<{ ok: true; review: UnifiedEvalHumanReviewEntry } | { ok: false; error: string }> =>
      ipcRenderer.invoke('debug:eval-unified-review-save', input),
    assetUsageQuery: (input?: AgentAssetUsageQuery): Promise<AgentAssetUsageQueryResult> =>
      ipcRenderer.invoke('debug:asset-usage-query', input),
    llmLogsQuery: (input?: LLMCallQuery): Promise<LLMCallQueryResult> =>
      ipcRenderer.invoke('debug:llm-logs-query', input),
    llmStats: (input?: { since?: number }): Promise<import('../../src/shared/debug-traces').DebugTodayLLMStats> =>
      ipcRenderer.invoke('debug:llm-stats', input),
    llmLogGet: (id: string): Promise<LLMCallDetail | null> =>
      ipcRenderer.invoke('debug:llm-log-get', id),
    llmLogExport: (id: string): Promise<{ ok: boolean; canceled?: boolean; filePath?: string; error?: string }> =>
      ipcRenderer.invoke('debug:llm-log-export', id),
    llmSubagents: (mainSessionId: string): Promise<LLMSubagentSession[]> =>
      ipcRenderer.invoke('debug:llm-subagents', mainSessionId),
    llmLogsClear: (sessionId?: string): Promise<{ ok: boolean }> =>
      ipcRenderer.invoke('debug:llm-logs-clear', sessionId),
    llmLogsExport: (input?: LLMCallQuery): Promise<{ ok: boolean; canceled?: boolean; filePath?: string; count?: number; error?: string }> =>
      ipcRenderer.invoke('debug:llm-logs-export', input),
    onLLMCallEvent: (callback: (event: LLMCallEvent) => void): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: LLMCallEvent) => callback(payload)
      ipcRenderer.on('debug:llm-call-event', listener)
      return () => ipcRenderer.removeListener('debug:llm-call-event', listener)
    },
    playgroundRun: (input: {
      systemPrompt?: string
      userPrompt: string
      history?: Array<{ role: 'user' | 'assistant'; content: string }>
    }): Promise<
      | { ok: true; text: string; ms: number; model: string }
      | { ok: false; error: string }
    > => ipcRenderer.invoke('debug:playground-run', input),
    toolRun: (input: {
      name: string
      args?: Record<string, unknown>
      confirmRisk?: boolean
    }): Promise<
      | {
          ok: true
          content: string
          isError?: boolean
          ms: number
          permission: {
            allowed: boolean | 'needs_approval'
            reason: string
            decisionType: string
            matchedRule?: string
            chain: string
          }
        }
      | {
          ok: false
          error: string
          needsConfirmation?: boolean
          permission?: {
            allowed: boolean | 'needs_approval'
            reason: string
            decisionType: string
            matchedRule?: string
            chain: string
          }
        }
    > => ipcRenderer.invoke('debug:tool-run', input),
    worldSnapshot: () => ipcRenderer.invoke('debug:world-snapshot'),
    modelSmoke: (): Promise<
      | {
          ok: true
          text: string
          ms: number
          model: string
          baseUrl: string
          contentLen: number
          reasoningLen: number
          completionTokens: number
          thinkingApplied?: { type: 'enabled' | 'disabled' }
        }
      | { ok: false; error: string; model?: string; baseUrl?: string }
    > => ipcRenderer.invoke('debug:model-smoke'),
    modelProbeThinking: (): Promise<
      | {
          ok: true
          model: string
          baseUrl: string
          support: 'supported' | 'unsupported' | 'unknown'
          heuristic: boolean
          default: { contentLen: number; reasoningLen: number; completionTokens: number; ms: number }
          disabled: {
            contentLen: number
            reasoningLen: number
            completionTokens: number
            ms: number
            httpOk: boolean
            error?: string
          }
          note: string
        }
      | { ok: false; error: string; model?: string; baseUrl?: string }
    > => ipcRenderer.invoke('debug:model-probe-thinking'),
    modelTestStatus: (): Promise<{
      model: string
      baseUrl: string
      heuristic: boolean
      capability: {
        thinkingDisable: 'supported' | 'unsupported' | 'unknown'
        probedAt?: number
        note?: string
      }
    }> => ipcRenderer.invoke('debug:model-test-status'),
  },

  rag: {
    list: () => ipcRenderer.invoke('rag:list'),
    ingest: () => ipcRenderer.invoke('rag:ingest'),
    delete: (docId: string) => ipcRenderer.invoke('rag:delete', docId),
  },

  scheduler: {
    list: () => ipcRenderer.invoke('scheduler:list'),
    create: (opts: { name: string; prompt: string; cron?: string; intervalMs?: number }) =>
      ipcRenderer.invoke('scheduler:create', opts),
    update: (id: string, updates: Record<string, unknown>) =>
      ipcRenderer.invoke('scheduler:update', id, updates),
    delete: (id: string) => ipcRenderer.invoke('scheduler:delete', id),
    onTriggered: (cb: (info: { taskId: string; name: string; prompt: string }) => void) => {
      const handler = (_e: Electron.IpcRendererEvent, info: { taskId: string; name: string; prompt: string }) => cb(info)
      ipcRenderer.on('scheduler:triggered', handler)
      return () => ipcRenderer.off('scheduler:triggered', handler)
    },
  },

  updater: {
    check: () => ipcRenderer.invoke('updater:check'),
    download: () => ipcRenderer.invoke('updater:download'),
    install: () => ipcRenderer.invoke('updater:install'),
    onAvailable: (cb: (info: { version: string; releaseNotes?: string }) => void) => {
      const handler = (_e: Electron.IpcRendererEvent, info: { version: string; releaseNotes?: string }) => cb(info)
      ipcRenderer.on('updater:available', handler)
      return () => ipcRenderer.off('updater:available', handler)
    },
    onProgress: (cb: (info: { percent: number }) => void) => {
      const handler = (_e: Electron.IpcRendererEvent, info: { percent: number }) => cb(info)
      ipcRenderer.on('updater:progress', handler)
      return () => ipcRenderer.off('updater:progress', handler)
    },
    onDownloaded: (cb: (info: { version: string }) => void) => {
      const handler = (_e: Electron.IpcRendererEvent, info: { version: string }) => cb(info)
      ipcRenderer.on('updater:downloaded', handler)
      return () => ipcRenderer.off('updater:downloaded', handler)
    },
  },

  chat: {
    /** 只传本轮用户消息；完整历史由主进程 session-store 加载 */
    send: (sessionId: string, userMessage: ChatMessage, context?: import('../../src/shared/types').WorkspaceChatContext) =>
      ipcRenderer.invoke('chat:send', sessionId, userMessage, context),
    parseAttachment: (payload: { fileName: string; dataBase64: string }) =>
      ipcRenderer.invoke('chat:parseAttachment', payload),
    abort: (sessionId?: string) => ipcRenderer.invoke('chat:abort', sessionId),
    compact: (sessionId: string) => ipcRenderer.invoke('chat:compact', sessionId),
    onEvent: (callback: (event: AgentStreamEvent) => void) => {
      const handler = (_e: Electron.IpcRendererEvent, ev: AgentStreamEvent) => callback(ev)
      ipcRenderer.on('chat:event', handler)
      return () => ipcRenderer.off('chat:event', handler)
    },
    onConfirmRequest: (callback: (data: { requestId: string; name: string; args: Record<string, unknown>; sessionId: string }) => void) => {
      const handler = (_e: Electron.IpcRendererEvent, data: { requestId: string; name: string; args: Record<string, unknown>; sessionId: string }) => callback(data)
      ipcRenderer.on('tool:confirm-request', handler)
      return () => ipcRenderer.off('tool:confirm-request', handler)
    },
    confirmResponse: (requestId: string, approved: boolean) =>
      ipcRenderer.send(`tool:confirm-response:${requestId}`, approved),
  },

  tasks: {
    list: (sessionId?: string) => ipcRenderer.invoke('task:list', sessionId),
    sync: (sessionId?: string) => ipcRenderer.invoke('task:sync', sessionId),
    cancel: (taskId: string) => ipcRenderer.invoke('task:cancel', taskId),
    acknowledge: (taskId: string) => ipcRenderer.invoke('task:acknowledge', taskId),
    onEvent: (callback: (event: TaskLifecycleEvent) => void) => {
      const handler = (_e: Electron.IpcRendererEvent, ev: TaskLifecycleEvent) => callback(ev)
      ipcRenderer.on('task:event', handler)
      return () => ipcRenderer.off('task:event', handler)
    },
  },

  confirm: {
    markReady: () => ipcRenderer.invoke('app:confirm-ready'),
    onRequest: (callback: (request: import('../../src/shared/types').InAppConfirmRequest) => void) => {
      const handler = (_e: Electron.IpcRendererEvent, req: import('../../src/shared/types').InAppConfirmRequest) => callback(req)
      ipcRenderer.on('app:confirm-request', handler)
      return () => ipcRenderer.off('app:confirm-request', handler)
    },
    respond: (requestId: string, confirmed: boolean) =>
      ipcRenderer.invoke('app:confirm-response', { requestId, confirmed }),
  },
})
