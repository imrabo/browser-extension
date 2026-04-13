import { validateAction } from '../utils/action-validator'
import { isHttpLikeActionType } from '../utils/intent-router'
import type { AgentExecutor } from '../core/agent/executor'
import { ShortTermMemory } from '../core/agent/memory/shortTerm'
import { createChromeLongTermMemory } from './handlers/chromeLongTermMemory'
import { getPersistedImraboState } from '../utils/storage'
import { DEFAULT_SECURITY_CONFIG } from '../utils/constants'
import { createTask, getTask, updateTask, findActiveTasks, claimTaskLock, releaseTaskLock } from './tasks'
import { evaluateStepResult } from '../core/agent/evaluator'
import { generatePlanFromAI } from '../core/agent/planner'
import { observeContext } from '../core/agent/context'
import type {
  ActionPayload,
  ApiExecutePayload,
  ApiResponseData,
  AIConfig,
  AppSettings,
  BrowserContext,
  RuntimeMessage,
  RuntimeResult,
} from '../utils/types'

const DEFAULT_TIMEOUT_MS = 15000
const VIRTUAL_FILE_PREFIX = 'imrabo.fs.'
const NOTIFICATION_ICON_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Yk5YxkAAAAASUVORK5CYII='

chrome.runtime.onInstalled.addListener(async () => {
  await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })
})

chrome.runtime.onMessage.addListener((message: RuntimeMessage, _, sendResponse) => {
  void handleMessage(message)
    .then((result) => sendResponse(result))
    .catch((error: unknown) => {
      sendResponse({
        ok: false,
        error: error instanceof Error ? error.message : 'Unhandled background error',
      })
    })

  return true
})

