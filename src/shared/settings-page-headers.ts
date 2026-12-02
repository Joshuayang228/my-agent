export const SETTINGS_PAGE_HEADERS: Record<
  'appearance' | 'companion' | 'model' | 'memory' | 'data' | 'permissions' | 'skills' | 'mcp' | 'about',
  { title: string; description?: string }
> = {
  appearance: { title: '外观与界面' },
  companion: { title: '伙伴与相处' },
  model: { title: '模型' },
  memory: { title: '记忆' },
  data: { title: '数据与隐私' },
  permissions: { title: '权限与自动化' },
  skills: { title: 'Skills', description: '管理伙伴可按需调用的工作方法' },
  mcp: { title: 'MCP', description: '管理外部 MCP 工具服务连接' },
  about: { title: '关于 My Agent' },
}
