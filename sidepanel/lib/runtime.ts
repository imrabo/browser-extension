import type { RuntimeMessage, RuntimeResult } from '../../utils/types'

export async function sendRuntimeMessage<T>(
  message: RuntimeMessage,
): Promise<RuntimeResult<T>> {
  return chrome.runtime.sendMessage(message) as Promise<RuntimeResult<T>>
}