async function handleMessage(message: RuntimeMessage): Promise<RuntimeResult<unknown>> {
  if (message.type === 'EXECUTE_ACTION') {
    const validated = validateAction(
      message.payload.action,
      message.payload.security,
      message.payload.environment,
    )

    try {
      const { validateActionSafety } = await import('../core/safety/validator')
      validateActionSafety(validated.action, message.payload.security)
    } catch (sErr) {
      const { logSafetyEvent } = await import('./handlers/safetyLogger')
      const reason = sErr instanceof Error && (sErr as any).reason ? (sErr as any).reason : (sErr instanceof Error ? sErr.message : 'safety_rejected')
      await logSafetyEvent({ action: validated.action, reason, details: (sErr as any).details ?? null })
      return { ok: false, error: `safety_rejected: ${String(reason)}` }
    }

    if (isHttpLikeAction(validated.action.type)) {
      if (message.payload.settings.debugMode) {
        console.info('[Imrabo][Execution] actionType', validated.action.type)
      }

      const response = await executeApiAction(
        validated.action.payload as ApiExecutePayload,
        message.payload.settings.debugMode,
      )

      return {
        ok: true,
        data: response,
      }
    }

    const actionResult = await executeActionByType(validated.action, message.payload.environment)
    if (message.payload.settings.debugMode) {
      console.info('[Imrabo][Execution] actionType', validated.action.type)
    }

    return {
      ok: true,
      data: toActionResponse(validated.action.type, actionResult),
    }
  }

  if (message.type === 'START_TASK' || message.type === 'AI_PROCESS') {
    const payload = message.payload as {
      input: string
      config: AIConfig
      environment: Record<string, string>
      settings: AppSettings
      messages: Array<{ role: 'user' | 'assistant'; content: string }>
      browserContext?: BrowserContext | null
    }

    const context = payload.browserContext ?? (await observeContext())
    const shortTerm = new ShortTermMemory({ maxEntries: 300 })
    const longTerm = createChromeLongTermMemory({ maxEntries: 2000 })
    const longSnapshot = await longTerm.getMemory({ limit: 30 })

    // Seed planner with a stable short-term snapshot derived from recent conversation.
    for (const msg of payload.messages.slice(-20)) {
      await shortTerm.addMemory('conversation', msg)
    }
    const shortSnapshot = await shortTerm.getMemory({ limit: 50 })

    const plan = await generatePlanFromAI(
      payload.input,
      payload.config,
      payload.messages,
      context,
      payload.settings.debugMode,
      {
        shortTerm: {
          addMemory: async () => shortSnapshot[0]!,
          getMemory: async () => shortSnapshot,
          clearMemory: async () => undefined,
        },
        longTerm: {
          addMemory: async () => longSnapshot[0]!,
          getMemory: async () => longSnapshot,
          clearMemory: async () => undefined,
        },
      },
    )

    if (!plan.steps || plan.steps.length === 0) {
      return { ok: true, data: { message: plan.summary || 'No actionable plan generated.' } }
    }

    const task = await createTask({
      input: payload.input,
      config: payload.config,
      environment: payload.environment,
      settings: payload.settings,
      messages: payload.messages,
      browserContext: context,
      plan,
      memorySnapshot: {
        shortTerm: shortSnapshot,
        longTerm: longSnapshot,
      },
    })

    chrome.alarms.create(`${ALARM_PREFIX}${task.id}`, { when: Date.now() + 100 })
    notifyTaskUpdate(task.id, 'pending', 0, task.plan?.steps.length ?? 0, plan.summary)

    return {
      ok: true,
      data: {
        taskId: task.id,
        message: `Task created with ${task.plan?.steps.length ?? 0} step(s).`,
        steps: task.plan?.steps.length ?? 0,
      },
    }
  }

  if (message.type === 'GET_TASK_STATUS') {
    const task = await getTask(message.payload.taskId)
    if (!task) {
      return { ok: false, error: 'task_not_found' }
    }
    return {
      ok: true,
      data: {
        taskId: task.id,
        status: task.status,
        currentStep: task.currentStepIndex,
        totalSteps: task.plan?.steps.length ?? 0,
        lastError: task.lastError ?? null,
      },
    }
  }

  if (message.type === 'CANCEL_TASK') {
    const task = await getTask(message.payload.taskId)
    if (!task) {
      return { ok: false, error: 'task_not_found' }
    }

    if (task.status === 'completed' || task.status === 'failed' || task.status === 'cancelled') {
      return {
        ok: true,
        data: {
          taskId: task.id,
          status: task.status,
          currentStep: task.currentStepIndex,
          totalSteps: task.plan?.steps.length ?? 0,
        },
      }
    }

    const updated = await updateTask(task.id, {
      status: 'cancelled',
      lastError: 'cancelled_by_user',
    })
    await chrome.alarms.clear(`${ALARM_PREFIX}${task.id}`)
    notifyTaskUpdate(
      updated.id,
      'cancelled',
      updated.currentStepIndex,
      updated.plan?.steps.length ?? 0,
      'Cancelled by user',
      'cancelled_by_user',
    )

    return {
      ok: true,
      data: {
        taskId: updated.id,
        status: updated.status,
        currentStep: updated.currentStepIndex,
        totalSteps: updated.plan?.steps.length ?? 0,
      },
    }
  }

  return {
    ok: false,
    error: 'Unsupported runtime message type',
  }
}

function notifyTaskUpdate(
  taskId: string,
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled',
  currentStep: number,
  totalSteps: number,
  summary?: string,
  error?: string,
) {
  void chrome.runtime.sendMessage({
    type: status === 'completed' || status === 'failed' || status === 'cancelled' ? 'TASK_COMPLETE' : 'TASK_UPDATE',
    payload: {
      taskId,
      status,
      currentStep,
      totalSteps,
      summary,
      error,
      executedSteps: currentStep,
    },
  })
}

async function executeApiAction(
  payload: ApiExecutePayload,
  debugMode: boolean,
): Promise<ApiResponseData> {
  const requestId = crypto.randomUUID()
  const headers = new Headers(payload.headers ?? {})
  const timeoutMs = payload.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const retries = payload.retries ?? 0

  let attempt = 0
  let lastError: unknown = undefined

  while (attempt <= retries) {
    const startedAt = Date.now()
    const controller = new AbortController()
    const timeoutHandle = setTimeout(() => controller.abort(), timeoutMs)

    try {
      if (debugMode) {
        console.info('[Imrabo][Execution] request', {
          method: payload.method,
          url: payload.url,
          headers: redactHeaders(payload.headers || {}),
        })
      }

      const response = await fetch(payload.url, {
        method: payload.method,
        headers,
        body:
          payload.method === 'GET' || payload.method === 'DELETE'
            ? undefined
            : payload.body,
        signal: controller.signal,
      })

      clearTimeout(timeoutHandle)

      const rawBody = await response.text()
      let parsedBody: unknown = rawBody
      try {
        parsedBody = JSON.parse(rawBody)
      } catch {
        // Keep raw text body when not JSON.
      }

      const responseHeaders: Record<string, string> = {}
      response.headers.forEach((value, key) => {
        responseHeaders[key] = value
      })

      if (debugMode) {
        console.info('[Imrabo][Execution] response', {
          status: response.status,
          ok: response.ok,
          bodyPreview: rawBody.slice(0, 500),
        })
      }

      return {
        ok: response.ok,
        status: response.status,
        statusText: response.statusText,
        elapsedMs: Date.now() - startedAt,
        headers: responseHeaders,
        body: parsedBody,
        rawBody,
        requestId,
      }
    } catch (error) {
      clearTimeout(timeoutHandle)
      lastError = error
      attempt += 1
      if (attempt > retries) {
        break
      }
    }
  }

  throw new Error(lastError instanceof Error ? lastError.message : 'API execution failed')
}

