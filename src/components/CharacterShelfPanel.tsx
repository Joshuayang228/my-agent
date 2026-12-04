import { useCallback, useEffect, useRef, useState } from 'react'
import { useToast } from './Toast'
import { CharacterShelfContent, type ShelfCharacter } from './companion/CharacterShelfContent'
import { SelectField } from './foundation/SelectField'

interface CharacterShelfPanelProps {
  onClose: () => void
  onSwitched?: (role: ShelfCharacter) => void
}

/**
 * 背景：正式角色架需要真实角色和切角门控，候选展示不能替代后端执行。
 * 设计意图：容器管理读取和切角，共享展示只接收数据；失败保留当前角色而不乐观切换。
 * 关键约束：requestSwitch 仍由主进程拒绝流式切角；同步锁限制单次请求，卸载或新读取后不接收迟到结果。
 */
export function CharacterShelfPanel({ onClose, onSwitched }: CharacterShelfPanelProps) {
  const { toast } = useToast()
  const [list, setList] = useState<ShelfCharacter[]>([])
  const [activeId, setActiveId] = useState('')
  const [universes, setUniverses] = useState<Array<{ id: string; title: string; version: number; defaultProtagonistId: string; active: boolean }>>([])
  const [universeError, setUniverseError] = useState('')
  const [switchingUniverse, setSwitchingUniverse] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [switchingId, setSwitchingId] = useState<string | null>(null)
  const generation = useRef(0)
  const mounted = useRef(false)
  const busy = useRef(false)

  const load = useCallback(async () => {
    const current = ++generation.current
    setLoading(true)
    setError('')
    try {
      if (!window.electronAPI?.companion) throw new Error('Companion unavailable')
      const [pros, active, availableUniverses] = await Promise.all([
        window.electronAPI.companion.listProtagonists(),
        window.electronAPI.companion.getActive(),
        window.electronAPI.companion.listUniverses?.() ?? Promise.resolve([]),
      ])
      if (!mounted.current || current !== generation.current) return
      setList(pros.map((item) => item.id === active.id
        ? { ...item, avatarDataUrl: item.avatarDataUrl ?? active.avatarDataUrl, themeColor: item.themeColor ?? active.themeColor }
        : item))
      setActiveId(active.id)
      setUniverses(availableUniverses)
    } catch {
      if (mounted.current && current === generation.current) setError('角色读取失败，请刷新重试。')
    } finally {
      if (mounted.current && current === generation.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    mounted.current = true
    void load()
    const unsubscribe = window.electronAPI?.companion?.onRoleChanged?.(() => { void load() })
    return () => { mounted.current = false; generation.current++; unsubscribe?.() }
  }, [load])

  const handleSwitch = async (id: string) => {
    const role = list.find(character => character.id === id)
    if (!role || id === activeId || busy.current || loading) return
    busy.current = true
    setSwitchingId(id)
    setError('')
    try {
      const result = await window.electronAPI?.companion.requestSwitch(id)
      if (!mounted.current) return
      if (result?.ok) {
        setActiveId(id)
        onSwitched?.(role)
        toast(result.reacquaint?.toast || '已切换到' + role.name, 'success')
      } else if (result?.code === 'ALREADY_ACTIVE') {
        setActiveId(id)
      } else {
        setError(result?.code === 'SESSION_ACTIVE' ? '对话进行中，请先结束或中断当前回复后再切换主角。' : '切换未完成，请重试。')
      }
    } catch {
      if (mounted.current) setError('切换未完成，请重试。')
    } finally {
      busy.current = false
      if (mounted.current) setSwitchingId(null)
    }
  }

  const handleUniverseSwitch = async (id: string) => {
    if (!id || switchingUniverse || loading) return
    setSwitchingUniverse(true); setUniverseError('')
    try {
      const result = await window.electronAPI?.companion.switchUniverse(id)
      if (result?.ok) {
        onSwitched?.({ id: result.roleId, name: result.name, description: '' })
        toast(`已切换到${universes.find(item => item.id === id)?.title || id}`, 'success')
        await load()
      } else {
        setUniverseError(result?.code === 'SESSION_ACTIVE' ? '对话进行中，请先结束当前回复后再切换世界观。' : '世界观切换未完成，请重试。')
      }
    } catch { setUniverseError('世界观切换未完成，请重试。') }
    finally { if (mounted.current) setSwitchingUniverse(false) }
  }

  const universeToolbar = universes.length > 0 ? (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border px-4 py-2.5" style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }}>
        <span className="text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}>当前世界观</span>
        <SelectField className="w-full text-[12.5px] sm:w-56" aria-label="当前世界观" value={universes.find(item => item.active)?.id || ''} disabled={loading || switchingUniverse || !!switchingId} onChange={event => { void handleUniverseSwitch(event.target.value) }}>
          {universes.map(item => {
            const duplicateTitle = universes.filter(entry => entry.title === item.title).length > 1
            return <option key={item.id} value={item.id}>{duplicateTitle ? `${item.title}（${item.id}）` : item.title}</option>
          })}
        </SelectField>
      </div>
      {universeError && <p className="px-0.5 text-[12px]" role="alert" style={{ color: 'var(--danger)' }}>{universeError}</p>}
    </div>
  ) : undefined

  return <div className="h-full min-h-0 overflow-y-auto scrollbar-hover" data-testid="character-shelf-panel">
    <CharacterShelfContent characters={list} activeId={activeId} switchingId={switchingId} loading={loading || switchingUniverse} error={error}
      toolbar={universeToolbar} onSelect={id => { void handleSwitch(id) }} onRefresh={() => { void load() }} onClose={onClose} />
  </div>
}
