chrome.runtime.onMessage.addListener((message, _, sendResponse) => {
  if (message?.type === 'PING_IMRABO_CONTENT') {
    sendResponse({
      ok: true,
      url: window.location.href,
      title: document.title,
      selectionText: getSelectionText(),
      activeElementText: getActiveElementText(),
    })
    return true
  }

  if (message?.type === 'IMRABO_OBSERVE_CONTEXT') {
    sendResponse({
      ok: true,
      context: {
        url: window.location.href,
        title: document.title,
        selectedText: getSelectionText(),
        inputs: getInteractiveElements().inputs,
        buttons: getInteractiveElements().buttons,
        links: getInteractiveElements().links,
      },
    })
    return true
  }

  if (message?.type === 'IMRABO_DOM_ACTION') {
    void (async () => {
      try {
        const result = await executeDomAction(message.actionType, message.payload)
        sendResponse({ ok: true, result })
      } catch (error) {
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : 'DOM action execution failed',
        })
      }
    })()

    return true
  }

  return false
})

async function executeDomAction(actionType: string, payload: unknown): Promise<unknown> {
  if (actionType === 'BROWSER_FIND') {
    const parsed = payload as { text?: string; caseSensitive?: boolean }
    const text = parsed.text?.trim()
    if (!text) throw new Error('BROWSER_FIND requires text')
    const target = parsed.caseSensitive
      ? document.body?.innerText || ''
      : (document.body?.innerText || '').toLowerCase()
    const needle = parsed.caseSensitive ? text : text.toLowerCase()
    return { found: target.includes(needle) }
  }

  if (actionType === 'BROWSER_CLICK') {
    const parsed = payload as { selector?: string }
    const element = await waitForElement(parsed.selector, {
      timeoutMs: 7000,
      retryMs: 250,
      fallbackText: inferTextFromSelector(parsed.selector),
    })
    if (!element) throw new Error(`Element not found: ${parsed.selector}`)
    ;(element as HTMLElement).click()
    return { clicked: true, selector: parsed.selector }
  }

  if (actionType === 'BROWSER_INPUT') {
    const parsed = payload as { selector?: string; value?: string; submit?: boolean }
    const element = await waitForElement(parsed.selector, {
      timeoutMs: 7000,
      retryMs: 250,
      fallbackText: inferTextFromSelector(parsed.selector),
    })
    if (!element) throw new Error(`Element not found: ${parsed.selector}`)

    if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)) {
      throw new Error('BROWSER_INPUT target must be input or textarea')
    }

    element.focus()
    element.value = parsed.value || ''
    element.dispatchEvent(new Event('input', { bubbles: true }))
    element.dispatchEvent(new Event('change', { bubbles: true }))

    if (parsed.submit) {
      const form = element.closest('form')
      if (form) {
        ;(form as HTMLFormElement).requestSubmit()
      }
    }

    return { updated: true, selector: parsed.selector }
  }

  if (actionType === 'BROWSER_SCROLL') {
    const parsed = payload as { x?: number; y?: number; behavior?: ScrollBehavior }
    window.scrollBy({ left: parsed.x ?? 0, top: parsed.y ?? 0, behavior: parsed.behavior || 'auto' })
    return { scrollX: window.scrollX, scrollY: window.scrollY }
  }

  if (actionType === 'BROWSER_SELECT') {
    const parsed = payload as { selector?: string; value?: string }
    const element = await waitForElement(parsed.selector, {
      timeoutMs: 7000,
      retryMs: 250,
      fallbackText: inferTextFromSelector(parsed.selector),
    })
    if (!element) throw new Error(`Element not found: ${parsed.selector}`)
    if (!(element instanceof HTMLSelectElement)) {
      throw new Error('BROWSER_SELECT target must be select')
    }
    element.value = parsed.value || ''
    element.dispatchEvent(new Event('change', { bubbles: true }))
    return { selected: element.value, selector: parsed.selector }
  }

  if (actionType === 'BROWSER_HOVER') {
    const parsed = payload as { selector?: string }
    const element = await waitForElement(parsed.selector, {
      timeoutMs: 7000,
      retryMs: 250,
      fallbackText: inferTextFromSelector(parsed.selector),
    })
    if (!element) throw new Error(`Element not found: ${parsed.selector}`)
    element.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    return { hovered: true, selector: parsed.selector }
  }

  if (actionType === 'BROWSER_GET_DOM') {
    const parsed = payload as { selector?: string }
    if (!parsed.selector) {
      return { html: document.documentElement.outerHTML }
    }
    const element = await waitForElement(parsed.selector, {
      timeoutMs: 7000,
      retryMs: 250,
      fallbackText: inferTextFromSelector(parsed.selector),
    })
    if (!element) throw new Error(`Element not found: ${parsed.selector}`)
    return { html: element.outerHTML }
  }

  if (actionType === 'BROWSER_GET_TEXT') {
    const parsed = payload as { selector?: string }
    if (!parsed.selector) {
      return { text: document.body?.innerText || '' }
    }
    const element = await waitForElement(parsed.selector, {
      timeoutMs: 7000,
      retryMs: 250,
      fallbackText: inferTextFromSelector(parsed.selector),
    })
    if (!element) throw new Error(`Element not found: ${parsed.selector}`)
    return { text: (element as HTMLElement).innerText || element.textContent || '' }
  }

  if (actionType === 'PARSE_PAGE') {
    const parsed = payload as { mode?: 'links' | 'tables' | 'headings' | 'all' }
    const mode = parsed.mode || 'all'
    const links = Array.from(document.querySelectorAll('a'))
      .slice(0, 200)
      .map((a) => ({ text: a.textContent?.trim() || '', href: (a as HTMLAnchorElement).href }))
    const headings = Array.from(document.querySelectorAll('h1,h2,h3,h4'))
      .slice(0, 200)
      .map((h) => h.textContent?.trim() || '')
    const tables = Array.from(document.querySelectorAll('table'))
      .slice(0, 25)
      .map((table) =>
        Array.from(table.querySelectorAll('tr')).slice(0, 20).map((row) =>
          Array.from(row.querySelectorAll('th,td')).map((cell) => cell.textContent?.trim() || ''),
        ),
      )

    if (mode === 'links') return { links }
    if (mode === 'headings') return { headings }
    if (mode === 'tables') return { tables }
    return { links, headings, tables }
  }

  if (actionType === 'EXTRACT_ENTITIES') {
    const parsed = payload as { entityTypes?: Array<'email' | 'phone' | 'url'> }
    const entities = parsed.entityTypes ?? ['email', 'phone', 'url']
    const text = document.body?.innerText || ''
    const output: Record<string, string[]> = {}

    if (entities.includes('email')) {
      output.email = Array.from(new Set(text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || [])).slice(0, 200)
    }
    if (entities.includes('phone')) {
      output.phone = Array.from(new Set(text.match(/\+?\d[\d\s\-().]{7,}\d/g) || [])).slice(0, 200)
    }
    if (entities.includes('url')) {
      output.url = Array.from(new Set(text.match(/https?:\/\/[^\s)\]"'>]+/gi) || [])).slice(0, 200)
    }

    return output
  }

  if (actionType === 'SUMMARIZE_PAGE') {
    const parsed = payload as { maxChars?: number }
    const text = (document.body?.innerText || '').replace(/\s+/g, ' ').trim()
    const maxChars = parsed.maxChars ?? 800
    return {
      summary: text.slice(0, maxChars),
      totalChars: text.length,
    }
  }

  if (actionType === 'GET_LOCAL_STORAGE') {
    const parsed = payload as { keys?: string[] }
    if (Array.isArray(parsed.keys) && parsed.keys.length > 0) {
      return Object.fromEntries(parsed.keys.map((key) => [key, localStorage.getItem(key)]))
    }

    return Object.fromEntries(Object.keys(localStorage).map((key) => [key, localStorage.getItem(key)]))
  }

  throw new Error(`Unsupported content action: ${actionType}`)
}

function findElement(selector?: string): Element | null {
  if (!selector?.trim()) {
    return null
  }

  if (selector.startsWith('xpath=')) {
    const expression = selector.slice('xpath='.length)
    const result = document.evaluate(expression, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null)
    return result.singleNodeValue as Element | null
  }

  return document.querySelector(selector)
}

async function waitForElement(
  selector: string | undefined,
  options: { timeoutMs: number; retryMs: number; fallbackText?: string },
): Promise<Element | null> {
  const startedAt = Date.now()

  while (Date.now() - startedAt < options.timeoutMs) {
    const element = findElement(selector) || findElementByText(options.fallbackText)
    if (element) {
      return element
    }

    await sleep(options.retryMs)
  }

  return null
}

function findElementByText(text?: string): Element | null {
  const target = text?.trim().toLowerCase()
  if (!target) {
    return null
  }

  const candidates = Array.from(document.querySelectorAll('button,a,input,textarea,select,[role="button"],label,span,div'))
    .filter((el) => (el as HTMLElement).offsetParent !== null)
    .slice(0, 600)

  let best: { score: number; el: Element } | null = null
  for (const candidate of candidates) {
    const content = collectElementSignals(candidate)
    if (content.size === 0) continue

    for (const signal of content) {
      const score = fuzzyScore(signal, target)
      if (score >= 0.72 && (!best || score > best.score)) {
        best = { score, el: candidate }
      }
    }
  }

  return best?.el ?? null
}

function inferTextFromSelector(selector?: string): string | undefined {
  if (!selector) {
    return undefined
  }

  const cleaned = selector
    .replace(/^xpath=/, '')
    .replace(/[.#>[\]="':()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  return cleaned || undefined
}

function getInteractiveElements(): {
  inputs: Array<{ id?: string; name?: string; placeholder?: string; type?: string }>
  buttons: Array<{ text?: string; ariaLabel?: string; role?: string }>
  links: Array<{ text?: string; href?: string }>
} {
  const inputs = Array.from(document.querySelectorAll('input,textarea,select'))
    .slice(0, 120)
    .map((el) => ({
      id: (el as HTMLElement).id || undefined,
      name: (el as HTMLInputElement).name || undefined,
      placeholder: (el as HTMLInputElement).placeholder || undefined,
      type: (el as HTMLInputElement).type || undefined,
    }))

  const buttons = Array.from(document.querySelectorAll('button,[role="button"],input[type="button"],input[type="submit"]'))
    .slice(0, 120)
    .map((el) => ({
      text: ((el as HTMLElement).innerText || (el as HTMLInputElement).value || el.textContent || '').trim() || undefined,
      ariaLabel: el.getAttribute('aria-label') || undefined,
      role: el.getAttribute('role') || undefined,
    }))

  const links = Array.from(document.querySelectorAll('a[href]'))
    .slice(0, 200)
    .map((el) => ({
      text: (el.textContent || '').trim() || undefined,
      href: (el as HTMLAnchorElement).href || undefined,
    }))

  return { inputs, buttons, links }
}

function collectElementSignals(el: Element): Set<string> {
  const out = new Set<string>()
  const node = el as HTMLElement
  const input = el as HTMLInputElement

  const text = (node.innerText || el.textContent || '').trim().toLowerCase()
  const aria = (el.getAttribute('aria-label') || '').trim().toLowerCase()
  const role = (el.getAttribute('role') || '').trim().toLowerCase()
  const placeholder = (input.placeholder || '').trim().toLowerCase()
  const value = (input.value || '').trim().toLowerCase()

  if (text) out.add(text)
  if (aria) out.add(aria)
  if (role) out.add(role)
  if (placeholder) out.add(placeholder)
  if (value) out.add(value)

  return out
}

function fuzzyScore(a: string, b: string): number {
  if (!a || !b) return 0
  if (a === b) return 1
  if (a.includes(b) || b.includes(a)) return 0.9

  const aTokens = new Set(a.split(/\s+/).filter(Boolean))
  const bTokens = new Set(b.split(/\s+/).filter(Boolean))
  if (aTokens.size === 0 || bTokens.size === 0) return 0

  let overlap = 0
  for (const token of aTokens) {
    if (bTokens.has(token)) overlap += 1
  }
  return overlap / Math.max(aTokens.size, bTokens.size)
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms))
}

function getSelectionText(): string | undefined {
  const activeElement = document.activeElement
  if (activeElement instanceof HTMLInputElement || activeElement instanceof HTMLTextAreaElement) {
    const start = activeElement.selectionStart ?? 0
    const end = activeElement.selectionEnd ?? 0
    if (end > start) {
      return activeElement.value.slice(start, end).trim() || undefined
    }
  }

  const selection = window.getSelection()?.toString().trim()
  return selection || undefined
}

function getActiveElementText(): string | undefined {
  const activeElement = document.activeElement
  if (activeElement instanceof HTMLInputElement || activeElement instanceof HTMLTextAreaElement) {
    return activeElement.value.trim() || undefined
  }

  if (activeElement instanceof HTMLElement) {
    const text = activeElement.innerText?.trim()
    return text || undefined
  }

  return undefined
}