async function executeActionByType(
  action: ActionPayload,
  environment: Record<string, string>,
): Promise<unknown> {
  const activeTab = await getActiveTab()

  switch (action.type) {
    case 'BROWSER_NAVIGATE':
    case 'BROWSER_OPEN_TAB': {
      const payload = action.payload as { url?: string; newTab?: boolean }
      if (!payload.url) {
        throw new Error('Missing browser navigation url')
      }

      if (action.type === 'BROWSER_OPEN_TAB' || payload.newTab) {
        const created = await chrome.tabs.create({ url: payload.url, active: true })
        if (created.id) {
          await waitForTabLoad(created.id, 15000)
        }
        return { tabId: created.id, url: payload.url, openedInNewTab: true }
      }

      if (!activeTab?.id) {
        throw new Error('No active browser tab found')
      }

      const updated = await chrome.tabs.update(activeTab.id, { url: payload.url, active: true })
      if (!updated?.id) {
        throw new Error('Could not update active tab')
      }
      await waitForTabLoad(updated.id, 15000)
      return { tabId: updated.id, url: payload.url, openedInNewTab: false }
    }

    case 'BROWSER_OPEN_MULTIPLE_TABS': {
      const payload = action.payload as { urls: string[] }
      const createdTabs = [] as Array<{ tabId?: number; url?: string }>
      for (const url of payload.urls) {
        const tab = await chrome.tabs.create({ url, active: false })
        if (tab.id) {
          await waitForTabLoad(tab.id, 15000)
        }
        createdTabs.push({ tabId: tab.id, url: tab.url })
      }
      return { opened: createdTabs.length, tabs: createdTabs }
    }

    case 'BROWSER_SWITCH_TAB': {
      const payload = action.payload as { tabId?: number; index?: number }
      if (typeof payload.tabId === 'number') {
        const tab = await chrome.tabs.update(payload.tabId, { active: true })
        if (!tab?.id) {
          throw new Error('Could not switch tab by id')
        }
        return { switchedTo: tab.id }
      }

      if (typeof payload.index === 'number') {
        const tabs = await chrome.tabs.query({ currentWindow: true })
        const sorted = tabs
          .filter((tab): tab is chrome.tabs.Tab & { index: number; id: number } => typeof tab.index === 'number' && typeof tab.id === 'number')
          .sort((a, b) => a.index - b.index)
        const selected = sorted[payload.index]
        if (!selected) {
          throw new Error('Requested tab index is out of range')
        }
        await chrome.tabs.update(selected.id, { active: true })
        return { switchedTo: selected.id }
      }

      throw new Error('BROWSER_SWITCH_TAB requires tabId or index')
    }

    case 'BROWSER_LIST_TABS': {
      const tabs = await chrome.tabs.query({ currentWindow: true })
      return tabs.map((tab) => ({
        id: tab.id,
        index: tab.index,
        title: tab.title,
        url: tab.url,
        active: tab.active,
      }))
    }

    case 'BROWSER_RELOAD': {
      if (!activeTab?.id) throw new Error('No active browser tab found')
      const payload = action.payload as { bypassCache?: boolean }
      await chrome.tabs.reload(activeTab.id, { bypassCache: Boolean(payload.bypassCache) })
      return { reloadedTabId: activeTab.id }
    }

    case 'BROWSER_BACK': {
      if (!activeTab?.id) throw new Error('No active browser tab found')
      await chrome.tabs.goBack(activeTab.id)
      return { navigated: 'back', tabId: activeTab.id }
    }

    case 'BROWSER_FORWARD': {
      if (!activeTab?.id) throw new Error('No active browser tab found')
      await chrome.tabs.goForward(activeTab.id)
      return { navigated: 'forward', tabId: activeTab.id }
    }

    case 'BROWSER_CLOSE_TAB': {
      if (!activeTab?.id) throw new Error('No active browser tab found')
      await chrome.tabs.remove(activeTab.id)
      return { closedTabId: activeTab.id }
    }

    case 'BROWSER_FIND': {
      if (!activeTab?.id) throw new Error('No active browser tab found')
      const payload = action.payload as { text: string; caseSensitive?: boolean }
      return runScriptInTab(activeTab.id, (text: string, caseSensitive: boolean | undefined) => {
        const target = caseSensitive ? document.body?.innerText || '' : (document.body?.innerText || '').toLowerCase()
        const needle = caseSensitive ? text : text.toLowerCase()
        return { found: target.includes(needle) }
      }, [payload.text, payload.caseSensitive])
    }

    case 'BROWSER_CLICK': {
      if (!activeTab?.id) throw new Error('No active browser tab found')
      const payload = action.payload as { selector: string }
      return runScriptInTab(activeTab.id, (selector: string) => {
        const element = document.querySelector(selector) as HTMLElement | null
        if (!element) {
          throw new Error(`Element not found: ${selector}`)
        }
        element.click()
        return { clicked: true, selector }
      }, [payload.selector])
    }

    case 'BROWSER_INPUT': {
      if (!activeTab?.id) throw new Error('No active browser tab found')
      const payload = action.payload as { selector: string; value: string; submit?: boolean }
      return runScriptInTab(activeTab.id, (selector: string, value: string, submit: boolean | undefined) => {
        const element = document.querySelector(selector) as HTMLInputElement | HTMLTextAreaElement | null
        if (!element) {
          throw new Error(`Element not found: ${selector}`)
        }
        element.focus()
        element.value = value
        element.dispatchEvent(new Event('input', { bubbles: true }))
        element.dispatchEvent(new Event('change', { bubbles: true }))

        if (submit) {
          const form = element.closest('form')
          if (form) {
            ;(form as HTMLFormElement).requestSubmit()
          }
        }

        return { updated: true, selector }
      }, [payload.selector, payload.value, payload.submit])
    }

    case 'BROWSER_SCROLL': {
      if (!activeTab?.id) throw new Error('No active browser tab found')
      const payload = action.payload as { x?: number; y?: number; behavior?: 'auto' | 'smooth' }
      return runScriptInTab(activeTab.id, (x: number | undefined, y: number | undefined, behavior: 'auto' | 'smooth' | undefined) => {
        window.scrollBy({ left: x ?? 0, top: y ?? 0, behavior: behavior || 'auto' })
        return { scrollX: window.scrollX, scrollY: window.scrollY }
      }, [payload.x, payload.y, payload.behavior])
    }

    case 'BROWSER_SELECT': {
      if (!activeTab?.id) throw new Error('No active browser tab found')
      const payload = action.payload as { selector: string; value: string }
      return runScriptInTab(activeTab.id, (selector: string, value: string) => {
        const select = document.querySelector(selector) as HTMLSelectElement | null
        if (!select) {
          throw new Error(`Element not found: ${selector}`)
        }
        select.value = value
        select.dispatchEvent(new Event('change', { bubbles: true }))
        return { selected: value, selector }
      }, [payload.selector, payload.value])
    }

    case 'BROWSER_HOVER': {
      if (!activeTab?.id) throw new Error('No active browser tab found')
      const payload = action.payload as { selector: string }
      return runScriptInTab(activeTab.id, (selector: string) => {
        const element = document.querySelector(selector) as HTMLElement | null
        if (!element) {
          throw new Error(`Element not found: ${selector}`)
        }
        element.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
        return { hovered: true, selector }
      }, [payload.selector])
    }

    case 'BROWSER_SCREENSHOT': {
      if (!activeTab?.windowId) throw new Error('No active browser window found')
      const payload = action.payload as { format?: 'png' | 'jpeg'; quality?: number }
      const imageDataUrl = await chrome.tabs.captureVisibleTab(activeTab.windowId, {
        format: payload.format || 'png',
        quality: payload.quality,
      })
      return { imageDataUrl }
    }

    case 'BROWSER_GET_DOM': {
      if (!activeTab?.id) throw new Error('No active browser tab found')
      return executeContentAction(activeTab.id, action.type, action.payload)
    }

    case 'BROWSER_GET_TEXT': {
      if (!activeTab?.id) throw new Error('No active browser tab found')
      return executeContentAction(activeTab.id, action.type, action.payload)
    }

    case 'PARSE_PAGE': {
      if (!activeTab?.id) throw new Error('No active browser tab found')
      return executeContentAction(activeTab.id, action.type, action.payload)
    }

    case 'EXTRACT_ENTITIES': {
      if (!activeTab?.id) throw new Error('No active browser tab found')
      return executeContentAction(activeTab.id, action.type, action.payload)
    }

    case 'SUMMARIZE_PAGE': {
      if (!activeTab?.id) throw new Error('No active browser tab found')
      return executeContentAction(activeTab.id, action.type, action.payload)
    }

    case 'DOWNLOAD_FILE': {
      const payload = action.payload as { url: string; filename?: string }
      const downloadId = await chrome.downloads.download({
        url: payload.url,
        filename: payload.filename,
        saveAs: false,
      })
      return { downloadId }
    }

    case 'READ_FILE': {
      const path = action.payload as string
      const key = `${VIRTUAL_FILE_PREFIX}${path}`
      const result = await chrome.storage.local.get(key)
      return { path, content: result[key] ?? null }
    }

    case 'WRITE_FILE': {
      const payload = action.payload as { path: string; content: string }
      const key = `${VIRTUAL_FILE_PREFIX}${payload.path}`
      await chrome.storage.local.set({ [key]: payload.content })
      return { path: payload.path, bytes: payload.content.length }
    }

    case 'LIST_FILES': {
      const payload = action.payload as { prefix?: string }
      const all = await chrome.storage.local.get(null)
      const normalizedPrefix = `${VIRTUAL_FILE_PREFIX}${payload.prefix || ''}`
      const files = Object.keys(all)
        .filter((key) => key.startsWith(VIRTUAL_FILE_PREFIX) && key.startsWith(normalizedPrefix))
        .map((key) => key.slice(VIRTUAL_FILE_PREFIX.length))
      return { files }
    }

    case 'GET_COOKIES': {
      const payload = action.payload as { url?: string; name?: string }
      const targetUrl = payload.url || activeTab?.url
      if (!targetUrl) throw new Error('GET_COOKIES requires a url or active tab')
      if (payload.name) {
        const cookie = await chrome.cookies.get({ url: targetUrl, name: payload.name })
        return { cookies: cookie ? [cookie] : [] }
      }
      const cookies = await chrome.cookies.getAll({ url: targetUrl })
      return { cookies }
    }

    case 'SET_COOKIES': {
      const payload = action.payload as {
        url: string
        name: string
        value: string
        path?: string
        secure?: boolean
        httpOnly?: boolean
        sameSite?: chrome.cookies.SameSiteStatus
      }
      const cookie = await chrome.cookies.set(payload)
      return { cookie }
    }

    case 'CLEAR_COOKIES': {
      const payload = action.payload as { url?: string; name?: string }
      const targetUrl = payload.url || activeTab?.url
      if (!targetUrl) throw new Error('CLEAR_COOKIES requires a url or active tab')

      const cookies = payload.name
        ? [await chrome.cookies.get({ url: targetUrl, name: payload.name })].filter(
            (cookie): cookie is chrome.cookies.Cookie => Boolean(cookie),
          )
        : await chrome.cookies.getAll({ url: targetUrl })

      let removed = 0
      for (const cookie of cookies) {
        const result = await chrome.cookies.remove({
          url: targetUrl,
          name: cookie.name,
          storeId: cookie.storeId,
        })
        if (result) {
          removed += 1
        }
      }

      return { removed }
    }

    case 'GET_LOCAL_STORAGE': {
      if (!activeTab?.id) throw new Error('No active browser tab found')
      return executeContentAction(activeTab.id, action.type, action.payload)
    }

    case 'WAIT': {
      const payload = action.payload as { ms: number }
      await new Promise((resolve) => setTimeout(resolve, payload.ms))
      return { waitedMs: payload.ms }
    }

    case 'LOG': {
      const payload = action.payload as { message: string; level?: 'debug' | 'info' | 'warn' | 'error' }
      const level = payload.level || 'info'
      if (level === 'debug') console.debug('[Imrabo][LOG]', payload.message)
      if (level === 'info') console.info('[Imrabo][LOG]', payload.message)
      if (level === 'warn') console.warn('[Imrabo][LOG]', payload.message)
      if (level === 'error') console.error('[Imrabo][LOG]', payload.message)
      return { logged: true, level }
    }

    case 'NOTIFY': {
      const payload = action.payload as { title: string; message: string }
      const id = crypto.randomUUID()
      await chrome.notifications.create(id, {
        type: 'basic',
        iconUrl: NOTIFICATION_ICON_DATA_URL,
        title: payload.title,
        message: payload.message,
      })
      return { notificationId: id }
    }

    case 'PLAN': {
      const payload = action.payload as { goal: string }
      return {
        goal: payload.goal,
        steps: [
          'Understand the task objective',
          'Choose matching browser/API actions',
          'Execute actions in safe order',
          'Validate outcome and summarize',
        ],
      }
    }

    case 'THINK': {
      const payload = action.payload as { note: string }
      return { thought: payload.note }
    }

    case 'VALIDATE': {
      const payload = action.payload as { check: string; data?: unknown }
      return {
        check: payload.check,
        valid: Boolean(payload.data),
        dataPreview: JSON.stringify(payload.data ?? null).slice(0, 300),
      }
    }

    case 'USE_ENV': {
      const payload = action.payload as { key?: string; keys?: string[] }
      if (payload.key) {
        return { [payload.key]: environment[payload.key] ?? null }
      }

      if (payload.keys && payload.keys.length > 0) {
        return Object.fromEntries(payload.keys.map((key) => [key, environment[key] ?? null]))
      }

      return { ...environment }
    }

    case 'UPLOAD_FILE':
      return { uploaded: true, info: action.payload }

    case 'CUSTOM':
      return { customHandled: true, payload: action.payload }

    default:
      return { executed: true, action: action.type }
  }
}

