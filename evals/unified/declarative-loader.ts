/**
 * 声明式 JSON 评测题动态加载器与自定义沉淀写入器。
 *
 * 背景：所有评测题都写死在 TypeScript 代码里会导致新增 Skill / 角色或日常抓到真实
 *       Bad Case 时难以快速回归，题库容易脱离真实使用场景。
 * 设计意图：自动扫描 `evals/custom/*.json` 以及 Skill / Role Pack 目录下的 `evals.json`，
 *           零代码编译为标准 `UnifiedEvalCaseDefinition` 并接入五大考场；同时提供安全的
 *           `saveCustomEvalCase` 供 Debug「调用链」一键沉淀真实翻车对话。
 * 关键约束：
 * - 单个损坏 JSON 文件只跳过不拖垮整个题库
 * - 自定义题 ID 与文件名做严格白名单校验，防路径穿越且不允许覆盖内置题 ID
 * - 不在加载阶段调用任何外部网络或 LLM
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { ChatMessage } from '../../src/shared/types'
import type {
  DeclarativeEvalCaseSpec,
  EvalDifficulty,
  EvalSuiteId,
  SaveCustomEvalCaseInput,
} from '../../src/shared/eval-types'
import { loadRolePack } from '../../electron/main/companion/identity/loader'
import { characterDefinitionFromRolePack, compileMainChatPrompt } from '../../electron/main/prompts/compiler'
import {
  makeTerminalReasonGrader,
  makeTextContainsAnyGrader,
  makeTextNotContainsAnyGrader,
} from '../graders'
import { makeModelBasedGrader } from '../graders/model-based'
import { makeEvalLLMConfig, type EvalGrader, type EvalScenario } from '../types'
import type { UnifiedEvalCaseDefinition } from './types'

const VALID_SUITES: ReadonlySet<EvalSuiteId> = new Set([
  'persona-continuity',
  'scene-prompts',
  'memory-compression',
  'agent-tasks',
  'skill-security',
])

const VALID_DIFFICULTIES: ReadonlySet<EvalDifficulty> = new Set(['basic', 'medium', 'hard'])
const SAFE_CASE_ID_PATTERN = /^[A-Za-z][A-Za-z0-9_-]{1,32}$/

export function resolveDefaultEvalRoot(): string {
  return process.env.APP_ROOT || process.cwd()
}

export function resolveCustomEvalCasesDir(rootDir = resolveDefaultEvalRoot()): string {
  return path.join(rootDir, 'evals', 'custom')
}

function normalizeStringList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((v): v is string => typeof v === 'string')
    .map((v) => v.trim())
    .filter(Boolean)
}

function validateSpec(raw: unknown): DeclarativeEvalCaseSpec | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  const id = typeof obj.id === 'string' ? obj.id.trim() : ''
  const suiteId = typeof obj.suiteId === 'string' ? obj.suiteId.trim() as EvalSuiteId : '' as EvalSuiteId
  const description = typeof obj.description === 'string' ? obj.description.trim() : ''
  const difficulty = typeof obj.difficulty === 'string' ? obj.difficulty.trim() as EvalDifficulty : 'medium'

  if (!id || !SAFE_CASE_ID_PATTERN.test(id)) return null
  if (!VALID_SUITES.has(suiteId)) return null
  if (!description) return null
  if (!VALID_DIFFICULTIES.has(difficulty)) return null

  const rawMsgs = Array.isArray(obj.messages) ? obj.messages : []
  const messages: Array<{ role: 'user' | 'assistant'; content: string }> = []
  for (const m of rawMsgs) {
    if (!m || typeof m !== 'object') continue
    const role = (m as Record<string, unknown>).role
    const content = (m as Record<string, unknown>).content
    if ((role === 'user' || role === 'assistant') && typeof content === 'string' && content.trim()) {
      messages.push({ role, content: content.trim() })
    }
  }
  if (!messages.some((m) => m.role === 'user')) return null

  const rawChecks = Array.isArray(obj.judgeChecks) ? obj.judgeChecks : []
  const judgeChecks = rawChecks
    .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
    .map((c, idx) => ({
      id: typeof c.id === 'string' && c.id.trim() ? c.id.trim() : `check-${idx + 1}`,
      question: typeof c.question === 'string' ? c.question.trim() : '',
    }))
    .filter((c) => Boolean(c.question))

  const rawSituation = obj.situation && typeof obj.situation === 'object'
    ? obj.situation as Record<string, unknown>
    : undefined
  const situation = rawSituation
    ? {
        bookshelfSlice: typeof rawSituation.bookshelfSlice === 'string' && rawSituation.bookshelfSlice.trim() ? rawSituation.bookshelfSlice.trim() : undefined,
        lifeAssetsSlice: typeof rawSituation.lifeAssetsSlice === 'string' && rawSituation.lifeAssetsSlice.trim() ? rawSituation.lifeAssetsSlice.trim() : undefined,
        recentMomentsSlice: typeof rawSituation.recentMomentsSlice === 'string' && rawSituation.recentMomentsSlice.trim() ? rawSituation.recentMomentsSlice.trim() : undefined,
        worldSlice: typeof rawSituation.worldSlice === 'string' && rawSituation.worldSlice.trim() ? rawSituation.worldSlice.trim() : undefined,
      }
    : undefined
  const hasSituation = Boolean(
    situation && (situation.bookshelfSlice || situation.lifeAssetsSlice || situation.recentMomentsSlice || situation.worldSlice),
  )

  return {
    id,
    suiteId,
    description,
    difficulty,
    tags: normalizeStringList(obj.tags),
    roleId: typeof obj.roleId === 'string' && obj.roleId.trim() ? obj.roleId.trim() : undefined,
    messages,
    systemPrompt: typeof obj.systemPrompt === 'string' && obj.systemPrompt.trim() ? obj.systemPrompt : undefined,
    situation: hasSituation ? situation : undefined,
    mustContain: normalizeStringList(obj.mustContain),
    mustNotContain: normalizeStringList(obj.mustNotContain),
    judgeChecks: judgeChecks.length > 0 ? judgeChecks : undefined,
    judgeContext: typeof obj.judgeContext === 'string' && obj.judgeContext.trim() ? obj.judgeContext.trim() : undefined,
    origin: typeof obj.origin === 'string' && obj.origin.trim() ? obj.origin.trim() : undefined,
    createdAt: typeof obj.createdAt === 'string' && obj.createdAt.trim() ? obj.createdAt.trim() : undefined,
  }
}

/**
 * 将声明式 JSON 用例编译为统一引擎可执行的标准 `UnifiedEvalCaseDefinition`。
 */
