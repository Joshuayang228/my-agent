import type { ReactNode } from 'react'
import { Badge } from '../foundation/Badge'
import { SurfaceCard } from '../foundation/SurfaceCard'

export type DebugSystemSnapshot = Awaited<ReturnType<Window['electronAPI']['debug']['systemInfo']>>
export interface DiagnosticSection { id: string; title: string; items: ReadonlyArray<readonly [string, ReactNode]> }

const EXECUTION_MODE_LABELS: Record<string, string> = {
  auto: '自动审批',
  'confirm-all': '全部确认',
  'plan-first': '先计划后执行',
  'full-access': '完全访问',
}

const SANDBOX_MODE_LABELS: Record<string, string> = {
  'read-only': '只读隔离',
  'workspace-write': '工作区可写',
  'full-access': '完全访问',
  workspace: '工作区沙箱',
  strict: '严格只读',
  readonly: '只读',
  off: '不限',
  none: '无隔离',
}

const PLATFORM_LABELS: Record<string, string> = {
  win32: 'Windows',
  darwin: 'macOS',
  linux: 'Linux',
}

const MCP_STATUS_LABELS: Record<string, { label: string; tone: 'success' | 'danger' | 'neutral' }> = {
  connected: { label: '已连接', tone: 'success' },
  error: { label: '连接失败', tone: 'danger' },
  disconnected: { label: '未连接', tone: 'neutral' },
}

function formatUptime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '未知'
  if (seconds < 60) return `${Math.floor(seconds)} 秒`
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = Math.floor(seconds % 60)
  return h > 0 ? `${h} 小时 ${m} 分 ${s} 秒` : `${m} 分 ${s} 秒`
}

function formatBudget(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '不限制'
  return `${value.toLocaleString()} tokens`
}

function InfoCard({
  title,
  badge,
  rows,
}: {
  title: string
  badge?: ReactNode
  rows: ReadonlyArray<readonly [string, ReactNode]>
}) {
  return (
    <SurfaceCard padding="none" className="overflow-hidden">
      <div
        className="flex items-center justify-between gap-2 border-b px-4 py-2.5"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <h3 className="m-0 text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>
          {title}
        </h3>
        {badge}
      </div>
      <dl className="m-0 divide-y divide-[var(--border-subtle)] px-4 py-1 text-[12.5px]">
        {rows.map(([label, value]) => (
          <div key={label} className="grid grid-cols-[110px_minmax(0,1fr)] items-baseline gap-3 py-2">
            <dt style={{ color: 'var(--text-muted)' }}>{label}</dt>
            <dd className="m-0 min-w-0 break-words" style={{ color: 'var(--text-primary)' }}>{value}</dd>
          </div>
        ))}
      </dl>
    </SurfaceCard>
  )
}

/**
 * 系统状态单屏仪表板。
 *
 * 背景：旧版顶部 4 张摘要卡与下方折叠区字段完全重复，且重复展开了已在「生产资产」管理的 Skills / 权限规则清单，
 *       并存在 `full-access`、`win32` 等英文漏译与多余的底部免责声明。
 * 设计意图：改为两列并排紧凑卡片（运行环境与资源 / 模型与安全执行）+ 底部实时连接与能力计数汇总，一屏看全、零重复。
 * 关键约束：严格只读展示 `debug:system-info` 快照；不展示 API Key 明文，不执行任何写入或诊断命令。
 */
