import type { ActionPayload } from './types'

export function normalizeAIResponse(
  raw: string,
  options?: { mode?: 'strict' | 'tolerant'; debug?: boolean },
): { action?: ActionPayload; message?: string } {
  const cleanedText = cleanText(raw)
  const mode = options?.mode || 'tolerant'

  if (options?.debug) {
    console.info('[Imrabo][Normalizer] raw', raw)
    console.info('[Imrabo][Normalizer] cleaned', cleanedText)
  }

  const attempts = mode === 'strict' ? [raw] : [raw, cleanedText]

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

function toNormalized(parsed: unknown): { action?: ActionPayload; message?: string } | null {
  if (!parsed || typeof parsed !== 'object') {
    return null
  }

  const payload = parsed as { action?: unknown; message?: unknown }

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
    ['EXECUTE_API', 'UPLOAD_FILE', 'USE_ENV', 'CUSTOM'].includes(action.type) &&
    'payload' in action
  )
}
