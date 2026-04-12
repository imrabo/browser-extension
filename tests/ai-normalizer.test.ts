import { describe, expect, it } from 'vitest'
import { normalizeAIResponse } from '../utils/ai-normalizer'

describe('normalizeAIResponse', () => {
  it('parses valid JSON action', () => {
    const raw = JSON.stringify({
      action: {
        type: 'EXECUTE_API',
        payload: { method: 'GET', url: 'https://jsonplaceholder.typicode.com/users' },
      },
    })

    const result = normalizeAIResponse(raw)
    expect(result.action?.type).toBe('EXECUTE_API')
  })

  it('parses stringified JSON payload', () => {
    const raw = JSON.stringify(
      JSON.stringify({
        action: {
          type: 'EXECUTE_API',
          payload: { method: 'GET', url: 'https://jsonplaceholder.typicode.com/posts' },
        },
      }),
    )

    const result = normalizeAIResponse(raw)
    expect(result.action?.type).toBe('EXECUTE_API')
  })

  it('parses fenced markdown JSON', () => {
    const raw = '```json\n{"message":"hello from model"}\n```'
    const result = normalizeAIResponse(raw)

    expect(result.message).toBe('hello from model')
  })

  it('falls back to plain text when invalid JSON', () => {
    const raw = '{ action: invalid json }'
    const result = normalizeAIResponse(raw)

    expect(typeof result.message).toBe('string')
    expect(result.action).toBeUndefined()
  })

  it('supports strict mode for OpenAI-like outputs', () => {
    const raw = '```json\n{"message":"strict should not clean"}\n```'
    const strict = normalizeAIResponse(raw, { mode: 'strict' })

    expect(strict.action).toBeUndefined()
    expect(strict.message).toContain('strict should not clean')
  })
})
