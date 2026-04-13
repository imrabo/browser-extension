import { z } from 'zod'
import { normalizeAIResponse } from '../../utils/ai-normalizer'
import { getModelAdapter } from '../../utils/model-adapter'
import { enforceIntentActionConsistency, routeDeterministicAction } from '../../utils/intent-router'
import type { AIConfig, AIResponse, BrowserContext } from '../../utils/types'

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

export async function processWithProvider(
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
    '{"steps":[{"id":"step-1","action":"EXECUTE_API|HTTP_GET|HTTP_POST|HTTP_PUT|HTTP_DELETE|UPLOAD_FILE|USE_ENV|CUSTOM|BROWSER_NAVIGATE|BROWSER_OPEN_TAB|BROWSER_OPEN_MULTIPLE_TABS|BROWSER_SWITCH_TAB|BROWSER_LIST_TABS|BROWSER_RELOAD|BROWSER_BACK|BROWSER_FORWARD|BROWSER_CLOSE_TAB|BROWSER_FIND|BROWSER_CLICK|BROWSER_INPUT|BROWSER_SCROLL|BROWSER_SELECT|BROWSER_HOVER|BROWSER_SCREENSHOT|BROWSER_GET_DOM|BROWSER_GET_TEXT|PARSE_PAGE|EXTRACT_ENTITIES|SUMMARIZE_PAGE|DOWNLOAD_FILE|READ_FILE|WRITE_FILE|LIST_FILES|GET_COOKIES|SET_COOKIES|CLEAR_COOKIES|GET_LOCAL_STORAGE|WAIT|LOG|NOTIFY|PLAN|THINK|VALIDATE","payload":{},"idempotent":true,"requiresConfirmation":false}]}',
    '{"action":{"type":"EXECUTE_API|HTTP_GET|HTTP_POST|HTTP_PUT|HTTP_DELETE|UPLOAD_FILE|USE_ENV|CUSTOM|BROWSER_NAVIGATE|BROWSER_OPEN_TAB|BROWSER_OPEN_MULTIPLE_TABS|BROWSER_SWITCH_TAB|BROWSER_LIST_TABS|BROWSER_RELOAD|BROWSER_BACK|BROWSER_FORWARD|BROWSER_CLOSE_TAB|BROWSER_FIND|BROWSER_CLICK|BROWSER_INPUT|BROWSER_SCROLL|BROWSER_SELECT|BROWSER_HOVER|BROWSER_SCREENSHOT|BROWSER_GET_DOM|BROWSER_GET_TEXT|PARSE_PAGE|EXTRACT_ENTITIES|SUMMARIZE_PAGE|DOWNLOAD_FILE|READ_FILE|WRITE_FILE|LIST_FILES|GET_COOKIES|SET_COOKIES|CLEAR_COOKIES|GET_LOCAL_STORAGE|WAIT|LOG|NOTIFY|PLAN|THINK|VALIDATE","payload":{}}}',
    '{"message":"short natural response"}',
    'Never execute actions yourself; only return a plan.',
    'Use multi-step plans only when dependencies exist; otherwise use one step.',
    'Do not include runtime ids like tabId. Use placeholders such as **ACTIVE_TAB**.',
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


