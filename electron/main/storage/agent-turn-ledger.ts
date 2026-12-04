import { createHash } from 'node:crypto'
import { getDatabase, withDatabaseTransaction } from './database'
import type { ToolErrorCode } from '../../../src/shared/types'

export type AgentTurnStatus = 'running' | 'completed' | 'failed' | 'aborted' | 'needs_recovery'

export type AgentTurnStepStatus =
  | 'pending_approval'
  | 'denied'
  | 'executing'
  | 'completed'
  | 'failed'
  | 'aborted'
  | 'retryable'
  | 'needs_verification'

export interface AgentTurnStepRecord {
  stepId: string
  turnId: string
  sessionId: string
  stepIndex: number
  toolCallId: string
  toolName: string
  isReadOnly: boolean
  status: AgentTurnStepStatus
  errorCode: ToolErrorCode | null
  startedAt: number
  updatedAt: number
}

export interface RecoverableTurnSummary {
  turnId: string
  sessionId: string
  completedSteps: AgentTurnStepRecord[]
  retryableSteps: AgentTurnStepRecord[]
  needsVerificationSteps: AgentTurnStepRecord[]
  abortedSteps: AgentTurnStepRecord[]
}

/**
 * 记录主对话回合的本地生命周期。
 *
 * 背景：模型请求和工具执行可能跨越窗口、网络和进程生命周期，只有会话消息无法区分
 * “尚未发出”“已发出但未收尾”和“已提交终态”。设计意图：先落一条轻量 turn 事实，
 * 再由 Loop / Runtime 更新步级与回合终态，保留可恢复诊断；不把网络或模型等待放进数据库事务。
 * 关键约束：该账本只记录生命周期元数据，不保存 Prompt 正文、凭据或工具原始输出。
 */
export async function startAgentTurn(input: {
  turnId: string
  sessionId: string
  model: string
  requestFingerprint: string
}): Promise<void> {
  const now = Date.now()
  const requestHash = createHash('sha256').update(input.requestFingerprint).digest('hex')
  await withDatabaseTransaction(async (db) => {
    db.run(`INSERT INTO agent_turns
      (turn_id, session_id, status, model, request_hash, attempt, started_at, updated_at)
      VALUES (?, ?, 'running', ?, ?, 0, ?, ?)`,
    [input.turnId, input.sessionId, input.model, requestHash, now, now])
  })
}

export async function updateAgentTurn(
  turnId: string,
  update: { status: AgentTurnStatus; terminalReason?: string; errorMessage?: string; attempt?: number },
): Promise<void> {
  await withDatabaseTransaction(async (db) => {
    db.run(`UPDATE agent_turns
      SET status = ?, updated_at = ?, terminal_reason = ?, error_message = ?,
          attempt = COALESCE(?, attempt)
      WHERE turn_id = ?`, [
      update.status,
      Date.now(),
      update.terminalReason ?? null,
      update.errorMessage?.slice(0, 500) ?? null,
      update.attempt ?? null,
      turnId,
    ])
  })
}

/**
 * 写入或更新单步工具调用的持久状态（Permission → Execution → Result）。
 * 依托原生 SQLite WAL 增量提交，单步开销亚毫秒级且崩溃后可精确分辨已完成、可安全重试与需核实副作用。
 */
export async function recordAgentTurnStep(input: {
  stepId: string
  turnId: string
  sessionId: string
  stepIndex: number
  toolCallId: string
  toolName: string
  isReadOnly: boolean
  status: AgentTurnStepStatus
  errorCode?: ToolErrorCode
}): Promise<void> {
  const now = Date.now()
  await withDatabaseTransaction(async (db) => {
    db.run(`INSERT INTO agent_turn_steps
      (step_id, turn_id, session_id, step_index, tool_call_id, tool_name, is_read_only, status, error_code, started_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(step_id) DO UPDATE SET
        status = excluded.status,
        error_code = COALESCE(excluded.error_code, agent_turn_steps.error_code),
        updated_at = excluded.updated_at`, [
      input.stepId,
      input.turnId,
      input.sessionId,
      input.stepIndex,
      input.toolCallId,
      input.toolName,
      input.isReadOnly ? 1 : 0,
      input.status,
      input.errorCode ?? null,
      now,
      now,
    ])
  })
}

