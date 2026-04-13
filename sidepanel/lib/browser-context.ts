import type { BrowserContext } from '../../utils/types'

type ContentContextResponse = {
  ok: boolean
  url?: string
  title?: string
  selectionText?: string
  activeElementText?: string
}

export async function getCurrentBrowserContext(): Promise<BrowserContext | null> {
  const tab = await getActiveTab()
  if (!tab?.id) {
    return null
  }

  try {
    const response = (await chrome.tabs.sendMessage(tab.id, { type: 'PING_IMRABO_CONTENT' })) as
      | ContentContextResponse
      | undefined

    if (!response?.ok || !response.url || !response.title) {
      return null
    }

    return {
      url: response.url,
      title: response.title,
      selectionText: response.selectionText,
      activeElementText: response.activeElementText,
    }
  } catch {
    return {
      url: tab.url || 'unknown://page',
      title: tab.title || 'Untitled page',
    }
  }
}

async function getActiveTab(): Promise<chrome.tabs.Tab | undefined> {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true })
  return tabs[0]
}