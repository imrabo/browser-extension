import type { ActionPayload, ApiResponseData } from '../../utils/types'

export type AutomationState = {
  currentTabId?: number
  currentUrl?: string
  lastActionResult?: ApiResponseData | null
  domSnapshot?: string
}

export type QueueExecutionResult = {
  action: ActionPayload
  response: ApiResponseData | null
}

export async function runActionQueue(
  actions: ActionPayload[],
  options: {
    execute: (action: ActionPayload) => Promise<ApiResponseData | null>
    initialState?: AutomationState
    retries?: number
    timeoutMs?: number
    backoffMs?: number
    onActionStart?: (index: number, action: ActionPayload, state: AutomationState) => void
    onActionSuccess?: (
      index: number,
      action: ActionPayload,
      response: ApiResponseData | null,
      state: AutomationState,
    ) => void
    onActionFailure?: (
      index: number,
      action: ActionPayload,
      error: unknown,
      attempt: number,
      state: AutomationState,
    ) => void
  },
): Promise<{ state: AutomationState; results: QueueExecutionResult[] }> {
  const retries = options.retries ?? 2
  const timeoutMs = options.timeoutMs ?? 25000
  const backoffMs = options.backoffMs ?? 350
  const state: AutomationState = { ...(options.initialState || {}) }
  const results: QueueExecutionResult[] = []

  for (let index = 0; index < actions.length; index += 1) {
    const action = actions[index]
    options.onActionStart?.(index, action, state)

    let attempt = 0
    let lastError: unknown = null

    while (attempt <= retries) {
      try {
        const response = await withTimeout(options.execute(action), timeoutMs)
        state.lastActionResult = response

        const responseBody = response?.body as
          | {
              tabId?: number
              switchedTo?: number
              closedTabId?: number
              url?: string
              html?: string
            }
          | undefined

        if (typeof responseBody?.tabId === 'number') {
          state.currentTabId = responseBody.tabId
        }

        if (typeof responseBody?.switchedTo === 'number') {
          state.currentTabId = responseBody.switchedTo
        }

        if (typeof responseBody?.url === 'string') {
          state.currentUrl = responseBody.url
        }

        if (typeof responseBody?.html === 'string') {
          state.domSnapshot = responseBody.html.slice(0, 20000)
        }

        if (typeof responseBody?.closedTabId === 'number' && state.currentTabId === responseBody.closedTabId) {
          state.currentTabId = undefined
        }

        results.push({ action, response })
        options.onActionSuccess?.(index, action, response, state)
        break
      } catch (error) {
        lastError = error
        options.onActionFailure?.(index, action, error, attempt + 1, state)
        attempt += 1
        if (attempt > retries) {
          throw error
        }
        await delay(backoffMs * attempt)
      }
    }

    if (lastError && results.length !== index + 1) {
      throw lastError
    }
  }

  return { state, results }
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timeoutHandle: ReturnType<typeof setTimeout> | undefined

  try {
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutHandle = setTimeout(() => reject(new Error(`Action timed out after ${timeoutMs}ms`)), timeoutMs)
    })

    return await Promise.race([promise, timeoutPromise])
  } finally {
    if (timeoutHandle) {
      clearTimeout(timeoutHandle)
    }
  }
}

async function delay(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms))
}
