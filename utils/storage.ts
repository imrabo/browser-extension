import { STORAGE_KEYS } from './constants'
import type { PersistedImraboState } from './types'

const chromeStorage = chrome.storage.local

export async function getPersistedImraboState(): Promise<PersistedImraboState | null> {
  const result = await chromeStorage.get(STORAGE_KEYS.imraboState)
  return (result[STORAGE_KEYS.imraboState] as PersistedImraboState | undefined) ?? null
}

export async function savePersistedImraboState(state: PersistedImraboState): Promise<void> {
  await chromeStorage.set({
    [STORAGE_KEYS.imraboState]: state,
  })
}