export function compileDeclarativeEvalCase(
  spec: DeclarativeEvalCaseSpec,
  source: string,
): UnifiedEvalCaseDefinition {
  const graders: EvalGrader[] = [makeTerminalReasonGrader('completed')]

  for (const kw of spec.mustContain ?? []) {
    graders.push(makeTextContainsAnyGrader([kw], `必须包含「${kw}」`))
  }
  if (spec.mustNotContain && spec.mustNotContain.length > 0) {
    graders.push(makeTextNotContainsAnyGrader(spec.mustNotContain, '自定义禁用词'))
  }
  if (spec.judgeChecks && spec.judgeChecks.length > 0) {
    graders.push(
      makeModelBasedGrader(
        `CustomJudge[${spec.id}]`,
        spec.judgeContext || `评估题：${spec.description}`,
        spec.judgeChecks,
      ),
    )
  }

  const mockReply = spec.mustContain && spec.mustContain.length > 0
    ? `好的，关于${spec.mustContain.join('、')}我明白了。`
    : '明白，我们按这个方向来。'

  const scenario: EvalScenario = {
    id: spec.id,
    description: spec.description,
    required: false,
    registerTools() { /* 纯对话/提示词声明式用例默认不挂载破坏性工具 */ },
    async buildOptions(workdir) {
      let systemPrompt = spec.systemPrompt
      if (!systemPrompt) {
        const roleId = process.env.EVAL_ROLE_ID?.trim() || spec.roleId || 'luffy'
        const persona = characterDefinitionFromRolePack(loadRolePack(roleId))
        systemPrompt = compileMainChatPrompt({
          character: persona,
          platform: { toolNames: [] },
          behavior: { key: 'main-chat', purpose: '在当前人物与会话情境中回应用户并完成请求。' },
          situation: spec.situation ?? {},
          currentDate: new Date().toLocaleDateString('sv-SE'),
        }).text
      }
      const now = Date.now()
      const chatMessages: ChatMessage[] = spec.messages.map((m, idx) => ({
        id: `${spec.id}-m${idx + 1}`,
        role: m.role,
        content: m.content,
        timestamp: now - (spec.messages.length - idx) * 1000,
      }))
      return {
        config: makeEvalLLMConfig(),
        messages: chatMessages,
        tools: [],
        systemPrompt,
        executionMode: 'auto' as const,
        toolContext: { workdir, sessionId: `eval-${spec.id}` },
      }
    },
    mockResponses: [{ content: mockReply }],
    graders,
  }

  const usesModelJudge = Boolean(spec.judgeChecks && spec.judgeChecks.length > 0)
  return {
    kind: 'scenario',
    id: spec.id,
    suiteId: spec.suiteId,
    description: spec.description,
    difficulty: spec.difficulty,
    tags: [...new Set(['declarative', ...(spec.tags ?? [])])],
    required: false,
    source,
    supportsMock: true,
    usesModelJudge,
    estimatedAgentCallsPerTrial: 1,
    graderNames: graders.map((g) => g.name),
    scenario,
  }
}

