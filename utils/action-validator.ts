import { z } from 'zod'
import { resolveEnvironmentVariables } from './env'
import { isBrowserIntent } from './intent-router'
import type { ActionPayload, ApiExecutePayload, SecurityConfig } from './types'

export const ALLOWED_DOMAINS: string[] = []

const executeApiSchema = z.object({
  method: z.enum(['GET', 'POST', 'PUT', 'DELETE']),
  url: z.string().min(1),
  headers: z.record(z.string(), z.string()).optional(),
  body: z.string().optional(),
  timeoutMs: z.number().int().min(500).max(120000).optional(),
  retries: z.number().int().min(0).max(5).optional(),
})

const httpPayloadSchema = z.object({
  url: z.string().min(1).optional(),
  headers: z.record(z.string(), z.string()).optional(),
  body: z.string().optional(),
  timeoutMs: z.number().int().min(500).max(120000).optional(),
  retries: z.number().int().min(0).max(5).optional(),
})

const browserNavigationSchema = z.object({
  url: z.string().min(1).optional(),
  query: z.string().min(1).optional(),
  newTab: z.boolean().optional(),
})

const selectorSchema = z.object({
  selector: z.string().min(1),
})

const inputSchema = selectorSchema.extend({
  value: z.string(),
  submit: z.boolean().optional(),
})

const scrollSchema = z.object({
  x: z.number().optional(),
  y: z.number().optional(),
  behavior: z.enum(['auto', 'smooth']).optional(),
})

const selectSchema = selectorSchema.extend({
  value: z.string().min(1),
})

const findSchema = z.object({
  text: z.string().min(1),
  caseSensitive: z.boolean().optional(),
})

const screenshotSchema = z.object({
  format: z.enum(['png', 'jpeg']).optional(),
  quality: z.number().int().min(1).max(100).optional(),
})

const domSchema = z.object({
  selector: z.string().min(1).optional(),
})

const parsePageSchema = z.object({
  mode: z.enum(['links', 'tables', 'headings', 'all']).optional(),
})

const extractEntitiesSchema = z.object({
  entityTypes: z.array(z.enum(['email', 'phone', 'url'])).optional(),
})

const summarizePageSchema = z.object({
  maxChars: z.number().int().min(120).max(8000).optional(),
})

const openMultipleTabsSchema = z.object({
  urls: z.array(z.string().min(1)).min(1).max(20),
})

const switchTabSchema = z.object({
  tabId: z.number().int().optional(),
  index: z.number().int().min(0).optional(),
})

const downloadFileSchema = z.object({
  url: z.string().min(1),
  filename: z.string().min(1).optional(),
})

const readFileSchema = z.object({
  path: z.string().min(1),
})

const writeFileSchema = z.object({
  path: z.string().min(1),
  content: z.string(),
})

const listFilesSchema = z.object({
  prefix: z.string().optional(),
})

const cookieQuerySchema = z.object({
  url: z.string().min(1).optional(),
  name: z.string().optional(),
})

const setCookieSchema = z.object({
  url: z.string().min(1),
  name: z.string().min(1),
  value: z.string(),
  path: z.string().optional(),
  secure: z.boolean().optional(),
  httpOnly: z.boolean().optional(),
  sameSite: z.enum(['no_restriction', 'lax', 'strict']).optional(),
})

const localStorageSchema = z.object({
  keys: z.array(z.string().min(1)).optional(),
})

const waitSchema = z.object({
  ms: z.number().int().min(50).max(15000),
})

const logSchema = z.object({
  message: z.string().min(1),
  level: z.enum(['debug', 'info', 'warn', 'error']).optional(),
})

const notifySchema = z.object({
  title: z.string().min(1),
  message: z.string().min(1),
})

const planSchema = z.object({ goal: z.string().min(1) })
const thinkSchema = z.object({ note: z.string().min(1) })
const validateSchema = z.object({ check: z.string().min(1), data: z.unknown().optional() })
const useEnvSchema = z.object({ key: z.string().optional(), keys: z.array(z.string()).optional() }).optional()
const passthroughSchema = z.object({}).passthrough().optional()

