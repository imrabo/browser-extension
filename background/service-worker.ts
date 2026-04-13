import { z } from 'zod'
import { normalizeAIResponse } from '../utils/ai-normalizer'
import { getModelAdapter } from '../utils/model-adapter'
import { validateAction } from '../utils/action-validator'
import {
  enforceIntentActionConsistency,
  isHttpLikeActionType,
  routeDeterministicAction,
} from '../utils/intent-router'
import type {
  ActionPayload,
  AIConfig,
  AIResponse,
  ApiExecutePayload,
  ApiResponseData,
  BrowserContext,
  RuntimeMessage,
  RuntimeResult,
} from '../utils/types'

const DEFAULT_TIMEOUT_MS = 15000
const VIRTUAL_FILE_PREFIX = 'imrabo.fs.'
const NOTIFICATION_ICON_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Yk5YxkAAAAASUVORK5CYII='

const aiMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().min(1),
})

const aiRequestSchema = z.object({
  input: z.string().min(1),
  config: z.object({
    provider: z.enum(['openai', 'lmstudio', 'custom']),
    baseUrl: z.string().min(1),
    apiKey: z.string().optional(),
    model: z.string().min(1),
  }),
  messages: z.array(aiMessageSchema),
  browserContext: z
    .object({
      url: z.string().min(1),
      title: z.string().min(1),
      selectionText: z.string().optional(),
      activeElementText: z.string().optional(),
    })
    .nullable()
    .optional(),
})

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

  if (message.type === 'AI_PROCESS') {
    const aiResponse = await processWithProvider(
      message.payload.input,
      message.payload.config,
      message.payload.messages,
      message.payload.browserContext ?? null,
      message.payload.settings.debugMode,
    )

    if (aiResponse.actions && aiResponse.actions.length > 0) {
      return {
        ok: true,
        data: { actions: aiResponse.actions } satisfies AIResponse,
      }
    }

    if (aiResponse.action) {
      return {
        ok: true,
        data: { action: aiResponse.action } satisfies AIResponse,
      }
    }

    return {
      ok: true,
      data: {
        message: aiResponse.message || 'I am ready to help with your next request.',
      } satisfies AIResponse,
    }
  }

  return {
    ok: false,
    error: 'Unsupported runtime message type',
  }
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

