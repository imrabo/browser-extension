import type { AIConfig, AIResponse, AppSettings, Message } from '../../utils/types'
import { getCurrentBrowserContext } from './browser-context'
import { sendRuntimeMessage } from './runtime'

export class AIService {
  async process(
    input: string,
    config: AIConfig,
    environment: Record<string, string>,
    settings: AppSettings,
    messages: Message[],
  ): Promise<AIResponse> {
    const browserContext = await getCurrentBrowserContext()
    const runtimeMessages = messages
      .filter((message): message is Extract<Message, { type: 'text' }> => message.type === 'text')
      .map((message) => ({
        role: message.role,
        content: message.content,
      }))

    const result = await sendRuntimeMessage<AIResponse>({
      type: 'AI_PROCESS',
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
}