const actionSchema = z.object({
  type: z.enum([
    'EXECUTE_API',
    'HTTP_GET',
    'HTTP_POST',
    'HTTP_PUT',
    'HTTP_DELETE',
    'UPLOAD_FILE',
    'USE_ENV',
    'CUSTOM',
    'BROWSER_NAVIGATE',
    'BROWSER_OPEN_TAB',
    'BROWSER_FIND',
    'BROWSER_CLICK',
    'BROWSER_INPUT',
    'BROWSER_SCROLL',
    'BROWSER_SELECT',
    'BROWSER_HOVER',
    'BROWSER_SCREENSHOT',
    'BROWSER_GET_DOM',
    'BROWSER_GET_TEXT',
    'PARSE_PAGE',
    'EXTRACT_ENTITIES',
    'SUMMARIZE_PAGE',
    'BROWSER_OPEN_MULTIPLE_TABS',
    'BROWSER_SWITCH_TAB',
    'BROWSER_LIST_TABS',
    'BROWSER_RELOAD',
    'BROWSER_BACK',
    'BROWSER_FORWARD',
    'BROWSER_CLOSE_TAB',
    'DOWNLOAD_FILE',
    'READ_FILE',
    'WRITE_FILE',
    'LIST_FILES',
    'PLAN',
    'THINK',
    'VALIDATE',
    'GET_COOKIES',
    'SET_COOKIES',
    'CLEAR_COOKIES',
    'GET_LOCAL_STORAGE',
    'WAIT',
    'LOG',
    'NOTIFY',
  ]),
  payload: z.unknown(),
})

export type ValidatedAction = {
  action: ActionPayload
  requiresConfirmation: boolean
  confirmationReason?: string
  domain?: string
}

