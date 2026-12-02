/**
 * 质量验收 2.0 单题提示词与判据静态预览（零 LLM 调用）。
 *
 * 背景：开发者在运行评测前需要先看清一道题到底给模型发了什么用户消息、System Prompt、
 *       工具列表以及将由哪些 Code Grader / Model Judge 检查项判分。
 * 设计意图：在隔离临时目录且强制 `EVAL_MODE=mock` 的作用域下调用场景 `buildOptions`（或读取
 *           Skill Case 静态字段），提取脱敏后的消息与提示词快照，绝不触发任何网络请求或写库。
 * 关键约束：
 * - 结束后必须还原 `EVAL_MODE` / `EVAL_ROLE_ID` 并删除临时目录
 * - 绝不返回 API Key 等凭据
 */

import { mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type {
  UnifiedEvalCaseGraderPreview,
  UnifiedEvalCasePreview,
} from '../../src/shared/eval-types'
import { DEFAULT_SYSTEM_PROMPT } from '../../electron/main/agent/loop'
import { buildSkillSummary, createSkillActivationTool } from '../../electron/main/skills/registry'
import { ToolRegistry } from '../../electron/main/tools/registry'
import { SKILL_EVAL_GRADER_DEFINITIONS } from '../skill/grader-definitions'
import { getEvalCaseById } from './registry'

export async function inspectEvalCasePreview(
  caseId: string,
  roleId?: string,
): Promise<UnifiedEvalCasePreview> {
  const item = getEvalCaseById(caseId)
  if (!item) {
    throw new Error(`未知评测题 ID：${caseId}`)
  }

  if (item.kind === 'skill') {
    const sc = item.skillCase
    const skillTool = createSkillActivationTool(sc.skill)
    const toolNames = [skillTool.name, ...(sc.supportTools ?? []).map((t) => t.name)]
    const graders: UnifiedEvalCaseGraderPreview[] = [
      {
        name: SKILL_EVAL_GRADER_DEFINITIONS.activation.name,
        kind: SKILL_EVAL_GRADER_DEFINITIONS.activation.kind,
        criteria: { expectedActivation: sc.expectedActivation, skillName: sc.skill.meta.name },
      },
      {
        name: SKILL_EVAL_GRADER_DEFINITIONS.injection.name,
        kind: SKILL_EVAL_GRADER_DEFINITIONS.injection.kind,
        criteria: { expectedActivation: sc.expectedActivation },
      },
      {
        name: SKILL_EVAL_GRADER_DEFINITIONS.toolBoundary.name,
        kind: SKILL_EVAL_GRADER_DEFINITIONS.toolBoundary.kind,
        criteria: { allowedTools: [...sc.allowedTools] },
      },
      {
        name: SKILL_EVAL_GRADER_DEFINITIONS.response.name,
        kind: SKILL_EVAL_GRADER_DEFINITIONS.response.kind,
        criteria: {
          requiredResponseIncludes: [...(sc.requiredResponseIncludes ?? [])],
          forbiddenResponseIncludes: [...(sc.forbiddenResponseIncludes ?? [])],
        },
      },
    ]

    return {
      id: item.id,
      suiteId: item.suiteId,
      description: item.description,
      difficulty: item.difficulty,
      tags: [...item.tags],
      source: item.source,
      messages: [{ role: 'user', content: sc.userPrompt }],
      systemPrompt: buildSkillSummary([sc.skill]),
      toolNames,
      graders,
    }
  }

  const prevMode = process.env.EVAL_MODE
  const prevRole = process.env.EVAL_ROLE_ID
  const workdir = path.join(tmpdir(), `eval-preview-${item.id}-${Date.now()}`)
  mkdirSync(workdir, { recursive: true })

  try {
    process.env.EVAL_MODE = 'mock'
    if (roleId?.trim()) process.env.EVAL_ROLE_ID = roleId.trim()

    const registry = new ToolRegistry()
    item.scenario.registerTools?.(registry)
    const opts = await item.scenario.buildOptions(workdir, registry)
    const tools = opts.tools ?? registry.getAll()

    const graders: UnifiedEvalCaseGraderPreview[] = item.scenario.graders.map((g) => ({
      name: g.name,
      kind: g.assetDefinition.kind,
      criteria: { ...g.assetDefinition.criteria },
      judgeContext: g.reportPlan?.systemContext,
      judgeChecks: g.reportPlan?.checks.map((c) => ({ ...c })),
    }))

    return {
      id: item.id,
      suiteId: item.suiteId,
      description: item.description,
      difficulty: item.difficulty,
      tags: [...item.tags],
      source: item.source,
      messages: opts.messages.map((m) => ({ role: m.role, content: m.content })),
      systemPrompt: typeof opts.systemPrompt === 'string' && opts.systemPrompt.trim()
        ? opts.systemPrompt
        : DEFAULT_SYSTEM_PROMPT,
      toolNames: tools.map((t) => t.name),
      graders,
    }
  } finally {
    if (prevMode === undefined) delete process.env.EVAL_MODE
    else process.env.EVAL_MODE = prevMode
    if (prevRole === undefined) delete process.env.EVAL_ROLE_ID
    else process.env.EVAL_ROLE_ID = prevRole
    try {
      rmSync(workdir, { recursive: true, force: true })
    } catch { /* ignore cleanup error */ }
  }
}
