// Pure helpers with no React, store or browser dependencies, so they can be
// checked with plain Node: `node scripts/logic.check.ts`.
import type { TimeBlock, Task, ViralPost } from '../types'

// ─── Time ─────────────────────────────────────────────────────────────────────

export const toMin = (t: string) => {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + (m || 0)
}
export const toHHMM = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`

/** Block length for a task: its estimate, rounded up to 15 min, between 15 and 180. */
// ponytail: one block per task, capped at 3h; split long tasks into subtasks if that bites.
export function blockMinutes(estimate?: number) {
  const m = Math.ceil((estimate && estimate > 0 ? estimate : 30) / 15) * 15
  return Math.min(180, Math.max(15, m))
}

/**
 * First start time on `date` where `minutes` fits inside working hours without
 * overlapping another block. `notBefore` (minutes from midnight) skips the past.
 */
export function findFreeSlot(
  blocks: Pick<TimeBlock, 'date' | 'startTime' | 'endTime' | 'recurring'>[],
  date: string,
  minutes: number,
  work: { start: string; end: string },
  notBefore = 0,
): string | null {
  const busy = blocksOn(blocks, date).map((b) => [toMin(b.startTime), toMin(b.endTime)] as const)
  const end = toMin(work.end)
  let t = Math.max(toMin(work.start), Math.ceil(notBefore / 15) * 15)
  for (; t + minutes <= end; t += 15) {
    if (!busy.some(([s, e]) => t < e && t + minutes > s)) return toHHMM(t)
  }
  return null
}

/** Blocks that occur on `date`, including daily and weekly repeats that started earlier. */
export function blocksOn<T extends Pick<TimeBlock, 'date' | 'recurring'>>(blocks: T[], date: string): T[] {
  const dow = (d: string) => new Date(d + 'T00:00:00Z').getUTCDay()
  return blocks.filter((b) =>
    b.date === date ||
    (b.date < date && (b.recurring === 'daily' || (b.recurring === 'weekly' && dow(b.date) === dow(date)))),
  )
}

/** Open tasks in the order they should be planned: due date, then priority, then age. */
export function planOrder<T extends Pick<Task, 'dueDate' | 'priority' | 'createdAt'>>(tasks: T[]): T[] {
  const p = { high: 0, medium: 1, low: 2 }
  return [...tasks].sort((a, b) =>
    (a.dueDate || '9999').localeCompare(b.dueDate || '9999') ||
    p[a.priority] - p[b.priority] ||
    a.createdAt.localeCompare(b.createdAt),
  )
}

// ─── Model endpoints ──────────────────────────────────────────────────────────

/** Accepts "localhost:11434", "http://host:1234/", ".../v1/chat/completions" and returns a /v1-style base. */
export function normalizeBase(url: string): string {
  let u = url.trim().replace(/\/+$/, '').replace(/\/chat\/completions$/, '')
  if (!u) return ''
  if (!/^https?:\/\//i.test(u)) u = 'http://' + u
  try {
    if (new URL(u).pathname.replace(/\/+$/, '') === '') u += '/v1'
  } catch {
    /* leave as typed; the request will report the problem */
  }
  return u
}

/** True for this machine or a private network address: a cloud relay cannot reach these. */
export function isPrivateHost(url: string): boolean {
  let h: string
  try {
    h = new URL(url).hostname.replace(/^\[|\]$/g, '')
  } catch {
    return false
  }
  return (
    h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') ||
    h === '::1' || h === '0.0.0.0' || /^127\./.test(h) || /^10\./.test(h) ||
    /^192\.168\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h)
  )
}

// ─── Sharing posts ────────────────────────────────────────────────────────────

export function postText(p: Pick<ViralPost, 'content' | 'hashtags' | 'platform'>): string {
  const tags = p.platform === 'reddit' ? [] : p.hashtags.map((t) => '#' + t.replace(/^#/, ''))
  return [p.content.trim(), tags.join(' ')].filter(Boolean).join('\n\n')
}

/** Where to open the platform's composer. Text is prefilled where the platform allows it. */
export function composeUrl(p: Pick<ViralPost, 'content' | 'hashtags' | 'platform' | 'hook'>): string {
  const e = encodeURIComponent
  const text = postText(p)
  switch (p.platform) {
    case 'twitter': return `https://twitter.com/intent/tweet?text=${e(text)}`
    case 'linkedin': return `https://www.linkedin.com/feed/?shareActive=true&text=${e(text)}`
    case 'threads': return `https://www.threads.net/intent/post?text=${e(text)}`
    case 'reddit': return `https://www.reddit.com/submit?selftext=true&title=${e(p.hook.slice(0, 300))}&text=${e(p.content.trim())}`
    case 'facebook': return 'https://www.facebook.com/'
    case 'instagram': return 'https://www.instagram.com/'
  }
}
