import type { ActionPayload, AppSettings, ExecutionPipelineResult } from '../../utils/types'

export type AgentExecutorContext = {
  environment: Record<string, string>
  settings: AppSettings
  debug?: boolean
}

export interface AgentExecutor {
  executeAction(action: ActionPayload, ctx: AgentExecutorContext): Promise<ExecutionPipelineResult>
}