export function validateAction(
  action: unknown,
  security?: SecurityConfig,
  environment: Record<string, string> = {},
  sourceInput?: string,
): ValidatedAction {
  const parsed = actionSchema.parse(action)

  const effectiveSecurity: SecurityConfig = {
    allowedDomains: security?.allowedDomains?.length ? security.allowedDomains : ALLOWED_DOMAINS,
    confirmDangerous: security?.confirmDangerous ?? true,
    allowLocalhost: security?.allowLocalhost ?? false,
  }

  if (isHttpLikeAction(parsed.type)) {
    if (sourceInput && isBrowserIntent(sourceInput)) {
      throw new Error('Wrong action type selected: browser intent cannot use API actions')
    }

    const allowlist = effectiveSecurity.allowedDomains
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean)

    const payload = sanitizeHttpActionPayload(parsed, environment, allowlist, effectiveSecurity)
    const domain = new URL(payload.url).hostname.toLowerCase()

    if (allowlist.length > 0) {
      enforceAllowlist(domain, allowlist)
    }

    const dangerousMethod = payload.method === 'DELETE' || payload.method === 'PUT'
    const unknownDomain = allowlist.length === 0
    const requiresConfirmation = Boolean(
      effectiveSecurity.confirmDangerous && (dangerousMethod || unknownDomain),
    )

    const reasons: string[] = []
    if (dangerousMethod) {
      reasons.push(`${payload.method} request`)
    }
    if (unknownDomain) {
      reasons.push(`unknown domain ${domain}`)
    }

    return {
      action: {
        type: parsed.type,
        payload,
      },
      requiresConfirmation,
      confirmationReason: requiresConfirmation
        ? `Confirm execution for ${reasons.join(' and ')}?`
        : undefined,
      domain,
    }
  }

  if (parsed.type === 'BROWSER_NAVIGATE' || parsed.type === 'BROWSER_OPEN_TAB') {
    return {
      action: {
        type: parsed.type,
        payload: sanitizeBrowserNavigationPayload(parsed.payload),
      },
      requiresConfirmation: false,
    }
  }

  if (parsed.type === 'BROWSER_OPEN_MULTIPLE_TABS') {
    const parsedPayload = openMultipleTabsSchema.parse(parsed.payload)
    return {
      action: {
        type: parsed.type,
        payload: {
          urls: parsedPayload.urls.map((url) => sanitizeBrowserNavigationPayload({ url }).url),
        },
      },
      requiresConfirmation: false,
    }
  }

  if (parsed.type === 'BROWSER_CLICK' || parsed.type === 'BROWSER_HOVER') {
    return {
      action: {
        type: parsed.type,
        payload: selectorSchema.parse(parsed.payload),
      },
      requiresConfirmation: false,
    }
  }

  if (parsed.type === 'BROWSER_INPUT') {
    return {
      action: {
        type: parsed.type,
        payload: inputSchema.parse(parsed.payload),
      },
      requiresConfirmation: false,
    }
  }

  if (parsed.type === 'BROWSER_SCROLL') {
    return {
      action: {
        type: parsed.type,
        payload: scrollSchema.parse(parsed.payload),
      },
      requiresConfirmation: false,
    }
  }

  if (parsed.type === 'BROWSER_SELECT') {
    return {
      action: {
        type: parsed.type,
        payload: selectSchema.parse(parsed.payload),
      },
      requiresConfirmation: false,
    }
  }

  if (parsed.type === 'BROWSER_FIND') {
    return {
      action: {
        type: parsed.type,
        payload: findSchema.parse(parsed.payload),
      },
      requiresConfirmation: false,
    }
  }

  if (parsed.type === 'BROWSER_SCREENSHOT') {
    return {
      action: {
        type: parsed.type,
        payload: screenshotSchema.parse(parsed.payload),
      },
      requiresConfirmation: false,
    }
  }

  if (parsed.type === 'BROWSER_GET_DOM' || parsed.type === 'BROWSER_GET_TEXT') {
    return {
      action: {
        type: parsed.type,
        payload: domSchema.parse(parsed.payload),
      },
      requiresConfirmation: false,
    }
  }

  if (parsed.type === 'PARSE_PAGE') {
    return {
      action: {
        type: parsed.type,
        payload: parsePageSchema.parse(parsed.payload),
      },
      requiresConfirmation: false,
    }
  }

  if (parsed.type === 'EXTRACT_ENTITIES') {
    return {
      action: {
        type: parsed.type,
        payload: extractEntitiesSchema.parse(parsed.payload),
      },
      requiresConfirmation: false,
    }
  }

  if (parsed.type === 'SUMMARIZE_PAGE') {
    return {
      action: {
        type: parsed.type,
        payload: summarizePageSchema.parse(parsed.payload),
      },
      requiresConfirmation: false,
    }
  }

  if (parsed.type === 'BROWSER_SWITCH_TAB') {
    return {
      action: {
        type: parsed.type,
        payload: switchTabSchema.parse(parsed.payload),
      },
      requiresConfirmation: false,
    }
  }

  if (parsed.type === 'DOWNLOAD_FILE') {
    const payload = downloadFileSchema.parse(parsed.payload)
    return {
      action: {
        type: parsed.type,
        payload: {
          ...payload,
          url: sanitizeBrowserNavigationPayload({ url: payload.url }).url,
        },
      },
      requiresConfirmation: false,
    }
  }

  if (parsed.type === 'READ_FILE') {
    return {
      action: {
        type: parsed.type,
        payload: normalizeStoragePath(readFileSchema.parse(parsed.payload).path),
      },
      requiresConfirmation: false,
    }
  }

  if (parsed.type === 'WRITE_FILE') {
    const payload = writeFileSchema.parse(parsed.payload)
    return {
      action: {
        type: parsed.type,
        payload: {
          path: normalizeStoragePath(payload.path),
          content: payload.content,
        },
      },
      requiresConfirmation: false,
    }
  }

  if (parsed.type === 'LIST_FILES') {
    const payload = listFilesSchema.parse(parsed.payload)
    return {
      action: {
        type: parsed.type,
        payload: { prefix: payload.prefix ? normalizeStoragePath(payload.prefix) : '' },
      },
      requiresConfirmation: false,
    }
  }

  if (parsed.type === 'GET_COOKIES' || parsed.type === 'CLEAR_COOKIES') {
    return {
      action: {
        type: parsed.type,
        payload: cookieQuerySchema.parse(parsed.payload),
      },
      requiresConfirmation: parsed.type === 'CLEAR_COOKIES',
      confirmationReason:
        parsed.type === 'CLEAR_COOKIES' ? 'Confirm clearing matching cookies?' : undefined,
    }
  }

  if (parsed.type === 'SET_COOKIES') {
    return {
      action: {
        type: parsed.type,
        payload: setCookieSchema.parse(parsed.payload),
      },
      requiresConfirmation: false,
    }
  }

  if (parsed.type === 'GET_LOCAL_STORAGE') {
    return {
      action: {
        type: parsed.type,
        payload: localStorageSchema.parse(parsed.payload),
      },
      requiresConfirmation: false,
    }
  }

  if (parsed.type === 'WAIT') {
    return {
      action: {
        type: parsed.type,
        payload: waitSchema.parse(parsed.payload),
      },
      requiresConfirmation: false,
    }
  }

  if (parsed.type === 'LOG') {
    return {
      action: {
        type: parsed.type,
        payload: logSchema.parse(parsed.payload),
      },
      requiresConfirmation: false,
    }
  }

  if (parsed.type === 'NOTIFY') {
    return {
      action: {
        type: parsed.type,
        payload: notifySchema.parse(parsed.payload),
      },
      requiresConfirmation: false,
    }
  }

  if (parsed.type === 'PLAN') {
    return {
      action: {
        type: parsed.type,
        payload: planSchema.parse(parsed.payload),
      },
      requiresConfirmation: false,
    }
  }

  if (parsed.type === 'THINK') {
    return {
      action: {
        type: parsed.type,
        payload: thinkSchema.parse(parsed.payload),
      },
      requiresConfirmation: false,
    }
  }

  if (parsed.type === 'VALIDATE') {
    return {
      action: {
        type: parsed.type,
        payload: validateSchema.parse(parsed.payload),
      },
      requiresConfirmation: false,
    }
  }

  if (
    parsed.type === 'BROWSER_RELOAD' ||
    parsed.type === 'BROWSER_BACK' ||
    parsed.type === 'BROWSER_FORWARD'
  ) {
    return {
      action: {
        type: parsed.type,
        payload: passthroughSchema.parse(parsed.payload) ?? {},
      },
      requiresConfirmation: false,
    }
  }

  if (parsed.type === 'BROWSER_CLOSE_TAB') {
    return {
      action: {
        type: parsed.type,
        payload: passthroughSchema.parse(parsed.payload) ?? {},
      },
      requiresConfirmation: true,
      confirmationReason: 'Confirm closing the current browser tab?',
    }
  }

  if (parsed.type === 'USE_ENV') {
    return {
      action: {
        type: parsed.type,
        payload: useEnvSchema.parse(parsed.payload) ?? {},
      },
      requiresConfirmation: false,
    }
  }

  return {
    action: parsed,
    requiresConfirmation: false,
  }
}

