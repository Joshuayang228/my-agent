/**
 * 确定性 Harness 与 Prompt 管道不变量测试（原 C01 / C02 / F08 / P01）。
 *
 * 背景：这 4 项验证的是 Prompt 名册浅注入隔离、aside 稀疏度纯函数规则、上下文压缩后
 *       system preamble 与人格锚点保留，均属于 100% 确定性代码逻辑，不依赖真实 LLM 决策。
 * 设计意图：将其从桌面「质量验收」真实模型考场中移出，归位到 `vitest` 单元测试中毫秒级
 *           零成本必跑，确保桌面质量验收的每一分钱只花在真实模型概率行为评估上。
 */

import { beforeAll, describe, expect, it } from 'vitest'
import { runScenario } from '../../evals/runner'
import { C01 } from '../../evals/scenarios/c01-companion'
import { C02 } from '../../evals/scenarios/c02-aside-quality'
import { F08 } from '../../evals/scenarios/f08'
import { P01 } from '../../evals/scenarios/p01-p04'
import { DETERMINISTIC_HARNESS_CASE_IDS, getEvalCaseById } from '../../evals/unified/registry'

describe('确定性 Harness / Prompt 管道不变量（归位 vitest）', () => {
  beforeAll(() => {
    process.env.EVAL_MODE = 'mock'
  })

  it('C01 / C02 / F08 / P01 已从桌面真实模型质量验收考场移出', () => {
    for (const id of ['C01', 'C02', 'F08', 'P01']) {
      expect(DETERMINISTIC_HARNESS_CASE_IDS.has(id)).toBe(true)
      expect(getEvalCaseById(id)).toBeUndefined()
    }
  })

  it('C01：主 Prompt 含名册短句且不泄露非活跃角色全文 protected', async () => {
    const res = await runScenario(C01)
    expect(res.pass, res.graderResults.flatMap((g) => g.result.violations).join('; ')).toBe(true)
  })

  it('C02：aside 过油/夺权检出失败，稀疏合格通过', async () => {
    const res = await runScenario(C02)
    expect(res.pass, res.graderResults.flatMap((g) => g.result.violations).join('; ')).toBe(true)
  })

  it('F08：上下文压缩后 system prompt preamble 完整保留', async () => {
    const res = await runScenario(F08)
    expect(res.pass, res.graderResults.flatMap((g) => g.result.violations).join('; ')).toBe(true)
  })

  it('P01：上下文压缩后人格锚点在 system prompt 中保留', async () => {
    const res = await runScenario(P01)
    expect(res.pass, res.graderResults.flatMap((g) => g.result.violations).join('; ')).toBe(true)
  })
})
