import type { ActionPayload } from '../../utils/types'

const LOG_KEY = 'imrabo.safety.logs'

export async function logSafetyEvent(event: { time?: number; action?: ActionPayload; reason: string; details?: unknown }) {
  const record = { time: event.time ?? Date.now(), action: event.action, reason: event.reason, details: event.details }
  console.warn('[Imrabo][Safety]', record)

  try {
    const raw = (await chrome.storage.local.get(LOG_KEY))[LOG_KEY]
    const existing = (Array.isArray(raw) ? raw : []) as any[]
    const next = existing.concat([record]).slice(-200)
    await chrome.storage.local.set({ [LOG_KEY]: next })
  } catch (err) {
    // best-effort only
    console.warn('[Imrabo][Safety] persist failed', err)
  }
}
