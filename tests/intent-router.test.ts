import { describe, expect, it } from 'vitest'
import {
  enforceIntentActionConsistency,
  isBrowserIntent,
  routeDeterministicAction,
} from '../utils/intent-router'

describe('intent-router', () => {
  it('routes navigate prompt to browser navigate action', () => {
    const action = routeDeterministicAction('navigate to Nagpur')
    expect(action?.type).toBe('BROWSER_NAVIGATE')
    expect((action?.payload as { url?: string }).url).toContain('google.com/search')
    expect((action?.payload as { url?: string }).url).toContain('Nagpur')
  })

  it('routes reload prompt to browser reload action', () => {
    const action = routeDeterministicAction('reload this page')
    expect(action?.type).toBe('BROWSER_RELOAD')
  })

  it('corrects api fallback for browser intent', () => {
    const corrected = enforceIntentActionConsistency('navigate to Nagpur', {
      action: {
        type: 'EXECUTE_API',
        payload: {
          method: 'GET',
          url: 'https://example.com',
        },
      },
    })

    expect(corrected.action?.type).toBe('BROWSER_NAVIGATE')
  })

  it('keeps api action for explicit api intent', () => {
    expect(isBrowserIntent('call weather api for nagpur')).toBe(false)

    const result = enforceIntentActionConsistency('call weather api for nagpur', {
      action: {
        type: 'EXECUTE_API',
        payload: {
          method: 'GET',
          url: 'https://api.weather.com',
        },
      },
    })

    expect(result.action?.type).toBe('EXECUTE_API')
  })
})
