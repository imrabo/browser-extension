import type { AIConfig, AppSettings, Message } from '../../utils/types'
import { getCurrentBrowserContext } from './browser-context'
import { sendRuntimeMessage } from './runtime'

export type StartTaskResponse = {
  taskId: string
  message: string
  steps: number
}

export type CancelTaskResponse = {
  taskId: string
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled'
  currentStep: number
  totalSteps: number
}

export class AIService {
  async process(
    input: string,
    config: AIConfig,
    environment: Record<string, string>,
    settings: AppSettings,
    messages: Message[],
  ): Promise<StartTaskResponse> {
    const browserContext = await getCurrentBrowserContext()
    const runtimeMessages = messages
      .filter((message): message is Extract<Message, { type: 'text' }> => message.type === 'text')
      .map((message) => ({
        role: message.role,
        content: message.content,
      }))

    const result = await sendRuntimeMessage<StartTaskResponse>({
      type: 'START_TASK',
      payload: {
        input,
        config,
        environment,
        settings,
        browserContext,
        messages: runtimeMessages,
      },
    })

    if (!result.ok) {
      throw new Error(result.error)
    }

    return result.data
  }

  async cancelTask(taskId: string): Promise<CancelTaskResponse> {
    const result = await sendRuntimeMessage<CancelTaskResponse>({
      type: 'CANCEL_TASK',
      payload: { taskId },
    })

    if (!result.ok) {
      throw new Error(result.error)
    }

    return result.data
  }
}
