import type {
  ActionPayload,
  AppSettings,
  ExecutionPipelineResult,
  SecurityConfig,
} from '../../utils/types'
import { planAction } from '../../utils/action-planner'
import { executeAction } from './actionRunner'

export async function executeActionPipeline(
  action: ActionPayload,
  options: {
    environment: Record<string, string>
    security: SecurityConfig
    settings: AppSettings
    confirm?: (message: string) => Promise<boolean> | boolean
  },
): Promise<ExecutionPipelineResult> {
  const plan = planAction(action, {
    security: options.security,
    environment: options.environment,
  })

  if (plan.requiresConfirmation) {
    const confirmFn = options.confirm
    const approved = confirmFn
      ? await confirmFn(plan.confirmationReason || 'Confirm this action?')
      : false

    if (!approved) {
      return {
        action: plan.action,
        planSummary: plan.summary,
        risk: plan.risk,
        executed: false,
        cancelled: true,
        userMessage: 'Execution cancelled.',
      }
    }
  }

  const response = await executeAction(plan.action, options.environment, options.security, options.settings)

  return {
    action: plan.action,
    planSummary: plan.summary,
    risk: plan.risk,
    executed: true,
    response,
  }
}
