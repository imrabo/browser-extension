import type { AIResponse, ActionPayload } from './types'

const BROWSER_NAVIGATION_PATTERN = /\b(navigate(?:\s+to)?|go\s+to|visit|open)\b/i
const URL_PATTERN = /(https?:\/\/[^\s]+|www\.[^\s]+)/i

export function isBrowserIntent(input: string): boolean {
  const text = input.trim().toLowerCase()
  if (!text) {
    return false
  }

  const apiSignal = /(api|endpoint|http\b|https\b|curl\b|webhook|rest\b|graphql\b|postman\b)/i.test(text)
  const browserSignal =
    BROWSER_NAVIGATION_PATTERN.test(text) ||
    /\b(tab|click|type|input|scroll|hover|reload|back|forward|dom|page|browser)\b/i.test(text)

  if (apiSignal && !browserSignal) {
    return false
  }

  return browserSignal
}

export function routeDeterministicAction(input: string): ActionPayload | null {
  const text = input.trim()
  if (!text) {
    return null
  }

  if (/\breload\b/i.test(text)) {
    return { type: 'BROWSER_RELOAD', payload: {} }
  }

  if (/\b(go\s+)?back\b/i.test(text)) {
    return { type: 'BROWSER_BACK', payload: {} }
  }

  if (/\b(go\s+)?forward\b/i.test(text)) {
    return { type: 'BROWSER_FORWARD', payload: {} }
  }

  if (/\b(list|show)\b.*\btabs\b/i.test(text)) {
    return { type: 'BROWSER_LIST_TABS', payload: {} }
  }

  if (/\bclose\b.*\btab\b/i.test(text)) {
    return { type: 'BROWSER_CLOSE_TAB', payload: {} }
  }

  if (!BROWSER_NAVIGATION_PATTERN.test(text)) {
    return null
  }

  const url = extractUrl(text)
  const query = extractNavigationQuery(text)

  const targetUrl = url || buildSearchUrl(query || text)
  if (!targetUrl) {
    return null
  }

  const openInNewTab = /\bnew\s+tab\b/i.test(text)
  if (openInNewTab) {
    return {
      type: 'BROWSER_OPEN_TAB',
      payload: { url: targetUrl, newTab: true },
    }
  }

  return {
    type: 'BROWSER_NAVIGATE',
    payload: { url: targetUrl },
  }
}

export function enforceIntentActionConsistency(input: string, aiResponse: AIResponse): AIResponse {
  if (!isBrowserIntent(input)) {
    return aiResponse
  }

  if (aiResponse.action && isHttpLikeActionType(aiResponse.action.type)) {
    const routed = routeDeterministicAction(input)
    if (!routed) {
      throw new Error('Wrong action type selected for browser intent')
    }

    return { action: routed }
  }

  if (Array.isArray(aiResponse.actions) && aiResponse.actions.length > 0) {
    const hasBrowserAction = aiResponse.actions.some((action) => !isHttpLikeActionType(action.type))
    const hasHttpAction = aiResponse.actions.some((action) => isHttpLikeActionType(action.type))

    if (!hasBrowserAction && hasHttpAction) {
      const routed = routeDeterministicAction(input)
      if (!routed) {
        throw new Error('Wrong action type selected for browser intent')
      }

      return { actions: [routed] }
    }
  }

  if (!aiResponse.action && (!aiResponse.actions || aiResponse.actions.length === 0)) {
    const routed = routeDeterministicAction(input)
    if (routed) {
      return { action: routed }
    }
  }

  return aiResponse
}

export function isHttpLikeActionType(type: ActionPayload['type']): boolean {
  return (
    type === 'EXECUTE_API' ||
    type === 'HTTP_GET' ||
    type === 'HTTP_POST' ||
    type === 'HTTP_PUT' ||
    type === 'HTTP_DELETE'
  )
}

function extractUrl(text: string): string | null {
  const match = text.match(URL_PATTERN)
  if (!match) {
    return null
  }

  const candidate = match[1]
  const normalized = candidate.startsWith('www.') ? `https://${candidate}` : candidate
  try {
    const parsed = new URL(normalized)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null
    }

    return parsed.toString()
  } catch {
    return null
  }
}

function extractNavigationQuery(text: string): string {
  const match = text.match(/(?:navigate(?:\s+to)?|go\s+to|visit|open)\s+(.+)$/i)
  if (!match || !match[1]) {
    return ''
  }

  return match[1].trim()
}

function buildSearchUrl(query: string): string {
  const cleaned = query.trim()
  if (!cleaned) {
    return ''
  }

  return `https://www.google.com/search?q=${encodeURIComponent(cleaned)}`
}
