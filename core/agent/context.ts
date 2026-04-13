import type { BrowserContext } from '../../utils/types'

export type ObservedContext = BrowserContext

export async function observeContext(): Promise<ObservedContext | null> {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true })
  const active = tabs[0]
  if (!active?.id) {
    return null
  }

  const base: ObservedContext = {
    url: active.url || '',
    title: active.title || '',
  }

  try {
    const response = (await chrome.tabs.sendMessage(active.id, {
      type: 'IMRABO_OBSERVE_CONTEXT',
    })) as
      | {
          ok?: boolean
          context?: ObservedContext
          error?: string
        }
      | undefined

    if (response?.ok && response.context) {
      return {
        ...base,
        ...response.context,
      }
    }
  } catch {
    // Fallback to tab-level context only when content script is unavailable.
  }

  return base
}
