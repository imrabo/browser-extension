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
import { useEffect, useState } from 'react'

const aiService = new AIService()

function App() {
  useHydrateImrabo()
  const [taskProgress, setTaskProgress] = useState<string | null>(null)
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null)
  const [isCancellingTask, setIsCancellingTask] = useState(false)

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
      addAssistantMessage(response.message)
      setActiveTaskId(response.taskId)
      setTaskProgress(`Task ${response.taskId}: queued (${response.steps} step${response.steps === 1 ? '' : 's'})`)
      setChatState('executing')
    } catch (error) {
      console.error('[Imrabo][UI] AI processing error', error)
      addAssistantMessage(toUserMessage(error, 'ai'))
      setChatState('error')
    }
  }

  useEffect(() => {
    const listener = (
      message: {
        type?: string
        payload?: {
          taskId?: string
          status?: string
          currentStep?: number
          totalSteps?: number
          error?: string
        }
      },
    ) => {
      if (message?.type !== 'TASK_UPDATE' && message?.type !== 'TASK_COMPLETE') {
        return
      }
      const payload = message.payload
      if (!payload?.taskId) return

      if (message.type === 'TASK_UPDATE') {
        const label = `Task ${payload.taskId}: step ${payload.currentStep ?? 0}/${payload.totalSteps ?? 0} (${payload.status})`
        setActiveTaskId(payload.taskId)
        setTaskProgress(label)
        return
      }

      const doneLabel = `Task ${payload.taskId}: ${payload.status}`
      setActiveTaskId(null)
      setIsCancellingTask(false)
      setTaskProgress(doneLabel)
      if (payload.status === 'completed') {
        addAssistantMessage(doneLabel)
        setChatState('idle')
      } else {
        addAssistantMessage(payload.error ? `${doneLabel} (${payload.error})` : doneLabel)
        setChatState(payload.status === 'cancelled' ? 'idle' : 'error')
      }
    }

    chrome.runtime.onMessage.addListener(listener)
    return () => {
      chrome.runtime.onMessage.removeListener(listener)
    }
  }, [addAssistantMessage, setChatState])

  const handleCancelTask = async () => {
    if (!activeTaskId || isCancellingTask) {
      return
    }

    try {
      setIsCancellingTask(true)
      await aiService.cancelTask(activeTaskId)
      setTaskProgress(`Task ${activeTaskId}: cancelling...`)
    } catch (error) {
      console.error('[Imrabo][UI] Cancel task failed', error)
      addAssistantMessage(toUserMessage(error, 'execution'))
      setIsCancellingTask(false)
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
          {taskProgress ? (
            <div className="flex items-center justify-between gap-2 px-4 pb-2 text-xs text-slate-600">
              <span className="truncate">{taskProgress}</span>
              {activeTaskId && chatState === 'executing' ? (
                <button
                  type="button"
                  onClick={() => {
                    void handleCancelTask()
                  }}
                  disabled={isCancellingTask}
                  className="rounded-md border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-medium text-red-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isCancellingTask ? 'Stopping...' : 'Stop'}
                </button>
              ) : null}
            </div>
          ) : null}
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
