import { useState } from 'react'
import { Plus, GitBranch, CheckCircle2, Circle, Trash2, Calendar, ChevronLeft, ChevronRight, Pencil, Flag } from 'lucide-react'
import { useAppStore } from '../../store/appStore'
import { format, startOfMonth, endOfMonth, eachDayOfInterval, addMonths, subMonths, parseISO, differenceInCalendarDays } from 'date-fns'
import { motion, AnimatePresence } from 'framer-motion'
import { LLMPromptButton } from '../llm/LLMPromptButton'
import type { Milestone } from '../../types'

const MILESTONE_COLORS = ['#6171f6', '#f97316', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4']

// Everything with a date shows up here. Milestones are stored; task deadlines and
// project start/due dates are read live from Tasks and Projects, so they never drift.
type Event = {
  key: string
  date: string
  title: string
  color: string
  kind: 'milestone' | 'task' | 'project'
  done: boolean
  projectId?: string
  milestone?: Milestone
  taskId?: string
}

export function TimelineView() {
  const { projects, tasks, milestones, addMilestone, updateMilestone, deleteMilestone, updateTask, settings } = useAppStore()
  const [modal, setModal] = useState<{ milestone: Milestone | null; date?: string } | null>(null)
  const [currentMonth, setCurrentMonth] = useState(new Date())
  const [selectedProject, setSelectedProject] = useState<string>('all')

  const monthStart = startOfMonth(currentMonth)
  const monthEnd = endOfMonth(currentMonth)
  const days = eachDayOfInterval({ start: monthStart, end: monthEnd })
  const today = format(new Date(), 'yyyy-MM-dd')
  const mondayFirst = settings.startOfWeek !== 'sunday'
  const weekdays = mondayFirst ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  const lead = mondayFirst ? (monthStart.getDay() + 6) % 7 : monthStart.getDay()

  const getProject = (id?: string) => projects.find(p => p.id === id)
  const inScope = (projectId?: string) => selectedProject === 'all' || projectId === selectedProject
  const shownProjects = projects.filter(p => inScope(p.id))

  const events: Event[] = [
    ...milestones.filter(m => inScope(m.projectId)).map(m => ({
      key: 'm' + m.id, date: m.date, title: m.title, color: m.color, kind: 'milestone' as const,
      done: m.completed, projectId: m.projectId, milestone: m,
    })),
    ...tasks.filter(t => t.dueDate && inScope(t.projectId)).map(t => ({
      key: 't' + t.id, date: t.dueDate!.slice(0, 10), title: t.title, color: getProject(t.projectId)?.color || '#94a3b8',
      kind: 'task' as const, done: t.status === 'done', projectId: t.projectId, taskId: t.id,
    })),
    ...shownProjects.filter(p => p.dueDate).map(p => ({
      key: 'p' + p.id, date: p.dueDate.slice(0, 10), title: `${p.name} due`, color: p.color,
      kind: 'project' as const, done: p.status === 'done', projectId: p.id,
    })),
  ]
  const eventsOn = (d: string) => events.filter(e => e.date === d)
  const upcoming = events.filter(e => e.date >= today || (!e.done && e.kind !== 'project')).sort((a, b) => a.date.localeCompare(b.date))

  // Project bars across the visible month.
  const span = differenceInCalendarDays(monthEnd, monthStart) + 1
  const bars = shownProjects
    .filter(p => p.startDate || p.dueDate)
    .map(p => {
      const s = parseISO((p.startDate || p.dueDate).slice(0, 10))
      const e = parseISO((p.dueDate || p.startDate).slice(0, 10))
      if (e < monthStart || s > monthEnd) return null
      const from = Math.max(0, differenceInCalendarDays(s, monthStart))
      const to = Math.min(span - 1, differenceInCalendarDays(e, monthStart))
      const pt = tasks.filter(t => t.projectId === p.id)
      const pct = pt.length ? Math.round(pt.filter(t => t.status === 'done').length / pt.length * 100) : 0
      return { p, left: (from / span) * 100, width: ((to - from + 1) / span) * 100, pct, count: pt.length }
    })
    .filter(Boolean) as { p: typeof projects[number]; left: number; width: number; pct: number; count: number }[]

  const glyph = (e: Event) => e.kind === 'milestone' ? (e.done ? '✓' : '◆') : e.kind === 'project' ? '⚑' : (e.done ? '✓' : '•')

  return (
    <div className="h-full flex flex-col bg-surface-900">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-4 border-b border-white/5 flex-shrink-0">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2">
            <GitBranch size={20} className="text-violet-400" />
            Timeline
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {milestones.length} milestones · {tasks.filter(t => t.dueDate).length} task deadlines · {projects.length} projects
          </p>
        </div>
        <div className="flex items-center gap-2">
          {settings.llm.enabled && (
            <LLMPromptButton
              category="timeline"
              projectId={selectedProject !== 'all' ? selectedProject : undefined}
              context={selectedProject !== 'all'
                ? `Project: ${getProject(selectedProject)?.name}. Start ${getProject(selectedProject)?.startDate || 'not set'}, due ${getProject(selectedProject)?.dueDate || 'not set'}. Tasks: ${tasks.filter(t => t.projectId === selectedProject).map(t => `${t.title} (${t.status}${t.dueDate ? ', due ' + t.dueDate : ''})`).join('; ') || 'none yet'}.`
                : `Projects: ${projects.map(p => `${p.name} (${p.startDate || '?'} to ${p.dueDate || '?'})`).join('; ') || 'none yet'}.`}
            />
          )}
          <button onClick={() => setModal({ milestone: null })} className="btn-primary">
            <Plus size={16} />
            Add Milestone
          </button>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-3 border-b border-white/5 flex-shrink-0">
        <div className="flex items-center gap-2">
          <button onClick={() => setCurrentMonth(subMonths(currentMonth, 1))} className="btn-ghost p-2" aria-label="Previous month">
            <ChevronLeft size={16} />
          </button>
          <span className="text-sm font-semibold text-white min-w-[140px] text-center">
            {format(currentMonth, 'MMMM yyyy')}
          </span>
          <button onClick={() => setCurrentMonth(addMonths(currentMonth, 1))} className="btn-ghost p-2" aria-label="Next month">
            <ChevronRight size={16} />
          </button>
          <button onClick={() => setCurrentMonth(new Date())} className="text-xs text-primary-400 hover:text-primary-300 px-2 py-1 rounded-lg hover:bg-primary-500/10 transition-colors">
            Today
          </button>
        </div>
        <select
          className="input-field w-full sm:w-48 text-xs"
          value={selectedProject}
          onChange={e => setSelectedProject(e.target.value)}
          aria-label="Filter by project"
        >
          <option value="all">All Projects</option>
          {projects.map(p => <option key={p.id} value={p.id}>{p.icon} {p.name}</option>)}
        </select>
      </div>

      <div className="flex-1 overflow-y-auto scrollable p-4 sm:p-6">
        {/* Project bars */}
        {bars.length > 0 && (
          <div className="card mb-4">
            <h3 className="text-xs font-semibold text-slate-400 mb-3">Projects this month</h3>
            <div className="space-y-2">
              {bars.map(({ p, left, width, pct, count }) => (
                <div key={p.id} className="flex items-center gap-3">
                  <div className="w-32 sm:w-40 text-xs text-slate-300 truncate flex-shrink-0">{p.icon} {p.name}</div>
                  <div className="relative flex-1 h-5 rounded bg-white/3">
                    <div
                      className="absolute top-0 h-5 rounded overflow-hidden"
                      style={{ left: `${left}%`, width: `${width}%`, backgroundColor: p.color + '33', border: `1px solid ${p.color}66` }}
                      title={`${p.startDate || '?'} to ${p.dueDate || '?'} · ${pct}% of ${count} tasks done`}
                    >
                      <div className="h-full" style={{ width: `${pct}%`, backgroundColor: p.color + '88' }} />
                    </div>
                  </div>
                  <div className="w-10 text-right text-[11px] text-slate-500 flex-shrink-0">{count ? `${pct}%` : ''}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Calendar Grid */}
        <div className="card mb-6">
          <div className="grid grid-cols-7 gap-1 mb-2">
            {weekdays.map(d => (
              <div key={d} className="text-center text-xs font-medium text-slate-500 py-1">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: lead }).map((_, i) => (
              <div key={`empty-${i}`} className="h-20" />
            ))}
            {days.map(day => {
              const ds = format(day, 'yyyy-MM-dd')
              const dayEvents = eventsOn(ds)
              const isToday = ds === today
              return (
                <div
                  key={ds}
                  className={`h-20 rounded-lg p-1.5 border transition-colors cursor-pointer hover:border-white/10 overflow-hidden ${isToday ? 'border-primary-500/40 bg-primary-500/5' : 'border-transparent'}`}
                  onClick={() => setModal({ milestone: null, date: ds })}
                  title="Add a milestone on this day"
                >
                  <div className={`text-xs font-medium mb-1 ${isToday ? 'text-primary-400' : 'text-slate-500'}`}>
                    {format(day, 'd')}
                  </div>
                  <div className="space-y-0.5">
                    {dayEvents.slice(0, 3).map(e => (
                      <div
                        key={e.key}
                        className={`text-[10px] px-1 py-0.5 rounded truncate ${e.done ? 'opacity-50 line-through' : ''}`}
                        style={{ backgroundColor: e.color + '30', color: e.color }}
                        title={`${e.kind === 'task' ? 'Task due' : e.kind === 'project' ? 'Project due' : 'Milestone'}: ${e.title}${getProject(e.projectId) ? ' · ' + getProject(e.projectId)!.name : ''}`}
                        onClick={(ev) => { ev.stopPropagation(); if (e.milestone) setModal({ milestone: e.milestone }) }}
                      >
                        {glyph(e)} {e.title}
                      </div>
                    ))}
                    {dayEvents.length > 3 && (
                      <div className="text-[10px] text-slate-600">+{dayEvents.length - 3} more</div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
          <div className="flex flex-wrap gap-3 mt-3 text-[11px] text-slate-500">
            <span>◆ milestone</span><span>• task due</span><span>⚑ project due</span>
          </div>
        </div>

        {/* Upcoming */}
        <div>
          <h3 className="text-sm font-semibold text-slate-400 mb-3">Coming up</h3>
          {upcoming.length === 0 ? (
            <div className="text-center py-8">
              <GitBranch size={32} className="text-slate-700 mx-auto mb-2" />
              <p className="text-slate-500 text-sm">Nothing dated yet. Give a project or task a due date, or add a milestone.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {upcoming.slice(0, 60).map((e, i) => {
                const project = getProject(e.projectId)
                const overdue = !e.done && e.date < today
                return (
                  <motion.div
                    key={e.key}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: Math.min(i, 20) * 0.02 }}
                    className="flex flex-wrap items-center gap-x-3 gap-y-2 p-3 rounded-xl bg-surface-700 border border-white/5 hover:border-white/10 transition-all group"
                  >
                    {e.kind === 'project' ? (
                      <Flag size={16} style={{ color: e.color }} />
                    ) : (
                      <button
                        onClick={() => e.milestone ? updateMilestone(e.milestone.id, { completed: !e.done }) : updateTask(e.taskId!, { status: e.done ? 'todo' : 'done' })}
                        aria-label={e.done ? `Mark ${e.title} not done` : `Mark ${e.title} done`}
                      >
                        {e.done
                          ? <CheckCircle2 size={18} className="text-emerald-400" />
                          : <Circle size={18} className="text-slate-600 hover:text-slate-400 transition-colors" />}
                      </button>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className={`text-sm font-medium ${e.done ? 'line-through text-slate-500' : 'text-white'}`}>{e.title}</div>
                      <div className="text-[11px] text-slate-500">
                        {e.kind === 'milestone' ? 'Milestone' : e.kind === 'task' ? 'Task deadline' : 'Project deadline'}
                        {e.milestone?.description ? ' · ' + e.milestone.description : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 flex-shrink-0">
                      {project && (
                        <span className="text-xs px-2 py-0.5 rounded" style={{ backgroundColor: project.color + '20', color: project.color }}>
                          {project.icon} {project.name}
                        </span>
                      )}
                      <div className={`flex items-center gap-1 text-xs ${overdue ? 'text-red-400' : 'text-slate-500'}`}>
                        <Calendar size={10} />
                        <span>{overdue ? 'Overdue · ' : ''}{format(parseISO(e.date), 'MMM d, yyyy')}</span>
                      </div>
                      {e.milestone && (
                        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                          <button onClick={() => setModal({ milestone: e.milestone! })} className="btn-ghost p-1" aria-label={`Edit ${e.title}`}>
                            <Pencil size={12} />
                          </button>
                          <button onClick={() => deleteMilestone(e.milestone!.id)} className="btn-ghost p-1 hover:text-red-400" aria-label={`Delete ${e.title}`}>
                            <Trash2 size={12} />
                          </button>
                        </div>
                      )}
                    </div>
                  </motion.div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      <AnimatePresence>
        {modal && (
          <MilestoneModal
            milestone={modal.milestone}
            defaultDate={modal.date}
            defaultProject={selectedProject !== 'all' ? selectedProject : undefined}
            onClose={() => setModal(null)}
            onSave={(data) => {
              if (modal.milestone) updateMilestone(modal.milestone.id, data)
              else addMilestone(data)
              setModal(null)
            }}
          />
        )}
      </AnimatePresence>
    </div>
  )
}

function MilestoneModal({ milestone, defaultDate, defaultProject, onClose, onSave }: {
  milestone: Milestone | null
  defaultDate?: string
  defaultProject?: string
  onClose: () => void
  onSave: (data: Omit<Milestone, 'id'>) => void
}) {
  const { projects } = useAppStore()
  const [form, setForm] = useState({
    title: milestone?.title || '',
    projectId: milestone?.projectId || defaultProject || (projects[0]?.id || ''),
    date: milestone?.date || defaultDate || format(new Date(), 'yyyy-MM-dd'),
    color: milestone?.color || MILESTONE_COLORS[0],
    completed: milestone?.completed || false,
    description: milestone?.description || '',
  })

  const handleSave = () => {
    if (!form.title.trim() || !form.projectId) return
    onSave(form)
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="modal-overlay"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <motion.div
        initial={{ scale: 0.95, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.95, y: 20 }}
        className="modal-content"
      >
        <h2 className="text-lg font-bold text-white mb-4">{milestone ? 'Edit Milestone' : 'New Milestone'}</h2>

        {projects.length === 0 ? (
          <p className="text-sm text-slate-400">Milestones belong to a project. Create a project first, then add its milestones here.</p>
        ) : (
          <div className="space-y-3">
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Milestone Title *</label>
              <input className="input-field" placeholder="e.g. MVP Launch" value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Project *</label>
                <select className="input-field" value={form.projectId} onChange={e => setForm(f => ({ ...f, projectId: e.target.value }))}>
                  <option value="">Select project...</option>
                  {projects.map(p => <option key={p.id} value={p.id}>{p.icon} {p.name}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Date *</label>
                <input type="date" className="input-field" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} />
              </div>
            </div>

            <div>
              <label className="text-xs text-slate-400 mb-1 block">Color</label>
              <div className="flex gap-2">
                {MILESTONE_COLORS.map(color => (
                  <button
                    key={color}
                    onClick={() => setForm(f => ({ ...f, color }))}
                    className={`w-6 h-6 rounded-full transition-all ${form.color === color ? 'ring-2 ring-white ring-offset-1 ring-offset-surface-700' : ''}`}
                    style={{ backgroundColor: color }}
                    aria-label={`Color ${color}`}
                  />
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs text-slate-400 mb-1 block">Description</label>
              <textarea className="input-field resize-none h-14" placeholder="Optional description..." value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
            </div>

            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={form.completed} onChange={e => setForm(f => ({ ...f, completed: e.target.checked }))} className="rounded" />
              <span className="text-sm text-slate-400">Mark as completed</span>
            </label>
          </div>
        )}

        <div className="flex justify-end gap-2 mt-5">
          <button onClick={onClose} className="btn-secondary">Cancel</button>
          {projects.length > 0 && (
            <button onClick={handleSave} className="btn-primary">
              <CheckCircle2 size={14} />
              {milestone ? 'Save Changes' : 'Add Milestone'}
            </button>
          )}
        </div>
      </motion.div>
    </motion.div>
  )
}