function isHttpLikeAction(type: ActionPayload['type']): boolean {
  return isHttpLikeActionType(type)
}

function toActionResponse(actionType: string, body: unknown): ApiResponseData {
  const requestId = crypto.randomUUID()

  return {
    ok: true,
    status: 200,
    statusText: 'OK',
    elapsedMs: 0,
    headers: {
      'x-imrabo-action-type': actionType,
    },
    body,
    rawBody: JSON.stringify(body),
    requestId,
  }
}

async function runScriptInTab<T, A extends unknown[]>(
  tabId: number,
  func: (...args: A) => T,
  args: A,
): Promise<T> {
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    func,
    args,
  })

  if (!results[0]) {
    throw new Error('Script execution failed')
  }

  return results[0].result as T
}

async function executeContentAction(tabId: number, actionType: string, payload: unknown): Promise<unknown> {
  const response = (await chrome.tabs.sendMessage(tabId, {
    type: 'IMRABO_DOM_ACTION',
    actionType,
    payload,
  })) as { ok?: boolean; result?: unknown; error?: string } | undefined

  if (!response?.ok) {
    throw new Error(response?.error || `Content action failed: ${actionType}`)
  }

  return response.result
}

async function waitForTabLoad(tabId: number, timeoutMs: number): Promise<void> {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    const tab = await chrome.tabs.get(tabId)
    if (tab.status === 'complete') {
      return
    }
    await new Promise((resolve) => setTimeout(resolve, 150))
  }

  throw new Error(`Tab ${tabId} did not finish loading within ${timeoutMs}ms`)
}

