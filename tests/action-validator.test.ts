import { describe, expect, it } from 'vitest'
import { validateAction } from '../utils/action-validator'
import type { ActionPayload, SecurityConfig } from '../utils/types'

const openSecurity: SecurityConfig = {
  allowedDomains: [],
  confirmDangerous: true,
  allowLocalhost: false,
}

describe('validateAction', () => {
  it('accepts safe GET request', () => {
    const action: ActionPayload = {
      type: 'EXECUTE_API',
      payload: {
        method: 'GET',
        url: 'https://jsonplaceholder.typicode.com/users',
      },
    }

    const validated = validateAction(action, openSecurity, {})
    expect(validated.action.type).toBe('EXECUTE_API')
    expect(validated.requiresConfirmation).toBe(true)
  })

  it('requires confirmation for DELETE', () => {
    const action: ActionPayload = {
      type: 'EXECUTE_API',
      payload: {
        method: 'DELETE',
        url: 'https://api.example.com/users',
      },
    }

    const validated = validateAction(action, openSecurity, {})
    expect(validated.requiresConfirmation).toBe(true)
  })

  it('blocks unknown domain when allowlist is configured', () => {
    const action: ActionPayload = {
      type: 'EXECUTE_API',
      payload: {
        method: 'GET',
        url: 'https://random-malicious-site.xyz/data',
      },
    }

    const security: SecurityConfig = {
      allowedDomains: ['jsonplaceholder.typicode.com'],
      confirmDangerous: true,
      allowLocalhost: false,
    }

    expect(() => validateAction(action, security, {})).toThrow(/not allowed by security policy/)
  })

  it('blocks private network IPs by default', () => {
    const action: ActionPayload = {
      type: 'EXECUTE_API',
      payload: {
        method: 'GET',
        url: 'http://192.168.1.41:1234/data',
      },
    }

    expect(() => validateAction(action, openSecurity, {})).toThrow(/not allowed by security policy/)
  })

  it('allows explicit private IP allowlist', () => {
    const action: ActionPayload = {
      type: 'EXECUTE_API',
      payload: {
        method: 'GET',
        url: 'http://192.168.1.41:1234/data',
      },
    }

    const security: SecurityConfig = {
      allowedDomains: ['192.168.1.41'],
      confirmDangerous: true,
      allowLocalhost: false,
    }

    const validated = validateAction(action, security, {})
    expect(validated.action.type).toBe('EXECUTE_API')
  })

  it('sanitizes blocked headers', () => {
    const action: ActionPayload = {
      type: 'EXECUTE_API',
      payload: {
        method: 'GET',
        url: 'https://jsonplaceholder.typicode.com/users',
        headers: {
          Host: 'evil.com',
          Authorization: 'Bearer abc',
        },
      },
    }

    const validated = validateAction(action, openSecurity, {})
    const payload = validated.action.payload as { headers?: Record<string, string> }
    expect(payload.headers?.Host).toBeUndefined()
    expect(payload.headers?.Authorization).toBe('Bearer abc')
  })

  it('normalizes browser navigation queries into safe URLs', () => {
    const action: ActionPayload = {
      type: 'BROWSER_NAVIGATE',
      payload: {
        query: 'navigate to Nagpur',
      },
    }

    const validated = validateAction(action, openSecurity, {})
    expect(validated.action.type).toBe('BROWSER_NAVIGATE')

    const payload = validated.action.payload as { url?: string }
    expect(payload.url).toContain('google.com/search')
    expect(payload.url).toContain('navigate%20to%20Nagpur')
  })

  it('asks for confirmation when closing a browser tab', () => {
    const action: ActionPayload = {
      type: 'BROWSER_CLOSE_TAB',
      payload: {},
    }

    const validated = validateAction(action, openSecurity, {})
    expect(validated.requiresConfirmation).toBe(true)
  })

  it('rejects api action for browser intent source text', () => {
    const action: ActionPayload = {
      type: 'EXECUTE_API',
      payload: {
        method: 'GET',
        url: 'https://api.example.com',
      },
    }

    expect(() => validateAction(action, openSecurity, {}, 'navigate to nagpur')).toThrow(
      /browser intent cannot use API actions/,
    )
  })
})
