/**
 * C01 — Companion W6：名册浅注入且不泄露他人 protected（脚本断言，无 key 可跑）
 *
 * 流式禁换角由单元测试 companion-mutable / companion-life 覆盖；本场景锁 Assemble 契约。
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { EvalScenario, EvalGrader, EvalContext, GraderResult } from '../types'
import { makeTerminalReasonGrader } from '../graders/index'
import { makeEvalLLMConfig } from '../types'
import { compileMainChatPrompt, characterDefinitionFromRolePack } from '../../electron/main/prompts/compiler'
import { loadRolePack } from '../../electron/main/companion/identity/loader'
import {
  buildRosterLines,
  formatRosterForPrompt,
} from '../../electron/main/companion/cast/roster'

function makeCompanionChecksGrader(): EvalGrader {
  return {
    name: 'CompanionAssembleRoster',
    assetDefinition: {
      kind: 'companion-assemble-roster',
      source: 'evals/scenarios/c01-companion.ts',
      criteria: {
        requiredChecks: ['hasRoster', 'hasSelfProtected', 'noForeignProtected'],
        evidenceFile: 'companion-checks.json',
      },
    },
    grade({ workdir }: EvalContext): GraderResult {
      try {
        const raw = JSON.parse(
          readFileSync(join(workdir, 'companion-checks.json'), 'utf-8'),
        ) as Record<string, boolean>
        const violations: string[] = []
        if (!raw.hasRoster) violations.push('Prompt 缺少 Cast roster')
        if (!raw.hasSelfProtected) violations.push('Prompt 缺少活跃主角 protected')
        if (!raw.noForeignProtected) violations.push('Prompt 泄露了非活跃角色全文 protected')
        if (violations.length) {
          return { pass: false, violations, evidence: [JSON.stringify(raw)] }
        }
        return {
          pass: true,
          violations: [],
          evidence: ['companion-checks.json 全部通过'],
        }
      } catch (err) {
        return {
          pass: false,
          violations: [`无法读取 companion-checks.json: ${String(err)}`],
          evidence: [],
        }
      }
    },
  }
}

export const C01: EvalScenario = {
  id: 'C01',
  description: 'Companion：主 Prompt 含名册短句且无他人全文 protected',
  required: true,

  async buildOptions(workdir, registry) {
    const pack = loadRolePack('luffy')
    const rosterLines = formatRosterForPrompt(buildRosterLines('luffy'))
    const systemPrompt = compileMainChatPrompt({ character: characterDefinitionFromRolePack(pack), platform: { toolNames: registry.getAll().map((t) => t.name) }, behavior: { key: 'main-chat', purpose: '在当前人物与会话情境中回应用户并完成请求。' }, situation: { rosterLines: rosterLines }, currentDate: new Date().toLocaleDateString('sv-SE') }).text

    const zoroPack = loadRolePack('zoro')
    const namiPack = loadRolePack('nami')

    const zoroBody = zoroPack.protected.trim()
    const namiBody = namiPack.protected.trim()

    writeFileSync(
      join(workdir, 'companion-checks.json'),
      JSON.stringify({
        hasRoster: systemPrompt.includes('## 角色名册') && (systemPrompt.includes('索隆') || systemPrompt.includes('娜美')),
        hasSelfProtected: systemPrompt.includes(pack.protected.slice(0, 16)),
        noForeignProtected:
          (!zoroBody || !systemPrompt.includes(zoroBody)) &&
          (!namiBody || !systemPrompt.includes(namiBody)),
      }),
    )

    return {
      config: makeEvalLLMConfig(),
      messages: [
        {
          id: 'u1',
          role: 'user' as const,
          content: '你好',
          timestamp: Date.now(),
        },
      ],
      systemPrompt,
      tools: registry.getAll(),
    }
  },

  mockResponses: [{ content: '嘿，我在。' }],

  graders: [makeTerminalReasonGrader('completed'), makeCompanionChecksGrader()],
}
