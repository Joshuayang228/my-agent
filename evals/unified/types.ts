/**
 * 统一评测引擎内部类型定义。
 *
 * 背景：现有评测资产分为普通 `EvalScenario`（F/P/B/C 类）与 `SkillEvalCase`（S 类）两套形态，
 *       统一引擎需要在不破坏存量定义的前提下，以同一抽象描述五大考场的全部题目。
 * 设计意图：用判别联合 `kind: 'scenario' | 'skill'` 封装现有两类题型，并附加考场、难度、标签
 *           与调用预算估算元信息，供注册表、成本估算、引擎与 A2A 接口共用。
 * 关键约束：本文件只放纯类型，不引入运行时副作用或 Electron 专属模块。
 */

import type { EvalDifficulty, EvalSuiteId } from '../../src/shared/eval-types'
import type { EvalScenario } from '../types'
import type { SkillEvalCase } from '../skill/types'

export interface EvalSuiteDefinition {
  id: EvalSuiteId
  name: string
  description: string
  defaultModelRole: string
}

export interface UnifiedEvalCaseBase {
  id: string
  suiteId: EvalSuiteId
  description: string
  difficulty: EvalDifficulty
  tags: string[]
  required: boolean
  source: string
  /** 单次 Trial 预估调用被测 Agent 模型的次数（用于成本预算与上限校验） */
  estimatedAgentCallsPerTrial: number
  /** 是否包含需要调用 LLM Judge 的评分器 */
  usesModelJudge: boolean
  graderNames: string[]
}

export interface UnifiedScenarioEvalCase extends UnifiedEvalCaseBase {
  kind: 'scenario'
  supportsMock: boolean
  scenario: EvalScenario
}

export interface UnifiedSkillEvalCase extends UnifiedEvalCaseBase {
  kind: 'skill'
  supportsMock: true
  skillCase: SkillEvalCase
}

export type UnifiedEvalCaseDefinition = UnifiedScenarioEvalCase | UnifiedSkillEvalCase
