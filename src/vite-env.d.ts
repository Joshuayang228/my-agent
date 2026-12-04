/// <reference types="vite/client" />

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
  DataExportStats,
  DataImportStats,
} from './shared/types'

interface SessionSummary {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  messageCount: number
  roleId?: string
}

declare global {
  interface Window {
    electronAPI: {
      ping: () => Promise<string>
      browser: {
        load: (url: string, requestId: string) => Promise<{ ok: true; url: string; contentType: string; body: string } | { ok: false; error: string }>
        cancel: (requestId: string) => Promise<{ ok: boolean }>
        stageHtmlPreview: (html: string) => Promise<{ ok: true; url: string } | { ok: false; error: string }>
        openExternal: (url: string) => Promise<{ ok: boolean; error?: string }>
      }
      session: {
        revealGeneratedImage: (sessionId: string, imageId: string) => Promise<GeneratedImageRevealResult>
        readGeneratedImage: (sessionId: string, imageId: string) => Promise<GeneratedImageReadResult>
        list: () => Promise<SessionSummary[]>
        create: () => Promise<ChatSession>
        createWorkspace: () => Promise<ChatSession>
        getOrCreateWorkspace: (parentSessionId?: string) => Promise<ChatSession>
        clearWorkspace: (parentSessionId: string) => Promise<ChatSession>
        get: (id: string) => Promise<ChatSession | null>
        delete: (id: string) => Promise<void>
        rename: (id: string, title: string) => Promise<void>
        deleteMessage: (messageId: string) => Promise<void>
        fork: (sessionId: string, upToMessageId: string) => Promise<ChatSession>
        tokenUsage: (sessionId: string) => Promise<{ promptTokens: number; completionTokens: number }>
        regenerateTitle: (sessionId: string) => Promise<{ success: boolean; error?: string }>
        listFileChanges: (sessionId: string) => Promise<Array<{
          path: string
          toolName: string
          updatedAt: number
          hasBefore: boolean
          beforeTruncated?: boolean
        }>>
        clearFileChanges: (sessionId: string) => Promise<{ ok: boolean }>
        getFileChangeDiff: (sessionId: string, filePath: string) => Promise<{
          path?: string
          toolName?: string
          updatedAt?: number
          beforeTruncated?: boolean
          before?: string | null
          diff?: string
          after?: string
          hasBefore?: boolean
          error?: string
        }>
        onFileChange: (callback: (payload: {
          sessionId: string
          change: { path: string; toolName: string; updatedAt: number; hasBefore: boolean; beforeTruncated?: boolean }
        }) => void) => () => void
      }
      rag: {
        list: () => Promise<Array<{ id: string; name: string; filePath: string; chunkCount: number; createdAt: number }>>
        ingest: () => Promise<Array<{ id: string; name: string; filePath: string; chunkCount: number; createdAt: number }>>
        delete: (docId: string) => Promise<void>
      }
      scheduler: {
        list: () => Promise<Array<{ id: string; name: string; prompt: string; cron?: string; intervalMs?: number; enabled: boolean; lastRunAt?: number; nextRunAt?: number; createdAt: number }>>
        create: (opts: { name: string; prompt: string; cron?: string; intervalMs?: number }) => Promise<
          | { ok: true; task: { id: string; name: string; prompt: string; cron?: string; intervalMs?: number; enabled: boolean; createdAt: number } }
          | { ok: false; error: string }
        >
        update: (id: string, updates: Record<string, unknown>) => Promise<{ ok: boolean; error?: string }>
        delete: (id: string) => Promise<{ ok: boolean; error?: string }>
        onTriggered: (cb: (info: { taskId: string; name: string; prompt: string }) => void) => () => void
      }
      updater: {
        check: () => Promise<{ available: boolean; version?: string }>
        download: () => Promise<void>
        install: () => Promise<void>
        onAvailable: (cb: (info: { version: string; releaseNotes?: string }) => void) => () => void
        onProgress: (cb: (info: { percent: number }) => void) => () => void
        onDownloaded: (cb: (info: { version: string }) => void) => () => void
      }
      settings: {
        /** 包含主连接就绪状态、生效模型 / 地址，与 preload 共用安全视图。 */
        get: () => Promise<RendererSettings>
        set: (key: string, value: string) => Promise<void>
        saveModelConfiguration: (input: import('./shared/types').ModelConfigurationInput) => Promise<void>
        /** 连接测试包含显式 provider；协议与生产配置使用同一共享类型。 */
        testConnection: (input: LLMConnectionTestInput) => Promise<LLMConnectionTestResult>
        fetchModels: (input: LLMModelFetchInput) => Promise<LLMModelFetchResult>
        getAppIconStatus: () => Promise<import('./shared/types').AppIconStatus>
        pickAppIcon: () => Promise<import('./shared/types').AppIconActionResult>
        resetAppIcon: () => Promise<import('./shared/types').AppIconActionResult>
        openDataDir: () => Promise<import('./shared/types').OpenDataDirResult>
        getRuntimeSummary: () => Promise<import('./shared/types').SettingsRuntimeSummary>
      }
      memory: {
        list: (category?: string) => Promise<Array<{ id: string; category: string; content: string; createdAt: number; updatedAt: number }>>
        add: (category: string, content: string, roleId?: string) => Promise<{ id: string; category: string; content: string; createdAt: number; updatedAt: number; roleId?: string }>
        delete: (id: string) => Promise<void>
        update: (id: string, content: string) => Promise<void>
        correctCitation: (
          id: string,
          replacement?: string,
        ) => Promise<
          | { ok: true; action: 'deleted' | 'updated' | 'replaced'; id: string; newId?: string }
          | { ok: false; error: string }
        >
      }
      companion: {
        listProtagonists: () => Promise<Array<import('./shared/types').RoleSummary>>
        getRoleVisuals: (roleId?: string) => Promise<import('./shared/types').CompanionRoleVisuals>
        pickRoleVisual: (slot: 'avatar' | 'banner', roleId?: string) => Promise<{ ok: true; visuals: import('./shared/types').CompanionRoleVisuals } | { ok: false; canceled?: boolean; error?: string }>
        resetRoleVisual: (slot: 'avatar' | 'banner', roleId?: string) => Promise<{ ok: true; visuals: import('./shared/types').CompanionRoleVisuals } | { ok: false; error?: string }>
        onVisualsUpdated: (cb: (visuals: import('./shared/types').CompanionRoleVisuals) => void) => () => void
        listUniverses: () => Promise<Array<{ id: string; title: string; version: number; defaultProtagonistId: string; active: boolean }>>
        switchUniverse: (universeId: string) => Promise<
          | { ok: true; universeId: string; roleId: string; name: string }
          | { ok: false; code: 'UNKNOWN_UNIVERSE' | 'SESSION_ACTIVE' | 'ALREADY_ACTIVE' | 'INVALID_UNIVERSE' | 'SWITCH_FAILED' }
        >
        getActive: () => Promise<{ id: string; name: string; description: string; universeId: string; statusSummary?: string; statusMetrics?: { mood: number; energy: number; socialNeed: number; relationshipSignal: number | null; relationshipPhase: string | null }; firstContact?: { openingLine: string; quote?: string; followUpStyle?: string; repeatPolicy: string }; avatarDataUrl?: string | null; bannerDataUrl?: string | null; themeColor?: string | null }>
        claimFirstContact: () => Promise<boolean>
        requestSwitch: (roleId: string) => Promise<
          | {
              ok: true
              catchupQueued: boolean
              reacquaint: { title: string; body: string; toast: string }
            }
          | { ok: false; code: 'SESSION_ACTIVE' | 'UNKNOWN_ROLE' | 'ALREADY_ACTIVE' | 'SWITCH_FAILED' }
        >
        getMutable: (roleId?: string) => Promise<{ roleId: string; body: string }>
        setMutable: (
          roleId: string,
          body: string,
          summary?: string,
        ) => Promise<
          | { ok: true; version: number }
          | { ok: false; error: string; code?: string }
        >
        listMutableVersions: (roleId: string) => Promise<Array<{
          id: string
          roleId: string
          version: number
          body: string
          createdAt: number
          summary: string
        }>>
        rollbackMutable: (
          roleId: string,
          toVersion: number,
        ) => Promise<{ ok: true; version: number } | { ok: false; error: string }>
        getMoments: (opts?: { limit?: number; offset?: number }) => Promise<MomentListResult>
        getLifeSlice: (eventId: string) => Promise<CompanionLifeSlice | null>
        toggleMomentLike: (momentId: string) => Promise<MomentSocialMutationResult>
        addMomentComment: (momentId: string, text: string, opts?: import('./shared/types').AddMomentCommentOptions) => Promise<MomentSocialMutationResult>
        catchupStatus: () => Promise<{
          roleId: string
          pausedAt: number | null
          catchupSummary: string
          lastTickAt: number
          presence: string
        }>
        getTodayTimeline: (roleId?: string) => Promise<import('./shared/types').CompanionTodayTimeline>
        getHostPresenceStatus: () => Promise<import('./shared/types').HostPresenceStatus>
        triggerHostCareCheck: (roleId?: string, kind?: import('./shared/types').HostCareKind) => Promise<{ ok: boolean; care?: import('./shared/types').HostCareEvent | null; error?: string }>
        replanTodaySlots: (roleId: string | undefined, reason: string) => Promise<import('./shared/types').ReplanResult | { ok: false; error: string }>
        getAssets: (opts?: { kind?: string }) => Promise<{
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
        }>
        createAsset: (
          input: CompanionAssetCreateInput,
        ) => Promise<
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
        >
        changeWardrobe: (input: import('./shared/types').CompanionWardrobeChangeInput) => Promise<import('./shared/types').CompanionWardrobeChangeResult>
        updateAsset: (
          assetId: string,
          patch: { name?: string; payload?: Record<string, unknown> },
        ) => Promise<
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
        >
        deleteAsset: (
          assetId: string,
        ) => Promise<{ ok: true } | { ok: false; error: string; code?: string }>
        readMomentImage: (momentId: string, imageId: string) => Promise<GeneratedImageReadResult>
        readAssetImage: (assetId: string, imageId: string) => Promise<GeneratedImageReadResult>
        revealAssetImage: (assetId: string, imageId: string) => Promise<GeneratedImageRevealResult>
        getContacts: () => Promise<import('./shared/types').CompanionContactsData>
        getRoster: () => Promise<{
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
        }>
        summonBrief: (roleId: string) => Promise<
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
        >
        checkCastAvailability: (roleId: string) => Promise<
          | {
              available: boolean
              roleId: string
              name: string
              reason?: string
              alternative?: string
              presence?: string
            }
          | { ok: false; error: string }
        >
        startSummon: (
          roleId: string,
          force?: boolean,
        ) => Promise<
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
        >
        reflectionStatus: (roleId?: string) => Promise<{
          gate: {
            allowed: boolean
            reason: string
            detail?: string
            growthStartedAt: number
            lastRunAt: number
            recentUserMessages: number
          }
          state: {
            roleId: string
            lastRunAt: number
            runs: Array<{ at: number; changed: boolean; summary: string }>
          }
        }>
        runReflection: (
          roleId?: string,
          force?: boolean,
        ) => Promise<{
          skipped: boolean
          reason?: string
          changed: boolean
          summary: string
          version?: number
        }>
        listMilestones: (roleId?: string) => Promise<{
          roleId: string
          kinds: Array<'first_role_switch' | 'first_reflection' | 'first_rapport'>
        }>
        onMilestone: (
          callback: (payload: {
            roleId: string
            kind: 'first_role_switch' | 'first_reflection' | 'first_rapport'
            toast: string
          }) => void,
        ) => () => void
        onMomentTip: (
          callback: (payload: { roleId: string; toast: string; published: number }) => void,
        ) => () => void
        onProactiveGreeting: (
          callback: (payload: ProactiveGreetingPayload) => void,
        ) => () => void
        acknowledgeProactiveGreeting: (input: ProactiveGreetingReceipt) => Promise<{ accepted: boolean }>
        proactiveEvidenceQuery: (input: ProactiveEvidenceQuery) => Promise<ProactiveEvidenceResult>
        onRoleChanged: (
          callback: (payload: {
            roleId: string
            catchupQueued: boolean
            previousRoleId: string
            reacquaint?: { title: string; body: string; toast: string }
          }) => void,
        ) => () => void
        onMomentUpdated: (
          callback: (payload: {
            momentId: string
            roleId: string
            reply?: { actorName: string; text: string }
          }) => void,
        ) => () => void
        onAssetUpdated: (
          callback: (payload: import('./shared/types').CompanionAssetUpdatedEvent) => void,
        ) => () => void
        listLifeResonances: (roleId?: string) => Promise<import('./shared/types').CompanionLifeResonance[]>
        onLifeResonanceCreated: (
          callback: (payload: {
            roleId: string
            resonance: import('./shared/types').CompanionLifeResonance
            message: string
          }) => void,
        ) => () => void
        onTimelineUpdated: (
          callback: (payload: { roleId: string; now: number }) => void,
        ) => () => void
        onResonanceCompleted: (
          callback: (payload: import('./shared/types').CompanionResonanceCompletedEvent) => void,
        ) => () => void
        onSpontaneousImpulse: (
          callback: (payload: import('./shared/types').SpontaneousImpulseEvent) => void,
        ) => () => void
        listInnerThoughts: (roleId?: string) => Promise<import('./shared/types').CompanionInnerThoughtRecord[]>
        deleteInnerThought: (id: string) => Promise<boolean>
        onInnerThoughtCreated: (
          callback: (payload: import('./shared/types').CompanionInnerThoughtRecord) => void,
        ) => () => void
        triggerNightlyReflection: (roleId?: string, force?: boolean) => Promise<import('./shared/types').CompanionInnerThoughtRecord | null>
        getNostalgicReminiscence: (roleId?: string) => Promise<import('./shared/types').CompanionNostalgiaItem | null>
        onNightlyReflectionCreated: (
          callback: (payload: import('./shared/types').CompanionInnerThoughtRecord) => void,
        ) => () => void
        listKeepsakes: (roleId?: string) => Promise<import('./shared/types').CompanionKeepsakeRecord[]>
        giftKeepsake: (roleId?: string, keepsakeKey?: string, customReason?: string) => Promise<import('./shared/types').CompanionKeepsakeRecord | null>
        onKeepsakeGifted: (
          callback: (payload: import('./shared/types').CompanionKeepsakeGiftEvent) => void,
        ) => () => void
        listAutonomousDressings: (roleId?: string, limit?: number) => Promise<import('./shared/types').CompanionAutonomousDressingRecord[]>
        listTravelProgressions: (roleId?: string, limit?: number) => Promise<import('./shared/types').CompanionTravelProgressionRecord[]>
        triggerTravelProgression: (roleId?: string, customStop?: { name: string; story: string }) => Promise<import('./shared/types').CompanionTravelProgressionRecord | null>
        onTravelProgressed: (
          callback: (payload: import('./shared/types').CompanionTravelProgressedEvent) => void,
        ) => () => void
        getActiveVulnerability: (roleId?: string) => Promise<import('./shared/types').CompanionVulnerabilityRecord | null>
        listVulnerabilities: (roleId?: string, limit?: number) => Promise<import('./shared/types').CompanionVulnerabilityRecord[]>
        comfortVulnerability: (vulnerabilityId: string, comfortText?: string) => Promise<{ ok: boolean; vulnerability?: import('./shared/types').CompanionVulnerabilityRecord; reaction?: string }>
        triggerVulnerability: (roleId?: string, forceContext?: string) => Promise<import('./shared/types').CompanionVulnerabilityRecord | null>
        onVulnerabilityCreated: (
          callback: (payload: import('./shared/types').CompanionVulnerabilityEvent) => void,
        ) => () => void
        onVulnerabilityComforted: (
          callback: (payload: import('./shared/types').CompanionVulnerabilityEvent) => void,
        ) => () => void
        listAvailableGifts: (roleId?: string) => Promise<import('./shared/types').CompanionGiftItem[]>
        listReceivedGifts: (roleId?: string, limit?: number) => Promise<import('./shared/types').CompanionGiftRecord[]>
        sendGift: (roleId: string, giftKey: string, userNote?: string) => Promise<import('./shared/types').CompanionGiftRecord>
        onGiftReceived: (
          callback: (payload: import('./shared/types').CompanionGiftEvent) => void,
        ) => () => void
      }
      mcp: {
        connect: (config: import('./shared/types').McpServerConfig) => Promise<{ success: boolean; toolCount?: number; error?: string }>
        testConnection: (requestId: string, config: import('./shared/types').McpConnectionInput) => Promise<import('./shared/types').McpConnectionTestResult>
        cancelTest: (requestId: string) => Promise<{ ok: boolean; error?: string }>
        cancelLogin: (serverId: string) => Promise<import('./shared/types').McpLoginCancelResult>
        saveTested: (requestId: string, allowedTools: string[]) => Promise<import('./shared/types').McpConnectionSaveResult>
        disconnect: (serverId: string) => Promise<{ success: boolean }>
        status: () => Promise<import('./shared/types').McpServerStatus[]>
        onStatusChanged: (callback: (snapshot: import('./shared/types').McpServerStatus[]) => void) => () => void
        listTools: (serverId?: string) => Promise<Array<{ serverId: string; serverName: string; name: string; description: string; allowed: boolean }>>
        setToolAllowed: (serverId: string, toolName: string, allowed: boolean) => Promise<{ success: boolean; allowed?: boolean; error?: string }>
        listResources: (serverId?: string) => Promise<Array<{
          serverId: string
          serverName: string
          uri: string
          name: string
          description?: string
          mimeType?: string
        }>>
        readResource: (serverId: string, uri: string) => Promise<{ success: boolean; content?: string; error?: string }>
        onElicitRequest: (callback: (data: {
          requestId: string
          serverId: string
          message: string
          schema: Record<string, unknown>
        }) => void) => () => void
        elicitResponse: (requestId: string, values: Record<string, unknown> | null) => void
      }
      skills: {
        list: () => Promise<import('./shared/types').SkillInfo[]>
        setEnabled: (name: string, enabled: boolean) => Promise<import('./shared/types').SkillEnabledResult>
        get: (name: string) => Promise<string | null>
        validate: (content: string) => Promise<SkillValidationResult>
        save: (name: string, content: string) => Promise<
          | { success: true; filePath: string; issues: SkillValidationResult['issues'] }
          | { success: false; issues: SkillValidationResult['issues'] }
        >
        delete: (name: string) => Promise<{ success: boolean }>
        reload: () => Promise<{ success: boolean; count: number }>
        versions: (name: string) => Promise<SkillVersionInfo[]>
        versionContent: (name: string, version: number) => Promise<string | null>
        rollback: (name: string, version: number) => Promise<{ success: boolean }>
        playgroundRun: (input: { content: string; userPrompt: string }) => Promise<
          | { ok: true; text: string; ms: number; model: string }
          | { ok: false; error: string }
        >
      }
      data: {
        export: () => Promise<{ success: boolean; path?: string; error?: string; stats?: DataExportStats }>
        import: () => Promise<{ success: boolean; error?: string; stats?: DataImportStats }>
        getStorageOverview: () => Promise<import('./shared/types').StorageOverview>
        clearStorageCache: (
          categories: import('./shared/types').StorageCleanupCategory[],
        ) => Promise<import('./shared/types').StorageCleanupResult>
      }
      terminal: {
        run: (input: { command: string; cwd?: string }) => Promise<
          { ok: true; runId: string } | { ok: false; error: string }
        >
        kill: (runId: string) => Promise<{ ok: boolean }>
        ready: (runId: string) => Promise<{ ok: boolean }>
        onStdout: (callback: (ev: { runId: string; chunk: string }) => void) => () => void
        onStderr: (callback: (ev: { runId: string; chunk: string }) => void) => () => void
        onExit: (callback: (ev: { runId: string; code: number }) => void) => () => void
      }
      project: {
        browse: () => Promise<{ path: string; name: string } | null>
        list: () => Promise<{ path: string; name: string }[]>
        set: (dirPath: string | null) => Promise<{ success: boolean; error?: string }>
        get: () => Promise<{ path: string; name: string } | null>
        listFiles: (dirPath: string, depth?: number) => Promise<Array<{ name: string; path: string; isDir: boolean; children?: Array<{ name: string; path: string; isDir: boolean; children?: unknown[] }> }>>
        readFile: (filePath: string) => Promise<ProjectReadFileResult>
        writeFile: (input: {
          filePath: string
          content: string
          expectedMtimeMs?: number
          force?: boolean
        }) => Promise<ProjectWriteFileResult>
        saveSpreadsheetCells: (input: {
          filePath: string
          expectedMtimeMs?: number
          force?: boolean
          edits: SpreadsheetCellEditInput[]
        }) => Promise<ProjectSaveSpreadsheetResult>
        convertOfficeToPdf: (filePath: string) => Promise<ProjectConvertOfficePdfResult>
        watchFile: (filePath: string) => Promise<{ ok: boolean }>
        unwatchFile: (filePath: string) => Promise<{ ok: boolean }>
        onFileChanged: (callback: (event: ProjectFileChangedEvent) => void) => () => void
        openExternal: (filePath: string) => Promise<{ ok: boolean; error?: string }>
      }
      debug: {
        systemPrompt: () => Promise<DebugPromptSnapshot>
        promptAssets: () => Promise<PromptAsset[]>
        modelContextAssets: () => Promise<ModelContextAsset[]>
        companionEvidenceScope: () => Promise<DebugEvidenceScope>
        companionEvidenceQuery: (query: DebugEvidenceQuery) => Promise<DebugEvidenceResult>
        tools: () => Promise<Array<{
          name: string
          description: string
          parameters: Record<string, unknown>
          metadata: {
            isReadOnly: boolean
            isDestructive: boolean
            isConcurrencySafe: boolean
            longRunning?: boolean
          }
        }>>
        systemInfo: () => Promise<{
          electron: string
          node: string
          chrome: string
          platform: string
          arch: string
          appVersion: string
          uptime: number
          memoryUsage: { rss: number; heapUsed: number; heapTotal: number }
          settings: {
            model: string
            baseUrl: string
            activeRoleId: string
            hasApiKey: boolean
            hasCustomPrompt: boolean
            sandboxMode: string
            executionMode: string
            sessionTokenBudget: number
            dailyTokenBudget: number
          }
          mcp: Array<{ id: string; name: string; status: string; toolCount: number; error?: string }>
          toolCount: number
          permissionRules: {
            total: number
            enabled: number
            items: Array<{
              id: string
              type: string
              pattern: string
              action: string
              enabled: boolean
              description?: string
            }>
            truncated: boolean
          }
          skills: {
            total: number
            items: Array<{ name: string; source: string; description: string }>
            truncated: boolean
          }
        }>
        personaEvalReports: () => Promise<DebugPersonaEvalIndex>
        personaEvalReportGet: (fileName: string) => Promise<DebugPersonaEvalReport | null>
        skillEvalReports: () => Promise<DebugSkillEvalIndex>
        skillEvalReportGet: (fileName: string) => Promise<DebugSkillEvalReport | null>
        personaEvalHumanReviewsList: (fileName: string) => Promise<PersonaEvalHumanReview[]>
        personaEvalHumanReviewSave: (input: PersonaEvalHumanReviewInput) => Promise<PersonaEvalHumanReviewSaveResult>
        personaEvalHumanReviewDelete: (input: PersonaEvalHumanReviewDeleteInput) => Promise<{ ok: boolean; error?: string }>
        evalRunPlans: () => Promise<DebugEvalRunPlan[]>
        evalRunStatus: () => Promise<DebugEvalRunStatus>
        evalRunStart: (suite: DebugEvalSuite) => Promise<
          | { ok: true; status: DebugEvalRunStatus }
          | { ok: false; error: string }
        >
        evalRunCancel: (runId: string) => Promise<{ ok: boolean; error?: string }>
        onEvalRunEvent: (callback: (event: DebugEvalRunEvent) => void) => () => void
        evalUnifiedMeta: () => Promise<UnifiedEvalWorkbenchMeta>
        evalUnifiedCasePreview: (input: { caseId: string; roleId?: string }) => Promise<UnifiedEvalCasePreview | null>
        evalUnifiedEstimate: (input: {
          suiteId?: EvalSuiteId
          caseIds?: string[]
          mode?: 'mock' | 'real'
          k?: number
          maxModelCalls?: number
        }) => Promise<EvalCostEstimate>
        evalUnifiedRun: (request: EvalRunRequest) => Promise<UnifiedEvalRunResponse>
        evalUnifiedCancel: () => Promise<{ ok: boolean; error?: string }>
        evalUnifiedJudgeSet: (judgeConnectionId: string) => Promise<{ ok: true; judgeConnectionId: string }>
        evalUnifiedCaseSave: (input: SaveCustomEvalCaseInput) => Promise<SaveCustomEvalCaseResponse>
        evalUnifiedCaseGet: (caseId: string) => Promise<import('./shared/types').GetCustomEvalCaseResponse>
        evalUnifiedCaseDelete: (caseId: string) => Promise<import('./shared/types').DeleteCustomEvalCaseResponse>
        onEvalUnifiedProgress: (callback: (event: UnifiedEvalProgressEvent) => void) => () => void
        evalUnifiedReportsList: (filter?: { suiteId?: EvalSuiteId; limit?: number }) => Promise<UnifiedEvalReportSummary[]>
        evalUnifiedReportGet: (fileName: string) => Promise<UnifiedEvalReportDetail | null>
        evalUnifiedReportsCompare: (input: { baselineFile: string; candidateFile: string }) => Promise<UnifiedEvalCompareReport>
        evalUnifiedReviewSave: (input: {
          reportFile: string
          caseId: string
          trialIndex: number
          verdict: UnifiedEvalReviewVerdict
          notes?: string
        }) => Promise<{ ok: true; review: UnifiedEvalHumanReviewEntry } | { ok: false; error: string }>
        traces: () => Promise<DebugTracesSnapshot>
        historyQuery: (input?: DiagnosticHistoryQuery) => Promise<DiagnosticHistoryResult>
        assetUsageQuery: (input?: AgentAssetUsageQuery) => Promise<AgentAssetUsageQueryResult>
        llmLogsQuery: (input?: LLMCallQuery) => Promise<LLMCallQueryResult>
        llmStats?: (input?: { since?: number }) => Promise<import('./shared/debug-traces').DebugTodayLLMStats>
        llmLogGet: (id: string) => Promise<LLMCallDetail | null>
        llmLogExport: (id: string) => Promise<{
          ok: boolean
          canceled?: boolean
          filePath?: string
          error?: string
        }>
        llmSubagents: (mainSessionId: string) => Promise<LLMSubagentSession[]>
        llmLogsClear: (sessionId?: string) => Promise<{ ok: boolean }>
        llmLogsExport: (input?: LLMCallQuery) => Promise<{
          ok: boolean
          canceled?: boolean
          filePath?: string
          count?: number
          error?: string
        }>
        onLLMCallEvent: (callback: (event: LLMCallEvent) => void) => () => void
        playgroundRun: (input: {
          systemPrompt?: string
          userPrompt: string
          history?: Array<{ role: 'user' | 'assistant'; content: string }>
        }) => Promise<
          | { ok: true; text: string; ms: number; model: string }
          | { ok: false; error: string }
        >
        toolRun: (input: {
          name: string
          args?: Record<string, unknown>
          confirmRisk?: boolean
        }) => Promise<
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
        >
        worldSnapshot: () => Promise<{
          role: { id: string; name: string; description: string; universeId: string }
          characterProfile: {
            schemaVersion: 1
            agePresentation: string
            birthday: string
            genderPresentation: string
            pronouns: string
            origin: string
            occupation: string
            background: string[]
            education: string[]
            careerHistory: string[]
            skills: string[]
            dailyRhythm: string[]
            interests: string[]
            dislikes: string[]
            habits: string[]
            flaws: string[]
            socialStyle: string[]
            valuesInPractice: string[]
            lifeAnchors: Array<{ period: string; title: string; summary: string }>
            appearance: {
              overall: string
              hair: string
              eyes: string
              build: string
              clothingStyle: string
              distinguishingFeatures: string[]
            }
            favorites: {
              foods: string[]
              drinks: string[]
              music: string[]
              books: string[]
              activities: string[]
              weather: string[]
              colors: string[]
            }
            selfAwareness: string
            expression: {
              warmth: number
              energy: number
              directness: number
              playfulness: number
              initiative: number
            }
          } | null
          worldDefaults: {
            schemaVersion: 1
            city: { id: string; name: string; fictional: boolean; description: string; climate: string }
            timezone: string
            district: string
            districtDescription: string
            home: {
              shortName: string
              residence: string
              surroundings: string
              interior: string
              layout: string
              view: string
              sensoryDetails: string[]
            }
            initialLocation: string
            mobility: { primary: string; alternatives: string[] }
            favoritePlaces: Array<{
              id: string
              name: string
              kind: string
              description: string
              travelMinutes: number
            }>
            possessions: Array<{
              id: string
              kind: string
              name: string
              description: string
              condition: string
            }>
            routines: { weekday: string[]; weekend: string[] }
            standingFacts: string[]
            initialState: {
              mood: number
              energy: number
              socialNeed: number
              currentLocation: string
              locationDetail: string
              currentActivity: string
              statusTags: string[]
            }
            rooms: Array<{ id: string; name: string; day: string; night: string }>
          } | null
          mutable: {
            body: string
            truncated: boolean
            version: number | null
            updatedAt: number | null
            source: 'override' | 'pack-default'
          }
          world: {
            schemaVersion: 1
            home: string
            timezone: string
            situation: string
            mood: number
            energy: number
            socialNeed: number
            currentLocation: string
            locationDetail: string
            currentActivity: string
            statusTags: string[]
            updatedAt: number
          } | null
          life: {
            pausedAt: number | null
            lastTickAt: number
            catchupSummary: string
            catchupTruncated: boolean
          } | null
          dayScript: {
            date: string
            id: string
            theme: string
            slots: Array<{
              hour: number
              minute: number
              type: string
              activity: string
              mood: string
              location: string
            }>
            slotsTruncated: boolean
          } | null
          events: Array<{
            id: string
            scheduledAt: number
            status: 'planned' | 'published'
            type: string
            activity: string
            mood: string
            location: string
          }>
          eventsTruncated: boolean
          executions: Array<{ id: string; eventId: string; attemptedAt: number; action: 'published' | 'skipped' | 'deferred'; reason: string; momentId: string | null }>
          moments: Array<{ id: string; publishedAt: number; text: string }>
          momentsTruncated: boolean
          relationship: Array<{ subjectId: string; phase: string; signal: number; note: string; updatedAt: number }>
          relationshipEvents: Array<{ subjectId: string; phase: string; delta: number; note: string; sourceEventId: string | null; createdAt: number }>
          emotions: Array<{ label: string; intensity: number; note: string; createdAt: number }>
          momentPolicy: { cadence: string; visibility: string; visibilityDays: string; maxPerDay: string; cooldownMinutes: string; postingQuietStart: string; postingQuietEnd: string; imagePolicy: string; interactionPolicy: string }
          profile: { identity: string; workflow: string; voice: string } | null
          memories: Array<{ id: string; category: string; scope: 'role' | 'shared'; content: string; updatedAt: number }>
          memoriesTruncated: boolean
          generatedAt: number
        }>
        modelSmoke: () => Promise<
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
        >
        modelProbeThinking: () => Promise<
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
        >
        modelTestStatus: () => Promise<{
          model: string
          baseUrl: string
          heuristic: boolean
          capability: {
            thinkingDisable: 'supported' | 'unsupported' | 'unknown'
            probedAt?: number
            note?: string
          }
        }>
      }
      chat: {
        send: (sessionId: string, userMessage: ChatMessage, context?: import('./shared/types').WorkspaceChatContext) => Promise<void>
        parseAttachment: (payload: { fileName: string; dataBase64: string }) => Promise<import('./shared/types').ChatAttachmentParseResult>
        abort: (sessionId?: string) => Promise<void>
        compact: (sessionId: string) => Promise<import('./shared/types').CompactSessionResult>
        onEvent: (callback: (event: AgentStreamEvent) => void) => () => void
        onConfirmRequest: (callback: (data: { requestId: string; name: string; args: Record<string, unknown>; sessionId: string }) => void) => () => void
        confirmResponse: (requestId: string, approved: boolean) => void
      }
      tasks: {
        list: (sessionId?: string) => Promise<import('./shared/types').BackgroundTaskInfo[]>
        sync: (sessionId?: string) => Promise<{
          active: import('./shared/types').BackgroundTaskInfo[]
          pendingNotify: import('./shared/types').BackgroundTaskInfo[]
        }>
        cancel: (taskId: string) => Promise<boolean>
        acknowledge: (taskId: string) => Promise<boolean>
        onEvent: (callback: (event: import('./shared/types').TaskLifecycleEvent) => void) => () => void
      }
      confirm: {
        markReady: () => Promise<{ ok: boolean }>
        onRequest: (callback: (request: import('./shared/types').InAppConfirmRequest) => void) => () => void
        respond: (requestId: string, confirmed: boolean) => Promise<{ ok: boolean }>
      }
    }
  }
}

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      webview: React.DetailedHTMLProps<React.WebViewHTMLAttributes<HTMLElement>, HTMLElement> & {
        partition?: string
      }
    }
  }
}
