import type { ActionPayload, SecurityConfig } from './types'
import { validateAction } from './action-validator'

export type ActionRisk = 'low' | 'medium' | 'high'

export interface ActionPlan {
  action: ActionPayload
  risk: ActionRisk
  summary: string
  requiresConfirmation: boolean
  confirmationReason?: string
}

export function planAction(
  action: ActionPayload,
  options: {
    security: SecurityConfig
    environment: Record<string, string>
  },
): ActionPlan {
  const validated = validateAction(action, options.security, options.environment)

  const risk = inferRisk(validated.action)
  const summary = buildSummary(validated.action)

  return {
    action: validated.action,
    risk,
    summary,
    requiresConfirmation: validated.requiresConfirmation || risk === 'high',
    confirmationReason: validated.confirmationReason,
  }
}

function inferRisk(action: ActionPayload): ActionRisk {
  if (action.type === 'BROWSER_CLOSE_TAB' || action.type === 'CLEAR_COOKIES' || action.type === 'SET_COOKIES') {
    return 'medium'
  }

  if (
    action.type === 'EXECUTE_API' ||
    action.type === 'HTTP_GET' ||
    action.type === 'HTTP_POST' ||
    action.type === 'HTTP_PUT' ||
    action.type === 'HTTP_DELETE'
  ) {
    const payload = action.payload as { method?: string }
    const method = action.type === 'EXECUTE_API' ? payload.method || 'GET' : action.type.replace('HTTP_', '')

    if (method === 'DELETE') {
      return 'high'
    }

    if (method === 'PUT' || method === 'POST') {
      return 'medium'
    }

    return 'low'
  }

  return 'low'
}

function buildSummary(action: ActionPayload): string {
  if (action.type === 'EXECUTE_API') {
    const payload = action.payload as { method?: string; url?: string }
    return `Planned ${payload.method || 'GET'} ${payload.url || ''}`.trim()
  }

  if (
    action.type === 'HTTP_GET' ||
    action.type === 'HTTP_POST' ||
    action.type === 'HTTP_PUT' ||
    action.type === 'HTTP_DELETE'
  ) {
    const payload = action.payload as { url?: string }
    return `Planned ${action.type.replace('HTTP_', '')} ${payload.url || ''}`.trim()
  }

  if (action.type === 'BROWSER_NAVIGATE' || action.type === 'BROWSER_OPEN_TAB') {
    const payload = action.payload as { url?: string; query?: string }
    return `Planned browser navigation to ${payload.url || payload.query || 'target'}`
  }

  if (action.type === 'BROWSER_RELOAD') {
    return 'Planned browser reload'
  }

  if (action.type === 'BROWSER_BACK') {
    return 'Planned browser back navigation'
  }

  if (action.type === 'BROWSER_FORWARD') {
    return 'Planned browser forward navigation'
  }

  if (action.type === 'BROWSER_CLOSE_TAB') {
    return 'Planned browser tab close'
  }

  return `Planned ${action.type}`
}
