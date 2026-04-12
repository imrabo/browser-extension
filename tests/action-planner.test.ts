import { describe, expect, it } from 'vitest'
import { planAction } from '../utils/action-planner'
import type { ActionPayload } from '../utils/types'

describe('planAction', () => {
  it('creates high-risk plan for DELETE', () => {
    const action: ActionPayload = {
      type: 'EXECUTE_API',
      payload: {
        method: 'DELETE',
        url: 'https://api.example.com/users',
      },
    }

    const plan = planAction(action, {
      environment: {},
      security: {
        allowedDomains: [],
        confirmDangerous: true,
        allowLocalhost: false,
      },
    })

    expect(plan.risk).toBe('high')
    expect(plan.requiresConfirmation).toBe(true)
    expect(plan.summary).toContain('DELETE')
  })

  it('creates low-risk plan for non-execute actions', () => {
    const action: ActionPayload = {
      type: 'CUSTOM',
      payload: { label: 'noop' },
    }

    const plan = planAction(action, {
      environment: {},
      security: {
        allowedDomains: [],
        confirmDangerous: true,
        allowLocalhost: false,
      },
    })

    expect(plan.risk).toBe('low')
    expect(plan.summary).toContain('CUSTOM')
  })
})