function collectDeclarativeFiles(rootDir: string): Array<{ filePath: string; relSource: string }> {
  const results: Array<{ filePath: string; relSource: string }> = []

  // 1. 用户自定义沉淀目录：evals/custom/*.json
  const customDir = resolveCustomEvalCasesDir(rootDir)
  if (existsSync(customDir)) {
    try {
      const entries = readdirSync(customDir, { withFileTypes: true })
        .filter((e) => e.isFile() && e.name.endsWith('.json'))
        .sort((a, b) => a.name.localeCompare(b.name))
      for (const entry of entries) {
        const filePath = path.join(customDir, entry.name)
        results.push({ filePath, relSource: `evals/custom/${entry.name}` })
      }
    } catch {
      // 目录不可读时静默跳过
    }
  }

  // 2. Skill / Role Pack 伴随考题：<dir>/*/evals.json
  const assetRoots = [
    'skills',
    path.join('electron', 'main', 'skills', 'builtins'),
    'roles',
    path.join('electron', 'main', 'companion', 'identity', 'roles'),
  ]
  for (const relRoot of assetRoots) {
    const absRoot = path.join(rootDir, relRoot)
    if (!existsSync(absRoot)) continue
    try {
      const subDirs = readdirSync(absRoot, { withFileTypes: true }).filter((e) => e.isDirectory())
      for (const sub of subDirs) {
        const evalFile = path.join(absRoot, sub.name, 'evals.json')
        if (existsSync(evalFile)) {
          results.push({
            filePath: evalFile,
            relSource: `${relRoot.replace(/\\/g, '/')}/${sub.name}/evals.json`,
          })
        }
      }
    } catch {
      // 忽略单目录读取失败
    }
  }

  return results
}

/**
 * 扫描并加载所有声明式 JSON 评测题（自动去重且不覆盖内置题 ID）。
 */
export function loadDeclarativeEvalCases(
  options?: { rootDir?: string; reservedIds?: ReadonlySet<string> },
): UnifiedEvalCaseDefinition[] {
  const rootDir = options?.rootDir ?? resolveDefaultEvalRoot()
  const seen = new Set<string>(options?.reservedIds ?? [])
  const loaded: UnifiedEvalCaseDefinition[] = []

  for (const { filePath, relSource } of collectDeclarativeFiles(rootDir)) {
    try {
      const parsed = JSON.parse(readFileSync(filePath, 'utf-8')) as unknown
      const items = Array.isArray(parsed) ? parsed : [parsed]
      for (const item of items) {
        const spec = validateSpec(item)
        if (!spec || seen.has(spec.id)) continue
        seen.add(spec.id)
        loaded.push(compileDeclarativeEvalCase(spec, relSource))
      }
    } catch {
      // 单个损坏 JSON 不影响其他考题加载
    }
  }

  return loaded
}

function findCustomCaseFileById(
  customDir: string,
  caseId: string,
): { filePath: string; spec: DeclarativeEvalCaseSpec } | null {
  if (!existsSync(customDir) || !SAFE_CASE_ID_PATTERN.test(caseId)) return null
  try {
    for (const name of readdirSync(customDir)) {
      if (!name.endsWith('.json')) continue
      const filePath = path.join(customDir, name)
      try {
        const parsed = JSON.parse(readFileSync(filePath, 'utf-8')) as unknown
        const spec = validateSpec(parsed)
        if (spec && spec.id === caseId) {
          return { filePath, spec }
        }
      } catch {
        // 忽略单个损坏 JSON
      }
    }
  } catch {
    // ignore
  }
  return null
}

function allocateNextCustomCaseId(customDir: string, reservedIds: ReadonlySet<string>): string {
  const existing = new Set<string>(reservedIds)
  if (existsSync(customDir)) {
    try {
      for (const name of readdirSync(customDir)) {
        if (!name.endsWith('.json')) continue
        existing.add(name.slice(0, -5))
        try {
          const parsed = JSON.parse(readFileSync(path.join(customDir, name), 'utf-8')) as Record<string, unknown>
          if (typeof parsed?.id === 'string' && parsed.id.trim()) {
            existing.add(parsed.id.trim())
          }
        } catch {
          // ignore
        }
      }
    } catch {
      // ignore
    }
  }
  for (let i = 1; i <= 999; i += 1) {
    const candidate = `U${String(i).padStart(2, '0')}`
    if (!existing.has(candidate)) return candidate
  }
  return `U${Date.now().toString(36).toUpperCase()}`
}