function sanitizeHttpActionPayload(
  action: z.infer<typeof actionSchema>,
  environment: Record<string, string>,
  allowlist: string[] = [],
  security?: SecurityConfig,
): ApiExecutePayload {
  if (action.type === 'EXECUTE_API') {
    return sanitizeExecutePayload(action.payload, environment, allowlist, security)
  }

  const method = action.type.replace('HTTP_', '') as ApiExecutePayload['method']
  const payload = httpPayloadSchema.parse(action.payload)

  return sanitizeExecutePayload(
    {
      ...payload,
      method,
      url: payload.url,
    },
    environment,
    allowlist,
    security,
  )
}

function isHttpLikeAction(type: string): boolean {
  return type === 'EXECUTE_API' || type === 'HTTP_GET' || type === 'HTTP_POST' || type === 'HTTP_PUT' || type === 'HTTP_DELETE'
}

function sanitizeBrowserNavigationPayload(payload: unknown): { url: string; newTab?: boolean } {
  const parsed = browserNavigationSchema.parse(payload)
  const candidate = parsed.url?.trim() || buildSearchUrl(parsed.query?.trim() || '')

  if (!candidate) {
    throw new Error('Browser navigation requires a url or query')
  }

  let resolved: URL
  try {
    resolved = new URL(resolveEnvironmentVariables(candidate, {}))
  } catch {
    throw new Error('Invalid browser navigation target')
  }

  if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
    throw new Error('Browser navigation must use http or https')
  }

  return {
    url: resolved.toString(),
    newTab: parsed.newTab,
  }
}

