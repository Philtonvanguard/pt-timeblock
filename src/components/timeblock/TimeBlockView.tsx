import { useState } from 'react'
import { Plus, Clock, ChevronLeft, ChevronRight, Trash2, CheckCircle2, Circle, Wand2, Repeat } from 'lucide-react'
import { useAppStore, CATEGORY_COLORS } from '../../store/appStore'
import { blocksOn } from '../../lib/logic'
import { format, addDays, subDays, parseISO } from 'date-fns'
import { motion, AnimatePresence } from 'framer-motion'
import { LLMPromptButton } from '../llm/LLMPromptButton'
import type { TimeBlock } from '../../types'

const HOURS = Array.from({ length: 24 }, (_, i) => i)
const CATEGORIES = ['work', 'health', 'personal', 'learning', 'admin', 'deep-work', 'meeting', 'break'] as const

function timeToMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}

export function TimeBlockView() {
  const { timeBlocks, tasks, projects, addTimeBlock, updateTimeBlock, deleteTimeBlock, updateTask, scheduleTask, autoPlanDay, isScheduled, addNotification, selectedDate, setSelectedDate, settings } = useAppStore()
  const [showModal, setShowModal] = useState(false)
  const [editBlock, setEditBlock] = useState<TimeBlock | null>(null)
  const [clickedHour, setClickedHour] = useState<number | null>(null)
  const [dropHour, setDropHour] = useState<number | null>(null)

  const dayBlocks = blocksOn(timeBlocks, selectedDate)
  const taskOf = (id?: string) => tasks.find(t => t.id === id)
  const unscheduled = tasks.filter(t => (t.status === 'todo' || t.status === 'in-progress') && !isScheduled(t.id))

  const planDay = () => {
    const n = autoPlanDay(selectedDate)
    addNotification(n
      ? { type: 'success', title: 'Day planned', message: `${n} task${n > 1 ? 's' : ''} placed in your free time.` }
      : { type: 'info', title: 'Nothing placed', message: unscheduled.length ? 'No free slot in your work hours for the remaining tasks.' : 'Every open task already has a slot.' })
  }

  const placeTask = (taskId: string, hour?: number) => {
    const block = scheduleTask(taskId, { date: selectedDate, startTime: hour === undefined ? undefined : `${String(hour).padStart(2, '0')}:00` })
    if (!block) addNotification({ type: 'info', title: 'No free slot', message: 'That day has no free time left in your work hours.' })
  }

  const handlePrevDay = () => setSelectedDate(format(subDays(parseISO(selectedDate), 1), 'yyyy-MM-dd'))
  const handleNextDay = () => setSelectedDate(format(addDays(parseISO(selectedDate), 1), 'yyyy-MM-dd'))

  const handleGridClick = (hour: number) => {
    setClickedHour(hour)
    setEditBlock(null)
    setShowModal(true)
  }

  const getBlockStyle = (block: TimeBlock) => {
    const startMin = timeToMinutes(block.startTime)
    const endMin = timeToMinutes(block.endTime)
    const top = (startMin / 60) * 64
    const height = Math.max(((endMin - startMin) / 60) * 64, 24)
    return { top, height }
  }

  return (
    <div className="h-full flex flex-col bg-surface-900">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-4 border-b border-white/5 flex-shrink-0">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2">
            <Clock size={20} className="text-emerald-400" />
            Time Blocks
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">{dayBlocks.length} blocks scheduled</p>
        </div>
        <div className="flex items-center gap-2">
          {settings.llm.enabled && (
            <LLMPromptButton
              category="timeblock"
              context={`Date: ${selectedDate}. Work hours ${settings.workingHours.start}-${settings.workingHours.end}. Already booked: ${dayBlocks.map(b => `${b.startTime}-${b.endTime} ${b.title}`).join('; ') || 'nothing'}. Open tasks: ${unscheduled.map(t => `${t.title} (${t.estimatedMinutes || 30} min, ${t.priority})`).join('; ') || 'none'}.`}
            />
          )}
          <button onClick={planDay} className="btn-secondary" title="Fill free work time with unscheduled tasks">
            <Wand2 size={16} />
            Plan my day
          </button>
          <button onClick={() => { setEditBlock(null); setClickedHour(9); setShowModal(true) }} className="btn-primary">
            <Plus size={16} />
            Add Block
          </button>
        </div>
      </div>

      {/* Date Navigator */}
      <div className="flex items-center justify-center gap-4 px-6 py-3 border-b border-white/5 flex-shrink-0">
        <button onClick={handlePrevDay} className="btn-ghost p-2">
          <ChevronLeft size={16} />
        </button>
        <div className="text-center">
          <div className="text-sm font-semibold text-white">{format(parseISO(selectedDate), 'EEEE')}</div>
          <div className="text-xs text-slate-500">{format(parseISO(selectedDate), 'MMMM d, yyyy')}</div>
        </div>
        <button onClick={handleNextDay} className="btn-ghost p-2">
          <ChevronRight size={16} />
        </button>
        <button
          onClick={() => setSelectedDate(format(new Date(), 'yyyy-MM-dd'))}
          className="text-xs text-primary-400 hover:text-primary-300 px-2 py-1 rounded-lg hover:bg-primary-500/10 transition-colors"
        >
          Today
        </button>
      </div>

      {/* Unscheduled tasks: click to place, or drag onto an hour */}
      {unscheduled.length > 0 && (
        <div className="px-4 sm:px-6 py-2 border-b border-white/5 flex-shrink-0">
          <div className="text-[11px] text-slate-500 mb-1.5">Not on the calendar yet ({unscheduled.length}). Click to place in the next free slot, or drag onto an hour.</div>
          <div className="flex gap-1.5 overflow-x-auto scrollable pb-1">
            {unscheduled.slice(0, 30).map(t => {
              const p = projects.find(x => x.id === t.projectId)
              return (
                <button
                  key={t.id}
                  draggable
                  onDragStart={e => e.dataTransfer.setData('text/task', t.id)}
                  onClick={() => placeTask(t.id)}
                  className="flex-shrink-0 flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-lg border border-white/10 bg-white/3 text-slate-300 hover:text-white hover:border-primary-500/50 cursor-grab"
                  title={`${t.estimatedMinutes || 30} min · ${t.priority} priority`}
                >
                  {p && <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: p.color }} />}
                  {t.title.length > 40 ? t.title.slice(0, 38) + '…' : t.title}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* Category Legend */}
      <div className="flex items-center gap-3 px-4 sm:px-6 py-2 border-b border-white/5 flex-shrink-0 flex-wrap">
        {CATEGORIES.map(cat => (
          <div key={cat} className="flex items-center gap-1.5">
            <div className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: CATEGORY_COLORS[cat] }} />
            <span className="text-xs text-slate-500 capitalize">{cat.replace('-', ' ')}</span>
          </div>
        ))}
      </div>

      {/* Time Grid */}
      <div className="flex-1 overflow-y-auto scrollable">
        <div className="flex">
          {/* Hour labels */}
          <div className="w-16 flex-shrink-0">
            {HOURS.map(hour => (
              <div key={hour} className="h-16 flex items-start justify-end pr-3 pt-1">
                <span className="text-xs text-slate-600">{hour === 0 ? '12am' : hour < 12 ? `${hour}am` : hour === 12 ? '12pm' : `${hour - 12}pm`}</span>
              </div>
            ))}
          </div>

          {/* Grid */}
          <div className="flex-1 relative border-l border-white/5">
            {/* Hour lines */}
            {HOURS.map(hour => (
              <div
                key={hour}
                className={`h-16 border-b border-white/5 cursor-pointer hover:bg-white/2 transition-colors group ${dropHour === hour ? 'bg-primary-500/10' : ''}`}
                onClick={() => handleGridClick(hour)}
                onDragOver={e => { if (e.dataTransfer.types.includes('text/task')) { e.preventDefault(); setDropHour(hour) } }}
                onDragLeave={() => setDropHour(h => (h === hour ? null : h))}
                onDrop={e => { e.preventDefault(); setDropHour(null); const id = e.dataTransfer.getData('text/task'); if (id) placeTask(id, hour) }}
              >
                <div className="h-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                  <span className="text-xs text-slate-600">+ Add block</span>
                </div>
              </div>
            ))}

            {/* Time blocks */}
            {dayBlocks.map(block => {
              const { top, height } = getBlockStyle(block)
              const task = taskOf(block.taskId)
              const done = task?.status === 'done'
              return (
                <motion.div
                  key={block.id}
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  className="absolute left-1 right-2 rounded-lg px-2 py-1 cursor-pointer group overflow-hidden"
                  style={{
                    top: `${top}px`,
                    height: `${height}px`,
                    backgroundColor: block.color + (done ? '55' : 'cc'),
                    borderLeft: `3px solid ${block.color}`,
                  }}
                  onClick={(e) => { e.stopPropagation(); setEditBlock(block); setShowModal(true) }}
                >
                  <div className="flex items-start justify-between h-full">
                    <div className="min-w-0 flex items-start gap-1.5">
                      {task && (
                        <button
                          onClick={(e) => { e.stopPropagation(); updateTask(task.id, { status: done ? 'todo' : 'done' }) }}
                          className="mt-0.5 text-white/80 hover:text-white flex-shrink-0"
                          aria-label={done ? `Mark ${task.title} not done` : `Mark ${task.title} done`}
                        >
                          {done ? <CheckCircle2 size={12} /> : <Circle size={12} />}
                        </button>
                      )}
                      <div className="min-w-0">
                      <div className={`text-xs font-semibold text-white truncate ${done ? 'line-through' : ''}`}>
                        {block.recurring && block.recurring !== 'none' && <Repeat size={9} className="inline mr-1 -mt-0.5" />}
                        {block.title}
                      </div>
                      {height > 32 && (
                        <div className="text-[10px] text-white/70">{block.startTime} – {block.endTime}</div>
                      )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
                      <button
                        onClick={(e) => { e.stopPropagation(); deleteTimeBlock(block.id) }}
                        className="text-white/70 hover:text-white"
                      >
                        <Trash2 size={10} />
                      </button>
                    </div>
                  </div>
                </motion.div>
              )
            })}
          </div>
        </div>
      </div>

      <AnimatePresence>
        {showModal && (
          <TimeBlockModal
            block={editBlock}
            defaultHour={clickedHour || 9}
            date={selectedDate}
            onClose={() => setShowModal(false)}
            onSave={(data) => {
              if (editBlock) updateTimeBlock(editBlock.id, data)
              else addTimeBlock(data)
              setShowModal(false)
            }}
          />
        )}
      </AnimatePresence>
    </div>
  )
}

function TimeBlockModal({ block, defaultHour, date, onClose, onSave }: {
  block: TimeBlock | null
  defaultHour: number
  date: string
  onClose: () => void
  onSave: (data: Omit<TimeBlock, 'id' | 'createdAt'>) => void
}) {
  const pad = (n: number) => n.toString().padStart(2, '0')
  const { tasks } = useAppStore()
  const linkable = tasks.filter(t => t.status !== 'done' || t.id === block?.taskId)
  const [form, setForm] = useState({
    taskId: block?.taskId || '',
    title: block?.title || '',
    date: block?.date || date,
    startTime: block?.startTime || `${pad(defaultHour)}:00`,
    endTime: block?.endTime || (defaultHour >= 23 ? '23:59' : `${pad(defaultHour + 1)}:00`),
    color: block?.color || CATEGORY_COLORS['work'],
    category: block?.category || 'work' as TimeBlock['category'],
    notes: block?.notes || '',
    recurring: block?.recurring || 'none' as TimeBlock['recurring'],
    llmPrompt: block?.llmPrompt || '',
  })

  const handleSave = () => {
    const task = tasks.find(t => t.id === form.taskId)
    const title = form.title.trim() || task?.title || ''
    if (!title || form.endTime <= form.startTime) return
    onSave({
      taskId: task?.id,
      projectId: task?.projectId,
      title,
      date: form.date,
      startTime: form.startTime,
      endTime: form.endTime,
      color: CATEGORY_COLORS[form.category] || form.color,
      category: form.category,
      notes: form.notes,
      recurring: form.recurring,
      llmPrompt: form.llmPrompt,
    })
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
        <h2 className="text-lg font-bold text-white mb-4">{block ? 'Edit Time Block' : 'New Time Block'}</h2>

        <div className="space-y-3">
          <div>
            <label className="text-xs text-slate-400 mb-1 block">Task (optional)</label>
            <select className="input-field" value={form.taskId} onChange={e => setForm(f => ({ ...f, taskId: e.target.value }))}>
              <option value="">Not linked to a task</option>
              {linkable.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}
            </select>
          </div>

          <div>
            <label className="text-xs text-slate-400 mb-1 block">Title {form.taskId ? '(defaults to the task)' : '*'}</label>
            <input className="input-field" placeholder="e.g. Deep Work Session" value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Category</label>
              <select className="input-field" value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value as TimeBlock['category'] }))}>
                {CATEGORIES.map(c => <option key={c} value={c}>{c.replace('-', ' ')}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Date</label>
              <input type="date" className="input-field" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Start Time</label>
              <input type="time" className="input-field" value={form.startTime} onChange={e => setForm(f => ({ ...f, startTime: e.target.value }))} />
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1 block">End Time</label>
              <input type="time" className="input-field" value={form.endTime} onChange={e => setForm(f => ({ ...f, endTime: e.target.value }))} />
            </div>
          </div>

          <div>
            <label className="text-xs text-slate-400 mb-1 block">Recurring</label>
            <select className="input-field" value={form.recurring} onChange={e => setForm(f => ({ ...f, recurring: e.target.value as TimeBlock['recurring'] }))}>
              <option value="none">No Repeat</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
            </select>
          </div>

          <div>
            <label className="text-xs text-slate-400 mb-1 block">Notes</label>
            <textarea className="input-field resize-none h-14" placeholder="Optional notes..." value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} />
          </div>

          <div>
            <label className="text-xs text-slate-400 mb-1 block">AI Prompt (optional)</label>
            <textarea className="input-field resize-none h-12 text-xs" placeholder="Ask AI to help optimize this time block..." value={form.llmPrompt} onChange={e => setForm(f => ({ ...f, llmPrompt: e.target.value }))} />
          </div>
        </div>

        <div className="flex justify-end gap-2 mt-5">
          <button onClick={onClose} className="btn-secondary">Cancel</button>
          <button onClick={handleSave} className="btn-primary">
            <CheckCircle2 size={14} />
            {block ? 'Save Changes' : 'Add Block'}
          </button>
        </div>
      </motion.div>
    </motion.div>
  )
}
