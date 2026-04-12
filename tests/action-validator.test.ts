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
})