async function processWithProvider(
  input: string,
  config: AIConfig,
  history: Array<{ role: 'user' | 'assistant'; content: string }>,
  browserContext: BrowserContext | null,
  debugMode: boolean,
): Promise<AIResponse> {
  const validatedRequest = aiRequestSchema.parse({
    input,
    config,
    messages: history,
    browserContext,
  })

  const modelAdapter = getModelAdapter(validatedRequest.config)
  const deterministicAction = routeDeterministicAction(validatedRequest.input)

  if (deterministicAction) {
    if (debugMode) {
      console.info('[Imrabo][Planner] input', validatedRequest.input)
      console.info('[Imrabo][Planner] output', { action: deterministicAction })
    }

    return { action: deterministicAction }
  }

  const requestUrl = buildChatCompletionsUrl(validatedRequest.config)
  const apiKey = validatedRequest.config.apiKey?.trim()
  const authorizationToken = apiKey || defaultAuthorizationToken(validatedRequest.config.provider)

  const providerHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${authorizationToken}`,
  }

  const requestPayload = {
    model: validatedRequest.config.model,
    temperature: validatedRequest.config.provider === 'openai' ? 0.1 : 0.2,
    messages: [
      {
        role: 'system' as const,
        content: buildPlannerPrompt(modelAdapter.plannerHint, validatedRequest.browserContext ?? null),
      },
      ...validatedRequest.messages,
      {
        role: 'user' as const,
        content: validatedRequest.input,
      },
    ],
  }

  if (debugMode) {
    console.info('[Imrabo][AI] requestUrl', requestUrl)
    console.info('[Imrabo][AI] requestPayload', {
      ...requestPayload,
      messagesCount: requestPayload.messages.length,
    })
  }

  const response = await fetch(requestUrl, {
    method: 'POST',
    headers: providerHeaders,
    body: JSON.stringify(requestPayload),
  })

  const rawResponse = await response.text()

  if (debugMode) {
    console.info('[Imrabo][AI] rawResponse', rawResponse.slice(0, 1500))
  }

  if (!response.ok) {
    throw new Error(`AI provider failed: ${response.status} ${rawResponse}`)
  }

  let aiContent = rawResponse
  try {
    const envelope = JSON.parse(rawResponse) as {
      choices?: Array<{ message?: { content?: string | null } }>
    }
    const extracted = envelope.choices?.[0]?.message?.content?.trim()
    if (extracted) {
      aiContent = extracted
    }
  } catch (error) {
    if (debugMode) {
      console.warn('[Imrabo][AI] envelopeParseError', error)
    }
  }

  const normalized = normalizeAIResponse(aiContent, {
    mode: modelAdapter.normalizationMode,
    debug: debugMode,
  })

  const guarded = enforceIntentActionConsistency(validatedRequest.input, normalized)
  if (debugMode) {
    console.info('[Imrabo][Planner] input', validatedRequest.input)
    console.info('[Imrabo][Planner] output', guarded)
  }

  return guarded
}

function buildChatCompletionsUrl(config: AIConfig): string {
  const normalizedBase = normalizeBaseUrl(config)
  return `${normalizedBase}/v1/chat/completions`
}

function normalizeBaseUrl(config: AIConfig): string {
  const fallbackBaseUrl =
    config.provider === 'lmstudio' ? 'http://localhost:1234' : 'https://api.openai.com'
  const rawBaseUrl = config.baseUrl?.trim() || fallbackBaseUrl

  let parsed: URL
  try {
    parsed = new URL(rawBaseUrl)
  } catch {
    throw new Error('AI baseUrl is invalid')
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('AI baseUrl must use http or https')
  }

  parsed.pathname = ''
  parsed.search = ''
  parsed.hash = ''

  return parsed.toString().replace(/\/$/, '')
}

function defaultAuthorizationToken(provider: AIConfig['provider']): string {
  if (provider === 'lmstudio') {
    return 'lm-studio'
  }

  return 'imrabo-default'
}

function buildPlannerPrompt(plannerHint: string, browserContext: BrowserContext | null): string {
  const basePrompt = [
    'You are Imrabo AI action planner.',
    'Return one JSON object only.',
    'Allowed formats:',
    '{"action":{"type":"EXECUTE_API|HTTP_GET|HTTP_POST|HTTP_PUT|HTTP_DELETE|UPLOAD_FILE|USE_ENV|CUSTOM|BROWSER_NAVIGATE|BROWSER_OPEN_TAB|BROWSER_OPEN_MULTIPLE_TABS|BROWSER_SWITCH_TAB|BROWSER_LIST_TABS|BROWSER_RELOAD|BROWSER_BACK|BROWSER_FORWARD|BROWSER_CLOSE_TAB|BROWSER_FIND|BROWSER_CLICK|BROWSER_INPUT|BROWSER_SCROLL|BROWSER_SELECT|BROWSER_HOVER|BROWSER_SCREENSHOT|BROWSER_GET_DOM|BROWSER_GET_TEXT|PARSE_PAGE|EXTRACT_ENTITIES|SUMMARIZE_PAGE|DOWNLOAD_FILE|READ_FILE|WRITE_FILE|LIST_FILES|GET_COOKIES|SET_COOKIES|CLEAR_COOKIES|GET_LOCAL_STORAGE|WAIT|LOG|NOTIFY|PLAN|THINK|VALIDATE","payload":{}}}',
    '{"message":"short natural response"}',
    'DO NOT use EXECUTE_API or HTTP_* actions for browser tasks.',
    'Use BROWSER_* actions for navigation, tab control, click, input, scroll, and page extraction.',
    'If user asks to navigate, open, reload, go back, go forward, or close tabs, prefer a browser action.',
    'If user asks to click, type, scroll, extract page data, or inspect DOM/text, use browser interaction actions.',
    'If user asks for network calls, prefer explicit HTTP_* actions or EXECUTE_API.',
    'If the request is about the current page, selected text, or focused content, use browser context.',
    'If user asks for API/task, prefer action. For casual chat, use message.',
    'No markdown and no code fences.',
  ]

  const contextPrompt = browserContext
    ? [
        'Browser context available:',
        `Current page title: ${browserContext.title}`,
        `Current page url: ${browserContext.url}`,
        browserContext.selectionText ? `Selected text: ${browserContext.selectionText}` : 'Selected text: none',
        browserContext.activeElementText ? `Active element text: ${browserContext.activeElementText}` : 'Active element text: none',
        'Use this context when it helps answer the user or plan an action.',
      ]
    : ['Browser context unavailable.', 'Ask the user to focus the page or select text if page context matters.']

  return [...basePrompt, ...contextPrompt, plannerHint].join(' ')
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