function buildSearchUrl(query: string): string {
  if (!query) {
    return ''
  }

  return `https://www.google.com/search?q=${encodeURIComponent(query)}`
}

function normalizeStoragePath(path: string): string {
  const normalized = path.trim().replace(/\\/g, '/').replace(/\.{2,}/g, '.').replace(/^\/+/, '')
  if (!normalized) {
    throw new Error('Path must not be empty')
  }

  if (normalized.length > 240) {
    throw new Error('Path is too long')
  }

  return normalized
}

export function sanitizeExecutePayload(
  payload: unknown,
  environment: Record<string, string>,
  allowlist: string[] = [],
  security?: SecurityConfig,
): ApiExecutePayload {
  const parsed = executeApiSchema.parse(payload)
  const resolvedUrl = resolveEnvironmentVariables(parsed.url, environment)

  let url: URL
  try {
    url = new URL(resolvedUrl)
  } catch {
    throw new Error('Invalid URL for API execution')
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Only HTTP and HTTPS URLs are allowed')
  }

  enforceNetworkSafety(url, allowlist, security)

  const headers = sanitizeHeaders(parsed.headers || {})
  const body = sanitizeBody(parsed.body)

  return {
    ...parsed,
    url: url.toString(),
    headers,
    body,
  }
}

function enforceNetworkSafety(url: URL, allowlist: string[], security?: SecurityConfig): void {
  const host = url.hostname.toLowerCase()

  const localhostAllowed = Boolean(security?.allowLocalhost)
  if (host === 'localhost' || host === '127.0.0.1') {
    if (!localhostAllowed) {
      throw new Error('Target host is not allowed by security policy')
    }
    return
  }

  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    const parts = host.split('.').map(Number)
    const [a, b] = parts

    const privateRange =
      a === 10 ||
      a === 127 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)

    const explicitlyAllowed = allowlist.includes(host)

    if (privateRange && !explicitlyAllowed) {
      throw new Error('Target host is not allowed by security policy')
    }
  }
}

function sanitizeHeaders(headers: Record<string, string>): Record<string, string> {
  const blocked = new Set(['host', 'content-length'])
  const next: Record<string, string> = {}

  for (const [key, value] of Object.entries(headers)) {
    const cleanKey = key.trim()
    if (!cleanKey || blocked.has(cleanKey.toLowerCase())) {
      continue
    }
    next[cleanKey] = value.trim()
  }

  return next
}

function sanitizeBody(body?: string): string | undefined {
  if (!body) {
    return undefined
  }

  const trimmed = body.trim()
  if (trimmed.length > 1024 * 1024) {
    throw new Error('Body is too large; limit is 1MB')
  }

  return trimmed
}

function enforceAllowlist(domain: string, allowlist: string[]): void {
  const allowed = allowlist.some((rule) => domain === rule || domain.endsWith(`.${rule}`))
  if (!allowed) {
    throw new Error('Target host is not allowed by security policy')
  }
}
