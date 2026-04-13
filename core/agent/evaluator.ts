import type { ExecutionPipelineResult } from '../../utils/types'

export type EvaluationResult = { shouldContinue: boolean; reason?: string }

export function evaluateStepResult(result: ExecutionPipelineResult): EvaluationResult {
  if (result.cancelled) {
    return { shouldContinue: false, reason: 'cancelled' }
  }

  if (!result.executed) {
    return { shouldContinue: false, reason: result.userMessage || 'not_executed' }
  }

  if (result.risk === 'high') {
    return { shouldContinue: false, reason: 'high_risk' }
  }

  // If there is an API response and it's not OK, stop to avoid cascading failures.
  if (result.response && result.response.ok === false) {
    return { shouldContinue: false, reason: `api_error_${result.response.status}` }
  }

  return { shouldContinue: true }
}
