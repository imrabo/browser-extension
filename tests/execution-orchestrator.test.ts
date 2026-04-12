import { beforeEach, describe, expect, it, vi } from 'vitest'
import { executeActionPipeline } from '../sidepanel/lib/execution-orchestrator'
import type { ActionPayload, ApiResponseData } from '../utils/types'

vi.mock('../sidepanel/lib/actionRunner', () => {
  return {
    executeAction: vi.fn(),
  }
})

import { executeAction } from '../sidepanel/lib/actionRunner'

const mockedExecuteAction = vi.mocked(executeAction)

const getAction = (): ActionPayload => ({
  type: 'EXECUTE_API',
  payload: {
    method: 'GET',
    url: 'https://jsonplaceholder.typicode.com/users',
  },
})

beforeEach(() => {
  mockedExecuteAction.mockReset()
})

describe('executeActionPipeline', () => {
  it('executes when safe and confirmed', async () => {
    const response: ApiResponseData = {
      ok: true,
      status: 200,
      statusText: 'OK',
      elapsedMs: 30,
      headers: {},
      body: [{ id: 1 }],
      rawBody: '[{"id":1}]',
      requestId: 'req-1',
    }

    mockedExecuteAction.mockResolvedValue(response)

    const result = await executeActionPipeline(getAction(), {
      environment: {},
      security: {
        allowedDomains: [],
        confirmDangerous: false,
        allowLocalhost: false,
      },
      settings: { debugMode: false },
      confirm: () => true,
    })

    expect(result.executed).toBe(true)
    expect(result.response?.status).toBe(200)
    expect(mockedExecuteAction).toHaveBeenCalledTimes(1)
  })

  it('cancels when confirmation denied', async () => {
    const action: ActionPayload = {
      type: 'EXECUTE_API',
      payload: {
        method: 'DELETE',
        url: 'https://api.example.com/users',
      },
    }

    const result = await executeActionPipeline(action, {
      environment: {},
      security: {
        allowedDomains: [],
        confirmDangerous: true,
        allowLocalhost: false,
      },
      settings: { debugMode: false },
      confirm: () => false,
    })

    expect(result.cancelled).toBe(true)
    expect(result.executed).toBe(false)
    expect(mockedExecuteAction).not.toHaveBeenCalled()
  })
})
