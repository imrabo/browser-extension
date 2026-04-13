import type { AIConfig, BrowserContext, ActionPayload, AIResponse } from '../../utils/types'
import { processWithProvider } from './ai'
import type { MemoryAPI } from './memory'

export type AgentStep = {
  id: string
  action: ActionPayload
  idempotent: boolean
  requiresConfirmation: boolean
}
export type AgentPlan = { steps: AgentStep[]; summary?: string; raw?: unknown }

const KNOWN_ACTIONS = new Set<ActionPayload['type']>([
  'EXECUTE_API',
  'HTTP_GET',
  'HTTP_POST',
  'HTTP_PUT',
  'HTTP_DELETE',
  'UPLOAD_FILE',
  'USE_ENV',
  'CUSTOM',
  'BROWSER_NAVIGATE',
  'BROWSER_OPEN_TAB',
  'BROWSER_FIND',
  'BROWSER_CLICK',
  'BROWSER_INPUT',
  'BROWSER_SCROLL',
  'BROWSER_SELECT',
  'BROWSER_HOVER',
  'BROWSER_SCREENSHOT',
  'BROWSER_GET_DOM',
  'BROWSER_GET_TEXT',
  'PARSE_PAGE',
  'EXTRACT_ENTITIES',
  'SUMMARIZE_PAGE',
  'BROWSER_OPEN_MULTIPLE_TABS',
  'BROWSER_SWITCH_TAB',
  'BROWSER_LIST_TABS',
  'BROWSER_RELOAD',
  'BROWSER_BACK',
  'BROWSER_FORWARD',
  'BROWSER_CLOSE_TAB',
  'DOWNLOAD_FILE',
  'READ_FILE',
  'WRITE_FILE',
  'LIST_FILES',
  'PLAN',
  'THINK',
  'VALIDATE',
  'GET_COOKIES',
  'SET_COOKIES',
  'CLEAR_COOKIES',
  'GET_LOCAL_STORAGE',
  'WAIT',
  'LOG',
  'NOTIFY',
])

function toStrictStep(input: unknown, index: number): AgentStep | null {
  const step = input as
    | {
        id?: unknown
        action?: unknown
        payload?: unknown
        idempotent?: unknown
        requiresConfirmation?: unknown
      }
    | undefined

  if (!step) return null

  let action: ActionPayload | null = null
  if (typeof step.action === 'string') {
    const actionType = step.action as ActionPayload['type']
    if (!KNOWN_ACTIONS.has(actionType)) return null
    action = { type: actionType, payload: step.payload ?? {} }
  } else if (typeof step.action === 'object' && step.action) {
    const candidate = step.action as ActionPayload
    if (!KNOWN_ACTIONS.has(candidate.type)) return null
    action = { type: candidate.type, payload: candidate.payload ?? {} }
  } else if ((step as any).type) {
    const candidate = step as unknown as ActionPayload
    if (!KNOWN_ACTIONS.has(candidate.type)) return null
    action = { type: candidate.type, payload: candidate.payload ?? {} }
  }

  if (!action) return null

  return {
    id: typeof step.id === 'string' && step.id.trim() ? step.id : `step-${index + 1}`,
    action,
    idempotent: step.idempotent !== false,
    requiresConfirmation: step.requiresConfirmation === true,
  }
}

function validateStructuredPlan(steps: AgentStep[]): AgentStep[] {
  if (!Array.isArray(steps) || steps.length === 0) {
    return []
  }

  const ids = new Set<string>()
  const out: AgentStep[] = []
  for (const step of steps) {
    if (!step?.id || ids.has(step.id)) {
      continue
    }
    ids.add(step.id)
    out.push(step)
  }
  return out
}

export async function generatePlanFromAI(
  input: string,
  config: AIConfig,
  messages: Array<{ role: 'user' | 'assistant'; content: string }>,
  browserContext: BrowserContext | null,
  debugMode = false,
  memory?: { shortTerm?: MemoryAPI; longTerm?: MemoryAPI },
): Promise<AgentPlan> {
  // incorporate short-term and long-term memory into messages for planning
  const augmentedMessages = messages.slice()

  if (memory?.shortTerm) {
    try {
      const recent = await memory.shortTerm.getMemory({ limit: 20 })
      if (recent.length > 0) {
        const summary = recent
          .map((e) => `${new Date(e.createdAt).toISOString()} ${e.type}: ${JSON.stringify(e.data)}`)
          .join('\n')
        augmentedMessages.push({ role: 'assistant', content: `Short-term memory:\n${summary}` })
      }
    } catch {
      // ignore memory errors
    }
  }

  if (memory?.longTerm) {
    try {
      const longs = await memory.longTerm.getMemory({ limit: 8 })
      if (longs.length > 0) {
        const summary = longs
          .map((e) => `${new Date(e.createdAt).toISOString()} ${e.type}: ${JSON.stringify(e.data)}`)
          .join('\n')
        augmentedMessages.push({ role: 'assistant', content: `Long-term memory (important):\n${summary}` })
      }
    } catch {
      // ignore memory errors
    }
  }

  const aiResponse: AIResponse = await processWithProvider(input, config, augmentedMessages, browserContext, debugMode)

  // If the AI returned structured actions already, use them.
  if (aiResponse.actions && aiResponse.actions.length > 0) {
    const strict = validateStructuredPlan(
      aiResponse.actions.map((a, i) => ({ id: `step-${i + 1}`, action: a, idempotent: true, requiresConfirmation: false })),
    )
    return {
      steps: strict,
      raw: aiResponse,
    }
  }

  if (aiResponse.action) {
    const strict = validateStructuredPlan([{ id: 'step-1', action: aiResponse.action, idempotent: true, requiresConfirmation: false }])
    return { steps: strict, raw: aiResponse }
  }

  // Fallback: try to parse a plan from a textual message (JSON with steps)
  if (aiResponse.message) {
    try {
      const parsed = JSON.parse(aiResponse.message) as { steps?: Array<unknown> }
      if (parsed?.steps && Array.isArray(parsed.steps)) {
        const steps = validateStructuredPlan(
          parsed.steps
            .map((s, i) => toStrictStep(s, i))
            .filter((s): s is AgentStep => Boolean(s)),
        )

        if (steps.length > 0) {
          return { steps, raw: aiResponse }
        }
      }
    } catch {
      // ignore parse errors — return empty plan below
    }
  }

  return { steps: [], raw: aiResponse, summary: aiResponse.message }
}
