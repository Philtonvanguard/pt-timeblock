// Run: node scripts/logic.check.ts   (Node 23.6+ strips the types)
import assert from 'node:assert/strict'
import { blocksOn, findFreeSlot, blockMinutes, planOrder, normalizeBase, isPrivateHost, sameHost, switchProvider, chatModels, stripThinking, composeUrl, postText } from '../src/lib/logic.ts'

const work = { start: '09:00', end: '18:00' }
const day = '2026-12-07'
const b = (startTime: string, endTime: string, date = day) => ({ date, startTime, endTime })

// Empty day: first slot is the start of work.
assert.equal(findFreeSlot([], day, 60, work), '09:00')
// Skips a busy block and lands right after it.
assert.equal(findFreeSlot([b('09:00', '10:30')], day, 60, work), '10:30')
// A gap too small is skipped.
assert.equal(findFreeSlot([b('09:00', '10:00'), b('10:30', '12:00')], day, 60, work), '12:00')
// Blocks on other days do not count.
assert.equal(findFreeSlot([b('09:00', '18:00', '2026-12-08')], day, 60, work), '09:00')
// Past times are skipped and rounded up to the next 15 minutes.
assert.equal(findFreeSlot([], day, 30, work, 13 * 60 + 2), '13:15')
// Nothing fits after work ends.
assert.equal(findFreeSlot([], day, 60, work, 17 * 60 + 30), null)
assert.equal(findFreeSlot([b('09:00', '18:00')], day, 15, work), null)

// Repeating blocks occupy later days: daily always, weekly on the same weekday.
const daily = { date: '2026-12-01', startTime: '09:00', endTime: '10:00', recurring: 'daily' as const }
const weekly = { date: '2026-11-30', startTime: '12:00', endTime: '13:00', recurring: 'weekly' as const } // a Monday
assert.equal(findFreeSlot([daily], day, 60, work), '10:00')
assert.equal(blocksOn([daily, weekly], '2026-12-07').length, 2) // Monday
assert.equal(blocksOn([daily, weekly], '2026-12-08').length, 1) // Tuesday
assert.equal(blocksOn([daily], '2026-11-30').length, 0) // before it starts

assert.equal(blockMinutes(undefined), 30)
assert.equal(blockMinutes(50), 60)
assert.equal(blockMinutes(600), 180)
assert.equal(blockMinutes(5), 15)

const t = (dueDate: string | undefined, priority: 'high' | 'medium' | 'low', createdAt: string) => ({ dueDate, priority, createdAt })
const order = planOrder([t(undefined, 'high', 'a'), t('2026-12-09', 'low', 'b'), t('2026-12-08', 'low', 'c'), t('2026-12-08', 'high', 'd')])
assert.deepEqual(order.map((x) => x.createdAt), ['d', 'c', 'b', 'a'])

assert.equal(normalizeBase('localhost:11434'), 'http://localhost:11434/v1')
assert.equal(normalizeBase('http://localhost:1234/v1/'), 'http://localhost:1234/v1')
assert.equal(normalizeBase('http://127.0.0.1:8080/v1/chat/completions'), 'http://127.0.0.1:8080/v1')
assert.equal(normalizeBase('https://api.groq.com/openai/v1'), 'https://api.groq.com/openai/v1')
assert.equal(normalizeBase('  '), '')

assert.ok(isPrivateHost('http://localhost:11434/v1'))
assert.ok(isPrivateHost('http://192.168.1.20:1234/v1'))
assert.ok(isPrivateHost('http://[::1]:11434/v1'))
assert.ok(!isPrivateHost('https://api.together.xyz/v1'))
assert.ok(!isPrivateHost('not a url'))
assert.ok(isPrivateHost('http://mypc:11434/v1'))
assert.ok(isPrivateHost('http://100.101.2.3:11434/v1'))
assert.ok(!isPrivateHost('http://100.20.2.3/v1'))

// Keys stay with their own provider, there and back.
const openai: any = { provider: 'openai', model: 'gpt-4o', apiKey: 'cloud-key', customEndpoint: 'http://localhost:11434/v1' }
const own: any = { ...openai, ...switchProvider(openai, 'custom', '') }
assert.equal(own.apiKey, '')
assert.equal(own.model, '')
const own2: any = { ...own, model: 'gemma3:4b' }
const back: any = { ...own2, ...switchProvider(own2, 'openai', 'gpt-4o-mini') }
assert.equal(back.apiKey, 'cloud-key')
assert.equal(back.model, 'gpt-4o')
const again: any = { ...back, ...switchProvider(back, 'custom', '') }
assert.deepEqual([again.apiKey, again.model], ['', 'gemma3:4b'])
assert.deepEqual(switchProvider(openai, 'openai', 'x'), {})

assert.ok(sameHost('localhost:11434', 'http://localhost:11434/v1/'))
assert.ok(!sameHost('http://localhost:11434', 'http://localhost:1234'))
assert.deepEqual(chatModels(['text-embedding-nomic-embed-text-v1.5', 'gemma3:4b']), ['gemma3:4b'])
assert.equal(stripThinking('<think>plan {"a":1}</think>\n{"b":2}'), '{"b":2}')
assert.equal(stripThinking('still going</think>Answer'), 'Answer')
assert.equal(stripThinking('<think>cut off'), '')
assert.equal(stripThinking('Plain answer'), 'Plain answer')

const post = { platform: 'reddit' as const, content: 'Body text', hook: 'My title', hashtags: ['x'] }
assert.equal(postText(post), 'Body text')
assert.match(composeUrl(post), /reddit\.com\/submit\?selftext=true&title=My%20title&text=Body%20text$/)
assert.equal(postText({ ...post, platform: 'twitter' }), 'Body text\n\n#x')

console.log('logic.check: all passed')