export function DebugSystemContent({ info }: { info: DebugSystemSnapshot | null }) {
  if (!info) {
    return (
      <SurfaceCard padding="md">
        <p className="m-0 text-[13px]" style={{ color: 'var(--text-muted)' }} role="status">
          正在读取系统运行状态…
        </p>
      </SurfaceCard>
    )
  }

  const execLabel = EXECUTION_MODE_LABELS[info.settings.executionMode] ?? info.settings.executionMode
  const sandboxLabel = SANDBOX_MODE_LABELS[info.settings.sandboxMode] ?? info.settings.sandboxMode
  const platformLabel = `${PLATFORM_LABELS[info.platform] ?? info.platform} (${info.arch})`
  const rssMb = (info.memoryUsage.rss / 1048576).toFixed(1)
  const heapUsedMb = (info.memoryUsage.heapUsed / 1048576).toFixed(1)
  const heapTotalMb = (info.memoryUsage.heapTotal / 1048576).toFixed(1)
  const mcpFailures = info.mcp.filter(server => server.status === 'error').length

  const runtimeRows: Array<readonly [string, ReactNode]> = [
    ['应用版本', <span key="v" className="tabular-nums">{info.appVersion}</span>],
    ['运行平台', platformLabel],
    ['Electron / Node', <span key="en" className="tabular-nums">{info.electron} / {info.node}</span>],
    ['Chromium', <span key="ch" className="tabular-nums">{info.chrome}</span>],
    ['进程运行时长', formatUptime(info.uptime)],
    ['内存占用', <span key="mem" className="tabular-nums">RSS {rssMb} MB · 堆 {heapUsedMb} / {heapTotalMb} MB</span>],
  ]

  const modelRows: Array<readonly [string, ReactNode]> = [
    ['当前模型', <span key="m" className="tabular-nums">{info.settings.model || '未配置'}</span>],
    ['服务地址', <span key="u" className="break-all font-mono text-[12px]">{info.settings.baseUrl || '未配置'}</span>],
    ['API Key', info.settings.hasApiKey ? <Badge key="k" tone="success">已配置</Badge> : <Badge key="k" tone="danger">未配置</Badge>],
    ['审批方式', execLabel],
    ['有效沙箱', sandboxLabel],
    ['Token 预算', `单次会话 ${formatBudget(info.settings.sessionTokenBudget)} · 每日 ${formatBudget(info.settings.dailyTokenBudget)}`],
    ['当前主角', info.settings.activeRoleId || '未配置'],
    ['自定义提示词', info.settings.hasCustomPrompt ? '已配置' : '未配置'],
  ]

  const capabilityRows: Array<readonly [string, ReactNode]> = [
    ['已注册工具', `${info.toolCount} 个`],
    ['已加载技能', info.skills ? `${info.skills.total} 个` : '未读取'],
    ['权限规则', info.permissionRules ? `启用 ${info.permissionRules.enabled} / 共 ${info.permissionRules.total} 条` : '未读取'],
    [
      'MCP 连接',
      info.mcp.length === 0
        ? '0 个已配置服务'
        : `${info.mcp.length} 个服务${mcpFailures > 0 ? `（${mcpFailures} 个异常）` : '（全部正常）'}`,
    ],
  ]

  return (
    <section className="space-y-4" data-testid="debug-evidence-system">
      <div className="grid gap-4 lg:grid-cols-2">
        <InfoCard title="运行环境与资源" rows={runtimeRows} />
        <InfoCard title="模型与安全执行" rows={modelRows} />
      </div>

      <InfoCard
        title="实时连接与能力概览"
        badge={
          mcpFailures > 0
            ? <Badge tone="danger">{mcpFailures} 项连接异常</Badge>
            : <Badge tone="success">运行正常</Badge>
        }
        rows={[
          ...capabilityRows,
          ...info.mcp.map((server): readonly [string, ReactNode] => {
            const st = MCP_STATUS_LABELS[server.status] ?? { label: server.status, tone: 'neutral' as const }
            return [
              server.name,
              <span key={server.name} className="inline-flex flex-wrap items-center gap-2">
                <Badge tone={st.tone}>{st.label}</Badge>
                {server.status === 'connected' && (
                  <span style={{ color: 'var(--text-secondary)' }}>{server.toolCount} 个工具</span>
                )}
                {server.error && (
                  <span className="text-[12px]" style={{ color: 'var(--danger-fg, var(--text-muted))' }}>
                    {server.error}
                  </span>
                )}
              </span>,
            ]
          }),
        ]}
      />
    </section>
  )
}
