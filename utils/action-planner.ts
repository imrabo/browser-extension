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
  if (action.type !== 'EXECUTE_API') {
    return 'low'
  }

  const payload = action.payload as { method?: string }
  const method = payload.method || 'GET'

  if (method === 'DELETE') {
    return 'high'
  }

  if (method === 'PUT' || method === 'POST') {
    return 'medium'
  }

  return 'low'
}

function buildSummary(action: ActionPayload): string {
  if (action.type !== 'EXECUTE_API') {
    return `Planned ${action.type}`
  }

  const payload = action.payload as { method?: string; url?: string }
  return `Planned ${payload.method || 'GET'} ${payload.url || ''}`.trim()
}