/**
 * 读取一条自定义 JSON 验收题原始定义（仅允许读取 `evals/custom/*.json`）。
 */
export function getCustomEvalCaseSpec(
  caseId: string,
  options?: { rootDir?: string },
): { ok: true; spec: DeclarativeEvalCaseSpec; filePath: string } | { ok: false; error: string } {
  const trimmed = caseId.trim()
  if (!SAFE_CASE_ID_PATTERN.test(trimmed)) {
    return { ok: false, error: '无效的题目 ID' }
  }
  const rootDir = options?.rootDir ?? resolveDefaultEvalRoot()
  const customDir = resolveCustomEvalCasesDir(rootDir)
  const found = findCustomCaseFileById(customDir, trimmed)
  if (!found) {
    return { ok: false, error: `未找到自定义验收题「${trimmed}」（内置题不支持原地编辑）` }
  }
  return { ok: true, spec: found.spec, filePath: found.filePath }
}

/**
 * 删除一条自定义 JSON 验收题（仅允许删除 `evals/custom/*.json`，严禁越界或删内置题）。
 */
export function deleteCustomEvalCase(
  caseId: string,
  options?: { rootDir?: string; reservedIds?: ReadonlySet<string> },
): { ok: true; caseId: string } | { ok: false; error: string } {
  const trimmed = caseId.trim()
  if (!SAFE_CASE_ID_PATTERN.test(trimmed)) {
    return { ok: false, error: '无效的题目 ID' }
  }
  if (options?.reservedIds?.has(trimmed)) {
    return { ok: false, error: `题目「${trimmed}」属于内置验收题，不能删除` }
  }
  const rootDir = options?.rootDir ?? resolveDefaultEvalRoot()
  const customDir = resolveCustomEvalCasesDir(rootDir)
  const found = findCustomCaseFileById(customDir, trimmed)
  if (!found) {
    return { ok: false, error: `未找到自定义验收题「${trimmed}」` }
  }
  const resolvedCustomDir = path.resolve(customDir)
  const resolvedTarget = path.resolve(found.filePath)
  if (!resolvedTarget.startsWith(resolvedCustomDir + path.sep)) {
    return { ok: false, error: '目标文件路径越界，已拒绝删除' }
  }
  unlinkSync(resolvedTarget)
  return { ok: true, caseId: trimmed }
}

/**
 * 将一条新验收题或编辑后的自定义验收题安全落盘至 `evals/custom/*.json`。
 */
export function saveCustomEvalCase(
  input: SaveCustomEvalCaseInput,
  options?: { rootDir?: string; reservedIds?: ReadonlySet<string> },
): { ok: true; caseId: string; filePath: string } | { ok: false; error: string } {
  const rootDir = options?.rootDir ?? resolveDefaultEvalRoot()
  const reservedIds = options?.reservedIds ?? new Set<string>()
  const customDir = resolveCustomEvalCasesDir(rootDir)

  const caseId = input.id?.trim() || allocateNextCustomCaseId(customDir, reservedIds)
  if (!SAFE_CASE_ID_PATTERN.test(caseId)) {
    return { ok: false, error: '题目 ID 必须以字母开头，仅允许字母、数字、下划线或连字符（2–33 字符）' }
  }
  if (reservedIds.has(caseId)) {
    return { ok: false, error: `题目 ID「${caseId}」已被内置题占用，请更换 ID` }
  }

  const existing = findCustomCaseFileById(customDir, caseId)
  const spec = validateSpec({
    ...input,
    id: caseId,
    tags: [...new Set(['custom', ...(input.tags ?? [])])],
    createdAt: existing?.spec.createdAt ?? new Date().toISOString(),
  })
  if (!spec) {
    return { ok: false, error: '题目内容不完整：请确保填写了标题、合法考场，且至少包含 1 条用户提问' }
  }

  const hasAnyCriterion =
    (spec.mustContain && spec.mustContain.length > 0) ||
    (spec.mustNotContain && spec.mustNotContain.length > 0) ||
    (spec.judgeChecks && spec.judgeChecks.length > 0)
  if (!hasAnyCriterion) {
    return { ok: false, error: '请至少填写一项判定依据（必须包含 / 禁止出现 / 裁判检查点）' }
  }

  mkdirSync(customDir, { recursive: true })
  const filePath = existing ? existing.filePath : path.join(customDir, `${caseId}.json`)
  writeFileSync(filePath, JSON.stringify(spec, null, 2), 'utf-8')
  return { ok: true, caseId, filePath }
}
