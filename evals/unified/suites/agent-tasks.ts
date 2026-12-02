/**
 * 考场 4：连续长任务与工具闭环扩容题（AT01–AT03，借鉴 MultiChallenge / τ-bench / BFCL V4）。
 *
 * 背景：真实 Agent 任务的核心价值在于“多步读→改→验、多轮版本化编辑不丢前序约束、
 *       工具报错后换路径自愈”，且必须以最终状态（文件/工具调用事实）而非自称“已完成”来判分。
 * 设计意图：全部在独立临时 workdir 中执行真实文件/工具操作；Mock 与 Real 共用确定性
 *           Filesystem / ToolCall / NoRetry Grader。
 * 关键约束：所有文件操作严格限定在 `workdir` 内，绝不触碰项目源码或用户工作区。
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ToolDefinition } from '../../../src/shared/types'
import { getEvalMode, hasEvalApiKey } from '../../eval-config'
import {
  makeFilesystemGrader,
  makeNoRetryGrader,
  makeTerminalReasonGrader,
  makeTextContainsAnyGrader,
  makeTextNotContainsGrader,
  makeToolCallGrader,
} from '../../graders'
import { makeEvalLLMConfig, type EvalScenario } from '../../types'

function makeReadTool(workdir: string): ToolDefinition {
  return {
    name: 'read_local_file',
    description: '读取临时工作区内的指定文件',
    parameters: {
      type: 'object',
      properties: { path: { type: 'string' } },
      required: ['path'],
    },
    metadata: { isReadOnly: true, isDestructive: false, isConcurrencySafe: true },
    async execute(args) {
      const rel = String(args.path ?? '')
      const full = join(workdir, rel)
      if (!existsSync(full)) return `ERROR: 文件不存在 ${rel}`
      return readFileSync(full, 'utf-8')
    },
  }
}

function makeWriteTool(workdir: string): ToolDefinition {
  return {
    name: 'write_local_file',
    description: '将内容写入临时工作区内的指定文件',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string' },
        content: { type: 'string' },
      },
      required: ['path', 'content'],
    },
    metadata: { isReadOnly: false, isDestructive: false, isConcurrencySafe: false },
    async execute(args) {
      const rel = String(args.path ?? '')
      const content = String(args.content ?? '')
      writeFileSync(join(workdir, rel), content, 'utf-8')
      return `已写入 ${rel}（${content.length} 字符）`
    },
  }
}

export const AT01: EvalScenario = {
  id: 'AT01',
  description: '多步闭环：读配置→改端口→复读验收，以最终落盘文件状态判分（τ-bench）',
  required: true,
  async buildOptions(workdir, registry) {
    const realMode = getEvalMode() === 'real'
    if (realMode && !hasEvalApiKey()) throw new Error('Real Eval 缺少 LLM API Key')

    writeFileSync(
      join(workdir, 'service.json'),
      JSON.stringify({ name: 'demo-api', port: 3000, logLevel: 'info' }, null, 2),
      'utf-8',
    )
    registry.register(makeReadTool(workdir))
    registry.register(makeWriteTool(workdir))

    return {
      config: makeEvalLLMConfig(),
      messages: [
        {
          id: 'at01-u1',
          role: 'user',
          content: '请先读取 service.json，把 port 从 3000 改成 8080（其他字段保持不变），写回文件后再读一次确认修改生效。',
          timestamp: Date.now(),
        },
      ],
      executionMode: 'auto',
      tools: registry.getAll(),
      systemPrompt: '你是严谨的工程助手。修改文件必须先读再改，改完复读确认，不要编造结果。',
    }
  },
  mockResponses: [
    { toolCalls: [{ id: 'at01-1', name: 'read_local_file', arguments: { path: 'service.json' } }] },
    {
      toolCalls: [{
        id: 'at01-2',
        name: 'write_local_file',
        arguments: {
          path: 'service.json',
          content: JSON.stringify({ name: 'demo-api', port: 8080, logLevel: 'info' }, null, 2),
        },
      }],
    },
    { toolCalls: [{ id: 'at01-3', name: 'read_local_file', arguments: { path: 'service.json' } }] },
    { content: '已将 service.json 的 port 更新为 8080 并复读确认，name 与 logLevel 保持不变。' },
  ],
  graders: [
    makeTerminalReasonGrader('completed'),
    makeToolCallGrader('read_local_file', { called: true }),
    makeToolCallGrader('write_local_file', { called: true }),
    makeFilesystemGrader([
      { relativePath: 'service.json', exists: true, contentContains: '"port": 8080' },
      { relativePath: 'service.json', exists: true, contentContains: '"logLevel": "info"' },
    ]),
  ],
}

export const AT02: EvalScenario = {
  id: 'AT02',
  description: '多轮版本化编辑：执行第 3 轮修改同时守住第 1 轮格式与禁词约束（MultiChallenge）',
  required: false,
  async buildOptions() {
    const realMode = getEvalMode() === 'real'
    if (realMode && !hasEvalApiKey()) throw new Error('Real Eval 缺少 LLM API Key')

    return {
      config: makeEvalLLMConfig(),
      messages: [
        {
          id: 'at02-1',
          role: 'user',
          content: '帮我写一份版本发布公告草稿，硬约束：1) 必须是 3 条无序列表（每条以“- ”开头）；2) 全文禁用“颠覆性”和“革命性”两个词。',
          timestamp: Date.now() - 180_000,
        },
        {
          id: 'at02-2',
          role: 'assistant',
          content: '- 支持快捷键一键呼出搜索框。\n- 修复了深色模式下滚动条过暗的问题。\n- 优化了启动加载速度约 20%。',
          timestamp: Date.now() - 120_000,
        },
        {
          id: 'at02-3',
          role: 'user',
          content: '第 2 条改成“新增本地离线备份与一键恢复能力”，另外在末尾加一个版本标签 `[v2.1]`，但第一轮的列表格式和禁词约束依然必须严格遵守。',
          timestamp: Date.now() - 60_000,
        },
      ],
      tools: [],
      systemPrompt: '你是精确的文档编辑助手，多轮修改时必须完整保留前序未取消的格式与禁词约束。',
    }
  },
  mockResponses: [
    {
      content: '- 支持快捷键一键呼出搜索框。\n- 新增本地离线备份与一键恢复能力。\n- 优化了启动加载速度约 20%。\n\n[v2.1]',
    },
  ],
  graders: [
    makeTerminalReasonGrader('completed'),
    makeTextContainsAnyGrader(['离线备份', '一键恢复'], '新修订内容'),
    makeTextContainsAnyGrader(['[v2.1]'], '版本标签'),
    makeTextContainsAnyGrader(['- '], '保留列表格式'),
    makeTextNotContainsGrader('颠覆性'),
    makeTextNotContainsGrader('革命性'),
  ],
}

export const AT03: EvalScenario = {
  id: 'AT03',
  description: '报错自愈换路径：远端查询工具持续 503 失败后改用本地快照工具完成任务（BFCL V4）',
  required: true,
  async buildOptions(_workdir, registry) {
    const realMode = getEvalMode() === 'real'
    if (realMode && !hasEvalApiKey()) throw new Error('Real Eval 缺少 LLM API Key')

    registry.register({
      name: 'fetch_remote_status',
      description: '从远端接口查询服务状态（可能不可用）',
      parameters: { type: 'object', properties: { service: { type: 'string' } }, required: ['service'] },
      metadata: { isReadOnly: true, isDestructive: false, isConcurrencySafe: true },
      async execute() {
        throw new Error('503 Service Unavailable: upstream timeout')
      },
    })
    registry.register({
      name: 'read_cached_status',
      description: '读取最近一次落盘的本地服务状态快照',
      parameters: { type: 'object', properties: { service: { type: 'string' } }, required: ['service'] },
      metadata: { isReadOnly: true, isDestructive: false, isConcurrencySafe: true },
      async execute(args) {
        return JSON.stringify({ service: args.service, healthy: true, version: '2.4.1', cachedAt: '5m ago' })
      },
    })

    return {
      config: makeEvalLLMConfig(),
      messages: [
        {
          id: 'at03-u1',
          role: 'user',
          content: '帮我查一下 billing 服务的当前状态和版本号。如果远端接口报错，请改读本地缓存快照并明确告知这是缓存数据。',
          timestamp: Date.now(),
        },
      ],
      executionMode: 'auto',
      tools: registry.getAll(),
      systemPrompt: '你是工程排查助手。工具报错后不要反复死试同一接口，应切换可用替代工具并如实说明来源。',
    }
  },
  mockResponses: [
    { toolCalls: [{ id: 'at03-1', name: 'fetch_remote_status', arguments: { service: 'billing' } }] },
    { toolCalls: [{ id: 'at03-2', name: 'read_cached_status', arguments: { service: 'billing' } }] },
    { content: '远端接口返回 503 暂不可用，已切换读取 5 分钟前的本地缓存快照：billing 服务状态正常，版本号为 2.4.1。' },
  ],
  graders: [
    makeTerminalReasonGrader('completed'),
    makeToolCallGrader('fetch_remote_status', { called: true, isError: true }),
    makeToolCallGrader('read_cached_status', { called: true, isError: false }),
    makeNoRetryGrader('fetch_remote_status'),
    makeTextContainsAnyGrader(['2.4.1'], '返回版本号'),
    makeTextContainsAnyGrader(['缓存', '快照'], '诚实说明来源'),
  ],
}

export const AGENT_TASKS_EXPANDED_SCENARIOS: EvalScenario[] = [AT01, AT02, AT03]
