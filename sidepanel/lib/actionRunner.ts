import type {
  ActionPayload,
  ApiResponseData,
  AppSettings,
  SecurityConfig,
} from '../../utils/types'
import { sendRuntimeMessage } from './runtime'

export async function executeAction(
  action: ActionPayload,
  environment: Record<string, string>,
  security: SecurityConfig,
  settings: AppSettings,
): Promise<ApiResponseData | null> {
  const result = await sendRuntimeMessage<ApiResponseData | null>({
    type: 'EXECUTE_ACTION',
    payload: {
      action,
      environment,
      security,
      settings,
    },
  })

  if (!result.ok) {
    throw new Error(result.error)
  }

  return result.data
}