export async function updateAgentTurnStep(
  stepId: string,
  update: { status: AgentTurnStepStatus; errorCode?: ToolErrorCode },
): Promise<void> {
  await withDatabaseTransaction(async (db) => {
    db.run(`UPDATE agent_turn_steps
      SET status = ?, error_code = COALESCE(?, error_code), updated_at = ?
      WHERE step_id = ?`, [
      update.status,
      update.errorCode ?? null,
      Date.now(),
      stepId,
    ])
  })
}

export async function listAgentTurnSteps(turnId: string): Promise<AgentTurnStepRecord[]> {
  const db = await getDatabase()
  const stmt = db.prepare(`SELECT step_id, turn_id, session_id, step_index, tool_call_id, tool_name,
      is_read_only, status, error_code, started_at, updated_at
    FROM agent_turn_steps WHERE turn_id = ? ORDER BY step_index ASC`)
  const out: AgentTurnStepRecord[] = []
  try {
    stmt.bind([turnId])
    while (stmt.step()) {
      const row = stmt.getAsObject()
      out.push({
        stepId: String(row.step_id),
        turnId: String(row.turn_id),
        sessionId: String(row.session_id),
        stepIndex: Number(row.step_index),
        toolCallId: String(row.tool_call_id),
        toolName: String(row.tool_name),
        isReadOnly: Number(row.is_read_only) === 1,
        status: String(row.status) as AgentTurnStepStatus,
        errorCode: row.error_code ? (String(row.error_code) as ToolErrorCode) : null,
        startedAt: Number(row.started_at),
        updatedAt: Number(row.updated_at),
      })
    }
  } finally {
    stmt.free()
  }
  return out
}

/**
 * 进程重启时统一收敛所有中断中的 Turn 与 Step：
 * - pending_approval → aborted（尚未执行，无副作用）
 * - executing + is_read_only=1 → retryable（只读中断，可安全重试）
 * - executing + is_read_only=0 → needs_verification（写入中断，外部副作用未知，禁止盲目自动重放）
 */
export async function markInterruptedAgentTurns(sessionId?: string): Promise<number> {
  return withDatabaseTransaction(async (db) => {
    const where = sessionId ? "WHERE session_id = ? AND status = 'running'" : "WHERE status = 'running'"
    const args = sessionId ? [sessionId] : []
    const count = Number(db.exec(`SELECT COUNT(*) AS count FROM agent_turns ${where}`, args)[0]?.values[0]?.[0] || 0)
    if (!count) return 0
    const now = Date.now()
    const turnScope = sessionId
      ? "turn_id IN (SELECT turn_id FROM agent_turns WHERE session_id = ? AND status = 'running')"
      : "turn_id IN (SELECT turn_id FROM agent_turns WHERE status = 'running')"
    db.run(`UPDATE agent_turn_steps SET status = 'aborted', error_code = 'cancelled', updated_at = ?
      WHERE ${turnScope} AND status = 'pending_approval'`, [now, ...args])
    db.run(`UPDATE agent_turn_steps SET status = 'retryable', error_code = 'cancelled', updated_at = ?
      WHERE ${turnScope} AND status = 'executing' AND is_read_only = 1`, [now, ...args])
    db.run(`UPDATE agent_turn_steps SET status = 'needs_verification', error_code = 'unknown_outcome', updated_at = ?
      WHERE ${turnScope} AND status = 'executing' AND is_read_only = 0`, [now, ...args])
    db.run(`UPDATE agent_turns
      SET status = 'needs_recovery', updated_at = ?, terminal_reason = ? ${where}`,
    [now, 'process_interrupted', ...args])
    return count
  })
}

export async function getRecoverableTurnSummary(sessionId: string): Promise<RecoverableTurnSummary | null> {
  const db = await getDatabase()
  const row = db.exec(
    `SELECT turn_id FROM agent_turns WHERE session_id = ? AND status = 'needs_recovery' ORDER BY updated_at DESC LIMIT 1`,
    [sessionId],
  )[0]?.values?.[0]
  if (!row?.[0]) return null
  const turnId = String(row[0])
  const steps = await listAgentTurnSteps(turnId)
  return {
    turnId,
    sessionId,
    completedSteps: steps.filter((s) => s.status === 'completed'),
    retryableSteps: steps.filter((s) => s.status === 'retryable'),
    needsVerificationSteps: steps.filter((s) => s.status === 'needs_verification'),
    abortedSteps: steps.filter((s) => s.status === 'aborted' || s.status === 'denied'),
  }
}
