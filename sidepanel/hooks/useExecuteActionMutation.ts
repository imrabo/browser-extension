import type { ActionPayload, ExecutionPipelineResult } from '../../utils/types'
import { executeActionPipeline } from '../lib/execution-orchestrator'
import { toUserMessage } from '../lib/error-mapper'
import { useImraboStore } from '../store/useImraboStore'

export function useExecuteActionMutation() {
  const envVars = useImraboStore((s) => s.envVars)
  const securityConfig = useImraboStore((s) => s.securityConfig)
  const settings = useImraboStore((s) => s.settings)

  const addPlannedAction = useImraboStore((s) => s.addPlannedAction)
  const addApiResult = useImraboStore((s) => s.addApiResult)
  const addActionError = useImraboStore((s) => s.addActionError)

  return {
    execute: async (action: ActionPayload): Promise<ExecutionPipelineResult> => {
      addPlannedAction(action)

      try {
        const result = await executeActionPipeline(action, {
          environment: envVars,
          security: securityConfig,
          settings,
          confirm: (message) => window.confirm(message),
        })

        if (result.cancelled) {
          return result
        }

        if (result.executed && result.response) {
          addApiResult(result.action, result.response)
        }

        return result
      } catch (error) {
        const raw = error instanceof Error ? error.message : 'Action execution failed'
        addActionError(action, toUserMessage(raw, 'execution'))

        throw error
      }
    },
  }
}
