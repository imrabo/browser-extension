import { describe, expect, it } from 'vitest'
import {
  enforceIntentActionConsistency,
  isBrowserIntent,
  routeDeterministicAction,
} from '../utils/intent-router'

describe('intent-router', () => {
  it('routes domain prompt to browser navigate action', () => {
    const action = routeDeterministicAction('open x.com')
    expect(action?.type).toBe('BROWSER_NAVIGATE')
    expect((action?.payload as { url?: string }).url).toContain('https://x.com')
  })

  it('routes reload prompt to browser reload action', () => {
    const action = routeDeterministicAction('reload this page')
    expect(action?.type).toBe('BROWSER_RELOAD')
  })

  it('keeps explicit search for browser intent fallback', () => {
    const corrected = enforceIntentActionConsistency('search for Nagpur', {
      action: {
        type: 'EXECUTE_API',
        payload: {
          method: 'GET',
          url: 'https://example.com',
        },
      },
    })

    expect(corrected.action?.type).toBe('BROWSER_NAVIGATE')
    expect((corrected.action?.payload as { url?: string }).url).toContain('google.com/search')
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
