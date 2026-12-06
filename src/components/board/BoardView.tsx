import { useState } from 'react'
import { SquareKanban, Plus, ChevronLeft, ChevronRight, Flag, Clock, CalendarClock, Play, AlertTriangle, Search, CheckSquare } from 'lucide-react'
import { format, parseISO } from 'date-fns'
import { AnimatePresence } from 'framer-motion'
import { useAppStore } from '../../store/appStore'
import { TaskModal } from '../tasks/TasksView'
import { planOrder } from '../../lib/logic'
import type { Task, Status } from '../../types'

const COLUMNS: { id: Status; label: string; accent: string }[] = [
  { id: 'todo', label: 'To Do', accent: '#64748b' },
  { id: 'in-progress', label: 'In Progress', accent: '#D4AF37' },
  { id: 'blocked', label: 'Blocked', accent: '#ef4444' },
  { id: 'done', label: 'Done', accent: '#10b981' },
]
const ORDER = COLUMNS.map((c) => c.id)
const PRIORITY_COLOR = { high: 'text-red-400', medium: 'text-amber-400', low: 'text-emerald-400' }

export function BoardView() {
  const { tasks, projects, timeBlocks, settings, addTask, updateTask, scheduleTask, addNotification } = useAppStore()
  const [projectFilter, setProjectFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [dragId, setDragId] = useState<string | null>(null)
  const [overCol, setOverCol] = useState<Status | null>(null)
  const [quickAdd, setQuickAdd] = useState<Record<string, string>>({})
  const [modal, setModal] = useState<{ task: Task | null; status?: Status } | null>(null)

  const today = format(new Date(), 'yyyy-MM-dd')
  const project = (id?: string) => projects.find((p) => p.id === id)
  const nextBlock = (taskId: string) =>
    timeBlocks
      .filter((b) => b.taskId === taskId && b.date >= today)
      .sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime))[0]

  const visible = tasks.filter((t) =>
    (projectFilter === 'all' || (projectFilter === 'none' ? !t.projectId : t.projectId === projectFilter)) &&
    (!query.trim() || (t.title + ' ' + t.description + ' ' + t.tags.join(' ')).toLowerCase().includes(query.toLowerCase())),
  )
  const columnTasks = (status: Status) => {
    const list = visible.filter((t) => t.status === status)
    return status === 'done'
      ? list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 40)
      : planOrder(list)
  }
  const inProgress = tasks.filter((t) => t.status === 'in-progress').length

  const move = (task: Task, status: Status) => {
    if (task.status === status) return
    updateTask(task.id, { status })
    if (status === 'in-progress' && inProgress + 1 > settings.wipLimit) {
      addNotification({ type: 'warning', title: 'Focus limit passed', message: `${inProgress + 1} cards in progress (limit ${settings.wipLimit}). Finishing one beats starting another.` })
    }
  }

  const focus = (task: Task) => {
    move(task, 'in-progress')
    const block = scheduleTask(task.id, { date: today })
    addNotification(block
      ? { type: 'success', title: 'Focus block booked', message: `"${task.title}" ${block.startTime}-${block.endTime} today.` }
      : { type: 'info', title: 'Day is full', message: 'No free slot left in your work hours today. It stays In Progress.' })
  }

  const submitQuick = (status: Status) => {
    const title = (quickAdd[status] || '').trim()
    if (!title) return
    addTask({
      title, description: '', status, priority: 'medium', estimatedMinutes: 30, tags: [], subtasks: [],
      projectId: projectFilter !== 'all' && projectFilter !== 'none' ? projectFilter : undefined,
    })
    setQuickAdd((q) => ({ ...q, [status]: '' }))
  }

  return (
    <div className="h-full flex flex-col bg-surface-900">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-4 border-b border-white/5 flex-shrink-0">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2">
            <SquareKanban size={20} className="text-primary-400" />
            Board
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">Drag cards between columns. Same tasks as the Tasks list, the calendar and the timeline.</p>
        </div>
        <button onClick={() => setModal({ task: null })} className="btn-primary">
          <Plus size={16} /> New Card
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2 px-4 sm:px-6 py-3 border-b border-white/5 flex-shrink-0">
        <select className="input-field w-full sm:w-52 text-xs" value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)} aria-label="Filter by project">
          <option value="all">All projects</option>
          <option value="none">No project</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.icon} {p.name}</option>)}
        </select>
        <div className="relative w-full sm:w-64">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input className="input-field text-xs pl-8" placeholder="Search cards" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search cards" />
        </div>
      </div>

      {/* Columns */}
      <div className="flex-1 overflow-x-auto overflow-y-hidden scrollable">
        <div className="flex gap-3 p-4 sm:p-6 h-full min-w-max">
          {COLUMNS.map((col) => {
            const list = columnTasks(col.id)
            const overLimit = col.id === 'in-progress' && inProgress > settings.wipLimit
            return (
              <section
                key={col.id}
                aria-label={col.label}
                onDragOver={(e) => { e.preventDefault(); setOverCol(col.id) }}
                onDragLeave={() => setOverCol((c) => (c === col.id ? null : c))}
                onDrop={(e) => {
                  e.preventDefault()
                  const t = tasks.find((x) => x.id === (dragId || e.dataTransfer.getData('text/plain')))
                  if (t) move(t, col.id)
                  setDragId(null); setOverCol(null)
                }}
                className={`w-72 flex-shrink-0 flex flex-col rounded-xl border transition-colors ${overCol === col.id ? 'border-primary-500/60 bg-primary-500/5' : 'border-white/5 bg-surface-800/60'}`}
              >
                <header className="flex items-center justify-between px-3 py-2.5 border-b border-white/5">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: col.accent }} />
                    <h2 className="text-xs font-semibold text-white">{col.label}</h2>
                  </div>
                  <span className={`text-[11px] px-1.5 py-0.5 rounded-full ${overLimit ? 'bg-amber-500/20 text-amber-300' : 'bg-white/5 text-slate-400'}`}>
                    {col.id === 'in-progress' ? `${inProgress} / ${settings.wipLimit}` : list.length}
                  </span>
                </header>
                {overLimit && (
                  <p className="flex items-start gap-1.5 text-[11px] text-amber-300/90 px-3 pt-2">
                    <AlertTriangle size={12} className="flex-shrink-0 mt-0.5" /> Over your focus limit. Finish or block one before pulling more.
                  </p>
                )}

                <div className="flex-1 overflow-y-auto scrollable p-2 space-y-2">
                  {list.map((t) => {
                    const p = project(t.projectId)
                    const nb = nextBlock(t.id)
                    const overdue = t.dueDate && t.dueDate < today && t.status !== 'done'
                    const doneSubs = t.subtasks.filter((st) => st.done).length
                    const i = ORDER.indexOf(t.status)
                    return (
                      <article
                        key={t.id}
                        draggable
                        onDragStart={(e) => { setDragId(t.id); e.dataTransfer.setData('text/plain', t.id); e.dataTransfer.effectAllowed = 'move' }}
                        onDragEnd={() => { setDragId(null); setOverCol(null) }}
                        className={`group rounded-lg border border-white/5 bg-surface-700 p-2.5 cursor-grab active:cursor-grabbing hover:border-white/15 transition-all ${dragId === t.id ? 'opacity-40' : ''}`}
                      >
                        {p && <div className="h-0.5 rounded-full mb-2" style={{ backgroundColor: p.color }} />}
                        <button onClick={() => setModal({ task: t })} className={`text-left text-sm font-medium leading-snug w-full ${t.status === 'done' ? 'line-through text-slate-500' : 'text-white'}`}>
                          {t.title}
                        </button>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 mt-1.5 text-[11px] text-slate-500">
                          <Flag size={11} className={PRIORITY_COLOR[t.priority]} aria-label={`${t.priority} priority`} />
                          {p && <span style={{ color: p.color }}>{p.icon} {p.name}</span>}
                          {t.dueDate && (
                            <span className={`flex items-center gap-1 ${overdue ? 'text-red-400' : ''}`}>
                              <Clock size={10} /> {overdue ? 'Overdue ' : ''}{format(parseISO(t.dueDate), 'MMM d')}
                            </span>
                          )}
                          {t.subtasks.length > 0 && (
                            <span className="flex items-center gap-1"><CheckSquare size={10} /> {doneSubs}/{t.subtasks.length}</span>
                          )}
                          {nb && (
                            <span className="flex items-center gap-1 text-emerald-400/90" title="On your calendar">
                              <CalendarClock size={10} /> {nb.date === today ? 'Today' : format(parseISO(nb.date), 'EEE MMM d')} {nb.startTime}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center justify-between mt-2">
                          <div className="flex items-center gap-1">
                            <button disabled={i === 0} onClick={() => move(t, ORDER[i - 1])} className="btn-ghost p-1 disabled:opacity-20" aria-label={`Move ${t.title} left`}>
                              <ChevronLeft size={13} />
                            </button>
                            <button disabled={i === ORDER.length - 1} onClick={() => move(t, ORDER[i + 1])} className="btn-ghost p-1 disabled:opacity-20" aria-label={`Move ${t.title} right`}>
                              <ChevronRight size={13} />
                            </button>
                          </div>
                          {t.status !== 'done' && (
                            <button onClick={() => focus(t)} className="flex items-center gap-1 text-[11px] text-primary-400 hover:text-primary-300 px-1.5 py-0.5 rounded hover:bg-primary-500/10" title="Move to In Progress and book a focus block today">
                              <Play size={11} /> Focus
                            </button>
                          )}
                        </div>
                      </article>
                    )
                  })}
                  {list.length === 0 && (
                    <p className="text-[11px] text-slate-600 text-center py-6">Drop cards here</p>
                  )}
                </div>

                {col.id !== 'done' && (
                  <div className="p-2 border-t border-white/5">
                    <input
                      className="input-field text-xs"
                      placeholder="+ Add a card, press Enter"
                      value={quickAdd[col.id] || ''}
                      onChange={(e) => setQuickAdd((q) => ({ ...q, [col.id]: e.target.value }))}
                      onKeyDown={(e) => e.key === 'Enter' && submitQuick(col.id)}
                      aria-label={`Add a card to ${col.label}`}
                    />
                  </div>
                )}
              </section>
            )
          })}
        </div>
      </div>

      <AnimatePresence>
        {modal && (
          <TaskModal
            task={modal.task}
            defaults={{ status: modal.status, projectId: projectFilter !== 'all' && projectFilter !== 'none' ? projectFilter : undefined }}
            onClose={() => setModal(null)}
            onSave={(data) => {
              if (modal.task) updateTask(modal.task.id, data)
              else addTask(data)
              setModal(null)
            }}
          />
        )}
      </AnimatePresence>
    </div>
  )
}
