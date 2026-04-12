export function toUserMessage(error: unknown, scope: 'ai' | 'execution' | 'validation'): string {
  const raw = error instanceof Error ? error.message : ''

  if (scope === 'validation') {
    if (raw.includes('allowlist')) {
      return 'This domain is blocked by your security allowlist.'
    }
    if (raw.includes('Only HTTP and HTTPS')) {
      return 'Only HTTP/HTTPS requests are allowed.'
    }
    return 'The request is not valid. Please review and try again.'
  }

  if (scope === 'execution') {
    if (raw.includes('Failed to fetch')) {
      return 'Could not reach the API endpoint. Check network or URL and retry.'
    }
    return 'Execution failed. Please verify settings and retry.'
  }

  return 'I could not process that request. Please try again.'
}
