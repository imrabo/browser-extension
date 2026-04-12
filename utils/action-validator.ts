import { z } from 'zod'
import { resolveEnvironmentVariables } from './env'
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

const actionSchema = z.object({
  type: z.enum(['EXECUTE_API', 'UPLOAD_FILE', 'USE_ENV', 'CUSTOM']),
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
): ValidatedAction {
  const parsed = actionSchema.parse(action)

  const effectiveSecurity: SecurityConfig = {
    allowedDomains: security?.allowedDomains?.length ? security.allowedDomains : ALLOWED_DOMAINS,
    confirmDangerous: security?.confirmDangerous ?? true,
    allowLocalhost: security?.allowLocalhost ?? false,
  }

  if (parsed.type !== 'EXECUTE_API') {
    return {
      action: parsed,
      requiresConfirmation: false,
    }
  }

  const allowlist = effectiveSecurity.allowedDomains
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)

  const payload = sanitizeExecutePayload(parsed.payload, environment, allowlist, effectiveSecurity)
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
      type: 'EXECUTE_API',
      payload,
    },
    requiresConfirmation,
    confirmationReason: requiresConfirmation
      ? `Confirm execution for ${reasons.join(' and ')}?`
      : undefined,
    domain,
  }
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
