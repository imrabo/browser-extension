import { AIService } from './lib/ai-service'
import { useImraboStore } from './store/useImraboStore'
import { useHydrateImrabo } from './hooks/useHydrateImrabo'
import { useExecuteActionMutation } from './hooks/useExecuteActionMutation'
import { toUserMessage } from './lib/error-mapper'
import { TopBar } from './components/menu/TopBar'
import { ChatMessages } from './components/chat/ChatMessages'
import { ChatInput } from './components/chat/ChatInput'
import { ProjectDrawer } from './components/layout/ProjectDrawer'
import { SettingsMenuModal } from './components/modals/SettingsMenuModal'
import { ManualApiModal } from './components/modals/ManualApiModal'
import { runActionQueue } from './lib/action-queue'
import type { ActionPayload } from '../utils/types'

const aiService = new AIService()

function App() {
  useHydrateImrabo()

  const isHydrated = useImraboStore((s) => s.isHydrated)
  const messages = useImraboStore((s) => s.messages)
  const addMessage = useImraboStore((s) => s.addMessage)
  const addAssistantMessage = useImraboStore((s) => s.addAssistantMessage)
  const aiConfig = useImraboStore((s) => s.aiConfig)
  const envVars = useImraboStore((s) => s.envVars)
  const settings = useImraboStore((s) => s.settings)
  const chatState = useImraboStore((s) => s.chatState)
  const setChatState = useImraboStore((s) => s.setChatState)
  const runActionMutation = useExecuteActionMutation()

  const runActions = async (actions: ActionPayload[]): Promise<void> => {
    setChatState('executing')

    await runActionQueue(actions, {
      retries: 1,
      timeoutMs: 30000,
      execute: async (action) => {
        const result = await runActionMutation.execute(action)
        if (result.cancelled) {
          throw new Error(result.userMessage || 'Execution cancelled')
        }
        if (result.planSummary) {
          addAssistantMessage(`${result.planSummary}${result.risk ? ` (${result.risk} risk)` : ''}`)
        }
        return result.response ?? null
      },
      onActionStart: (index, action) => {
        addAssistantMessage(`Running ${index + 1}/${actions.length}: ${action.type}`)
      },
      onActionFailure: (index, action, error, attempt) => {
        console.error('[Imrabo][Queue] action failure', {
          index,
          action: action.type,
          attempt,
          error,
        })
      },
    })

    setChatState('idle')
  }

  const runAction = (action: ActionPayload) => {
    void (async () => {
      try {
        await runActions([action])
      } catch {
        setChatState('error')
        addAssistantMessage('I could not execute that action safely.')
      }
    })()
  }

  const handleSendText = async (text: string) => {
    if (chatState !== 'idle') {
      return
    }

    setChatState('thinking')
    addMessage({
      id: crypto.randomUUID(),
      role: 'user',
      type: 'text',
      content: text,
    })

    try {
      const response = await aiService.process(text, aiConfig, envVars, settings, messages)

      if (typeof response.message === 'string' && response.message.trim()) {
        addAssistantMessage(response.message)
        setChatState('idle')
        return
      }

      if (response.action) {
        runAction(response.action)
        return
      }

      if (Array.isArray(response.actions) && response.actions.length > 0) {
        await runActions(response.actions)
        return
      }

      addAssistantMessage('I could not derive an action from that response.')
      setChatState('idle')
    } catch (error) {
      console.error('[Imrabo][UI] AI processing error', error)
      addAssistantMessage(toUserMessage(error, 'ai'))
      setChatState('error')
    }
  }

  if (!isHydrated) {
    return <div className="grid h-screen place-items-center text-sm text-slate-700">Loading Imrabo...</div>
  }

  return (
    <div className="relative flex h-screen overflow-hidden bg-[linear-gradient(180deg,#f8fafc_0%,#eef2ff_100%)] text-slate-900">
      <ProjectDrawer />
      <div className="flex flex-1 flex-col">
        <TopBar />
        <div className="flex min-h-0 flex-1 flex-col">
          <ChatMessages messages={messages} chatState={chatState} />
          <ChatInput
            onSendText={handleSendText}
            onRunAction={runAction}
            disabled={chatState === 'thinking' || chatState === 'executing'}
            chatState={chatState}
          />
        </div>
      </div>
      <SettingsMenuModal />
      <ManualApiModal onSubmitAction={runAction} />
    </div>
  )
}

export default App
