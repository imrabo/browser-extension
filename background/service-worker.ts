import { z } from 'zod'
import { normalizeAIResponse } from '../utils/ai-normalizer'
import { getModelAdapter } from '../utils/model-adapter'
import { validateAction } from '../utils/action-validator'
import type {
  AIConfig,
  AIResponse,
  ApiExecutePayload,
  ApiResponseData,
  RuntimeMessage,
  RuntimeResult,
} from '../utils/types'

const DEFAULT_TIMEOUT_MS = 15000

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

    if (validated.action.type !== 'EXECUTE_API') {
      return { ok: true, data: null }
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

  if (message.type === 'AI_PROCESS') {
    const aiResponse = await processWithProvider(
      message.payload.input,
      message.payload.config,
      message.payload.messages,
      message.payload.settings.debugMode,
    )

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

async function processWithProvider(
  input: string,
  config: AIConfig,
  history: Array<{ role: 'user' | 'assistant'; content: string }>,
  debugMode: boolean,
): Promise<AIResponse> {
  const validatedRequest = aiRequestSchema.parse({
    input,
    config,
    messages: history,
  })

  const modelAdapter = getModelAdapter(validatedRequest.config)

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
        content: buildPlannerPrompt(modelAdapter.plannerHint),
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

  return normalizeAIResponse(aiContent, {
    mode: modelAdapter.normalizationMode,
    debug: debugMode,
  })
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

function buildPlannerPrompt(plannerHint: string): string {
  const basePrompt = [
    'You are Imrabo AI action planner.',
    'Return one JSON object only.',
    'Allowed formats:',
    '{"action":{"type":"EXECUTE_API|UPLOAD_FILE|USE_ENV|CUSTOM","payload":{}}}',
    '{"message":"short natural response"}',
    'If user asks for API/task, prefer action. For casual chat, use message.',
    'No markdown and no code fences.',
  ]

  return [...basePrompt, plannerHint].join(' ')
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
