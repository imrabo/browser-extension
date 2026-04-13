import type { ActionPayload } from './types'

export function normalizeAIResponse(
  raw: string,
  options?: { mode?: 'strict' | 'tolerant'; debug?: boolean },
): { action?: ActionPayload; actions?: ActionPayload[]; message?: string } {
  const cleanedText = cleanText(raw)
  const mode = options?.mode || 'tolerant'

  if (options?.debug) {
    console.info('[Imrabo][Normalizer] raw', raw)
    console.info('[Imrabo][Normalizer] cleaned', cleanedText)
  }

  const attempts = mode === 'strict' ? [raw] : [raw, cleanedText, extractLargestJsonBlock(cleanedText)]

  for (const attempt of attempts) {
    const parsed = tryParseJson(attempt)
    if (!parsed.ok) {
      continue
    }

    const normalized = toNormalized(parsed.value)
    if (normalized) {
      if (options?.debug) {
        console.info('[Imrabo][Normalizer] final', normalized)
      }
      return normalized
    }
  }

  const fallback = { message: cleanedText || 'Something went wrong. Please try again.' }
  if (options?.debug) {
    console.info('[Imrabo][Normalizer] final', fallback)
  }
  return fallback
}

function tryParseJson(input: string): { ok: true; value: unknown } | { ok: false } {
  try {
    let parsed: unknown = JSON.parse(input)

    if (typeof parsed === 'string') {
      parsed = JSON.parse(parsed)
    }

    return { ok: true, value: parsed }
  } catch {
    return { ok: false }
  }
}

function toNormalized(parsed: unknown): { action?: ActionPayload; actions?: ActionPayload[]; message?: string } | null {
  if (!parsed || typeof parsed !== 'object') {
    return null
  }

  const payload = parsed as { action?: unknown; actions?: unknown; message?: unknown }

  if (Array.isArray(payload.actions)) {
    const actions = payload.actions.filter(isActionPayload)
    if (actions.length > 0) {
      return { actions }
    }
  }

  if (payload.action && isActionPayload(payload.action)) {
    return { action: payload.action }
  }

  if (typeof payload.message === 'string' && payload.message.trim()) {
    return { message: payload.message.trim() }
  }

  return null
}

function cleanText(raw: string): string {
  const trimmed = raw.trim()
  const noFence = trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim()
  const firstBrace = noFence.indexOf('{')
  const lastBrace = noFence.lastIndexOf('}')

  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return noFence.slice(firstBrace, lastBrace + 1).trim()
  }

  return noFence
}

function isActionPayload(value: unknown): value is ActionPayload {
  if (!value || typeof value !== 'object') {
    return false
  }

  const action = value as { type?: unknown; payload?: unknown }
  return (
    typeof action.type === 'string' &&
    (SUPPORTED_ACTION_TYPES as readonly string[]).includes(action.type) &&
    'payload' in action
  )
}

function extractLargestJsonBlock(value: string): string {
  const trimmed = value.trim()
  const firstBrace = trimmed.indexOf('{')
  const lastBrace = trimmed.lastIndexOf('}')

  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1)
  }

  return trimmed
}

const SUPPORTED_ACTION_TYPES = [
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
] as const
