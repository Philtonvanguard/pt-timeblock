import type { LLMSettings, LLMProvider, WellnessRecommendation, ViralPost } from '../../types'
import { v4 as uuidv4 } from 'uuid'
import { normalizeBase, isPrivateHost, chatModels, stripThinking } from '../../lib/logic'

// The deployed Cloudflare Worker that proxies keyed provider calls (browser CORS,
// and it translates Anthropic's native API). Set at build time via VITE_LLM_PROXY_URL.
// A user's own model never goes through it: the relay cannot reach their machine.
const PROXY_URL = (import.meta.env.VITE_LLM_PROXY_URL as string | undefined)?.replace(/\/$/, '') || ''

export const DEFAULT_ENDPOINT = 'http://localhost:11434/v1'
// Where Ollama, LM Studio, Jan and llama.cpp listen by default.
const LOCAL_SERVERS = [11434, 1234, 1337, 8080].map((port) => `http://localhost:${port}/v1`)

export const PROVIDERS: { id: LLMProvider; label: string; hint: string; models: string[] }[] = [
  { id: 'custom', label: 'Your own model', hint: 'Ollama, LM Studio, Jan, llama.cpp or any OpenAI-compatible server. No API key needed.', models: ['llama3.2', 'qwen2.5', 'gemma3', 'mistral', 'phi4'] },
  { id: 'openai', label: 'OpenAI', hint: 'Needs your OpenAI API key.', models: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4o', 'gpt-5-mini', 'gpt-5'] },
  { id: 'anthropic', label: 'Anthropic Claude', hint: 'Needs your Anthropic API key.', models: ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5'] },
  { id: 'google', label: 'Google Gemini', hint: 'Needs your Google AI Studio key.', models: ['gemini-2.5-flash', 'gemini-2.5-pro'] },
]

// Saves from 1.1.x kept a preset id in `model` and had no provider. Several of
// those models are retired, so they map to a current one of the same tier.
const LEGACY: Record<string, [LLMProvider, string]> = {
  'claude-3-5-sonnet': ['anthropic', 'claude-sonnet-5-5'],
  'claude-3-haiku': ['anthropic', 'claude-haiku-5-5'],
  'gemini-1.5-pro': ['google', 'gemini-2.5-pro'],
  'gemini-1.5-flash': ['google', 'gemini-2.5-flash'],
  'gpt-3.5-turbo': ['openai', 'gpt-4o-mini'],
  'gpt-4-turbo': ['openai', 'gpt-4o'],
  custom: ['custom', ''],
}

export function migrateLLM(saved: any): Partial<LLMSettings> {
  if (!saved || typeof saved !== 'object' || saved.provider || !saved.model) return saved || {}
  const [provider, model] = LEGACY[saved.model] || ['openai', saved.model]
  return { ...saved, provider, model }
}

/** Null when AI can run; otherwise what the user has to do first. */
export function llmProblem(s: LLMSettings): string | null {
  if (!s.enabled) return 'Turn on AI in Settings > AI Configuration.'
  if (s.provider === 'custom') {
    if (!normalizeBase(s.customEndpoint || '')) return 'Add your model server address in Settings > AI Configuration.'
    if (!s.model.trim()) return 'Pick your model in Settings > AI Configuration (use Detect models).'
    return null
  }
  if (!s.apiKey.trim()) {
    const label = PROVIDERS.find((p) => p.id === s.provider)?.label || 'provider'
    return `Add your ${label} API key in Settings, or switch to Your own model, which needs no key.`
  }
  if (!s.model.trim()) return 'Type a model name in Settings > AI Configuration.'
  return null
}

function goesDirect(s: LLMSettings, base: string) {
  // Own models always go straight from the device; a hosted custom endpoint with a
  // key may use the relay when one exists (it avoids CORS trouble).
  return s.provider === 'custom' ? isPrivateHost(base) || !s.apiKey.trim() || !PROXY_URL : !PROXY_URL
}

function unreachable(base: string) {
  const web = typeof window !== 'undefined' && !(window as any).electronAPI
  return web
    ? `Could not reach ${base}. Check the model server is running and allows this site (Settings > AI Configuration shows the one-time setup for Ollama and LM Studio).`
    : `Could not reach ${base}. Check the model server is running and the address is right.`
}

async function errorText(r: Response) {
  const t = await r.text()
  try {
    const j = JSON.parse(t)
    return j?.error?.message || j?.error || t
  } catch {
    return t
  }
}

// ─── Base LLM Call ────────────────────────────────────────────────────────────

async function callLLM(s: LLMSettings, systemPrompt: string, userMessage: string): Promise<string> {
  const problem = llmProblem(s)
  if (problem) throw new Error(problem)

  const model = s.model.trim()
  const key = s.apiKey.trim()
  const base = s.provider === 'custom' ? normalizeBase(s.customEndpoint || '') : ''
  // GPT-5 and o-series reject temperature and max_tokens.
  const reasoning = s.provider === 'openai' && /^(gpt-5|o\d)/.test(model)
  const body = JSON.stringify({
    model,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userMessage },
    ],
    ...(reasoning
      ? { max_completion_tokens: Math.max(4000, s.maxTokens) }
      : { temperature: s.temperature, max_tokens: s.maxTokens }),
  })

  const direct = goesDirect(s, base)
  let response: Response
  try {
    if (!direct) {
      // The user's key travels in x-llm-key, is forwarded to the provider, never stored.
      response = await fetch(PROXY_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-llm-provider': s.provider,
          'x-llm-key': key,
          ...(base ? { 'x-llm-base': base } : {}),
        },
        body,
      })
    } else {
      const url =
        s.provider === 'custom' ? base
        : s.provider === 'google' ? 'https://generativelanguage.googleapis.com/v1beta/openai'
        : s.provider === 'anthropic' ? 'https://api.anthropic.com/v1'
        : 'https://api.openai.com/v1'
      response = await fetch(`${url}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(key ? { Authorization: `Bearer ${key}` } : {}),
          ...(s.provider === 'anthropic' ? { 'anthropic-dangerous-direct-browser-access': 'true' } : {}),
        },
        body,
      })
    }
  } catch {
    throw new Error(direct && base ? unreachable(base) : 'Network error: could not reach the AI service.')
  }

  if (!response.ok) throw new Error(`AI error ${response.status}: ${await errorText(response)}`)
  const data = await response.json()
  const text = stripThinking(data.choices?.[0]?.message?.content || '')
  if (!text) {
    throw new Error(data.choices?.[0]?.finish_reason === 'length'
      ? `${model} used all its tokens before it answered. Raise Max Tokens in Settings > AI Configuration.`
      : `${model} sent back an empty answer. Try again or pick another model.`)
  }
  return text
}

/** Model ids the user's own server reports (GET /models). */
export async function listModels(s: LLMSettings): Promise<string[]> {
  const base = normalizeBase(s.customEndpoint || '')
  if (!base) throw new Error('Add your model server address first.')
  let r: Response
  try {
    r = await fetch(`${base}/models`, { headers: s.apiKey.trim() ? { Authorization: `Bearer ${s.apiKey.trim()}` } : {} })
  } catch {
    throw new Error(unreachable(base))
  }
  if (!r.ok) throw new Error(`Server answered ${r.status}: ${await errorText(r)}`)
  const data = await r.json()
  return chatModels((data?.data || data?.models || []).map((m: any) => m.id || m.name).filter(Boolean))
}

/**
 * Models at the typed address. If nothing answers there and it is on this computer, the usual
 * local ports are tried too, without the key: that belongs to the typed address only.
 */
export async function findModels(s: LLMSettings): Promise<{ endpoint: string; models: string[] }> {
  const typed = s.customEndpoint || DEFAULT_ENDPOINT
  try {
    return { endpoint: typed, models: await listModels({ ...s, customEndpoint: typed }) }
  } catch (problem) {
    if (!/^https?:\/\/(localhost|127\.0\.0\.1)([:/]|$)/i.test(normalizeBase(typed))) throw problem
    for (const endpoint of LOCAL_SERVERS) {
      if (endpoint === normalizeBase(typed)) continue
      try {
        const models = await listModels({ ...s, customEndpoint: endpoint, apiKey: '' })
        if (models.length) return { endpoint, models }
      } catch { /* nothing on this port */ }
    }
    throw problem
  }
}

// ─── Category-Specific Generators ─────────────────────────────────────────────

export async function generateWellnessRecommendations(settings: LLMSettings, date: string): Promise<WellnessRecommendation[]> {
  const system = `You are a holistic wellness coach and health optimization expert. ${settings.categoryPrompts.health}`
  const user = `Generate 10-12 personalized daily wellness recommendations for ${date}.

  Return ONLY a valid JSON array with this exact structure:
  [{"category": "morning|nutrition|movement|mindset|evening|productivity", "title": "string", "description": "string (2-3 sentences with science-backed rationale)", "duration": "string", "priority": "high|medium|low"}]

  Cover: morning routine, nutrition, movement, mindset, evening wind-down, and productivity optimization.`

  const raw = await callLLM(settings, system, user)
  try {
    const jsonMatch = raw.match(/\[[\s\S]*\]/)
    if (!jsonMatch) throw new Error('No JSON array found')
    const parsed = JSON.parse(jsonMatch[0])
    return parsed.map((r: any) => ({ ...r, id: uuidv4(), date, completed: false }))
  } catch {
    throw new Error('The model answered, but not in the expected format. Try again or use a larger model.')
  }
}

export async function summarizeNewsletter(settings: LLMSettings, content: string, customPrompt?: string): Promise<string> {
  const system = `You are a content curator who extracts maximum value from newsletters. ${settings.categoryPrompts.newsletters}`
  const user = customPrompt
    ? `${customPrompt}\n\nContent:\n${content}`
    : `Extract the 3-5 most valuable insights from this newsletter. For each insight: provide a one-line title and 2-sentence explanation of why it matters and how to apply it.\n\nContent:\n${content.substring(0, 3000)}`
  return callLLM(settings, system, user)
}

const PLATFORM_GUIDES: Record<ViralPost['platform'], string> = {
  twitter: 'Under 280 characters. Punchy, opinionated, conversational. Use line breaks for impact.',
  linkedin: '150-300 words. Professional but personal. Start with a bold statement. Use line breaks. End with a question.',
  instagram: '100-150 words caption. Visual storytelling. Strong call to action.',
  threads: 'Under 500 characters. Conversational, authentic, slightly casual.',
  facebook: '50-100 words. Conversational, community-focused. Ask for engagement.',
  reddit: 'Reddit text post. "hook" is the post title (under 300 characters, plain, specific, no clickbait). "content" is the body: lead with real value, plain language, no hashtags, no hype, no sales pitch. If it mentions your own product, say so openly. Leave "hashtags" empty.',
}

export async function generateViralPost(
  settings: LLMSettings,
  platform: ViralPost['platform'],
  topic: string,
  tone: ViralPost['tone'],
  extraInstructions?: string,
): Promise<{ content: string; hook: string; hashtags: string[] }> {
  const system = `You are a content strategist who writes platform-native posts people want to share. ${settings.categoryPrompts.viralPosts}`
  const user = `${extraInstructions ? extraInstructions.trim() + '\n\n' : ''}Write a ${platform} post about: "${topic}"
Tone: ${tone}
Platform guide: ${PLATFORM_GUIDES[platform]}

Return ONLY valid JSON: {"hook": "opening line or title", "content": "full post text", "hashtags": ["tag1", "tag2"]}`

  const raw = await callLLM(settings, system, user)
  try {
    const m = raw.match(/\{[\s\S]*\}/)
    if (!m) throw new Error('no json')
    const j = JSON.parse(m[0])
    return {
      content: String(j.content || ''),
      hook: String(j.hook || j.title || ''),
      hashtags: platform === 'reddit' || !Array.isArray(j.hashtags) ? [] : j.hashtags.map((t: any) => String(t).replace(/^#/, '')),
    }
  } catch {
    // Small local models often skip the JSON; keep their text rather than fail.
    const lines = raw.trim().split('\n')
    return { content: raw.trim(), hook: lines[0] || topic, hashtags: [] }
  }
}

export async function generateGenericResponse(settings: LLMSettings, category: string, context: string, customPrompt: string): Promise<string> {
  const categoryPrompt = settings.categoryPrompts[category as keyof typeof settings.categoryPrompts] || ''
  const system = `You are a productivity and life optimization AI assistant. ${categoryPrompt}`
  const user = `${customPrompt}\n\nContext: ${context}`
  return callLLM(settings, system, user)
}
