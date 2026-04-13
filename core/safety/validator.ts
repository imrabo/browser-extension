import type { ActionPayload, SecurityConfig } from '../../utils/types'
import { SENSITIVE_ACTIONS, DEFAULT_ALLOWED_ACTIONS, UNSAFE_SELECTOR_PATTERNS, SUSPICIOUS_PAYLOAD_PATTERNS } from './rules'

export class SafetyError extends Error {
  reason: string
  details?: unknown
  constructor(reason: string, details?: unknown) {
    super(reason)
    this.reason = reason
    this.details = details
    this.name = 'SafetyError'
  }
}

function containsUnsafeSelector(selector: string): boolean {
  for (const rx of UNSAFE_SELECTOR_PATTERNS) {
    if (rx.test(selector)) return true
  }
  return false
}

function payloadContainsSuspicious(payload: unknown): boolean {
  try {
    const s = JSON.stringify(payload)
    for (const rx of SUSPICIOUS_PAYLOAD_PATTERNS) {
      if (rx.test(s)) return true
    }
  } catch {
    // ignore
  }
  return false
}

export function validateActionSafety(action: ActionPayload, security?: SecurityConfig) {
  const sec = security ?? { allowedDomains: [], confirmDangerous: true, allowLocalhost: false }

  // 1) Allowed actions list
  if (sec.allowedActions && Array.isArray(sec.allowedActions) && sec.allowedActions.length > 0) {
    if (!sec.allowedActions.includes(action.type)) {
      throw new SafetyError('action_not_allowed', { actionType: action.type })
    }
  } else {
    // if not explicitly permitted, ensure the action is in DEFAULT_ALLOWED_ACTIONS or not sensitive
    if (!DEFAULT_ALLOWED_ACTIONS.has(action.type) && SENSITIVE_ACTIONS.has(action.type)) {
      throw new SafetyError('sensitive_action_blocked', { actionType: action.type })
    }
  }

  // 2) Check selectors for unsafe patterns
  if (
    action.type === 'BROWSER_CLICK' ||
    action.type === 'BROWSER_INPUT' ||
    action.type === 'BROWSER_SELECT' ||
    action.type === 'BROWSER_HOVER' ||
    action.type === 'BROWSER_FIND' ||
    action.type === 'BROWSER_GET_DOM' ||
    action.type === 'BROWSER_GET_TEXT'
  ) {
    const payload = action.payload as any
    const selector = payload?.selector
    if (typeof selector !== 'string' || selector.trim().length === 0) {
      throw new SafetyError('invalid_selector', { selector })
    }

    if (containsUnsafeSelector(selector)) {
      throw new SafetyError('unsafe_selector', { selector })
    }
  }

  // 3) Check URLs for host allowlist when relevant
  if (action.type === 'BROWSER_NAVIGATE' || action.type === 'BROWSER_OPEN_TAB' || action.type === 'DOWNLOAD_FILE' || action.type.startsWith('HTTP_') || action.type === 'EXECUTE_API') {
    const payload: any = action.payload || {}
    const url = payload.url || payload.path
    if (typeof url === 'string' && url.trim()) {
      try {
        const parsed = new URL(url)
        const host = parsed.hostname.toLowerCase()
        if (Array.isArray(sec.allowedDomains) && sec.allowedDomains.length > 0) {
          const allowed = sec.allowedDomains.some((rule) => host === rule || host.endsWith(`.${rule}`))
          if (!allowed) {
            throw new SafetyError('domain_not_allowed', { host })
          }
        }
      } catch {
        // ignore non-URL values here; other validators will catch invalid URLs
      }
    }
  }

  // 4) Sensitive action extra checks
  if (SENSITIVE_ACTIONS.has(action.type)) {
    // require explicit allowlist to perform sensitive operations
    if (!Array.isArray(sec.allowedActions) || !sec.allowedActions.includes(action.type)) {
      throw new SafetyError('sensitive_action_requires_allow', { actionType: action.type })
    }
  }

  // 5) Suspicious payloads
  if (payloadContainsSuspicious(action.payload)) {
    throw new SafetyError('suspicious_payload', { payload: action.payload })
  }

  // If all checks passed, return true
  return true
}