async function getActiveTab(): Promise<chrome.tabs.Tab | undefined> {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true })
  return tabs[0]
}

function redactHeaders(headers: Record<string, string>): Record<string, string> {
  const redacted: Record<string, string> = {}
  for (const [key, value] of Object.entries(headers)) {
    const lower = key.toLowerCase()
    redacted[key] =
      lower.includes('authorization') || lower.includes('api-key') ? '<redacted>' : value
  }
  return redacted
}

// Alarm-driven task execution (Manifest V3 friendly)
const ALARM_PREFIX = 'imrabo_task_'
const STEPS_PER_ALARM = 1
const NEXT_ALARM_DELAY_MS = 1000
const TASK_LOCK_LEASE_MS = 12000

function resolvePlaceholders(payload: unknown, bindings: Record<string, unknown>): unknown {
  const text = JSON.stringify(payload)
  const replaced = text.replace(/\*\*([A-Z0-9_:.\-]+)\*\*/g, (_, token: string) => {
    if (token === 'ACTIVE_TAB') {
      return JSON.stringify(bindings.ACTIVE_TAB ?? null)
    }
    const v = bindings[token]
    return JSON.stringify(v ?? `**${token}**`)
  })
  try {
    return JSON.parse(replaced)
  } catch {
    return payload
  }
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  let lockOwnerId: string | null = null
  let taskId: string | null = null
  try {
    if (!alarm?.name || !alarm.name.startsWith(ALARM_PREFIX)) return
    taskId = alarm.name.slice(ALARM_PREFIX.length)
    const task = await getTask(taskId)
    if (!task) return

    if (task.status === 'completed' || task.status === 'failed' || task.status === 'cancelled') {
      return
    }

    lockOwnerId = `${Date.now()}-${Math.random()}`
    const locked = await claimTaskLock(taskId, lockOwnerId, TASK_LOCK_LEASE_MS)
    if (!locked) {
      return
    }

    await updateTask(taskId, { status: 'running' })
    notifyTaskUpdate(taskId, 'running', task.currentStepIndex, task.plan?.steps.length ?? 0)

    // rehydrate memories
    const shortTerm = new ShortTermMemory({ maxEntries: 300 })
    const longTerm = createChromeLongTermMemory({ maxEntries: 2000 })
    for (const s of task.memorySnapshot.shortTerm || []) {
      try {
        await shortTerm.addMemory(s.type, s.data, { tags: s.tags })
      } catch {}
    }

    const persisted = await getPersistedImraboState()
    const security = persisted?.securityConfig ?? DEFAULT_SECURITY_CONFIG

    const executor: AgentExecutor = {
      async executeAction(action: ActionPayload, ctx) {
        try {
          const validated = validateAction(action, security, ctx.environment, task.input)

          // safety validation
          try {
            const { validateActionSafety } = await import('../core/safety/validator')
            validateActionSafety(validated.action, security)
          } catch (sErr) {
            const { logSafetyEvent } = await import('./handlers/safetyLogger')
            const reason = sErr instanceof Error && (sErr as any).reason ? (sErr as any).reason : (sErr instanceof Error ? sErr.message : 'safety_rejected')
            await logSafetyEvent({ action: validated.action, reason, details: (sErr as any).details ?? null })
            return {
              action: validated.action,
              executed: false,
              cancelled: true,
              userMessage: `safety_rejected: ${String(reason)}`,
            }
          }

          if (validated.requiresConfirmation) {
            return {
              action: validated.action,
              executed: false,
              cancelled: true,
              userMessage: validated.confirmationReason,
            }
          }

          if (isHttpLikeAction(validated.action.type)) {
            const api = await executeApiAction(validated.action.payload as ApiExecutePayload, ctx.settings.debugMode)
            return {
              action: validated.action,
              executed: true,
              response: api,
            }
          }

          const actionResult = await executeActionByType(validated.action, ctx.environment)
          return {
            action: validated.action,
            executed: true,
            response: null,
            planSummary: typeof actionResult === 'string' ? actionResult : JSON.stringify(actionResult).slice(0, 500),
          }
        } catch (err: unknown) {
          const messageStr = err instanceof Error ? err.message : String(err)
          return { action, executed: false, userMessage: messageStr }
        }
      },
    }

    // execute a bounded number of steps per alarm tick
    let current = task
    for (let i = 0; i < STEPS_PER_ALARM; i++) {
      if (!current.plan || current.currentStepIndex >= (current.plan.steps?.length ?? 0)) break
      const step = current.plan.steps[current.currentStepIndex]
      const stepState = current.stepStates[current.currentStepIndex]

      // idempotency guard
      if (stepState?.status === 'completed' || (!step.idempotent && stepState?.attempts && stepState.attempts > 0)) {
        current = await updateTask(taskId, {
          currentStepIndex: current.currentStepIndex + 1,
        })
        continue
      }

      if (current.stepStates[current.currentStepIndex]) {
        current.stepStates[current.currentStepIndex] = {
          ...current.stepStates[current.currentStepIndex],
          status: 'running',
          attempts: (current.stepStates[current.currentStepIndex]?.attempts ?? 0) + 1,
        }
      }
      current = await updateTask(taskId, { stepStates: current.stepStates })

      notifyTaskUpdate(taskId, 'running', current.currentStepIndex + 1, current.plan?.steps.length ?? 0, `Running ${step.id}`)

      const activeTab = await getActiveTab()
      const resolvedAction: ActionPayload = {
        type: step.action.type,
        payload: resolvePlaceholders(step.action.payload, {
          ...current.resourceBindings,
          ACTIVE_TAB: activeTab?.id ?? null,
        }),
      }

      let result
      try {
        result = await executor.executeAction(resolvedAction, {
          environment: current.environment,
          settings: current.settings,
          debug: false,
        })
      } catch (err: unknown) {
        result = { action: resolvedAction, executed: false, userMessage: err instanceof Error ? err.message : String(err) } as any
      }

      // persist short-term and long-term memory
      try {
        await shortTerm.addMemory('action', { action: resolvedAction, result })
      } catch {}

      try {
        if (result.executed && result.response && (result.response.ok || result.response.body)) {
          const bodyPreview = String(JSON.stringify(result.response.body || '')).slice(0, 2000)
          await longTerm.addMemory('fact', { action: resolvedAction.type, summary: bodyPreview })
        }
      } catch {}

      if (activeTab?.id && resolvedAction.type === 'BROWSER_OPEN_TAB') {
        current.resourceBindings.ACTIVE_TAB = activeTab.id
      }

      if (current.stepStates[current.currentStepIndex]) {
        current.stepStates[current.currentStepIndex] = {
          ...current.stepStates[current.currentStepIndex],
          status: result.executed ? 'completed' : 'failed',
          lastError: result.executed ? null : result.userMessage || 'step_failed',
        }
      }

      // append executed step and advance index
      current = await updateTask(taskId, {
        executedSteps: [...(current.executedSteps || []), result],
        stepStates: current.stepStates,
        resourceBindings: current.resourceBindings,
        memorySnapshot: {
          ...current.memorySnapshot,
          shortTerm: await shortTerm.getMemory({ limit: 80 }),
          longTerm: await longTerm.getMemory({ limit: 80 }),
        },
        currentStepIndex: current.currentStepIndex + 1,
      })

      const evalRes = evaluateStepResult(result)
      if (!evalRes.shouldContinue) {
        await updateTask(taskId, { status: evalRes.reason === 'cancelled' ? 'cancelled' : 'failed', lastError: evalRes.reason })
        notifyTaskUpdate(taskId, evalRes.reason === 'cancelled' ? 'cancelled' : 'failed', current.currentStepIndex, current.plan?.steps.length ?? 0, undefined, evalRes.reason)
        return
      }
    }

    const latest = await getTask(taskId)
    if (!latest) return
    if (latest.currentStepIndex >= (latest.plan?.steps?.length ?? 0)) {
      await updateTask(taskId, { status: 'completed' })
      notifyTaskUpdate(taskId, 'completed', latest.currentStepIndex, latest.plan?.steps.length ?? 0)
      return
    }

    // schedule next alarm to continue execution
    chrome.alarms.create(`${ALARM_PREFIX}${taskId}`, { when: Date.now() + NEXT_ALARM_DELAY_MS })
    await updateTask(taskId, { status: 'running' })
  } catch (err: unknown) {
    const id = taskId ?? (err && typeof err === 'object' && 'taskId' in (err as any) ? (err as any).taskId : undefined) as string | undefined
    const msg = err instanceof Error ? err.message : String(err)
    if (id) {
      try {
        await updateTask(id, { status: 'failed', lastError: msg })
        const failedTask = await getTask(id)
        notifyTaskUpdate(id, 'failed', failedTask?.currentStepIndex ?? 0, failedTask?.plan?.steps.length ?? 0, undefined, msg)
      } catch {}
    }
    console.error('[Imrabo][TaskAlarm] unhandled', err)
  } finally {
    if (taskId && lockOwnerId) {
      await releaseTaskLock(taskId, lockOwnerId)
    }
  }
})

// On startup, schedule any pending/running tasks so execution resumes
;(async function schedulePendingTasksOnStartup() {
  try {
    const pending = await findActiveTasks()
    for (const t of pending) {
      chrome.alarms.create(`${ALARM_PREFIX}${t.id}`, { when: Date.now() + 1000 })
    }
  } catch (err) {
    console.warn('[Imrabo][Startup] could not schedule pending tasks', err)
  }
})()
