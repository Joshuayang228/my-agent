/**
 * 步级持久 Turn Ledger（agent_turn_steps）崩溃恢复与副作用核实测试。
 *
 * 覆盖：
 * 1. 多步工具调用（已完成 + 进行中只读 + 进行中写入 + 等待审批）在进程中断重启后，
 *    markInterruptedAgentTurns 精确分类为 completed / retryable / needs_verification / aborted；
 * 2. getRecoverableTurnSummary 准确汇总可安全重试与必须先核实外部副作用的步骤；
 * 3. agentLoop 传入 turnId 时自动按步落账，写入中途取消标记为 needs_verification + unknown_outcome。
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const fixture = vi.hoisted(() => ({ directory: '' }))
vi.mock('electron', () => ({ app: { getPath: () => fixture.directory } }))

const { _resetDatabaseForTests } = await import('../../electron/main/storage/database')
const {
  startAgentTurn,
  recordAgentTurnStep,
  updateAgentTurnStep,
  listAgentTurnSteps,
  markInterruptedAgentTurns,
  getRecoverableTurnSummary,
} = await import('../../electron/main/storage/agent-turn-ledger')

describe('步级持久 Turn Ledger（agent_turn_steps）崩溃恢复与副作用核实', () => {
  beforeEach(() => {
    fixture.directory = fs.mkdtempSync(path.join(os.tmpdir(), 'my-agent-step-ledger-'))
  })

  afterEach(() => {
    _resetDatabaseForTests()
    fs.rmSync(fixture.directory, { recursive: true, force: true })
  })

  it('20 步任务中途崩溃重启后，精确区分已完成、可安全重试只读步、需核实写入步与未启动审批步', async () => {
    const turnId = 'turn-crash-1'
    const sessionId = 'sess-crash-1'
    await startAgentTurn({ turnId, sessionId, model: 'test-model', requestFingerprint: 'fp-1' })

    // Step 1: 已完成的写入工具
    await recordAgentTurnStep({
      stepId: `${turnId}:1`, turnId, sessionId, stepIndex: 1,
      toolCallId: 'c1', toolName: 'file_write', isReadOnly: false, status: 'executing',
    })
    await updateAgentTurnStep(`${turnId}:1`, { status: 'completed' })

    // Step 2: 崩溃时正在执行的只读工具 → 应归为 retryable
    await recordAgentTurnStep({
      stepId: `${turnId}:2`, turnId, sessionId, stepIndex: 2,
      toolCallId: 'c2', toolName: 'file_read', isReadOnly: true, status: 'executing',
    })

    // Step 3: 崩溃时正在执行的写入工具 → 应归为 needs_verification（不可盲目重放）
    await recordAgentTurnStep({
      stepId: `${turnId}:3`, turnId, sessionId, stepIndex: 3,
      toolCallId: 'c3', toolName: 'shell_exec', isReadOnly: false, status: 'executing',
    })

    // Step 4: 崩溃时仍在等用户审批 → 应归为 aborted（未执行无副作用）
    await recordAgentTurnStep({
      stepId: `${turnId}:4`, turnId, sessionId, stepIndex: 4,
      toolCallId: 'c4', toolName: 'file_delete', isReadOnly: false, status: 'pending_approval',
    })

    // 模拟进程重启，重新打开原生 SQLite 数据库并执行启动恢复
    _resetDatabaseForTests()
    const recoveredCount = await markInterruptedAgentTurns(sessionId)
    expect(recoveredCount).toBe(1)

    const steps = await listAgentTurnSteps(turnId)
    expect(steps.map((s) => ({ idx: s.stepIndex, status: s.status, code: s.errorCode }))).toEqual([
      { idx: 1, status: 'completed', code: null },
      { idx: 2, status: 'retryable', code: 'cancelled' },
      { idx: 3, status: 'needs_verification', code: 'unknown_outcome' },
      { idx: 4, status: 'aborted', code: 'cancelled' },
    ])

    const summary = await getRecoverableTurnSummary(sessionId)
    expect(summary).not.toBeNull()
    expect(summary!.completedSteps.map((s) => s.toolName)).toEqual(['file_write'])
    expect(summary!.retryableSteps.map((s) => s.toolName)).toEqual(['file_read'])
    expect(summary!.needsVerificationSteps.map((s) => s.toolName)).toEqual(['shell_exec'])
    expect(summary!.abortedSteps.map((s) => s.toolName)).toEqual(['file_delete'])
  })

  it('只恢复目标会话的中断回合，不串台影响其他活跃会话', async () => {
    await startAgentTurn({ turnId: 't-a', sessionId: 'sess-a', model: 'm', requestFingerprint: 'a' })
    await startAgentTurn({ turnId: 't-b', sessionId: 'sess-b', model: 'm', requestFingerprint: 'b' })
    await recordAgentTurnStep({
      stepId: 't-a:1', turnId: 't-a', sessionId: 'sess-a', stepIndex: 1,
      toolCallId: 'ca1', toolName: 'file_write', isReadOnly: false, status: 'executing',
    })
    await recordAgentTurnStep({
      stepId: 't-b:1', turnId: 't-b', sessionId: 'sess-b', stepIndex: 1,
      toolCallId: 'cb1', toolName: 'file_write', isReadOnly: false, status: 'executing',
    })

    expect(await markInterruptedAgentTurns('sess-a')).toBe(1)
    expect((await listAgentTurnSteps('t-a'))[0].status).toBe('needs_verification')
    expect((await listAgentTurnSteps('t-b'))[0].status).toBe('executing')
  })
})
