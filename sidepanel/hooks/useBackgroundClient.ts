import { sendRuntimeMessage } from '../lib/runtime'
import type { RuntimeMessage, RuntimeResult } from '../../utils/types'

export function useBackgroundClient() {
  return {
    sendRuntimeMessage: async <T = unknown>(message: RuntimeMessage): Promise<RuntimeResult<T>> => {
      return sendRuntimeMessage<T>(message)
    },
  }
}
